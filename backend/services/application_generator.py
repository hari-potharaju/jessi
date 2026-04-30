"""
Application generation service.
- analyze_job: uses Groq (llama-3.3-70b-versatile) to produce a checklist of application materials.
- generate_content: uses Groq (default) or Claude Haiku to write each item.
"""
from __future__ import annotations
import json
from datetime import datetime
from typing import Any

from groq import Groq
from config import GROQ_API_KEY, ANTHROPIC_API_KEY
from services import budget

_client = Groq(api_key=GROQ_API_KEY)
_MODEL  = "llama-3.3-70b-versatile"

_anthropic_client = None


def _get_anthropic():
    global _anthropic_client
    if _anthropic_client is None:
        import anthropic
        _anthropic_client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)
    return _anthropic_client


def _groq_generate(prompt: str, max_tokens: int = 2048) -> str:
    response = _client.chat.completions.create(
        model=_MODEL,
        messages=[{"role": "user", "content": prompt}],
        temperature=0.7,
        max_tokens=max_tokens,
    )
    return response.choices[0].message.content or ""


def _parse_json_safe(raw: str) -> dict:
    raw = raw.strip()
    if "```" in raw:
        parts = raw.split("```")
        raw = parts[1] if len(parts) > 1 else parts[0]
        if raw.lower().startswith("json"):
            raw = raw[4:]
    return json.loads(raw.strip())


def analyze_job(job: dict) -> list[dict]:
    """
    Analyze a job posting and return a checklist of application materials needed.
    Returns a list of item dicts.
    """
    title       = job.get("title", "")
    company     = job.get("company", "")
    description = job.get("description", "")

    prompt = f"""Analyze this job posting and return a JSON checklist of application materials needed.

Job title: {title}
Company: {company}
Job posting: {description}

Return ONLY valid JSON, no other text:
{{"items": [
  {{"type": "resume", "label": "Resume tailored to this role", "required": true}},
  {{"type": "cover_letter", "label": "Cover letter", "required": true}},
  {{"type": "short_answer", "label": "<the actual question text>", "required": true, "question_text": "<question>", "word_limit": 250}},
  {{"type": "portfolio", "label": "Portfolio link", "required": false}}
]}}

Rules:
- Always include resume and cover_letter as required=true
- Only add short_answer items if the job posting explicitly asks for written responses, essays, or specific questions
- Only add portfolio if the posting asks for one
- For short_answer items, copy the exact question text from the posting into question_text and label
- Typical result has 2-4 items"""

    try:
        raw  = _groq_generate(prompt, max_tokens=512)
        data = _parse_json_safe(raw)
        return data.get("items", [])
    except Exception as e:
        print(f"[application_generator] analyze_job error: {e}")
        return [
            {"type": "resume",       "label": "Resume tailored to this role", "required": True},
            {"type": "cover_letter", "label": "Cover letter",                 "required": True},
        ]


def generate_content(
    item_type: str,
    job: dict,
    prefs: dict,
    question_text: str = "",
    word_limit: int = 0,
    use_haiku: bool = False,
) -> str:
    """
    Generate content for one application item.
    Uses Groq by default; Claude Haiku if use_haiku=True.
    """
    resume_text = prefs.get("resume_text", "")
    user_name   = prefs.get("user_name", "")
    contact_info = prefs.get("contact_info", "")
    resume_tailoring_instructions = prefs.get(
        "resume_tailoring_instructions",
        "Keep the style consistent with my resume. Do not rewrite every bullet, only optimize where necessary. Preserve all key metrics.",
    )
    cover_letter_instructions = prefs.get(
        "cover_letter_instructions",
        "Do not use em-dashes. Keep it genuine and concise. Do not use phrases like I am excited to apply. Reference specific details about the company.",
    )
    short_answer_instructions = prefs.get(
        "short_answer_instructions",
        "Be specific and draw from real experience. Stay under the word limit. Do not sound like AI.",
    )

    job_title       = job.get("title", "")
    company_name    = job.get("company", "")
    job_description = job.get("description", "")
    todays_date     = datetime.now().strftime("%B %d, %Y")

    if item_type == "resume":
        prompt = f"""You are tailoring a resume for a specific job application.

Candidate resume: {resume_text}
Job posting: {job_description}
Job title: {job_title}
Company: {company_name}

Follow these exact instructions:

Gap Analysis: Identify which skills, qualifications, or experiences in the job description are missing or underemphasized in the resume. Determine which current skills should be emphasized more or less.

Rewrite Bullets: Rewrite or add bullet points to highlight these gaps and align the resume more closely to the posting. Keep the style consistent: metrics, specific actions, clear business and technical value. Avoid vague phrasing like 'used Python' — specify what was built, automated, or improved and why it mattered. Each experience can have at most 4 bullets. DO NOT rewrite every bullet, just add anything absolutely necessary to optimize.

Page and Section Limits: The resume must stay under 1 page. If space is needed, first cut one bullet from a less relevant experience, or remove one project or research entry.

Formatting Rules: Every bullet must fit cleanly on one line or two full lines. Do not leave 1 to 2 dangling words on a separate line. Rewrite concisely so line lengths are balanced. Do not use em-dashes. Use parentheses, commas, or colons instead.

Do Not Remove These Metrics: Do not cut or weaken the following: SAS internship: 'eliminates the need to navigate 5 separate UI tools' and '40 minutes to 30 seconds' reduction. Blue Eyes Soft internship: first two bullets with dataset size (100K+ records) and accuracy (greater than 90%). Daily Tar Heel: first bullet with '30+ dashboards' and '20K+ readers.'

Output: Provide only the revised bullet points with clear indication of which role or section they belong to and what they replace. Do not rewrite the entire resume.

Additional user instructions for resume tailoring: {resume_tailoring_instructions}"""

    elif item_type == "cover_letter":
        prompt = f"""You are writing a cover letter for a job application.

Candidate resume: {resume_text}
Job posting: {job_description}
Job title: {job_title}
Company: {company_name}
User's name: {user_name}
User's contact info: {contact_info}

Write a cover letter following this exact template structure:

{user_name}
{contact_info}
{todays_date}

Dear Hiring Team,

Paragraph 1: Express genuine interest in the specific role and company. Reference something specific about what the company does and why it connects to the candidate's focus area. Keep it concise — 3 to 4 sentences.

Paragraph 2: Two specific technical or project examples from the resume that directly map to what this role needs. Use real metrics from the resume. Show the connection between what was built and what this company needs.

Paragraph 3: A broader skill or quality that complements the technical work — leadership, communication, cross-functional collaboration — with one concrete example. Connect it to something specific about how this company operates.

Paragraph 4: A closing sentence referencing the company's mission or a specific aspect of their work that genuinely resonates. Thank them and express interest in discussing further.

Sincerely,
{user_name}

Rules: Do not make it sound like AI. Keep it genuine, specific, and concise. Do not use em-dashes anywhere. Do not use phrases like 'I am excited to apply' or 'I am passionate about'. Reference real details from both the resume and the job description. It is fine if it is shorter than the template — do not pad it.

Additional user instructions for cover letters: {cover_letter_instructions}"""

    elif item_type == "short_answer":
        prompt = f"""You are writing a short answer response for a job application.

Candidate resume: {resume_text}
Job posting: {job_description}
Company: {company_name}
Question: {question_text}
Word limit: {word_limit}

Write a genuine, specific answer that draws from real experiences in the resume. Do not sound like AI. Be concise and direct. Use a specific example where possible. Do not exceed the word limit.

Additional user instructions for short answers: {short_answer_instructions}"""

    else:
        prompt = f"""Write application content for: {item_type}

Job title: {job_title}
Company: {company_name}
Job description: {job_description}

Draw from this resume: {resume_text}

Be specific and genuine."""

    if use_haiku:
        return _generate_with_haiku(prompt)
    else:
        return _generate_with_groq(prompt)


def _generate_with_groq(prompt: str) -> str:
    try:
        return _groq_generate(prompt, max_tokens=1500)
    except Exception as e:
        print(f"[application_generator] Groq generate error: {e}")
        return f"Generation failed: {e}"


def _generate_with_haiku(prompt: str) -> str:
    if not budget.within_budget():
        print("[application_generator] Daily budget cap reached — falling back to Groq.")
        return _generate_with_groq(prompt)

    client = _get_anthropic()
    try:
        response = client.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=1500,
            messages=[{"role": "user", "content": prompt}],
        )
        cost = (
            (response.usage.input_tokens  / 1_000_000) * 0.80 +
            (response.usage.output_tokens / 1_000_000) * 4.00
        )
        budget.add_cost(cost)
        return response.content[0].text or ""
    except Exception as e:
        print(f"[application_generator] Haiku generate error: {e}")
        return f"Generation failed: {e}"
