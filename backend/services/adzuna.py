"""
Adzuna REST API — free tier, 1,000 calls/day.
Docs: https://developer.adzuna.com/

Call budget per sweep (manual-only, no cron):
  N categories × 3 variants × (user cities + permanent Remote) × MAX_PAGES
  Example: 9 categories × 3 × 6 cities × 2 pages = 324 calls — well under 1,000/day.

Variants per base query:
  - base          e.g. "Data Analyst"
  - entry level   e.g. "Data Analyst entry level"
  - new grad      e.g. "Data Analyst new grad"

Remote ("United States") is always included as a city regardless of user settings.
Results sorted by date. max_days_old=3 — only very recent postings.
"""
import asyncio
from datetime import datetime, timezone
from typing import Any

import httpx

from config import ADZUNA_APP_ID, ADZUNA_APP_KEY

BASE             = "https://api.adzuna.com/v1/api/jobs/us/search/{page}"
MAX_PAGES        = 2          # 50 × 2 = up to 100 results per query/city combo
RESULTS_PER_PAGE = 50
CHUNK_SIZE       = 5          # parallel requests per batch
CHUNK_DELAY      = 0.5        # seconds between batches (avoids 429s)
MAX_DAYS_OLD     = 3          # only fetch jobs posted in the last 3 days

# Adzuna location strings for each user-facing city name
CITY_MAP: dict[str, str] = {
    "New York":      "New York City",
    "San Francisco": "San Francisco",
    "Chicago":       "Chicago",
    "Washington DC": "Washington",
    "Los Angeles":   "Los Angeles",
    "Boston":        "Boston",
    "Remote":        "United States",
}

# "Remote" is always searched regardless of user's city list
_PERMANENT_CITIES = ["Remote"]


def _build_cities(user_cities: list[str]) -> list[str]:
    """Merge user cities with permanent cities, deduplicating."""
    seen: set[str] = set()
    result: list[str] = []
    for city in user_cities + _PERMANENT_CITIES:
        if city not in seen:
            seen.add(city)
            result.append(city)
    return result


def _build_query_variants(categories: list[str], custom_keywords: list[str]) -> list[str]:
    """
    For each base query emit three variants:
      1. base               — "Data Analyst"
      2. base + entry level — "Data Analyst entry level"
      3. base + new grad    — "Data Analyst new grad"
    Custom keywords get the same treatment.
    """
    seen: set[str] = set()
    variants: list[str] = []

    def add(q: str) -> None:
        q = q.strip()
        if q and q.lower() not in seen:
            seen.add(q.lower())
            variants.append(q)

    bases = [c for c in categories if c] + [k for k in custom_keywords if k]
    for base in bases:
        add(base)
        add(f"{base} entry level")
        add(f"{base} new grad")

    return variants


def _parse_results(data: dict, query: str) -> list[dict[str, Any]]:
    jobs = []
    for item in data.get("results", []):
        try:
            posted_at = None
            created = item.get("created")
            if created:
                try:
                    posted_at = datetime.fromisoformat(
                        created.replace("Z", "+00:00")
                    ).isoformat()
                except ValueError:
                    pass

            salary_min = item.get("salary_min")
            salary_max = item.get("salary_max")
            salary = None
            if salary_min or salary_max:
                lo = f"${int(salary_min):,}" if salary_min else ""
                hi = f"${int(salary_max):,}" if salary_max else ""
                salary = f"{lo} – {hi}" if lo and hi else hi or lo

            jobs.append({
                "source":      "adzuna",
                "title":       item.get("title", ""),
                "company":     item.get("company", {}).get("display_name", ""),
                "location":    item.get("location", {}).get("display_name", ""),
                "description": item.get("description", ""),
                "url":         item.get("redirect_url", ""),
                "salary":      salary,
                "posted_at":   posted_at,
                "status":      "new",
            })
        except Exception:
            continue
    return jobs


async def _fetch_query_city(
    client: httpx.AsyncClient,
    query: str,
    city: str,
    adzuna_location: str,
) -> tuple[str, str, int, int]:
    """
    Fetch up to MAX_PAGES pages for one query+city combo.
    Returns (query, city, calls_made, results_count).
    """
    all_results: list[dict[str, Any]] = []
    calls_made = 0

    for page in range(1, MAX_PAGES + 1):
        url = BASE.format(page=page)
        params = {
            "app_id":           ADZUNA_APP_ID,
            "app_key":          ADZUNA_APP_KEY,
            "what":             query,
            "where":            adzuna_location,
            "max_days_old":     MAX_DAYS_OLD,
            "results_per_page": RESULTS_PER_PAGE,
            "sort_by":          "date",
        }
        try:
            r = await client.get(url, params=params)
            r.raise_for_status()
            calls_made += 1
            page_results = _parse_results(r.json(), query)
            all_results.extend(page_results)
            if len(page_results) < RESULTS_PER_PAGE:
                break   # no more pages
        except Exception as exc:
            print(f"[adzuna] Error p{page} {query!r} in {city!r}: {exc}")
            break

    return query, city, calls_made, all_results


async def fetch_jobs(
    queries: list[str],
    cities: list[str],
    max_days_old: int = MAX_DAYS_OLD,   # kept for API compat but always uses constant
    categories: list[str] | None = None,
    custom_keywords: list[str] | None = None,
) -> list[dict[str, Any]]:
    """
    Fetch jobs from Adzuna for all query/city combos with entry-level and new-grad variants.
    Remote is always included regardless of user's cities list.
    """
    if not ADZUNA_APP_ID or not ADZUNA_APP_KEY:
        print("[adzuna] Missing credentials, skipping.")
        return []

    expanded_queries = _build_query_variants(
        categories or queries,
        custom_keywords or [],
    )
    effective_cities = _build_cities(cities)
    total_planned = len(expanded_queries) * len(effective_cities) * MAX_PAGES

    print(
        f"[adzuna] {len(expanded_queries)} queries × {len(effective_cities)} cities "
        f"× up to {MAX_PAGES} pages = up to {total_planned} calls "
        f"(max_days_old={MAX_DAYS_OLD}, sort=date)"
    )

    all_jobs: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    # Collect per-call stats for end-of-sweep summary
    call_log: list[tuple[str, str, int, int]] = []   # (query, city, calls, results)

    async with httpx.AsyncClient(timeout=25) as client:
        tasks = [
            _fetch_query_city(client, query, city, CITY_MAP.get(city, city))
            for query in expanded_queries
            for city in effective_cities
        ]

        for i in range(0, len(tasks), CHUNK_SIZE):
            chunk_results = await asyncio.gather(*tasks[i:i + CHUNK_SIZE], return_exceptions=True)
            for result in chunk_results:
                if isinstance(result, Exception):
                    continue
                query, city, calls_made, job_list = result
                call_log.append((query, city, calls_made, len(job_list)))
                for job in job_list:
                    if job["url"] and job["url"] not in seen_urls:
                        seen_urls.add(job["url"])
                        all_jobs.append(job)
            if i + CHUNK_SIZE < len(tasks):
                await asyncio.sleep(CHUNK_DELAY)

    # ── End-of-sweep summary ─────────────────────────────────────────────────
    total_calls   = sum(c for _, _, c, _ in call_log)
    total_results = sum(r for _, _, _, r in call_log)
    non_empty     = [(q, city, r) for q, city, _, r in call_log if r > 0]

    print(f"\n[adzuna] ── SWEEP SUMMARY ────────────────────────────────")
    print(f"[adzuna]   Calls made      : {total_calls} / 1000 daily budget")
    print(f"[adzuna]   Raw results     : {total_results} (before dedup)")
    print(f"[adzuna]   Unique jobs kept: {len(all_jobs)}")
    print(f"[adzuna]   Queries with hits ({len(non_empty)}):")
    for q, city, count in sorted(non_empty, key=lambda x: -x[2]):
        print(f"[adzuna]     {count:>3}  {q!r} in {city!r}")
    print(f"[adzuna] ────────────────────────────────────────────────\n")

    return all_jobs
