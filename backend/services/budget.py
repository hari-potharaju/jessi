"""
Daily spend cap for Claude (Anthropic) API calls.
Resets at midnight UTC. Thread-safe in-memory counter.
Server restarts reset the counter — acceptable for a personal deployment.
"""
from __future__ import annotations
import threading
from datetime import date, timezone, datetime

_lock      = threading.Lock()
_reset_day: date = date.min
_spent_usd        = 0.0

DAILY_CAP_USD = 0.80   # hard stop; keeps daily bill under $1


def _maybe_reset() -> None:
    global _reset_day, _spent_usd
    today = datetime.now(timezone.utc).date()
    if today != _reset_day:
        _reset_day = today
        _spent_usd = 0.0


def within_budget() -> bool:
    with _lock:
        _maybe_reset()
        return _spent_usd < DAILY_CAP_USD


def add_cost(cost_usd: float) -> None:
    global _spent_usd
    with _lock:
        _maybe_reset()
        _spent_usd += cost_usd
        print(f"[budget] +${cost_usd:.4f}  |  today total: ${_spent_usd:.4f} / ${DAILY_CAP_USD:.2f}")


def status() -> dict:
    with _lock:
        _maybe_reset()
        return {
            "spent_usd": round(_spent_usd, 4),
            "cap_usd":   DAILY_CAP_USD,
            "remaining_usd": round(max(0.0, DAILY_CAP_USD - _spent_usd), 4),
            "over_budget": _spent_usd >= DAILY_CAP_USD,
        }
