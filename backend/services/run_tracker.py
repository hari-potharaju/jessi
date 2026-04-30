"""
Shared helper — creates a row in search_runs and returns the run_id.
Used by sweep, rescore, and feed-clear so run tracking is consistent everywhere.
"""
from datetime import datetime, timezone
from typing import Any


def create_run(db, run_type: str, stats: dict[str, Any]) -> str:
    """Insert a search_run record. Returns the new run_id (uuid string)."""
    row = {
        "type":       run_type,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "stats":      stats,
    }
    result = db.table("search_runs").insert(row).execute()
    return result.data[0]["id"]
