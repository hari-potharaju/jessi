from fastapi import APIRouter, Query, HTTPException
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone
from db import get_db
from services.scorer import score_jobs_batch
from services.run_tracker import create_run

router = APIRouter(prefix="/jobs", tags=["jobs"])


class JobStatusUpdate(BaseModel):
    status: str                    # "approved" | "skipped"
    skip_reason: Optional[str] = None


@router.get("")
def list_jobs(
    status: Optional[str] = Query(None, description="Filter by status"),
    min_score: int = Query(0, description="Minimum AI score"),
    limit: int = Query(50, le=200),
    offset: int = Query(0),
):
    """Return jobs sorted by ai_score descending."""
    db = get_db()
    q = db.table("jobs").select("*").gte("ai_score", min_score).order("ai_score", desc=True)
    if status:
        q = q.eq("status", status)
    q = q.range(offset, offset + limit - 1)
    result = q.execute()
    return {"jobs": result.data or [], "count": len(result.data or [])}


@router.get("/feed")
def get_feed(
    min_score: int = Query(60, description="Minimum compatibility score"),
    limit: int = Query(30, le=200),
    offset: int = Query(0),
):
    """Feed endpoint — returns new jobs above the score threshold."""
    db = get_db()
    result = (
        db.table("jobs")
        .select("*")
        .eq("status", "new")
        .gte("ai_score", min_score)
        .order("ai_score", desc=True)
        .range(offset, offset + limit - 1)
        .execute()
    )
    return {"jobs": result.data or [], "count": len(result.data or [])}


@router.patch("/{job_id}")
def update_job_status(job_id: str, body: JobStatusUpdate):
    """Approve or skip a job."""
    if body.status not in ("approved", "skipped", "new", "applied"):
        raise HTTPException(status_code=400, detail="Invalid status")
    db = get_db()
    update_data = {"status": body.status}
    if body.skip_reason:
        update_data["skip_reason"] = body.skip_reason
    result = db.table("jobs").update(update_data).eq("id", job_id).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")
    return result.data[0]


@router.post("/rescore")
def rescore_jobs():
    """Re-score all status='new' jobs with current preferences."""
    db = get_db()

    prefs_rows = db.table("preferences").select("*").limit(1).execute()
    if not prefs_rows.data:
        raise HTTPException(status_code=404, detail="No preferences found")
    prefs = prefs_rows.data[0]

    jobs_rows = db.table("jobs").select("*").eq("status", "new").execute()
    jobs = jobs_rows.data or []
    if not jobs:
        return {"rescored": 0, "run_id": None}

    scored, score_stats = score_jobs_batch(jobs, prefs)
    now_str = datetime.now(timezone.utc).isoformat()

    run_id = create_run(db, "rescore", {"rescored": len(scored), "scoring": score_stats})

    for i in range(0, len(scored), 50):
        chunk = scored[i:i + 50]
        for job in chunk:
            db.table("jobs").update({
                "ai_score":          job["ai_score"],
                "ai_reason":         job["ai_reason"],
                "ai_tags":           job["ai_tags"],
                "last_scored_run_id": run_id,
                "last_scored_at":    now_str,
            }).eq("id", job["id"]).execute()

    return {"rescored": len(scored), "run_id": run_id}


@router.get("/{job_id}")
def get_job(job_id: str):
    db = get_db()
    result = db.table("jobs").select("*").eq("id", job_id).limit(1).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")
    return result.data[0]
