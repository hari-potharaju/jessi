"""
Jessi — AI career assistant via Groq (llama-3.3-70b-versatile).
"""
from __future__ import annotations
import re
from typing import Any

from groq import Groq
from config import GROQ_API_KEY

_client = Groq(api_key=GROQ_API_KEY)
_MODEL  = "llama-3.3-70b-versatile"


def _build_system_prompt(
    prefs: dict[str, Any],
    saved_count: int,
    skipped_count: int,
    top_saved_categories: list[str],
) -> str:
    resume       = (prefs.get("resume_text") or "").strip()
    goals        = (prefs.get("career_goals") or "").strip() or "Not set yet."
    categories   = prefs.get("job_categories") or []
    nl_want      = prefs.get("nl_want") or ""
    nl_dont      = prefs.get("nl_dont_want") or ""
    cities       = prefs.get("cities") or []
    career_level = prefs.get("career_level") or "Student/New Grad"
    work_env     = prefs.get("work_environment") or "any"

    prefs_lines = "\n".join(filter(None, [
        f"- Target roles: {', '.join(categories)}" if categories else "",
        f"- What they want: {nl_want}"             if nl_want    else "",
        f"- What they don't want: {nl_dont}"       if nl_dont    else "",
        f"- Locations: {', '.join(cities)}"        if cities     else "",
        f"- Career level: {career_level}",
        f"- Work environment: {work_env}",
    ]))

    top_cats       = ", ".join(top_saved_categories) if top_saved_categories else "none yet"
    resume_section = resume[:4000] if resume else "No resume provided yet — you can paste one in Settings."

    return f"""You are Jessi, a sharp and caring personal career assistant. You are not a generic chatbot — you know this person deeply and speak to them like a smart friend who happens to know a lot about careers.

## Who you're talking to

**Resume / Background:**
{resume_section}

**Job search preferences:**
{prefs_lines}

**Career goals:**
{goals}

**Recent activity:** saved {saved_count} jobs, skipped {skipped_count} jobs
**Top saved role types:** {top_cats}

## How to behave

- Be direct and warm. Skip filler phrases like "Certainly!" or "Great question!"
- If something on their resume is weak, say so kindly but clearly.
- If a company they mention is a bad fit, tell them why.
- Keep responses concise unless they ask for detail.
- When you learn about a new career goal, acknowledge it clearly and confirm it has been saved.
- Suggest preference updates (categories, keywords, cities) if the conversation reveals a gap.

Help them think clearly about their career — not just feel good."""


_SAVE_INTENT = re.compile(
    r"\b(save this|remember this|my goal is|set my goal|add.*goal|goal.*save|"
    r"keep this in mind|note this|write this down|save my goal)\b",
    re.IGNORECASE,
)


def _extract_goal(message: str, existing_goal: str) -> str | None:
    """
    If the message expresses save-goal intent, extract the clean goal text.
    Returns the new goal string, or None if no intent detected.
    """
    if not _SAVE_INTENT.search(message):
        return None

    prompt = (
        "The user said:\n"
        f'"{message}"\n\n'
        "Extract the career goal they want saved as a single clean sentence. "
        "Do not add commentary. Return ONLY the goal sentence, nothing else. "
        "If you cannot identify a clear goal, return the word NONE."
    )
    response = _client.chat.completions.create(
        model=_MODEL,
        messages=[{"role": "user", "content": prompt}],
        temperature=0,
        max_tokens=80,
    )
    extracted = (response.choices[0].message.content or "").strip()
    if not extracted or extracted.upper() == "NONE":
        return None

    # Append to existing goals rather than overwrite
    if existing_goal and existing_goal.strip():
        return existing_goal.strip() + "\n" + extracted
    return extracted


def chat(
    message: str,
    history: list[dict],
    prefs: dict[str, Any],
    saved_count: int,
    skipped_count: int,
    top_saved_categories: list[str],
) -> tuple[str, list[dict], str | None]:
    """
    Returns (reply, sources, new_goal).
    new_goal is a string if the user expressed save-goal intent, else None.
    """
    system = _build_system_prompt(prefs, saved_count, skipped_count, top_saved_categories)

    messages = [{"role": "system", "content": system}]
    for msg in history:
        role = "user" if msg["role"] == "user" else "assistant"
        messages.append({"role": role, "content": msg["content"]})
    messages.append({"role": "user", "content": message})

    response = _client.chat.completions.create(
        model=_MODEL,
        messages=messages,
        temperature=0.7,
        max_tokens=1024,
    )
    reply = response.choices[0].message.content

    new_goal = _extract_goal(message, prefs.get("career_goals") or "")

    return reply, [], new_goal
