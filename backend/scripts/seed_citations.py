"""
Demo seed script for citations.

This script populates the `citations` field for publications that don't have it.
It's safe to run multiple times - it will only fill missing `citations` fields,
never overwrite existing values.

Usage:
    python scripts/seed_citations.py
"""
import os
import sys
import random
from datetime import datetime, timedelta
from dotenv import load_dotenv
from pymongo import MongoClient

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
    pub_col = db["publications"]
    print("✅ Connected to MongoDB", file=sys.stderr)
except Exception as e:
    print(f"❌ MongoDB connection failed: {e}", file=sys.stderr)
    sys.exit(1)

# Get all publications
publications = list(pub_col.find({}))
print(f"📚 Found {len(publications)} publications", file=sys.stderr)

updated_count = 0
unchanged_count = 0
one_year_ago = datetime.utcnow() - timedelta(days=365)

for pub in publications:
    # Skip if citations field already exists
    if "citations" in pub and pub["citations"] is not None:
        unchanged_count += 1
        continue

    # Determine if publication is recent (for bias)
    pub_date = pub.get("publicationDate") or pub.get("created_at") or pub.get("createdAt")
    is_recent = False
    
    if pub_date:
        if isinstance(pub_date, datetime):
            is_recent = pub_date >= one_year_ago
        elif isinstance(pub_date, str):
            try:
                dt = datetime.fromisoformat(pub_date.replace("Z", "+00:00"))
                is_recent = dt >= one_year_ago
            except Exception:
                pass

    # Generate realistic citation count
    # Bias: newer papers tend to have fewer citations
    if is_recent:
        # Recent papers: mostly 0-20, occasionally higher
        if random.random() < 0.7:
            citations = random.randint(0, 5)  # Low impact (70% chance)
        elif random.random() < 0.9:
            citations = random.randint(6, 20)  # Medium (20% chance)
        else:
            citations = random.randint(21, 50)  # High (10% chance)
    else:
        # Older papers: more varied distribution
        rand = random.random()
        if rand < 0.3:
            citations = random.randint(0, 5)  # Low impact (30% chance)
        elif rand < 0.7:
            citations = random.randint(6, 20)  # Medium (40% chance)
        else:
            citations = random.randint(21, 80)  # High (30% chance)

    # Update the publication
    pub_col.update_one(
        {"_id": pub["_id"]},
        {"$set": {"citations": citations}}
    )
    updated_count += 1

print(f"\n✅ Updated {updated_count} publications, left {unchanged_count} unchanged.", file=sys.stderr)
print(f"📊 Citation seeding complete!", file=sys.stderr)


