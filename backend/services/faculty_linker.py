"""
Faculty linking service for auto-matching publications to faculty members.

This module provides functionality to automatically link publications to faculty
based on author name and email matching.
"""
from bson.objectid import ObjectId


def normalize_name(name):
    """Normalize a name for matching: lowercase and strip whitespace."""
    if not name:
        return ""
    return name.lower().strip()


def extract_email_prefix(email):
    """Extract the part before @ from an email address."""
    if not email:
        return ""
    if "@" in email:
        return email.split("@")[0].lower().strip()
    return email.lower().strip()


def parse_authors(authors):
    """
    Parse authors field which can be a string or list.
    Returns a list of normalized author strings.
    """
    if not authors:
        return []
    
    if isinstance(authors, list):
        author_list = authors
    elif isinstance(authors, str):
        # Split by comma and clean up
        author_list = [a.strip() for a in authors.split(",") if a.strip()]
    else:
        return []
    
    # Normalize each author name
    return [normalize_name(a) for a in author_list if a]


def match_faculty_to_publication(publication, faculty_list):
    """
    Try to match a publication to faculty based on authors.
    
    Returns:
        - None if no match
        - ObjectId if exactly one match
        - list of ObjectIds if multiple matches (conflict)
    """
    authors = parse_authors(publication.get("authors"))
    if not authors:
        return None
    
    matching_faculty = []
    
    for faculty in faculty_list:
        faculty_id = faculty.get("_id")
        if not faculty_id:
            continue
        
        # Use pre-computed normalized name and email prefix
        faculty_name = faculty.get("_normalized_name", "")
        email_prefix = faculty.get("_email_prefix", "")
        
        if not faculty_name and not email_prefix:
            continue
        
        # Check if any author matches
        for author in authors:
            # Match if author contains faculty name or email prefix
            if (faculty_name and faculty_name in author) or (email_prefix and email_prefix in author):
                matching_faculty.append(faculty_id)
                break  # Only count each faculty once
    
    if len(matching_faculty) == 0:
        return None
    elif len(matching_faculty) == 1:
        return matching_faculty[0]
    else:
        # Multiple matches = conflict
        return matching_faculty


def fix_faculty_links(db):
    """
    Auto-link publications to faculty based on author matching.
    
    Args:
        db: MongoDB database handle
        
    Returns:
        dict with summary statistics:
        {
            "total": int,
            "already_ok": int,
            "updated": int,
            "no_match": int,
            "conflicts": int
        }
    """
    faculty_col = db["faculty"]
    pub_col = db["publications"]
    
    # Load all faculty
    faculty_list = list(faculty_col.find({}))
    if not faculty_list:
        return {
            "total": 0,
            "already_ok": 0,
            "updated": 0,
            "no_match": 0,
            "conflicts": 0
        }
    
    # Pre-compute normalized names and email prefixes for faculty
    for faculty in faculty_list:
        faculty["_normalized_name"] = normalize_name(faculty.get("name", ""))
        faculty["_email_prefix"] = extract_email_prefix(faculty.get("email", ""))
    
    # Create a set of valid faculty IDs for quick lookup
    # Faculty can have _id as ObjectId or faculty_id as string
    # We'll accept both as valid identifiers
    valid_faculty_ids = set()
    
    for f in faculty_list:
        faculty_obj_id = f.get("_id")
        faculty_id_str = f.get("faculty_id")
        
        # Add both _id (as string) and faculty_id (if present) to valid set
        if faculty_obj_id:
            valid_faculty_ids.add(str(faculty_obj_id))
        if faculty_id_str:
            valid_faculty_ids.add(str(faculty_id_str))
    
    # Get all publications
    publications = list(pub_col.find({}))
    total = len(publications)
    
    already_ok = 0
    updated = 0
    no_match = 0
    conflicts = 0
    
    for pub in publications:
        pub_id = pub.get("_id")
        current_faculty_id = pub.get("faculty_id")
        
        # Step 1: Check if faculty_id is already valid
        if current_faculty_id:
            # Convert to string for comparison
            current_id_str = str(current_faculty_id)
            if current_id_str in valid_faculty_ids:
                already_ok += 1
                continue
        
        # Step 2: Try to auto-match
        match_result = match_faculty_to_publication(pub, faculty_list)
        
        if match_result is None:
            # No match found
            no_match += 1
        elif isinstance(match_result, list):
            # Multiple matches = conflict
            conflicts += 1
        else:
            # Exactly one match - update the publication
            try:
                # Convert match_result to string (faculty_id is stored as string)
                if isinstance(match_result, ObjectId):
                    new_faculty_id = str(match_result)
                else:
                    new_faculty_id = str(match_result)
                
                pub_col.update_one(
                    {"_id": pub_id},
                    {"$set": {"faculty_id": new_faculty_id}}
                )
                updated += 1
            except Exception:
                # Invalid or update failed
                no_match += 1
    
    return {
        "total": total,
        "already_ok": already_ok,
        "updated": updated,
        "no_match": no_match,
        "conflicts": conflicts
    }

