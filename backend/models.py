# backend/models.py
from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from bson.objectid import ObjectId
from pymongo import ASCENDING


# ---------- Collections ----------
def get_faculty_model(db):
    return db["faculty"]


def get_publications_model(db):
    return db["publications"]


def get_feedback_model(db):
    return db["feedback"]


# ---------- Indexes ----------
def ensure_indexes(db):
    fac = get_faculty_model(db)
    pub = get_publications_model(db)
    feedback = get_feedback_model(db)

    # Unique faculty_id index
    fac.create_index([("faculty_id", ASCENDING)], name="faculty_id_unique", unique=True)

    # Publication indexes
    pub.create_index([("faculty_id", ASCENDING), ("created_at", ASCENDING)], name="pub_by_faculty")
    pub.create_index([("title", ASCENDING)], name="pub_title")

    # Feedback indexes
    feedback.create_index([("faculty_id", ASCENDING), ("createdAt", ASCENDING)], name="feedback_by_faculty")
    feedback.create_index([("publication_id", ASCENDING), ("createdAt", ASCENDING)], name="feedback_by_publication")


# ---------- Faculty ----------
def create_faculty(db, faculty_id: str, name: str, department: str, email: Optional[str] = None, userType: Optional[str] = None):
    if not faculty_id or str(faculty_id).strip() == "":
        raise ValueError("faculty_id cannot be empty")

    fid = str(faculty_id).strip()
    fac = get_faculty_model(db)
    now = datetime.utcnow()

    update_set = {
        "name": name,
        "department": department,
        "updated_at": now,
    }
    # Optional fields
    if email is not None:
        update_set["email"] = (email or "").strip()
    if userType is not None:
        update_set["userType"] = (userType or "").strip()

    fac.update_one(
        {"_id": fid},
        {
            "$setOnInsert": {
                "_id": fid,
                "faculty_id": fid,
                "created_at": now,
            },
            "$set": update_set,
        },
        upsert=True,
    )

    return fac.find_one({"_id": fid})


def get_faculty(db, faculty_id: str):
    if not faculty_id:
        return None
    return get_faculty_model(db).find_one({"_id": str(faculty_id).strip()})


def list_faculty(db, limit: int = 200):
    return list(get_faculty_model(db).find().limit(limit))


# ---------- Publications ----------
def _safe_int(x, default=0) -> int:
    try:
        if x is None:
            return default
        return int(float(str(x).strip()))
    except Exception:
        return default


def create_publication(
    db,
    faculty_id: str,
    title: str,
    abstract: str,
    summary: Optional[str] = None,
    authors: Optional[str] = None,
    doi: Optional[str] = None,
    journal: Optional[str] = None,
    publicationDate: Optional[str] = None,
    keywords: Optional[str] = None,
    citations: Optional[int] = None,
    department: Optional[str] = None,
    volume: Optional[str] = None,
    issue: Optional[str] = None,
    pages: Optional[str] = None,
):
    if not faculty_id or str(faculty_id).strip() == "":
        raise ValueError("faculty_id required")

    fid = str(faculty_id).strip()
    now = datetime.utcnow()

    doc = {
        "faculty_id": fid,
        "title": title,
        "abstract": abstract,
        "summary": summary or "",
        "authors": (authors or "").strip(),
        "doi": (doi or "").strip(),
        "journal": (journal or "").strip(),
        "publicationDate": (publicationDate or "").strip(),
        "keywords": (keywords or "").strip(),
        "citations": _safe_int(citations, 0) if citations is not None else 0,
        "department": (department or "").strip(),
        "volume": (volume or "").strip(),
        "issue": (issue or "").strip(),
        "pages": (pages or "").strip(),
        "created_at": now,
        "updated_at": now,
    }

    res = get_publications_model(db).insert_one(doc)
    doc["_id"] = res.inserted_id
    return doc


def create_publications_batch(db, faculty_id: str, items: List[Dict[str, Any]]):
    now = datetime.utcnow()
    fid = str(faculty_id).strip()
    docs = []

    for it in items:
        docs.append(
            {
                "faculty_id": fid,
                "title": (it.get("title") or "Untitled").strip(),
                "abstract": (it.get("abstract") or "").strip(),
                "summary": "",
                "authors": (it.get("authors") or "").strip(),
                "doi": (it.get("doi") or "").strip(),
                "journal": (it.get("journal") or "").strip(),
                "publicationDate": (it.get("publicationDate") or "").strip(),
                "keywords": (it.get("keywords") or "").strip(),
                "citations": _safe_int(it.get("citations"), 0),
                "department": (it.get("department") or "").strip(),
                "volume": (it.get("volume") or "").strip(),
                "issue": (it.get("issue") or "").strip(),
                "pages": (it.get("pages") or "").strip(),
                "created_at": now,
                "updated_at": now,
            }
        )

    if not docs:
        return []

    res = get_publications_model(db).insert_many(docs)
    for i, oid in enumerate(res.inserted_ids):
        docs[i]["_id"] = oid
    return docs


def _normalize_publication(doc: Dict[str, Any]) -> Dict[str, Any]:
    if not doc:
        return doc
    out = dict(doc)
    # ensure data types and defaults for API
    out["faculty_id"] = str(out.get("faculty_id") or "").strip()
    out["citations"] = _safe_int(out.get("citations"), 0)
    out["authors"] = (out.get("authors") or "").strip()
    # normalize optional strings
    for key in [
        "title","abstract","journal","publicationDate","doi",
        "keywords","department","volume","issue","pages",
        "summary","extractive_summary","abstractive_summary","hybrid_summary"
    ]:
        if key in out:
            out[key] = (out.get(key) or "").strip() if isinstance(out.get(key), str) else (out.get(key) or "")
        else:
            out[key] = ""
    # helpful derived array for keywords if client wants it
    kw = out.get("keywords") or ""
    if isinstance(kw, str) and kw:
        out["keywordsArray"] = [s.strip() for s in kw.split(",") if s.strip()]
    elif isinstance(kw, list):
        out["keywordsArray"] = [str(s).strip() for s in kw if str(s).strip()]
    else:
        out["keywordsArray"] = []
    return out


def get_publication(db, pub_id: str):
    try:
        oid = ObjectId(pub_id)
    except Exception:
        return None
    doc = get_publications_model(db).find_one({"_id": oid})
    return _normalize_publication(doc) if doc else None


def list_publications(db, faculty_id: Optional[str] = None, limit: int = 200):
    q: Dict[str, Any] = {}
    if faculty_id:
        q["faculty_id"] = str(faculty_id).strip()
    docs = list(
        get_publications_model(db)
        .find(q)
        .sort("created_at", ASCENDING)
        .limit(limit)
    )
    return [_normalize_publication(d) for d in docs]


def save_summary(db, publication_id: str, summary_text: str, mode: str = "extractive"):
    try:
        oid = ObjectId(publication_id)
    except Exception:
        return False

    field = (
        "summary"
        if mode not in ("extractive", "abstractive", "hybrid")
        else ("summary" if mode == "extractive" else f"{mode}_summary")
    )

    get_publications_model(db).update_one(
        {"_id": oid},
        {"$set": {field: summary_text, "updated_at": datetime.utcnow()}},
    )
    return True


# ---------- Feedback ----------
def create_feedback(db, data: dict):
    """Create a feedback document with sentiment analysis fields"""
    feedback_model = get_feedback_model(db)

    rating = data.get("rating", 0)
    try:
        rating = int(rating)
    except (ValueError, TypeError):
        rating = 0

    sentiment = data.get("sentiment")
    if not sentiment:
        if rating >= 4:
            sentiment = "positive"
        elif rating <= 2:
            sentiment = "negative"
        else:
            sentiment = "neutral"

    doc = {
        "userName": data.get("userName", ""),
        "faculty_id": data.get("faculty_id"),
        "publication_id": data.get("publication_id"),
        "message": data.get("message", ""),
        "rating": rating,
        "sentiment": sentiment,
        "sentiment_score": data.get("sentiment_score"),
        "sentiment_label_nlp": data.get("sentiment_label_nlp"),
        "sentiment_label_rating": data.get("sentiment_label_rating"),
        "createdAt": datetime.utcnow(),
    }
    result = feedback_model.insert_one(doc)
    doc["_id"] = result.inserted_id
    return doc


def list_feedback(db, faculty_id: Optional[str] = None, publication_id: Optional[str] = None, limit: int = 200):
    feedback_model = get_feedback_model(db)
    query: Dict[str, Any] = {}
    if faculty_id:
        query["faculty_id"] = str(faculty_id).strip()
    if publication_id:
        query["publication_id"] = str(publication_id).strip()
    return list(
        feedback_model
        .find(query)
        .sort("createdAt", -1)
        .limit(limit)
    )


def delete_feedback(db, feedback_id: str) -> bool:
    try:
        oid = ObjectId(feedback_id)
    except Exception:
        return False
    result = get_feedback_model(db).delete_one({"_id": oid})
    return result.deleted_count > 0


# ---------- Metrics (Citations + H-Index) ----------
def _compute_h_index(citations_list: List[int]) -> int:
    # Standard h-index: max h such that h papers have >= h citations
    cites = sorted((int(x) for x in citations_list), reverse=True)
    h = 0
    for i, c in enumerate(cites, start=1):
        if c >= i:
            h = i
        else:
            break
    return h


def build_faculty_metrics_map(db) -> Dict[str, Dict[str, Any]]:
    """
    Builds:
      publicationCount
      totalCitations
      hIndex
      avgCitationsPerPaper
    keyed by faculty_id
    """
    pub = get_publications_model(db)

    metrics: Dict[str, Dict[str, Any]] = {}

    cursor = pub.find(
        {"faculty_id": {"$exists": True, "$ne": ""}},
        {"faculty_id": 1, "citations": 1}
    )

    for p in cursor:
        fid = str(p.get("faculty_id") or "").strip()
        if not fid:
            continue

        c = p.get("citations")
        c_int = _safe_int(c, 0)

        if fid not in metrics:
            metrics[fid] = {
                "publicationCount": 0,
                "totalCitations": 0,
                "_citationsList": [],
            }

        metrics[fid]["publicationCount"] += 1
        metrics[fid]["totalCitations"] += c_int
        metrics[fid]["_citationsList"].append(c_int)

    # finalize hIndex + averages
    for fid, m in metrics.items():
        cites_list = m.get("_citationsList", [])
        pub_count = int(m.get("publicationCount", 0))
        total_cit = int(m.get("totalCitations", 0))

        h = _compute_h_index(cites_list)
        avg = (total_cit / pub_count) if pub_count else 0.0

        m["hIndex"] = int(h)
        m["avgCitationsPerPaper"] = float(round(avg, 2))
        m.pop("_citationsList", None)

    return metrics


def attach_metrics_to_faculty_list(faculty_docs: List[Dict[str, Any]], metrics_map: Dict[str, Dict[str, Any]]):
    out = []
    for f in faculty_docs:
        fid = str(f.get("faculty_id") or f.get("_id") or "").strip()
        m = metrics_map.get(fid, {})
        f2 = dict(f)
        f2["publicationCount"] = int(m.get("publicationCount", 0))
        f2["totalCitations"] = int(m.get("totalCitations", 0))
        f2["hIndex"] = int(m.get("hIndex", 0))
        f2["avgCitationsPerPaper"] = float(m.get("avgCitationsPerPaper", 0.0))
        out.append(f2)
    return out
