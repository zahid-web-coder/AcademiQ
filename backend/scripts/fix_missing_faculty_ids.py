"""
Fix missing faculty_id links in publications.

This script auto-matches publications to faculty based on author name and email matching.
It's safe to run multiple times - it only updates publications with missing or invalid faculty_id.

Usage:
    python scripts/fix_missing_faculty_ids.py
"""
import os
import sys
from dotenv import load_dotenv
from pymongo import MongoClient

# Add parent directory to path to import services
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services.faculty_linker import fix_faculty_links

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
    print("✅ Connected to MongoDB", file=sys.stderr)
except Exception as e:
    print(f"❌ MongoDB connection failed: {e}", file=sys.stderr)
    sys.exit(1)

# Run the linking process
print("🔗 Starting faculty linking process...", file=sys.stderr)
summary = fix_faculty_links(db)

# Print summary
print("\n✅ Fix faculty links – summary:", file=sys.stderr)
print(f"Total publications: {summary['total']}", file=sys.stderr)
print(f"Already linked correctly: {summary['already_ok']}", file=sys.stderr)
print(f"Updated with new faculty_id: {summary['updated']}", file=sys.stderr)
print(f"No match found: {summary['no_match']}", file=sys.stderr)
print(f"Conflicts (multiple possible faculty): {summary['conflicts']}", file=sys.stderr)
print("\n📊 Faculty linking complete!", file=sys.stderr)


