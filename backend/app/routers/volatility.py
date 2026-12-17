"""
Volatility Router - /api/volatility
  GET /          - several assets at once, ranked by expected move
  GET /{asset}   - expected move, price ranges and odds for one asset
"""

import asyncio
import logging

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.dependencies import get_current_active_user
from app.models.user import User
from app.services.volatility_service import get_forecast

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/volatility", tags=["Volatility Forecasts"])

DEFAULT_ASSETS = "BTC,ETH,SOL,GOLD,OIL,SPY,QQQ,AAPL,NVDA,TSLA"
MAX_ASSETS = 25


@router.get("", response_model=dict)
async def rank_assets(
    assets: str = Query(default=DEFAULT_ASSETS, description="Comma-separated symbols"),
    _: User = Depends(get_current_active_user),
):
    """Compare assets. Those furthest above their own usual movement come first."""
    symbols = list(dict.fromkeys(symbol.strip().upper() for symbol in assets.split(",") if symbol.strip()))
    if not symbols or len(symbols) > MAX_ASSETS:
        raise HTTPException(status_code=400, detail=f"Give between 1 and {MAX_ASSETS} symbols")

    results = await asyncio.gather(*(get_forecast(symbol) for symbol in symbols), return_exceptions=True)
    rows, unavailable = [], []
    for symbol, result in zip(symbols, results):
        if isinstance(result, BaseException) or result.get("status") != "ok":
            logger.warning(f"[{symbol}] No volatility forecast: {result if isinstance(result, BaseException) else result.get('message')}")
            unavailable.append(symbol)
            continue
        result.pop("history")
        rows.append(result)
    rows.sort(key=lambda row: row["versus_usual"] or 0, reverse=True)
    return {"assets": rows, "unavailable": unavailable}


@router.get("/{asset}", response_model=dict)
async def asset_forecast(asset: str, _: User = Depends(get_current_active_user)):
    """How far the price is likely to move over 1, 3 and 7 days. Never which way."""
    try:
        result = await get_forecast(asset.strip().upper())
    except Exception as exc:
        logger.error(f"[{asset}] Volatility forecast failed: {exc}", exc_info=True)
        raise HTTPException(status_code=503, detail="Price history is unavailable right now. Try again shortly.")
    if result["status"] != "ok":
        raise HTTPException(status_code=404, detail=result["message"])
    return result
