# backend/app.py
import sys
import os
import traceback
from io import BytesIO
from datetime import datetime
from typing import Any, Dict

from flask import Flask, request
from flask_cors import CORS
from pymongo import MongoClient
from bson.objectid import ObjectId
from dotenv import load_dotenv

from PyPDF2 import PdfReader
from docx import Document

from services.summarizer_extractive import extractive_summary
from services.summarizer_abstractive import abstractive_summary
from services.summarizer_hybrid import hybrid_summary
from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

from models import (
    ensure_indexes,
    create_faculty, get_faculty, list_faculty,
    create_publication, create_publications_batch, get_publication, list_publications, save_summary,
    create_feedback, list_feedback, delete_feedback,
    build_faculty_metrics_map, attach_metrics_to_faculty_list
)

print("🚀 Flask backend starting...", file=sys.stderr)
load_dotenv()

app = Flask(__name__)

# ---------- CORS ----------
allowed_origins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]
prod_origins = os.getenv("CORS_ORIGINS", "").split(",") if os.getenv("CORS_ORIGINS") else []
allowed_origins.extend([o.strip() for o in prod_origins if o.strip()])

CORS(
    app,
    resources={r"/*": {"origins": allowed_origins}},
    supports_credentials=False,
    methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"]
)

# ---------- Mongo ----------
MONGO_URI = os.getenv("MONGO_URI")
db = None
try:
    if MONGO_URI:
        client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
        db = client["publication_summary"]
        ensure_indexes(db)
        print("✅ MongoDB connected", file=sys.stderr)
    else:
        print("⚠️ MongoDB not configured (MONGO_URI missing)", file=sys.stderr)
except Exception as e:
    print(f"❌ MongoDB connection failed: {e}", file=sys.stderr)

# ---------- Sentiment Analyzer (Vader) ----------
sentiment_analyzer = SentimentIntensityAnalyzer()
print("✅ Vader sentiment analyzer initialized", file=sys.stderr)

# ---------- Upload policy ----------
ALLOWED_EXTENSIONS = {"pdf", "docx", "txt"}

def _allowed_file(filename: str) -> bool:
    return "." in (filename or "") and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS

# ---------- Helpers ----------
def _clean(obj):
    """
    Convert ObjectId and datetime to strings recursively,
    and add 'id' alias for '_id' when present in dicts.
    """
    if obj is None:
        return None
    if isinstance(obj, ObjectId):
        return str(obj)
    if isinstance(obj, datetime):
        return obj.isoformat() + "Z"
    if isinstance(obj, list):
        return [_clean(x) for x in obj]
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            out[k] = _clean(v)
            if k == "_id":
                out["id"] = str(v) if isinstance(v, ObjectId) else _clean(v)
        return out
    return obj


def _extract_text_from_upload(file_storage) -> str:
    """Safely extract text from PDF, DOCX, or TXT"""
    if not file_storage:
        return ""
    filename = (file_storage.filename or "").lower()
    mime = (file_storage.mimetype or "").lower()
    raw = file_storage.read()

    try:
        if filename.endswith(".pdf") or mime == "application/pdf":
            reader = PdfReader(BytesIO(raw))
            return "\n".join((p.extract_text() or "") for p in reader.pages).strip()

        if filename.endswith(".docx") or mime == "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
            doc = Document(BytesIO(raw))
            return "\n".join(p.text for p in doc.paragraphs).strip()

        return raw.decode("utf-8", errors="ignore").strip()

    except Exception as e:
        print(f"❌ Failed to extract text from {filename}: {e}", file=sys.stderr)
        return ""


def _safe_int(x, default=0):
    try:
        if x is None:
            return default
        return int(float(str(x).strip()))
    except Exception:
        return default


def _enrich_publications_with_faculty(items: list):
    """
    Fixes your 'Unknown' author problem + makes sure citations always exists.
    Adds:
      - authors (fallback to faculty name if missing)
      - facultyName
      - facultyDepartment
      - citations (fallback 0)
    """
    if db is None or not items:
        return items

    faculty_ids = sorted({str(p.get("faculty_id") or "").strip() for p in items if p.get("faculty_id")})
    if not faculty_ids:
        # still ensure citations field exists
        for p in items:
            if p.get("citations") is None:
                p["citations"] = 0
        return items

    fac_docs = list(db["faculty"].find({"faculty_id": {"$in": faculty_ids}}, {"faculty_id": 1, "name": 1, "department": 1}))
    fac_map = {str(f.get("faculty_id")): f for f in fac_docs}

    for p in items:
        fid = str(p.get("faculty_id") or "").strip()
        fac = fac_map.get(fid)

        # citations fallback and type
        if p.get("citations") is None:
            p["citations"] = 0
        else:
            try:
                p["citations"] = int(p.get("citations"))
            except Exception:
                p["citations"] = 0

        # normalize faculty_id and authors presence
        p["faculty_id"] = fid
        if p.get("authors") is None:
            p["authors"] = ""

        if fac:
            p["facultyName"] = fac.get("name") or ""
            p["facultyDepartment"] = fac.get("department") or ""

            # if authors missing, fallback to facultyName so UI doesn't show Unknown
            if not (p.get("authors") or "").strip():
                p["authors"] = p["facultyName"]

    return items


# ---------- Health ----------
@app.get("/health")
def health_check():
    return {"status": "Backend is running!"}


# ---------- Faculty ----------
@app.post("/add-faculty")
def add_faculty():
    if db is None:
        return {"error": "Database not connected"}, 500

    data = request.get_json(silent=True) or {}
    fid = (data.get("faculty_id") or "").strip()
    name = (data.get("name") or "").strip()
    dept = (data.get("department") or "").strip()
    email = (data.get("email") or "").strip() or None
    user_type = (data.get("userType") or "").strip() or None

    if not fid:
        return {"error": "faculty_id is required and cannot be empty"}, 400
    if not (name and dept):
        return {"error": "name and department are required"}, 400

    try:
        doc = create_faculty(db, fid, name, dept, email=email, userType=user_type)
        return {"message": "✅ Faculty upserted", "faculty": _clean(doc)}, 201
    except Exception as e:
        msg = str(e)
        if "E11000" in msg:
            return {"message": "Faculty already exists", "faculty_id": fid}, 200
        traceback.print_exc()
        return {"error": msg}, 500


@app.put("/faculty/<fid>")
def update_faculty_route(fid):
    """Update existing faculty member with new fields like email."""
    if db is None:
        return {"error": "Database not connected"}, 500
    
    try:
        data = request.get_json(silent=True)
        if not data:
            return {"error": "Request body required"}, 400
        
        existing = get_faculty(db, fid)
        if not existing:
            return {"error": "Faculty not found"}, 404
        
        # Fields that can be updated
        update_fields = {}
        if "name" in data:
            update_fields["name"] = data["name"].strip()
        if "department" in data:
            update_fields["department"] = data["department"].strip()
        if "email" in data:
            update_fields["email"] = data["email"].strip()
        if "userType" in data:
            update_fields["userType"] = data["userType"].strip()
        
        if not update_fields:
            return {"error": "No fields to update"}, 400
        
        update_fields["updated_at"] = datetime.utcnow()
        
        db["faculty"].update_one(
            {"_id": fid},
            {"$set": update_fields}
        )
        
        updated = get_faculty(db, fid)
        return {"message": "✅ Faculty updated", "faculty": _clean(updated)}, 200
        
    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


@app.get("/faculty")
def route_list_faculty():
    """
    GET /faculty?includeMetrics=1&includeDemo=1

    includeMetrics=1 will attach:
      - publicationCount
      - totalCitations
      - hIndex
      - avgCitationsPerPaper
    includeDemo=1 will include demo/seed users (default: exclude)
    """
    if db is None:
        return {"error": "Database not connected"}, 500

    include_metrics = (request.args.get("includeMetrics") or "").strip().lower() in ("1", "true", "yes")
    include_demo = (request.args.get("includeDemo") or "").strip().lower() in ("1", "true", "yes")

    docs = list_faculty(db)
    
    # Filter out demo/seed users unless explicitly requested
    if not include_demo:
        filtered = []
        for d in docs:
            name = (d.get("name") or "").strip().lower()
            user_type = (d.get("userType") or "").strip().lower()
            fid = str(d.get("faculty_id") or "").strip().lower()
            if name == "john doe" or user_type == "demo" or fid.startswith("demo"):
                continue
            filtered.append(d)
        docs = filtered
    
    if include_metrics:
        metrics_map = build_faculty_metrics_map(db)
        docs = attach_metrics_to_faculty_list(docs, metrics_map)

    return {"faculty": _clean(docs)}, 200


@app.get("/faculty/<fid>")
def route_get_faculty(fid):
    """
    GET /faculty/<fid>?includeMetrics=1&includePublications=1
    """
    if db is None:
        return {"error": "Database not connected"}, 500

    include_metrics = (request.args.get("includeMetrics") or "").strip().lower() in ("1", "true", "yes")
    include_pubs = (request.args.get("includePublications") or "").strip().lower() in ("1", "true", "yes")

    doc = get_faculty(db, fid)
    if not doc:
        return {"error": "Faculty not found"}, 404

    out = dict(doc)

    if include_metrics:
        metrics_map = build_faculty_metrics_map(db)
        m = metrics_map.get(str(fid).strip(), {})
        out.update({
            "publicationCount": int(m.get("publicationCount", 0)),
            "totalCitations": int(m.get("totalCitations", 0)),
            "hIndex": int(m.get("hIndex", 0)),
            "avgCitationsPerPaper": float(m.get("avgCitationsPerPaper", 0.0)),
        })

    if include_pubs:
        pubs = list_publications(db, faculty_id=str(fid).strip())
        pubs = _enrich_publications_with_faculty(pubs)
        out["publications"] = pubs

    return {"faculty": _clean(out)}, 200


@app.get("/faculty-metrics")
def route_faculty_metrics():
    """Returns a lightweight metrics map keyed by faculty_id."""
    if db is None:
        return {"error": "Database not connected"}, 500

    metrics_map = build_faculty_metrics_map(db)
    total_faculty = db["faculty"].count_documents({})
    total_publications = db["publications"].count_documents({})
    total_citations = sum(int(m.get("totalCitations", 0)) for m in metrics_map.values())
    avg_h = 0.0
    if metrics_map:
        avg_h = round(sum(int(m.get("hIndex", 0)) for m in metrics_map.values()) / len(metrics_map), 2)

    return {
        "ok": True,
        "metricsByFacultyId": metrics_map,
        "totals": {
            "totalFaculty": total_faculty,
            "totalPublications": total_publications,
            "totalCitations": total_citations,
            "avgHIndex": avg_h,
        }
    }, 200


# ---------- Publications ----------
@app.post("/add-publication")
def add_publication():
    """Create publication via JSON or multipart."""
    if db is None:
        return {"error": "Database not connected"}, 500

    ctype = (request.content_type or "").lower()
    abstract_text = ""
    payload = {}
    file_storage = None

    try:
        if "application/json" in ctype:
            payload = request.get_json(force=True) or {}
            abstract_text = payload.get("abstract", "") or ""

        elif "multipart/form-data" in ctype:
            form = request.form
            payload = {k: form.get(k) for k in form.keys()}
            file_storage = request.files.get("file") or request.files.get("pdf")

            if file_storage and file_storage.filename:
                if not _allowed_file(file_storage.filename):
                    return {"error": "Only .pdf, .docx, .txt files are allowed"}, 400

            abstract_text = (payload.get("abstract") or "").strip()
            if not abstract_text and file_storage:
                abstract_text = _extract_text_from_upload(file_storage)

        else:
            return {"error": "Unsupported Content-Type"}, 415

        faculty_id = (payload.get("faculty_id") or "").strip()
        title = (payload.get("title") or "").strip()
        authors = (payload.get("authors") or "").strip()

        if not faculty_id:
            return {"error": "faculty_id is required"}, 400
        if not title:
            return {"error": "title is required"}, 400
        if not authors:
            return {"error": "authors is required"}, 400
        if not abstract_text:
            return {"error": "abstract (or a valid file to extract from) is required"}, 400

        journal = (payload.get("journal") or "").strip() or None
        volume = (payload.get("volume") or "").strip() or None
        issue = (payload.get("issue") or "").strip() or None
        pages = (payload.get("pages") or "").strip() or None
        publicationDate = (payload.get("publicationDate") or "").strip() or None
        doi = (payload.get("doi") or "").strip() or None
        keywords = (payload.get("keywords") or "").strip() or None
        department = (payload.get("department") or "").strip() or None

        citations = payload.get("citations")
        citations = _safe_int(citations, 0) if citations is not None and str(citations).strip() != "" else 0

        pub = create_publication(
            db,
            faculty_id=faculty_id,
            title=title,
            abstract=abstract_text,
            summary="",
            authors=authors,
            doi=doi,
            journal=journal,
            publicationDate=publicationDate,
            keywords=keywords,
            citations=citations,
            department=department,
            volume=volume,
            issue=issue,
            pages=pages,
        )

        # Auto-extractive summary
        try:
            summary = extractive_summary(abstract_text)
            save_summary(db, str(pub["_id"]), summary, mode="extractive")
            pub["extractive_summary"] = summary
        except Exception as e:
            traceback.print_exc()
            pub["extractive_summary"] = f"ERROR: {e}"

        # enrich for UI
        pub = _enrich_publications_with_faculty([pub])[0]

        return {"message": "✅ Created & summarized", "publication": _clean(pub)}, 201

    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


@app.post("/publications")
def add_publication_alias():
    return add_publication()


@app.get("/publications")
def route_list_publications():
    """
    Supports pagination:
      /publications?page=1&limit=10
      /publications?faculty_id=<id>&page=1&limit=10

    Returns BOTH:
      - items
      - publications (compat alias)
    """
    if db is None:
        return {"error": "Database not connected"}, 500

    try:
        faculty_id = (request.args.get("faculty_id") or "").strip()
        page_raw = request.args.get("page")
        limit_raw = request.args.get("limit")

        # legacy no-pagination behavior
        if not page_raw and not limit_raw:
            docs = list_publications(db, faculty_id=faculty_id if faculty_id else None)
            docs = _enrich_publications_with_faculty(docs)
            cleaned = _clean(docs)
            return {"publications": cleaned, "items": cleaned, "total": len(cleaned), "page": 1, "limit": len(cleaned)}, 200

        page = max(int(page_raw or 1), 1)
        limit = min(max(int(limit_raw or 10), 1), 100)

        query = {}
        if faculty_id:
            query["faculty_id"] = faculty_id

        total = db["publications"].count_documents(query)
        cursor = (
            db["publications"]
            .find(query)
            .sort([("created_at", -1), ("_id", -1)])
            .skip((page - 1) * limit)
            .limit(limit)
        )

        items = list(cursor)
        items = _enrich_publications_with_faculty(items)
        cleaned = _clean(items)

        return {
            "ok": True,
            "items": cleaned,
            "publications": cleaned,
            "total": total,
            "page": page,
            "limit": limit
        }, 200

    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


@app.get("/publications/<pub_id>")
def route_get_publication(pub_id):
    if db is None:
        return {"error": "Database not connected"}, 500
    doc = get_publication(db, pub_id)
    if not doc:
        return {"error": "Publication not found"}, 404
    doc = _enrich_publications_with_faculty([doc])[0]
    return {"publication": _clean(doc)}, 200


@app.delete("/publications/<pub_id>")
def route_delete_publication(pub_id):
    if db is None:
        return {"error": "Database not connected"}, 500
    try:
        result = db["publications"].delete_one({"_id": ObjectId(pub_id)})
        if result.deleted_count == 0:
            return {"error": "Publication not found"}, 404
        return {"message": "✅ Publication deleted successfully"}, 200
    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


# ---------- Summarization ----------
@app.post("/publications/summarize")
def route_summarize_file():
    """Summarize text or uploaded file without creating a publication."""
    try:
        ctype = (request.content_type or "").lower()

        if "application/json" in ctype:
            data = request.get_json(silent=True) or {}
            content = (data.get("content") or "").strip()
            if not content:
                return {"error": "Missing 'content' in JSON"}, 400
            extractive = extractive_summary(content)
            return {"summary": {"extractive": extractive}}, 200

        if "multipart/form-data" in ctype:
            f = request.files.get("file") or request.files.get("pdf")
            if not f:
                return {"error": "No file uploaded (use key 'file')"}, 400

            if f.filename and not _allowed_file(f.filename):
                return {"error": "Only .pdf, .docx, .txt files are allowed"}, 400

            text = _extract_text_from_upload(f)
            if not text:
                return {"error": "No extractable text found"}, 400
            extractive = extractive_summary(text)
            return {"summary": {"extractive": extractive}}, 200

        return {"error": "Unsupported Content-Type"}, 415

    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


@app.post("/publications/<pub_id>/summarize/extractive")
def route_resummarize_extractive(pub_id):
    if db is None:
        return {"error": "Database not connected"}, 500
    doc = get_publication(db, pub_id)
    if not doc:
        return {"error": "Publication not found"}, 404
    try:
        s = extractive_summary(doc.get("abstract", "") or "")
        save_summary(db, pub_id, s, mode="extractive")
        doc["extractive_summary"] = s
        doc = _enrich_publications_with_faculty([doc])[0]
        return {"message": "✅ Re-summarized", "publication": _clean(doc)}, 200
    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


# ---------- Batch ----------
@app.post("/add-publications-batch")
def add_publications_batch_route():
    if db is None:
        return {"error": "Database not connected"}, 500
    data = request.get_json(force=True) or {}
    fid = (data.get("faculty_id") or "").strip()
    items = data.get("publications", [])
    if not fid or not isinstance(items, list) or not items:
        return {"error": "faculty_id and non-empty publications[] required"}, 400

    docs = create_publications_batch(db, fid, items)
    summarized = []
    for d in docs:
        try:
            s = extractive_summary(d.get("abstract", "") or "")
            save_summary(db, str(d["_id"]), s, mode="extractive")
            d["extractive_summary"] = s
        except Exception as e:
            d["extractive_summary"] = f"ERROR: {e}"
        summarized.append(d)

    summarized = _enrich_publications_with_faculty(summarized)

    return {"message": f"✅ Created {len(summarized)} publications", "publications": _clean(summarized)}, 201


# ---------- Feedback ----------
@app.post("/feedback")
def route_create_feedback():
    if db is None:
        return {"error": "Database not connected"}, 500

    try:
        data = request.get_json(silent=True) or {}
        message = (data.get("message") or "").strip()
        rating_raw = data.get("rating")

        if not message:
            return {"error": "message is required and cannot be empty"}, 400
        if rating_raw is None:
            return {"error": "rating is required"}, 400

        try:
            rating = int(rating_raw)
            if rating < 1 or rating > 5:
                return {"error": "rating must be between 1 and 5"}, 400
        except (ValueError, TypeError):
            return {"error": "rating must be an integer between 1 and 5"}, 400

        scores = sentiment_analyzer.polarity_scores(message)
        compound = scores["compound"]

        if compound >= 0.2:
            sentiment_nlp = "positive"
        elif compound <= -0.2:
            sentiment_nlp = "negative"
        else:
            sentiment_nlp = "neutral"

        if rating >= 4:
            sentiment_rating = "positive"
        elif rating <= 2:
            sentiment_rating = "negative"
        else:
            sentiment_rating = "neutral"

        if sentiment_nlp == sentiment_rating:
            final_sentiment = sentiment_nlp
        elif abs(compound) >= 0.5:
            final_sentiment = sentiment_nlp
        else:
            final_sentiment = sentiment_rating

        feedback_data = {
            "userName": (data.get("userName") or "").strip(),
            "faculty_id": (data.get("faculty_id") or "").strip() or None,
            "publication_id": (data.get("publication_id") or "").strip() or None,
            "message": message,
            "rating": rating,
            "sentiment": final_sentiment,
            "sentiment_score": compound,
            "sentiment_label_nlp": sentiment_nlp,
            "sentiment_label_rating": sentiment_rating,
        }

        doc = create_feedback(db, feedback_data)
        return {"message": "Feedback created", "feedback": _clean(doc)}, 201

    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


@app.get("/feedback")
def route_list_feedback():
    if db is None:
        return {"error": "Database not connected"}, 500

    try:
        faculty_id = (request.args.get("faculty_id") or "").strip() or None
        publication_id = (request.args.get("publication_id") or "").strip() or None

        docs = list_feedback(db, faculty_id=faculty_id, publication_id=publication_id)
        return {"feedback": _clean(docs)}, 200

    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


@app.delete("/feedback/<feedback_id>")
def route_delete_feedback(feedback_id):
    if db is None:
        return {"error": "Database not connected"}, 500

    try:
        success = delete_feedback(db, feedback_id)
        if not success:
            return {"error": "Feedback not found"}, 404
        return {"message": "Feedback deleted"}, 200

    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


# ---------- Analytics ----------
@app.get("/analytics/overview")
def route_analytics_overview():
    if db is None:
        return {"error": "Database not connected"}, 500

    try:
        total_faculty = db["faculty"].count_documents({})
        total_publications = db["publications"].count_documents({})
        total_feedback = db["feedback"].count_documents({})

        dept_pipeline = [
            {"$match": {"department": {"$exists": True, "$ne": ""}}},
            {"$group": {"_id": "$department", "count": {"$sum": 1}}},
            {"$sort": {"count": -1}},
        ]
        dept_results = list(db["publications"].aggregate(dept_pipeline))
        per_department = [{"department": r["_id"], "count": r["count"]} for r in dept_results]

        sentiment_pipeline = [
            {"$match": {"sentiment": {"$exists": True}}},
            {"$group": {"_id": "$sentiment", "count": {"$sum": 1}}},
        ]
        sentiment_results = list(db["feedback"].aggregate(sentiment_pipeline))
        sentiment_counts = {"positive": 0, "neutral": 0, "negative": 0}
        for r in sentiment_results:
            s = r["_id"]
            if s in sentiment_counts:
                sentiment_counts[s] = r["count"]

        score_pipeline = [
            {"$match": {"sentiment_score": {"$exists": True, "$type": "number"}}},
            {"$group": {"_id": None, "avg_score": {"$avg": "$sentiment_score"}}},
        ]
        score_results = list(db["feedback"].aggregate(score_pipeline))
        average_score = round(score_results[0]["avg_score"], 4) if score_results and score_results[0].get("avg_score") is not None else 0.0

        return {
            "ok": True,
            "totalFaculty": total_faculty,
            "totalPublications": total_publications,
            "totalFeedback": total_feedback,
            "perDepartment": per_department,
            "sentimentBreakdown": {
                "counts": sentiment_counts,
                "average_score": average_score,
            },
            "citationsTrend": [],
        }, 200

    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


# ---------- Rankings ----------
@app.get("/ranking")
def route_ranking():
    """
    Ranking returned as score out of 100.

    Score formula:
      score = 0.40*pubNorm + 0.40*citeNorm + 0.20*hIndexNorm
    """
    if db is None:
        return {"error": "Database not connected"}, 500

    faculty_docs = list(db["faculty"].find({}))
    if not faculty_docs:
        return {"ranking": []}, 200

    metrics_map = build_faculty_metrics_map(db)

    # Build feedback map
    feedback_map = {}
    try:
        fb_agg = db["feedback"].aggregate([
            {"$match": {"faculty_id": {"$exists": True, "$ne": ""}}},
            {"$group": {"_id": "$faculty_id", "count": {"$sum": 1}, "avgRating": {"$avg": "$rating"}}}
        ])
        for r in fb_agg:
            fid_key = str(r.get("_id") or "").strip()
            if not fid_key:
                continue
            count = int(r.get("count") or 0)
            avg_rating = float(r.get("avgRating") or 0.0)
            feedback_map[fid_key] = {
                "feedbackCount": count,
                "avgRating": round(avg_rating, 2),
                "feedbackNorm": round((avg_rating / 5.0) if avg_rating else 0.0, 4)
            }
    except Exception:
        feedback_map = {}

    include_zero = (request.args.get("includeZero") or "").strip().lower() in ("1", "true", "yes")

    rows = []
    for fac in faculty_docs:
        fid = str(fac.get("faculty_id") or "").strip()
        if not fid:
            continue

        # Exclusion rules for demo/seed faculty
        name = fac.get("name", "Unknown")
        user_type = (fac.get("userType") or "").strip().lower()
        if name.strip().lower() == "john doe" or user_type == "demo" or fid.lower().startswith("demo"):
            continue

        m = metrics_map.get(fid, {})
        pubs = int(m.get("publicationCount", 0))
        cites = int(m.get("totalCitations", 0))
        h_index = int(m.get("hIndex", 0))

        if pubs == 0 and not include_zero:
            continue

        fb = feedback_map.get(fid, {"feedbackCount": 0, "avgRating": 0.0, "feedbackNorm": 0.0})

        rows.append({
            "facultyId": fid,
            "faculty_id": fid,  # alias
            "name": name,
            "department": fac.get("department") or fac.get("dept") or "General",
            "publicationCount": pubs,
            "totalCitations": cites,
            "hIndex": h_index,
            "avgRating": fb["avgRating"],
            "feedbackCount": fb["feedbackCount"],
            "pubs": pubs,
            "cites": cites,
            "overallScore": 0.0,
            "score": 0.0,
        })

    max_pub = max((r["publicationCount"] for r in rows), default=0)
    max_cit = max((r["totalCitations"] for r in rows), default=0)
    max_h = max((r["hIndex"] for r in rows), default=0)

    for r in rows:
        pub_norm = (r["publicationCount"] / max_pub) if max_pub else 0.0
        cit_norm = (r["totalCitations"] / max_cit) if max_cit else 0.0
        h_norm = (r["hIndex"] / max_h) if max_h else 0.0
        feedback_norm = 0.0
        if "avgRating" in r and isinstance(r["avgRating"], (int, float)):
            feedback_norm = (float(r["avgRating"]) / 5.0) if r["avgRating"] else 0.0

        score = 0.30 * pub_norm + 0.30 * cit_norm + 0.20 * h_norm + 0.20 * feedback_norm
        r["score"] = round(score * 100, 2)
        r["overallScore"] = r["score"]

        r["scoreBreakdown"] = {
            "pubNorm": round(pub_norm, 4),
            "citeNorm": round(cit_norm, 4),
            "hNorm": round(h_norm, 4),
            "feedbackNorm": round(feedback_norm, 4),
            "weights": {"publications": 0.30, "citations": 0.30, "hIndex": 0.20, "feedback": 0.20},
        }

    rows.sort(key=lambda x: x["score"], reverse=True)
    for idx, r in enumerate(rows, start=1):
        r["rank"] = idx

    return {"ranking": rows}, 200


# ---------- Admin ----------
@app.get("/admin/fix-faculty-links")
def route_fix_faculty_links():
    """Admin route to auto-link publications to faculty based on author matching"""
    if db is None:
        return {"error": "Database not connected"}, 500

    try:
        from services.faculty_linker import fix_faculty_links
        summary = fix_faculty_links(db)
        return summary, 200
    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


@app.get("/admin/backfill-publications")
def route_backfill_publications():
    """Backfill publications to ensure citations and authors are present."""
    if db is None:
        return {"error": "Database not connected"}, 500
    try:
        pub_col = db["publications"]
        # set missing citations to 0
        res1 = pub_col.update_many({"$or": [{"citations": {"$exists": False}}, {"citations": None}]}, {"$set": {"citations": 0}})
        # set missing authors to ""
        res2 = pub_col.update_many({"$or": [{"authors": {"$exists": False}}, {"authors": None}]}, {"$set": {"authors": ""}})
        return {
            "ok": True,
            "updatedCitations": res1.modified_count if res1 else 0,
            "updatedAuthors": res2.modified_count if res2 else 0,
        }, 200
    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


@app.post("/admin/update-faculty-emails")
def admin_update_faculty_emails():
    """
    Batch update faculty with emails. 
    Send array of {faculty_id, email, userType}.
    """
    if db is None:
        return {"error": "Database not connected"}, 500
    
    try:
        data = request.get_json(silent=True)
        if not data or not isinstance(data, list):
            return {"error": "Expected array of faculty updates"}, 400
        
        faculty_col = db["faculty"]
        results = {"updated": 0, "not_found": 0, "errors": []}
        
        for item in data:
            fid = str(item.get("faculty_id") or "").strip()
            email = (item.get("email") or "").strip()
            user_type = (item.get("userType") or "faculty").strip()
            
            if not fid or not email:
                results["errors"].append(f"Missing faculty_id or email: {item}")
                continue
            
            result = faculty_col.update_one(
                {"_id": fid},
                {"$set": {
                    "email": email,
                    "userType": user_type,
                    "updated_at": datetime.utcnow()
                }}
            )
            
            if result.matched_count > 0:
                results["updated"] += 1
            else:
                results["not_found"] += 1
                results["errors"].append(f"Faculty not found: {fid}")
        
        return {"ok": True, "results": results}, 200
        
    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


@app.get("/debug/schema-check")
def route_schema_check():
    """Debug endpoint to check data consistency issues."""
    if db is None:
        return {"error": "Database not connected"}, 500
    
    try:
        pub_col = db["publications"]
        fac_col = db["faculty"]
        
        # Count publications with missing fields
        missing_citations = pub_col.count_documents({"$or": [{"citations": {"$exists": False}}, {"citations": None}]})
        missing_authors = pub_col.count_documents({"$or": [{"authors": {"$exists": False}}, {"authors": None}, {"authors": ""}]})
        missing_faculty_id = pub_col.count_documents({"$or": [{"faculty_id": {"$exists": False}}, {"faculty_id": None}, {"faculty_id": ""}]})
        
        # Count faculty with missing fields
        missing_email = fac_col.count_documents({"$or": [{"email": {"$exists": False}}, {"email": None}, {"email": ""}]})
        missing_userType = fac_col.count_documents({"$or": [{"userType": {"$exists": False}}, {"userType": None}]})
        
        # Sample a few publications to show actual structure
        sample_pubs = list(pub_col.find().limit(3))
        sample_faculty = list(fac_col.find().limit(3))
        
        return {
            "ok": True,
            "publicationIssues": {
                "total": pub_col.count_documents({}),
                "missingCitations": missing_citations,
                "missingAuthors": missing_authors,
                "missingFacultyId": missing_faculty_id,
            },
            "facultyIssues": {
                "total": fac_col.count_documents({}),
                "missingEmail": missing_email,
                "missingUserType": missing_userType,
            },
            "samples": {
                "publications": _clean(sample_pubs),
                "faculty": _clean(sample_faculty),
            }
        }, 200
    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


# ---------- Test Routes ----------
@app.get("/test-extractive")
def test_extractive_route():
    sample_text = "Artificial intelligence (AI) is intelligence demonstrated by machines..."
    try:
        return {"summary": extractive_summary(sample_text)}, 200
    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


@app.get("/test-abstractive")
def test_abstractive_route():
    sample_text = "Artificial intelligence (AI) is intelligence demonstrated by machines..."
    try:
        return {"summary": abstractive_summary(sample_text)}, 200
    except Exception as e:
        return {"warning": f"Abstractive failed: {e}", "summary": extractive_summary(sample_text)}, 200


@app.get("/test-hybrid")
def test_hybrid_route():
    sample_text = "Artificial intelligence (AI) is intelligence demonstrated by machines..."
    try:
        return {"summary": hybrid_summary(sample_text)}, 200
    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}, 500


# ---------- Run ----------
if __name__ == "__main__":
    port = int(os.getenv("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=True, use_reloader=False)
