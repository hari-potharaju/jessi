"""
LinkedIn Jobs Guest API — no login, no key required.
Scrapes the public unauthenticated endpoint.
"""
import asyncio
import re
from datetime import datetime, timezone
from typing import Any

import httpx
from bs4 import BeautifulSoup

GUEST_SEARCH_URL = "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
}

# f_TPR values: r3600=1hr, r21600=6hr, r43200=12hr, r86400=24hr
RECENCY_MAP = {
    6: "r21600",
    8: "r28800",
    10: "r36000",
    24: "r86400",
}


def _parse_cards(html: str, query: str, location: str) -> list[dict[str, Any]]:
    soup = BeautifulSoup(html, "html.parser")
    jobs = []
    for card in soup.find_all("div", class_="base-card"):
        try:
            title_el = card.find("h3", class_="base-search-card__title")
            company_el = card.find("h4", class_="base-search-card__subtitle")
            location_el = card.find("span", class_="job-search-card__location")
            link_el = card.find("a", class_="base-card__full-link")
            time_el = card.find("time")

            title = title_el.get_text(strip=True) if title_el else ""
            company = company_el.get_text(strip=True) if company_el else ""
            job_location = location_el.get_text(strip=True) if location_el else location
            url = link_el["href"].split("?")[0] if link_el and link_el.get("href") else ""

            # Skip reposted jobs — they are old listings being recycled, not fresh openings
            repost_el = card.find("span", class_="job-search-card__listdate--new")
            list_date_el = card.find("time", class_="job-search-card__listdate")
            is_reposted = bool(
                card.find(string=re.compile(r"Reposted", re.IGNORECASE)) or
                card.find("span", class_=re.compile(r"repost", re.IGNORECASE))
            )
            if is_reposted:
                continue

            posted_at = None
            if time_el and time_el.get("datetime"):
                try:
                    posted_at = datetime.fromisoformat(time_el["datetime"]).replace(tzinfo=timezone.utc).isoformat()
                except ValueError:
                    pass

            if title and company and url:
                jobs.append({
                    "source": "linkedin",
                    "title": title,
                    "company": company,
                    "location": job_location,
                    "description": f"[LinkedIn] {title} at {company} — {job_location}. Search query: {query}",
                    "url": url,
                    "salary": None,
                    "posted_at": posted_at,
                    "status": "new",
                })
        except Exception:
            continue
    return jobs


async def fetch_jobs(queries: list[str], cities: list[str], hours_back: int = 24) -> list[dict[str, Any]]:
    """Fetch jobs from LinkedIn guest API for all query+city combos."""
    f_tpr = RECENCY_MAP.get(hours_back, "r86400")
    all_jobs: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    async with httpx.AsyncClient(headers=HEADERS, follow_redirects=True, timeout=20) as client:
        tasks = []
        for query in queries[:4]:          # cap to avoid rate limits
            for city in cities[:3]:
                tasks.append(_fetch_one(client, query, city, f_tpr))

        results = await asyncio.gather(*tasks, return_exceptions=True)
        for result in results:
            if isinstance(result, list):
                for job in result:
                    if job["url"] not in seen_urls:
                        seen_urls.add(job["url"])
                        all_jobs.append(job)

    return all_jobs


async def _fetch_one(
    client: httpx.AsyncClient, query: str, city: str, f_tpr: str
) -> list[dict[str, Any]]:
    params = {
        "keywords": query,
        "location": city,
        "f_TPR": f_tpr,
        "start": 0,
    }
    try:
        resp = await client.get(GUEST_SEARCH_URL, params=params)
        resp.raise_for_status()
        return _parse_cards(resp.text, query, city)
    except Exception as exc:
        print(f"[linkedin] Error fetching {query!r} in {city!r}: {exc}")
        return []
