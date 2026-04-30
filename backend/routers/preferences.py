from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional, List
from db import get_db

router = APIRouter(prefix="/preferences", tags=["preferences"])


class PreferencesUpdate(BaseModel):
    # Search & feed
    job_categories: Optional[List[str]] = None
    target_companies: Optional[List[str]] = None
    negative_list: Optional[List[str]] = None
    cities: Optional[List[str]] = None
    score_threshold: Optional[int] = None
    custom_keywords: Optional[List[str]] = None
    experience_levels: Optional[List[str]] = None
    job_types: Optional[List[str]] = None
    remote_preference: Optional[str] = None
    # Natural language
    nl_want: Optional[str] = None
    nl_dont_want: Optional[str] = None
    resume_text: Optional[str] = None
    # Qualifier agent
    education_level: Optional[str] = None
    max_experience_years: Optional[int] = None
    disqualify_titles: Optional[List[str]] = None
    disqualify_requirements: Optional[List[str]] = None
    # Scorer agent
    work_environment: Optional[str] = None
    career_stage: Optional[str] = None
    career_level: Optional[str] = None
    # Application assistant
    user_name: Optional[str] = None
    contact_info: Optional[str] = None
    resume_tailoring_instructions: Optional[str] = None
    cover_letter_instructions: Optional[str] = None
    short_answer_instructions: Optional[str] = None
    # Career
    career_goals: Optional[str] = None


@router.get("")
def get_preferences():
    db = get_db()
    result = db.table("preferences").select("*").limit(1).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="Preferences not found")
    return result.data[0]


@router.put("")
def update_preferences(body: PreferencesUpdate):
    db = get_db()
    # Get existing row id
    existing = db.table("preferences").select("id").limit(1).execute()
    if not existing.data:
        raise HTTPException(status_code=404, detail="Preferences not found — run /sweep/trigger first to seed.")

    pref_id = existing.data[0]["id"]
    # Exclude fields that were not sent (None = not provided by caller).
    # Explicitly-provided falsy values (0, [], "") are valid and must be saved.
    update_data = {k: v for k, v in body.model_dump().items() if v is not None}
    if not update_data:
        raise HTTPException(status_code=400, detail="No fields to update")

    result = db.table("preferences").update(update_data).eq("id", pref_id).execute()
    return result.data[0]
