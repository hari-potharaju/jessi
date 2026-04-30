"""
Chat router — Jessi career assistant endpoints.

POST   /chat/message      send a message, get Jessi's reply
GET    /chat/history      fetch recent conversation
DELETE /chat/history      clear conversation
PATCH  /chat/goals        update career_goals in preferences
GET    /chat/health       diagnose Groq API connectivity
"""
import traceback
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from collections import Counter

from config import GROQ_API_KEY
from db import get_db
from services.jessi import chat as jessi_chat

router = APIRouter(prefix="/chat", tags=["chat"])


class MessageRequest(BaseModel):
    message: str


class GoalsRequest(BaseModel):
    goals: str


def _load_context(db):
    """Load everything Jessi needs to know about the user."""
    prefs_row = db.table("preferences").select("*").limit(1).execute()
    prefs = prefs_row.data[0] if prefs_row.data else {}

    # Saved / skipped counts
    saved_r   = db.table("jobs").select("id", count="exact").eq("status", "approved").execute()
    skipped_r = db.table("jobs").select("id", count="exact").eq("status", "skipped").execute()
    saved_count   = saved_r.count or 0
    skipped_count = skipped_r.count or 0

    # Top saved categories — infer from ai_tags of saved jobs
    saved_jobs  = db.table("jobs").select("ai_tags").eq("status", "saved").limit(50).execute()
    tag_counter: Counter = Counter()
    for row in (saved_jobs.data or []):
        for tag in (row.get("ai_tags") or []):
            tag_counter[tag] += 1
    top_cats = [tag for tag, _ in tag_counter.most_common(5)]

    return prefs, saved_count, skipped_count, top_cats


def _load_history(db, limit: int = 40) -> list[dict]:
    rows = (
        db.table("chat_history")
        .select("role,content,created_at")
        .order("created_at", desc=False)
        .limit(limit)
        .execute()
    )
    return rows.data or []


@router.post("/message")
def send_message(body: MessageRequest):
    if not body.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    db = get_db()
    prefs, saved_count, skipped_count, top_cats = _load_context(db)
    history = _load_history(db, limit=30)

    try:
        reply, sources, new_goal = jessi_chat(
            message=body.message,
            history=history,
            prefs=prefs,
            saved_count=saved_count,
            skipped_count=skipped_count,
            top_saved_categories=top_cats,
        )
    except Exception as exc:
        print("\n[chat] ── ERROR IN JESSI CHAT ─────────────────────────────")
        print(traceback.format_exc())
        print("[chat] ──────────────────────────────────────────────────────\n")
        raise HTTPException(status_code=500, detail=f"Jessi error: {type(exc).__name__}: {exc}")

    # Persist both messages
    from datetime import datetime, timezone
    now = datetime.now(timezone.utc).isoformat()
    db.table("chat_history").insert([
        {"role": "user",      "content": body.message, "created_at": now},
        {"role": "assistant", "content": reply,         "created_at": now},
    ]).execute()

    # Auto-save goal if Jessi extracted one
    if new_goal:
        db.table("preferences").update({"career_goals": new_goal}).neq(
            "id", "00000000-0000-0000-0000-000000000000"
        ).execute()
        print(f"[chat] auto-saved career goal: {new_goal[:80]}")

    return {"reply": reply, "sources": sources, "goal_saved": new_goal}


@router.get("/history")
def get_history(limit: int = 60):
    db = get_db()
    rows = (
        db.table("chat_history")
        .select("id,role,content,created_at")
        .order("created_at", desc=False)
        .limit(limit)
        .execute()
    )
    return {"messages": rows.data or []}


@router.delete("/history")
def clear_history():
    db = get_db()
    result = db.table("chat_history").delete().neq("id", "00000000-0000-0000-0000-000000000000").execute()
    return {"cleared": len(result.data or [])}


@router.patch("/goals")
def update_goals(body: GoalsRequest):
    db = get_db()
    db.table("preferences").update({"career_goals": body.goals}).neq("id", "00000000-0000-0000-0000-000000000000").execute()
    return {"ok": True}


@router.get("/health")
def health_check():
    import os
    from groq import Groq
    key = os.getenv("GROQ_API_KEY", "")
    if not key:
        return {"groq_key_loaded": False, "groq_test_ok": False}
    try:
        client = Groq(api_key=key)
        response = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[{"role": "user", "content": "say hi"}],
            max_tokens=10
        )
        return {
            "groq_key_loaded": True,
            "groq_key_preview": key[:10] + "...",
            "groq_test_ok": True,
            "groq_test_response": response.choices[0].message.content
        }
    except Exception as e:
        return {
            "groq_key_loaded": True,
            "groq_key_preview": key[:10] + "...",
            "groq_test_ok": False,
            "groq_test_error": str(e)
        }
