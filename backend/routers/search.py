from fastapi import APIRouter, BackgroundTasks
from services.sweep import run_sweep
import asyncio

router = APIRouter(prefix="/sweep", tags=["sweep"])

_sweep_running = False


@router.post("/trigger")
async def trigger_sweep(sweep_name: str = "manual"):
    """Manually trigger a job discovery sweep."""
    global _sweep_running
    if _sweep_running:
        return {"status": "already_running", "message": "A sweep is already in progress."}
    _sweep_running = True
    try:
        result = await run_sweep(sweep_name)
        return {"status": "completed", **result}
    finally:
        _sweep_running = False


@router.get("/status")
def sweep_status():
    return {"running": _sweep_running}
