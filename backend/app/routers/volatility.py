"""
Volatility Router - /api/volatility
  GET /          - several assets at once, ranked by expected move
  GET /{asset}   - expected move, price ranges, stops, odds and warnings for one asset
  GET /{asset}/plan - position size for a stop set from the expected move
"""

import asyncio
import logging

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.dependencies import get_current_active_user
from app.models.user import User
from app.services.risk_service import position_plan
from app.services.volatility_service import HORIZONS, STOPS, get_forecast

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

    results = await asyncio.gather(*(get_forecast(symbol, include_events=False) for symbol in symbols), return_exceptions=True)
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


async def _forecast_or_error(asset: str) -> dict:
    try:
        result = await get_forecast(asset.strip().upper())
    except Exception as exc:
        logger.error(f"[{asset}] Volatility forecast failed: {exc}", exc_info=True)
        raise HTTPException(status_code=503, detail="Price history is unavailable right now. Try again shortly.")
    if result["status"] != "ok":
        raise HTTPException(status_code=404, detail=result["message"])
    return result


@router.get("/{asset}", response_model=dict)
async def asset_forecast(asset: str, _: User = Depends(get_current_active_user)):
    """How far the price is likely to move over 1, 3 and 7 days. Never which way."""
    return await _forecast_or_error(asset)


@router.get("/{asset}/plan", response_model=dict)
async def position_plan_for(
    asset: str,
    account: float = Query(..., gt=0, description="Account size, in the asset's price currency"),
    risk_pct: float = Query(1.0, gt=0, le=100, description="Percent of the account to lose if the stop is reached"),
    horizon: str = Query("1d", pattern="^(" + "|".join(HORIZONS) + ")$"),
    stop: str = Query("normal", pattern="^(" + "|".join(name for name, _, _ in STOPS) + ")$"),
    side: str = Query("long", pattern="^(long|short)$"),
    _: User = Depends(get_current_active_user),
):
    """Stop price and position size, with the stop placed from the forecast move size."""
    result = await _forecast_or_error(asset)
    part = next(row for row in result["horizons"] if row["horizon"] == horizon)
    level = next(row for row in part["stops"] if row["name"] == stop)
    plan = position_plan(result["current_price"], level[f"{side}_stop"], account, risk_pct, side)
    return {
        "asset": result["asset"],
        "horizon": horizon,
        "stop": {key: level[key] for key in ("name", "label", "close_beyond_pct")},
        **plan,
        "warnings": result["warnings"],
    }
