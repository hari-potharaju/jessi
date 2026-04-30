"""
Startup job sources — replaces Wellfound (which requires Cloudflare bypass / auth).

Three sources, all no-auth, no browser required:

  1. Remotive API     https://remotive.com/api/remote-jobs
                      Public REST API, no key needed. Remote-first tech/startup jobs.
                      Rate limit: ~2 req/min — we cap at 5 calls with a small delay.

  2. HN Jobs RSS      https://hnrss.org/jobs?q={keyword}
                      Job posts from YC-funded companies on Hacker News.
                      Filtered per-keyword so only matching posts come through.

  3. HN Who's Hiring  https://hnrss.org/whoishiring/jobs?q={keyword}
                      Comments from the monthly "Who is Hiring?" HN thread.
                      Each comment is one company's job post, filtered by keyword.

Entry-level focus is achieved by including "entry level" and "new grad" as query
variants, NOT by post-processing with hardcoded regex — Claude scores relevance.
"""
from __future__ import annotations
import asyncio
import re
import time
from datetime import datetime, timezone
from typing import Any

import feedparser   # pip install feedparser
import httpx

REMOTIVE_API  = "https://remotive.com/api/remote-jobs"
HN_JOBS_URL   = "https://hnrss.org/jobs"
HN_HIRING_URL = "https://hnrss.org/whoishiring/jobs"

# Max queries sent to each source to stay within rate limits
_REMOTIVE_MAX_QUERIES = 5
_HN_MAX_QUERIES       = 4

# Remotive: max 2 req/min — sleep between calls
_REMOTIVE_DELAY = 0.6   # seconds between requests


# ── Helpers ──────────────────────────────────────────────────────────────────

def _strip_html(text: str) -> str:
    return re.sub(r"<[^>]+>", " ", text or "").strip()


def _parse_published(entry) -> str | None:
    if entry.get("published_parsed"):
        try:
            ts = time.mktime(entry.published_parsed)
            return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat()
        except Exception:
            pass
    return None


def _build_entry_level_queries(queries: list[str]) -> list[str]:
    """For each base query add entry-level and new-grad variants."""
    seen: set[str] = set()
    result: list[str] = []
    for q in queries:
        for variant in (q, f"{q} entry level", f"{q} new grad"):
            if variant.lower() not in seen:
                seen.add(variant.lower())
                result.append(variant)
    return result


# ── Source 1: Remotive REST API ───────────────────────────────────────────────

async def _fetch_remotive(queries: list[str]) -> list[dict[str, Any]]:
    """
    Fetch jobs from Remotive's public API.
    One call per top query (capped at _REMOTIVE_MAX_QUERIES).
    """
    if not queries:
        return []

    jobs: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    top_queries = queries[:_REMOTIVE_MAX_QUERIES]

    async with httpx.AsyncClient(timeout=20) as client:
        for i, query in enumerate(top_queries):
            if i > 0:
                await asyncio.sleep(_REMOTIVE_DELAY)
            try:
                resp = await client.get(
                    REMOTIVE_API,
                    params={"search": query, "limit": 100},
                )
                if resp.status_code == 429:
                    print(f"[startup:remotive] Rate limited on query {query!r}, skipping rest")
                    break
                resp.raise_for_status()
                data = resp.json()

                count = 0
                for item in data.get("jobs", []):
                    url = item.get("url", "")
                    if not url or url in seen_urls:
                        continue
                    seen_urls.add(url)

                    salary = item.get("salary") or None
                    jobs.append({
                        "source":      "remotive",
                        "title":       item.get("title", ""),
                        "company":     item.get("company_name", ""),
                        "location":    item.get("candidate_required_location", "Remote"),
                        "description": _strip_html(item.get("description", ""))[:3000],
                        "url":         url,
                        "salary":      salary if salary else None,
                        "posted_at":   item.get("publication_date"),
                        "status":      "new",
                    })
                    count += 1

                print(f"[startup:remotive] {query!r}: {count} jobs")
            except Exception as exc:
                print(f"[startup:remotive] Error on query {query!r}: {exc}")

    return jobs


# ── Source 2 & 3: HN RSS feeds ───────────────────────────────────────────────

def _parse_hn_feed(url: str, source_label: str) -> list[dict[str, Any]]:
    """
    Synchronous feedparser call — must be wrapped in to_thread.
    Parses an hnrss.org RSS feed into job dicts.
    """
    try:
        feed = feedparser.parse(url)
        jobs = []
        for entry in feed.entries:
            title = (entry.get("title") or "").strip()
            link  = (entry.get("link")  or "").strip()
            if not title or not link:
                continue

            desc      = _strip_html(entry.get("summary") or entry.get("description") or "")
            posted_at = _parse_published(entry)

            # HN who-is-hiring format: "Company | Role | Location | ..."
            # HN jobs format: "Company Name is hiring..." or just the company name
            company = ""
            if "|" in title:
                parts   = [p.strip() for p in title.split("|")]
                company = parts[0]
                title   = parts[1] if len(parts) > 1 else title
            elif " is hiring" in title.lower():
                company = re.split(r" is hiring", title, flags=re.IGNORECASE)[0].strip()

            jobs.append({
                "source":      source_label,
                "title":       title,
                "company":     company,
                "location":    "Remote / Various",
                "description": desc[:3000],
                "url":         link,
                "salary":      None,
                "posted_at":   posted_at,
                "status":      "new",
            })
        return jobs
    except Exception as exc:
        print(f"[startup:{source_label}] RSS parse error: {exc}")
        return []


async def _fetch_hn_jobs(queries: list[str]) -> list[dict[str, Any]]:
    """Fetch HN YC-company job posts, filtered by each query keyword."""
    all_jobs: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    top_queries = queries[:_HN_MAX_QUERIES]

    tasks = [
        asyncio.to_thread(_parse_hn_feed, f"{HN_JOBS_URL}?q={q.replace(' ', '+')}", "hn_jobs")
        for q in top_queries
    ]
    results = await asyncio.gather(*tasks, return_exceptions=True)
    for result in results:
        if isinstance(result, list):
            for job in result:
                if job["url"] not in seen_urls:
                    seen_urls.add(job["url"])
                    all_jobs.append(job)

    print(f"[startup:hn_jobs] {len(all_jobs)} unique jobs across {len(top_queries)} queries")
    return all_jobs


async def _fetch_hn_hiring(queries: list[str]) -> list[dict[str, Any]]:
    """Fetch HN 'Who is Hiring?' thread posts, filtered by each query keyword."""
    all_jobs: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    top_queries = queries[:_HN_MAX_QUERIES]

    tasks = [
        asyncio.to_thread(
            _parse_hn_feed,
            f"{HN_HIRING_URL}?q={q.replace(' ', '+')}",
            "hn_hiring",
        )
        for q in top_queries
    ]
    results = await asyncio.gather(*tasks, return_exceptions=True)
    for result in results:
        if isinstance(result, list):
            for job in result:
                if job["url"] not in seen_urls:
                    seen_urls.add(job["url"])
                    all_jobs.append(job)

    print(f"[startup:hn_hiring] {len(all_jobs)} unique jobs across {len(top_queries)} queries")
    return all_jobs


# ── Public entry point ────────────────────────────────────────────────────────

async def fetch_jobs(
    queries: list[str],
    cities: list[str],          # kept for API compat with wellfound; less relevant here
) -> list[dict[str, Any]]:
    """
    Fetch startup jobs from Remotive + HN Jobs + HN Who's Hiring.
    Uses entry-level and new-grad query variants for better coverage.
    """
    if not queries:
        print("[startup] No queries provided, skipping.")
        return []

    # Build entry-level focused variants for HN (HN search is free-text)
    hn_queries = _build_entry_level_queries(queries)

    remotive_jobs, hn_jobs, hn_hiring_jobs = await asyncio.gather(
        _fetch_remotive(queries[:_REMOTIVE_MAX_QUERIES]),
        _fetch_hn_jobs(hn_queries),
        _fetch_hn_hiring(hn_queries),
        return_exceptions=True,
    )

    all_jobs: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    for result in (remotive_jobs, hn_jobs, hn_hiring_jobs):
        if isinstance(result, list):
            for job in result:
                url = job.get("url", "")
                if url and url not in seen_urls:
                    seen_urls.add(url)
                    all_jobs.append(job)

    counts = {
        "remotive":   sum(1 for j in all_jobs if j["source"] == "remotive"),
        "hn_jobs":    sum(1 for j in all_jobs if j["source"] == "hn_jobs"),
        "hn_hiring":  sum(1 for j in all_jobs if j["source"] == "hn_hiring"),
    }
    print(
        f"[startup] Total unique: {len(all_jobs)} jobs  "
        f"(Remotive={counts['remotive']} HN_Jobs={counts['hn_jobs']} HN_Hiring={counts['hn_hiring']})"
    )
    return all_jobs
