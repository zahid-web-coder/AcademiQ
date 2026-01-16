"""
Merge duplicate Zahid faculty documents into one canonical faculty.

This script finds all faculty documents with "zahid" in the name (case-insensitive),
selects one as canonical, relinks all publications and feedback to it, and deletes duplicates.

Usage:
    python scripts/merge_zahid_faculty.py
"""
import os
import sys
from datetime import datetime
from dotenv import load_dotenv
from pymongo import MongoClient
from bson.objectid import ObjectId

# Load environment variables
load_dotenv()

# Connect to MongoDB (same config as app.py)
MONGO_URI = os.getenv("MONGO_URI")
if not MONGO_URI:
    print("❌ MONGO_URI not found in environment variables", file=sys.stderr)
    sys.exit(1)

try:
    client = MongoClient(MONGO_URI)
    db = client["publication_summary"]
    faculty_col = db["faculty"]
    publications_col = db["publications"]
    print("✅ Connected to MongoDB", file=sys.stderr)
except Exception as e:
    print(f"❌ MongoDB connection failed: {e}", file=sys.stderr)
    sys.exit(1)


def main():
    # Find all faculty docs with "zahid" in name (case-insensitive)
    zahid_faculty = list(faculty_col.find({
        "name": {"$regex": "zahid", "$options": "i"}
    }))
    
    if len(zahid_faculty) == 0:
        print("ℹ️  No faculty documents found with 'zahid' in name.", file=sys.stderr)
        return
    
    if len(zahid_faculty) == 1:
        print("ℹ️  Only one Zahid faculty document found. Nothing to merge.", file=sys.stderr)
        return
    
    print(f"📋 Found {len(zahid_faculty)} Zahid faculty documents", file=sys.stderr)
    
    # Pick canonical doc: prefer earliest created_at, otherwise first in list
    canonical = None
    earliest_date = None
    
    for fac in zahid_faculty:
        created_at = fac.get("created_at") or fac.get("createdAt")
        if created_at:
            if isinstance(created_at, str):
                try:
                    created_at = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
                except Exception:
                    created_at = None
        
        if created_at:
            if earliest_date is None or created_at < earliest_date:
                earliest_date = created_at
                canonical = fac
        elif canonical is None:
            # Fallback to first one if no dates found
            canonical = fac
    
    if canonical is None:
        canonical = zahid_faculty[0]
    
    canonical_id = canonical.get("_id")
    canonical_faculty_id = canonical.get("faculty_id") or str(canonical_id)
    
    print(f"✅ Selected canonical faculty: {canonical.get('name', 'Unknown')} (ID: {canonical_faculty_id})", file=sys.stderr)
    
    # Gather all duplicate IDs and their faculty_id values
    duplicate_ids = []
    duplicate_faculty_id_strings = set()  # Use set to avoid duplicates
    
    for f in zahid_faculty:
        if f["_id"] != canonical_id:
            duplicate_ids.append(f["_id"])
            # Collect all possible faculty_id values that might be used in publications/feedback
            # 1. The _id as string (publications might use this)
            duplicate_faculty_id_strings.add(str(f["_id"]))
            # 2. The faculty_id field if it exists
            dup_faculty_id = f.get("faculty_id")
            if dup_faculty_id:
                duplicate_faculty_id_strings.add(str(dup_faculty_id))
    
    if not duplicate_ids:
        print("ℹ️  No duplicates to merge.", file=sys.stderr)
        return
    
    duplicate_faculty_id_list = list(duplicate_faculty_id_strings)
    print(f"🔄 Merging {len(duplicate_ids)} duplicate faculty documents...", file=sys.stderr)
    
    # Update publications: match by faculty_id (publications store faculty_id as string)
    # Match any publication that has faculty_id matching any duplicate faculty identifier
    pub_result = publications_col.update_many(
        {"faculty_id": {"$in": duplicate_faculty_id_list}},
        {"$set": {"faculty_id": str(canonical_faculty_id)}}
    )
    
    # Update feedback (only if collection exists)
    fb_result = None
    if "feedback" in db.list_collection_names():
        feedback_col = db["feedback"]
        # Feedback might use faculty_id or facultyId field
        fb_query = {
            "$or": [
                {"faculty_id": {"$in": duplicate_faculty_id_list}},
                {"facultyId": {"$in": duplicate_faculty_id_list}}
            ]
        }
        fb_result = feedback_col.update_many(
            fb_query,
            {"$set": {"faculty_id": str(canonical_faculty_id), "facultyId": str(canonical_faculty_id)}}
        )
    else:
        print("ℹ️  Feedback collection not found, skipping feedback updates.", file=sys.stderr)
    
    # Delete duplicate faculty docs
    del_result = faculty_col.delete_many({"_id": {"$in": duplicate_ids}})
    
    # Print summary
    print("\n✅ Merged Zahid faculty:", file=sys.stderr)
    print(f"Canonical faculty_id: {canonical_faculty_id}", file=sys.stderr)
    print(f"Duplicate faculty docs deleted: {del_result.deleted_count}", file=sys.stderr)
    print(f"Publications relinked: {pub_result.modified_count}", file=sys.stderr)
    if fb_result:
        print(f"Feedback relinked: {fb_result.modified_count}", file=sys.stderr)
    else:
        print(f"Feedback relinked: 0 (collection not found)", file=sys.stderr)
    print("📊 Merge complete!", file=sys.stderr)


if __name__ == "__main__":
    main()

