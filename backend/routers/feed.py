from fastapi import APIRouter
from datetime import datetime, timezone
from db import get_db
from services.run_tracker import create_run

router = APIRouter(prefix="/feed", tags=["feed"])


@router.post("/clear")
def clear_feed():
    """Archive all status='new' jobs so the feed starts fresh."""
    db = get_db()
    result = db.table("jobs").update({"status": "archived"}).eq("status", "new").execute()
    count = len(result.data or [])
    run_id = create_run(db, "clear", {"archived": count})
    return {"archived": count, "run_id": run_id}


@router.get("/search-runs")
def get_search_runs(limit: int = 10):
    """Return the most recent search/rescore/clear run records."""
    db = get_db()
    result = (
        db.table("search_runs")
        .select("*")
        .order("created_at", desc=True)
        .limit(limit)
        .execute()
    )
    return {"runs": result.data or []}
