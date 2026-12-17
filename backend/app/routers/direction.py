"""
Direction Router - /api/direction
  GET  /checks      - latest weekly test of every direction model on every built-in asset
  GET  /{asset}     - both direction models for one asset; a direction only where it passed
  POST /checks/run  - admin: run the tests now instead of waiting for the weekly job
"""

import asyncio
import logging

from fastapi import APIRouter, Depends, HTTPException

from app.core.dependencies import get_current_active_user, get_current_admin
from app.models.user import User
from app.services.direction_service import asset_direction, load_checks, run_checks

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/direction", tags=["Direction Checks"])


@router.get("/checks", response_model=dict)
async def all_checks(_: User = Depends(get_current_active_user)):
    """Pass or fail for each model and asset, with accuracy against plain guessing."""
    checks = load_checks()
    if not checks:
        return {"checked_at": None, "assets": {}, "message": "The first check runs about 20 minutes after the site starts."}
    return checks


@router.get("/{asset}", response_model=dict)
async def direction_for(asset: str, _: User = Depends(get_current_active_user)):
    try:
        return await asset_direction(asset.strip().upper())
    except Exception as exc:
        logger.error(f"[{asset}] Direction lookup failed: {exc}", exc_info=True)
        raise HTTPException(status_code=503, detail="Price history is unavailable right now. Try again shortly.")


_tasks: set = set()


@router.post("/checks/run", response_model=dict)
async def run_now(_: User = Depends(get_current_admin)):
    """Starts the tests in the background; they take a minute or two."""
    task = asyncio.create_task(run_checks(force=True))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return {"status": "started", "message": "Testing every built-in asset. Results appear in a minute or two."}
