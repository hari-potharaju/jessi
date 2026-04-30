"""
Two-agent Claude scoring pipeline. Every parameter comes from the preferences
table in Supabase — nothing is hardcoded. Works for any user.

Agent 1 — Qualifier
  Reads: education_level, max_experience_years, disqualify_titles,
         disqualify_requirements
  Returns: {qualified: bool, reason: str}
  If qualified=false the job is dropped immediately — Agent 2 never runs.

Agent 2 — Scorer
  Reads: job_categories, nl_want, nl_dont_want, target_companies,
         negative_list, cities, work_environment, career_stage, resume_text
  Returns: {score: 0-100, reason: str, tags: list[str]}

Processing: batches of BATCH_SIZE with BATCH_DELAY seconds between batches.
Both agents run their batch in parallel via ThreadPoolExecutor.
"""
from __future__ import annotations
import concurrent.futures
import json
import time
from typing import Any

import anthropic
from config import ANTHROPIC_API_KEY, RESUME_SUMMARY
from services import budget

_client: anthropic.Anthropic | None = None
_MODEL              = "claude-haiku-4-5-20251001"
BATCH_SIZE          = 8
BATCH_DELAY         = 2.0   # seconds between batches
_QUAL_DESC_CHARS    = 1500  # qualifier only needs top of description (reqs appear early)
_SCORE_DESC_CHARS   = 2500  # scorer needs more context for fit reasoning

# Haiku 4.5 pricing (per million tokens)
_PRICE_INPUT        = 0.80
_PRICE_OUTPUT       = 4.00
_PRICE_CACHE_WRITE  = 1.00  # slightly above input — charged on first use
_PRICE_CACHE_READ   = 0.08  # 90% cheaper — charged on all subsequent uses


def _get_client() -> anthropic.Anthropic:
    global _client
    if _client is None:
        _client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)
    return _client


def _parse_json(raw: str) -> dict:
    """Strip markdown fences if present, then parse JSON."""
    raw = raw.strip()
    if "```" in raw:
        parts = raw.split("```")
        raw = parts[1] if len(parts) > 1 else parts[0]
        if raw.lower().startswith("json"):
            raw = raw[4:]
    return json.loads(raw.strip())


# ── Agent 1: Qualifier ────────────────────────────────────────────────────────

def _build_qualifier_system(prefs: dict[str, Any]) -> str:
    education     = prefs.get("education_level") or "Bachelor's"
    career_level  = prefs.get("career_level") or "Student/New Grad"
    bad_titles    = prefs.get("disqualify_titles") or []
    bad_reqs      = prefs.get("disqualify_requirements") or []

    # Map career level to max experience threshold so the prompt is unambiguous
    _exp_map = {
        "student/new grad":          1,
        "early career (1-3 years)":  3,
        "mid level (3-7 years)":     7,
        "senior (7+ years)":        15,
        "executive":               999,
    }
    max_exp = _exp_map.get(career_level.lower(), 1)

    lines = [
        "You are a job qualifier. Decide if a candidate meets the minimum requirements.",
        "",
        "## Candidate Profile",
        f"Career level: {career_level}",
        f"Highest education: {education}",
        "Degree hierarchy low→high: High School → Bachelor's → Master's → PhD",
        "",
        "## Disqualify (return qualified: false) if ANY of these are true:",
        f"1. Job explicitly requires MORE than {max_exp} year(s) of experience "
        f"(appropriate ceiling for a '{career_level}' candidate).",
        f"2. Job requires a degree HIGHER than '{education}' in the hierarchy above.",
    ]

    if bad_titles:
        lines.append(
            f"3. Job title contains any of these words: {', '.join(bad_titles)}\n"
            "   Exception: if the title begins with an entry-level qualifier "
            "(Associate, Junior, Jr., Assistant, Coordinator, Rotational, New Grad) "
            "do NOT disqualify on title alone."
        )
    if bad_reqs:
        lines.append(
            f"4. Job description mentions any of: {', '.join(bad_reqs)}"
        )

    lines += [
        "",
        "When in doubt (ambiguous years, unclear degree requirement), do NOT disqualify — pass through.",
        "",
        "Return ONLY valid JSON, no other text:",
        '{"qualified": true, "reason": "Passes all constraints"}',
        "or",
        '{"qualified": false, "reason": "One sentence stating exactly why."}',
    ]
    return "\n".join(lines)


def _qualify_one(job: dict[str, Any], system: str) -> tuple[bool, str, dict]:
    """Returns (qualified, reason, usage_dict)."""
    desc = (job.get("description") or "")[:_QUAL_DESC_CHARS]
    msg  = (
        f"Job Title: {job.get('title', '')}\n"
        f"Company: {job.get('company', '')}\n\n"
        f"Job Description:\n{desc}"
    )
    try:
        resp = _get_client().messages.create(
            model=_MODEL,
            max_tokens=100,
            system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
            messages=[{"role": "user", "content": msg}],
        )
        data  = _parse_json(resp.content[0].text)
        usage = {
            "input":       resp.usage.input_tokens,
            "output":      resp.usage.output_tokens,
            "cache_write": getattr(resp.usage, "cache_creation_input_tokens", 0),
            "cache_read":  getattr(resp.usage, "cache_read_input_tokens", 0),
        }
        return bool(data.get("qualified", True)), str(data.get("reason", "")), usage
    except Exception as exc:
        return True, f"qualifier error (passed): {exc}", {}


# ── Agent 2: Scorer ───────────────────────────────────────────────────────────

def _build_scorer_system(prefs: dict[str, Any]) -> str:
    resume      = (prefs.get("resume_text") or RESUME_SUMMARY).strip()
    categories  = prefs.get("job_categories") or []
    nl_want     = prefs.get("nl_want") or ""
    nl_dont     = prefs.get("nl_dont_want") or ""
    targets     = prefs.get("target_companies") or []
    negatives   = prefs.get("negative_list") or []
    cities      = prefs.get("cities") or []
    work_env      = prefs.get("work_environment") or "any"
    stage         = prefs.get("career_stage") or "exploring"
    career_level  = prefs.get("career_level") or "Student/New Grad"

    lines = ["You are a personal job compatibility scorer.", ""]

    if resume:
        lines += ["## Candidate Background", resume, ""]

    lines.append("## Candidate Preferences")
    lines.append(f"Career level: {career_level}")
    if categories:
        lines.append(f"Target roles: {', '.join(categories)}")
    if nl_want:
        lines.append(f"What they want: {nl_want}")
    if nl_dont:
        lines.append(f"What they don't want: {nl_dont}")
    if targets:
        lines.append(f"Dream companies (score higher for these): {', '.join(targets)}")
    if negatives:
        lines.append(f"Companies to avoid (score ≤15): {', '.join(negatives)}")
    if cities:
        lines.append(f"Target locations: {', '.join(cities)}")
    if work_env and work_env.lower() != "any":
        lines.append(f"Work environment preference: {work_env}")
    if stage:
        stage_note = (
            "broad scoring — interesting niche opportunities count, not just exact role matches"
            if stage.lower() == "exploring"
            else "strict scoring — prioritise exact role and industry fit"
        )
        lines.append(f"Career stage: {stage} ({stage_note})")

    lines += [
        "",
        "## Scoring Scale",
        "85–100  Near-perfect match",
        "70–84   Strong match",
        "50–69   Decent match",
        "30–49   Weak match",
        "0–29    Poor match or avoid-list company",
        "",
        "## Hard Rules",
        "- Company is on the avoid list → score must be ≤ 15",
        "- Location is not remote/hybrid AND not in target cities → score must be ≤ 20",
        "",
        "Return ONLY valid JSON, no markdown, no extra text:",
        '{"score": 75, "reason": "First sentence on fit. Second sentence on what stands out or is missing.", "tags": ["tag1", "tag2", "tag3"]}',
        "Tags: 2–4 words each, 2–5 tags, describing role type, industry, or key trait.",
    ]
    return "\n".join(lines)


def _score_one(job: dict[str, Any], system: str) -> dict[str, Any]:
    """Returns scored job fields merged with usage dict under key '_usage'."""
    desc = (job.get("description") or "")[:_SCORE_DESC_CHARS]
    msg  = "\n".join(filter(None, [
        f"Title: {job.get('title', '')}",
        f"Company: {job.get('company', '')}",
        f"Location: {job.get('location') or 'Not specified'}",
        f"Salary: {job.get('salary')}" if job.get("salary") else "",
        f"Source: {job.get('source', '')}",
        f"\nDescription:\n{desc}" if desc else "Description: Not available",
    ]))
    try:
        resp = _get_client().messages.create(
            model=_MODEL,
            max_tokens=200,
            system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
            messages=[{"role": "user", "content": f"Score this job:\n\n{msg}"}],
        )
        data  = _parse_json(resp.content[0].text)
        usage = {
            "input":       resp.usage.input_tokens,
            "output":      resp.usage.output_tokens,
            "cache_write": getattr(resp.usage, "cache_creation_input_tokens", 0),
            "cache_read":  getattr(resp.usage, "cache_read_input_tokens", 0),
        }
        return {
            "ai_score":  max(0, min(100, int(data.get("score", 50)))),
            "ai_reason": str(data.get("reason", ""))[:600],
            "ai_tags":   [str(t)[:60] for t in (data.get("tags") or [])][:5],
            "_usage":    usage,
        }
    except json.JSONDecodeError as e:
        print(f"[scorer] JSON error '{job.get('title')}': {e}")
        return {"ai_score": 50, "ai_reason": "Scoring unavailable — parse error.", "ai_tags": [], "_usage": {}}
    except anthropic.APIStatusError as e:
        print(f"[scorer] API error '{job.get('title')}': {e.status_code}")
        return {"ai_score": 50, "ai_reason": "Scoring unavailable — API error.", "ai_tags": [], "_usage": {}}
    except Exception as e:
        print(f"[scorer] Error '{job.get('title')}': {e}")
        return {"ai_score": 50, "ai_reason": "Scoring unavailable.", "ai_tags": [], "_usage": {}}


# ── Main entry point ──────────────────────────────────────────────────────────

def score_jobs_batch(
    jobs: list[dict[str, Any]],
    preferences: dict[str, Any],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Two-agent pipeline over all jobs.
    Returns (scored_jobs, stats_dict).
    scored_jobs contains only jobs that passed Agent 1; each has ai_score/ai_reason/ai_tags.
    stats_dict has qualification + score distribution data for sweep logging.
    """
    if not jobs:
        return [], {}

    if not budget.within_budget():
        print("[scorer] Daily budget cap reached — skipping Claude scoring.")
        return [{**j, "ai_score": 50, "ai_reason": "Scoring paused (daily budget cap reached).", "ai_tags": []} for j in jobs], {"budget_exceeded": True}

    qualifier_system = _build_qualifier_system(preferences)
    scorer_system    = _build_scorer_system(preferences)

    scored:            list[dict[str, Any]] = []
    rejection_reasons: list[str]            = []

    # Token counters across all calls
    tok = {"input": 0, "output": 0, "cache_write": 0, "cache_read": 0}

    total_batches = (len(jobs) + BATCH_SIZE - 1) // BATCH_SIZE
    print(f"[scorer] {len(jobs)} jobs → {total_batches} batches of {BATCH_SIZE}, model={_MODEL}")

    for batch_idx in range(0, len(jobs), BATCH_SIZE):
        batch     = jobs[batch_idx : batch_idx + BATCH_SIZE]
        batch_num = batch_idx // BATCH_SIZE + 1

        # ── Agent 1: qualify all in batch in parallel ─────────────────────
        with concurrent.futures.ThreadPoolExecutor(max_workers=len(batch)) as ex:
            qual_results = list(ex.map(lambda j: _qualify_one(j, qualifier_system), batch))

        qualified: list[dict[str, Any]] = []
        for job, (is_qual, reason, usage) in zip(batch, qual_results):
            for k in tok:
                tok[k] += usage.get(k, 0)
            if is_qual:
                qualified.append(job)
            else:
                rejection_reasons.append(reason)

        print(
            f"[scorer] Batch {batch_num}/{total_batches}: "
            f"{len(qualified)}/{len(batch)} passed qualification"
        )

        # ── Agent 2: score qualified jobs in parallel ─────────────────────
        if qualified:
            with concurrent.futures.ThreadPoolExecutor(max_workers=len(qualified)) as ex:
                futures = {ex.submit(_score_one, j, scorer_system): j for j in qualified}
                for future in concurrent.futures.as_completed(futures):
                    orig = futures[future]
                    try:
                        result = future.result()
                        usage  = result.pop("_usage", {})
                        for k in tok:
                            tok[k] += usage.get(k, 0)
                        scored.append({**orig, **result})
                    except Exception as exc:
                        scored.append({**orig, "ai_score": 50, "ai_reason": str(exc), "ai_tags": []})

        if batch_idx + BATCH_SIZE < len(jobs):
            time.sleep(BATCH_DELAY)

    # ── Build stats ───────────────────────────────────────────────────────
    total    = len(jobs)
    passed   = len(scored)
    rejected = total - passed

    score_vals = [j["ai_score"] for j in scored if isinstance(j.get("ai_score"), int)]
    avg_score  = round(sum(score_vals) / len(score_vals), 1) if score_vals else 0

    dist = {
        "80-100": sum(1 for s in score_vals if s >= 80),
        "60-79":  sum(1 for s in score_vals if 60 <= s < 80),
        "40-59":  sum(1 for s in score_vals if 40 <= s < 60),
        "0-39":   sum(1 for s in score_vals if s < 40),
    }

    reason_counts: dict[str, int] = {}
    for r in rejection_reasons:
        key = r[:80]
        reason_counts[key] = reason_counts.get(key, 0) + 1
    top_reasons = sorted(reason_counts.items(), key=lambda x: -x[1])[:5]

    print(f"\n[scorer] ── SCORING SUMMARY {'─'*36}")
    print(f"[scorer]   Input          : {total}")
    print(f"[scorer]   Passed Agent 1 : {passed}")
    print(f"[scorer]   Rejected       : {rejected}")
    if top_reasons:
        print(f"[scorer]   Top rejection reasons:")
        for reason, count in top_reasons:
            print(f"[scorer]     {count}×  {reason}")
    print(f"[scorer]   Avg score      : {avg_score}%")
    print(f"[scorer]   Distribution   : "
          f"80-100={dist['80-100']} | 60-79={dist['60-79']} | "
          f"40-59={dist['40-59']} | 0-39={dist['0-39']}")
    print(f"[scorer] {'─'*56}\n")

    cost_input       = (tok["input"]       / 1_000_000) * _PRICE_INPUT
    cost_output      = (tok["output"]      / 1_000_000) * _PRICE_OUTPUT
    cost_cache_write = (tok["cache_write"] / 1_000_000) * _PRICE_CACHE_WRITE
    cost_cache_read  = (tok["cache_read"]  / 1_000_000) * _PRICE_CACHE_READ
    total_cost       = cost_input + cost_output + cost_cache_write + cost_cache_read

    print(f"[scorer] ── TOKEN USAGE {'─'*38}")
    print(f"[scorer]   Input tokens     : {tok['input']:,}  (${cost_input:.4f})")
    print(f"[scorer]   Output tokens    : {tok['output']:,}  (${cost_output:.4f})")
    print(f"[scorer]   Cache write      : {tok['cache_write']:,}  (${cost_cache_write:.4f})")
    print(f"[scorer]   Cache read       : {tok['cache_read']:,}  (${cost_cache_read:.4f})")
    print(f"[scorer]   ─────────────────────────────────────────────")
    print(f"[scorer]   Total cost       : ${total_cost:.4f}  (model: {_MODEL})")
    print(f"[scorer] {'─'*56}\n")

    budget.add_cost(total_cost)

    stats = {
        "total_input":            total,
        "passed_qualification":   passed,
        "rejected_by_qualifier":  rejected,
        "avg_score":              avg_score,
        "distribution":           dist,
        "top_rejection_reasons":  [r for r, _ in top_reasons],
        "token_usage": {
            "input":       tok["input"],
            "output":      tok["output"],
            "cache_write": tok["cache_write"],
            "cache_read":  tok["cache_read"],
            "total_cost_usd": round(total_cost, 4),
        },
    }
    return scored, stats
