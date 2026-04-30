"""
Applications router — manages job application checklists, content generation,
approval workflow, and tracker status updates.
"""
from __future__ import annotations
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from db import get_db
from services.application_generator import analyze_job, generate_content

router = APIRouter(prefix="/applications", tags=["applications"])


class GenerateRequest(BaseModel):
    item_id: str
    use_haiku: bool = False


class TrackerUpdate(BaseModel):
    tracker_status: Optional[str] = None
    tracker_notes: Optional[str] = None


# ── GET /applications/list ───────────────────────────────────────────────────

@router.get("/list")
def list_application_jobs():
    """Return all approved jobs with their application items."""
    db = get_db()
    jobs_result = db.table("jobs").select("*").eq("status", "approved").execute()
    jobs = jobs_result.data or []

    for job in jobs:
        items_result = (
            db.table("application_items")
            .select("*")
            .eq("job_id", job["id"])
            .execute()
        )
        job["application_items"] = items_result.data or []
        job["application_started"] = job.get("application_started_at") is not None

    return {"jobs": jobs}


# ── POST /applications/{job_id}/start ────────────────────────────────────────

@router.post("/{job_id}/start")
def start_application(job_id: str):
    """Analyze job, create checklist items, mark application as started."""
    db = get_db()

    # Fetch job
    job_result = db.table("jobs").select("*").eq("id", job_id).limit(1).execute()
    if not job_result.data:
        raise HTTPException(status_code=404, detail="Job not found")
    job = job_result.data[0]

    # Analyze job to get checklist
    checklist = analyze_job(job)

    # Delete any existing items for this job (restart)
    db.table("application_items").delete().eq("job_id", job_id).execute()

    # Insert new items
    now_str = datetime.now(timezone.utc).isoformat()
    rows = []
    for item in checklist:
        row = {
            "job_id": job_id,
            "item_type": item.get("type", "other"),
            "label": item.get("label", ""),
            "required": item.get("required", True),
            "question_text": item.get("question_text", None),
            "word_limit": item.get("word_limit", None),
            "content": None,
            "approved": False,
            "created_at": now_str,
        }
        rows.append(row)

    inserted = []
    for row in rows:
        result = db.table("application_items").insert(row).execute()
        if result.data:
            inserted.extend(result.data)

    # Mark job as started + set tracker status to in_progress
    db.table("jobs").update({
        "application_started_at": now_str,
        "tracker_status": "in_progress",
    }).eq("id", job_id).execute()

    return {"items": inserted}


# ── GET /applications/{job_id}/items ─────────────────────────────────────────

@router.get("/{job_id}/items")
def get_application_items(job_id: str):
    """Return all application items for a job."""
    db = get_db()
    result = (
        db.table("application_items")
        .select("*")
        .eq("job_id", job_id)
        .execute()
    )
    return {"items": result.data or []}


# ── POST /applications/{job_id}/generate ─────────────────────────────────────

@router.post("/{job_id}/generate")
def generate_item_content(job_id: str, body: GenerateRequest):
    """Generate content for one application item."""
    db = get_db()

    # Fetch job
    job_result = db.table("jobs").select("*").eq("id", job_id).limit(1).execute()
    if not job_result.data:
        raise HTTPException(status_code=404, detail="Job not found")
    job = job_result.data[0]

    # Fetch item
    item_result = (
        db.table("application_items")
        .select("*")
        .eq("id", body.item_id)
        .limit(1)
        .execute()
    )
    if not item_result.data:
        raise HTTPException(status_code=404, detail="Application item not found")
    item = item_result.data[0]

    # Fetch preferences
    prefs_result = db.table("preferences").select("*").limit(1).execute()
    prefs = prefs_result.data[0] if prefs_result.data else {}

    # Generate content
    content = generate_content(
        item_type=item["item_type"],
        job=job,
        prefs=prefs,
        question_text=item.get("question_text") or "",
        word_limit=item.get("word_limit") or 0,
        use_haiku=body.use_haiku,
    )

    # Update item content in DB
    db.table("application_items").update({
        "content": content,
    }).eq("id", body.item_id).execute()

    return {"content": content}


# ── PATCH /applications/{job_id}/items/{item_id}/approve ─────────────────────

@router.patch("/{job_id}/items/{item_id}/approve")
def approve_item(job_id: str, item_id: str):
    """Mark an application item as approved."""
    db = get_db()
    result = (
        db.table("application_items")
        .update({"approved": True})
        .eq("id", item_id)
        .execute()
    )
    if not result.data:
        raise HTTPException(status_code=404, detail="Item not found")
    return result.data[0]


# ── PATCH /applications/{job_id}/tracker ─────────────────────────────────────

@router.patch("/{job_id}/tracker")
def update_tracker(job_id: str, body: TrackerUpdate):
    """Update tracker_status and/or tracker_notes for a job."""
    db = get_db()
    update_data = {}
    if body.tracker_status is not None:
        update_data["tracker_status"] = body.tracker_status
    if body.tracker_notes is not None:
        update_data["tracker_notes"] = body.tracker_notes

    if not update_data:
        raise HTTPException(status_code=400, detail="No fields to update")

    result = db.table("jobs").update(update_data).eq("id", job_id).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")
    return result.data[0]
