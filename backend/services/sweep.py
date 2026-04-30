"""
Sweep orchestrator — two-stage job discovery pipeline.

STAGE 1  Parallel fetch from LinkedIn, Adzuna, and startup sources
         (Remotive + HN Jobs + HN Who's Hiring). All keyword-driven,
         all from live preferences — nothing hardcoded.

STAGE 2  Merge, deduplicate by URL, score with Claude, save.
         score_threshold controls what surfaces in the feed.
"""
from __future__ import annotations
import asyncio
import re
from datetime import datetime, timezone
from typing import Any

from db import get_db
from services import linkedin, adzuna, startup_jobs
from services.scorer import score_jobs_batch
from services.run_tracker import create_run


_NL_STOPWORDS = {
    "jobs", "job", "roles", "role", "positions", "position", "work",
    "that", "are", "is", "the", "a", "an", "and", "or", "i", "me",
    "want", "like", "something", "focused", "on", "at", "for", "in",
    "let", "will", "to", "with", "about", "which", "where",
    "companies", "company", "team", "teams", "industry", "industries",
}


def _nl_to_search_terms(nl_want: str) -> list[str]:
    """Extract usable search keywords from nl_want free text."""
    if not nl_want:
        return []
    chunks = re.split(r"[,;\n/]|\band\b|\bor\b|\bthat\b", nl_want, flags=re.IGNORECASE)
    results = []
    for chunk in chunks:
        term = chunk.strip().strip('"').strip("'")
        term = re.sub(
            r"\b(jobs?|roles?|positions?|work|that are|focused on|let me|"
            r"will let|something that|i want|i like)\b",
            "", term, flags=re.IGNORECASE,
        ).strip()
        words = [w for w in term.lower().split() if w not in _NL_STOPWORDS]
        if len(words) >= 1 and 2 < len(term) < 60:
            results.append(term)
    return list(dict.fromkeys(results))[:10]


def _fetch_all_urls(db, table: str) -> set[str]:
    """Paginate through an entire table collecting all URL values."""
    urls: set[str] = set()
    page_size = 1000
    offset = 0
    while True:
        resp = db.table(table).select("url").range(offset, offset + page_size - 1).execute()
        batch = resp.data or []
        urls.update(row["url"] for row in batch if row.get("url"))
        if len(batch) < page_size:
            break
        offset += page_size
    return urls


async def run_sweep(sweep_name: str = "manual") -> dict[str, Any]:
    db      = get_db()
    started = datetime.now(timezone.utc)
    print(f"\n[sweep:{sweep_name}] Starting at {started.isoformat()}")

    # ── Load preferences ─────────────────────────────────────────────────────
    prefs_rows = db.table("preferences").select("*").limit(1).execute()
    if not prefs_rows.data:
        return {"error": "No preferences found. Configure preferences first."}
    prefs = prefs_rows.data[0]

    categories     = prefs.get("job_categories", [])
    custom_kw      = prefs.get("custom_keywords", [])
    cities         = prefs.get("cities", ["New York", "Remote"])
    days_back      = 3
    nl_want        = prefs.get("nl_want", "") or ""
    nl_terms       = _nl_to_search_terms(nl_want)
    search_queries = list(dict.fromkeys(categories + nl_terms))

    from services.adzuna import _build_cities, _build_query_variants
    adzuna_cities  = _build_cities(cities)
    adzuna_queries = _build_query_variants(categories, custom_kw)

    print(f"\n{'='*60}")
    print(f"[sweep] QUERY BREAKDOWN (built from live preferences)")
    print(f"  job_categories : {categories}")
    print(f"  nl_want terms  : {nl_terms}  (extracted from: {nl_want!r})")
    print(f"  custom_keywords: {custom_kw}")
    print(f"  user cities    : {cities}")
    print(f"  days_back      : {days_back}")
    print(f"  LinkedIn  → {(search_queries + custom_kw)[:4]} × {cities[:3]}")
    print(f"  Adzuna    → {len(adzuna_queries)} variants × {adzuna_cities} (Remote always included)")
    print(f"  Startup   → Remotive + HN Jobs + HN Hiring, queries: {search_queries[:4]}")
    print(f"{'='*60}\n")

    # ════════════════════════════════════════════════════════════════════════
    # STAGE 1 — Fetch all sources in parallel
    # ════════════════════════════════════════════════════════════════════════
    linkedin_jobs, adzuna_jobs, startup_jobs_list = await asyncio.gather(
        linkedin.fetch_jobs(
            search_queries + custom_kw,
            cities,
            hours_back=days_back * 24,
        ),
        adzuna.fetch_jobs(
            queries=search_queries,
            cities=cities,
            categories=categories,
            custom_keywords=custom_kw,
        ),
        startup_jobs.fetch_jobs(search_queries, cities),
    )

    source_counts = {
        "linkedin": len(linkedin_jobs),
        "adzuna":   len(adzuna_jobs),
        "startup":  len(startup_jobs_list),
    }
    print(
        f"[sweep] Stage 1 totals: LinkedIn={source_counts['linkedin']} "
        f"Adzuna={source_counts['adzuna']} "
        f"Startup(Remotive+HN)={source_counts['startup']}"
    )

    all_raw = linkedin_jobs + adzuna_jobs + startup_jobs_list

    # ════════════════════════════════════════════════════════════════════════
    # STAGE 2 — Dedup, score with Claude, save
    # ════════════════════════════════════════════════════════════════════════
    if not all_raw:
        return {"fetched": 0, "new": 0, "scored": 0, "sources": source_counts, "sweep": sweep_name}

    existing_urls = _fetch_all_urls(db, "jobs")

    new_jobs = [j for j in all_raw if j.get("url") and j["url"] not in existing_urls]
    seen: set[str] = set()
    deduped: list[dict] = []
    for j in new_jobs:
        if j["url"] not in seen:
            seen.add(j["url"])
            deduped.append(j)
    new_jobs = deduped

    print(f"[sweep] After dedup: {len(new_jobs)} new (of {len(all_raw)} fetched)")

    if not new_jobs:
        return {"fetched": len(all_raw), "new": 0, "scored": 0, "sources": source_counts, "sweep": sweep_name}

    scored_jobs, score_stats = await asyncio.get_event_loop().run_in_executor(
        None, score_jobs_batch, new_jobs, prefs
    )

    fetched_at      = datetime.now(timezone.utc).isoformat()
    threshold       = prefs.get("score_threshold", 60)
    above_threshold = sum(1 for j in scored_jobs if (j.get("ai_score") or 0) >= threshold)

    run_id = create_run(db, "sweep", {
        "fetched": len(all_raw), "new": len(new_jobs),
        "scored": len(scored_jobs),
        "above_threshold": above_threshold,
        "sources": source_counts,
        "scoring": score_stats,
        "sweep": sweep_name,
    })

    to_insert = []
    for job in scored_jobs:
        job["fetched_at"]         = fetched_at
        job["first_seen_run_id"]  = run_id
        job["last_scored_run_id"] = run_id
        job["last_scored_at"]     = fetched_at
        if not isinstance(job.get("ai_tags"), list):
            job["ai_tags"] = []
        to_insert.append(job)

    if to_insert:
        for i in range(0, len(to_insert), 50):
            db.table("jobs").upsert(
                to_insert[i:i + 50],
                on_conflict="url",
                ignore_duplicates=True,
            ).execute()

    elapsed = (datetime.now(timezone.utc) - started).total_seconds()

    print(
        f"[sweep] Done in {elapsed:.1f}s — "
        f"{len(all_raw)} fetched, {len(new_jobs)} new, "
        f"{len(scored_jobs)} scored, {above_threshold} above {threshold}% threshold. "
        f"run_id={run_id}"
    )

    return {
        "fetched":                len(all_raw),
        "new":                    len(new_jobs),
        "scored":                 len(scored_jobs),
        "above_threshold":        above_threshold,
        "rejected_by_qualifier":  score_stats.get("rejected_by_qualifier", 0),
        "avg_score":              score_stats.get("avg_score", 0),
        "sources":                source_counts,
        "elapsed_seconds":        round(elapsed, 1),
        "sweep":                  sweep_name,
        "run_id":                 run_id,
    }
