"""Geopolitics Router - GET /api/geopolitics: daily risk index and world headlines by topic."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.dependencies import get_current_active_user
from app.models.user import User
from app.services.geopolitics_service import TOPICS, get_overview
from app.services.warm_service import keep_world_warm

router = APIRouter(prefix="/api/geopolitics", tags=["Geopolitics"])


@router.get("", response_model=dict)
async def geopolitics(
    topic: Optional[str] = Query(default=None, description=" | ".join(TOPICS)),
    limit: int = Query(default=40, ge=1, le=100),
    _: User = Depends(get_current_active_user),
):
    if topic is not None and topic not in TOPICS:
        raise HTTPException(status_code=400, detail=f"topic must be one of {', '.join(TOPICS)}")
    keep_world_warm()
    return await get_overview(topic, limit)
