"""
Scanner Router — /api/scanner
  GET  /run             — full market scan (all assets)
  GET  /crypto          — crypto-only scan
  GET  /stocks          — stocks-only scan
  GET  /etfs            — ETF-only scan (index, bond, gold, real estate)
  POST /train-all       — admin: train LightGBM for all assets
  POST /train/{symbol}  — admin: train LightGBM for one asset
  GET  /assets          — list all available assets (crypto + stocks)
  GET  /assets/crypto   — crypto asset list
  GET  /assets/stocks   — stock asset list
"""

import asyncio
import logging
from fastapi import APIRouter, Depends, HTTPException, Query, BackgroundTasks

from app.services.asset_registry import ALL_ASSETS, assets_of_type, list_crypto, list_etfs, list_stocks
from app.services.scanner_service import SCAN_ASSET_TYPES
from app.core.dependencies import get_current_active_user, get_current_admin
from app.models.user import User
from app.config import settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/scanner", tags=["AI Scanner & Insights"])


@router.get("/run")
async def full_scan(
    asset_type: str = Query(default="all", description="all | stocks | etfs | crypto | commodities"),
    top_n: int = Query(default=60, ge=5, le=60),
    force_refresh: bool = Query(default=False),
    _: User = Depends(get_current_active_user),
):
    """Run the AI scanner across all configured assets and return ranked signals (cached briefly)."""
    if asset_type not in SCAN_ASSET_TYPES:
        raise HTTPException(status_code=400, detail=f"asset_type must be one of {', '.join(SCAN_ASSET_TYPES)}")
    try:
        from app.services.scanner_service import run_scanner
        from app.services.warm_service import keep_scan_warm
        keep_scan_warm(asset_type, top_n)
        return await run_scanner(asset_type=asset_type, top_n=top_n, max_age_minutes=0 if force_refresh else None)
    except Exception as e:
        logger.error(f"Scanner error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/crypto")
async def crypto_scan(_: User = Depends(get_current_active_user)):
    """Scan crypto assets only."""
    from app.services.scanner_service import run_scanner
    return await run_scanner(asset_type="crypto", top_n=20)


@router.get("/stocks")
async def stocks_scan(_: User = Depends(get_current_active_user)):
    """Scan stock assets only."""
    from app.services.scanner_service import run_scanner
    return await run_scanner(asset_type="stocks", top_n=20)


@router.get("/etfs")
async def etfs_scan(_: User = Depends(get_current_active_user)):
    """Scan ETFs only: broad market, small caps, bonds, gold, real estate."""
    from app.services.scanner_service import run_scanner
    return await run_scanner(asset_type="etfs", top_n=20)


@router.post("/train/{symbol}")
async def train_symbol(
    symbol: str,
    _: User = Depends(get_current_admin),
):
    """Admin: train LightGBM model for a specific asset."""
    symbol = symbol.upper()
    try:
        from app.services.market_service import get_historical_data
        df = await get_historical_data(symbol, period="2y")
        if df.empty or len(df) < 60:
            raise HTTPException(status_code=400, detail=f"Insufficient data for {symbol}")
        from app.services.lightgbm_service import train_lightgbm
        result = await asyncio.to_thread(train_lightgbm, symbol, df, settings.MODEL_SAVE_PATH)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/train-all")
async def train_all_assets(
    background_tasks: BackgroundTasks,
    asset_type: str = Query(default="all"),
    _: User = Depends(get_current_admin),
):
    """Admin: queue LightGBM training for all assets in the background."""
    if asset_type not in SCAN_ASSET_TYPES:
        raise HTTPException(status_code=400, detail=f"asset_type must be one of {', '.join(SCAN_ASSET_TYPES)}")
    symbols = list(assets_of_type(asset_type).keys())

    async def train_batch():
        from app.services.market_service import get_historical_data

        for sym in symbols:
            try:
                df = await get_historical_data(sym, period="2y")
                if not df.empty and len(df) >= 60:
                    from app.services.lightgbm_service import train_lightgbm
                    await asyncio.to_thread(train_lightgbm, sym, df, settings.MODEL_SAVE_PATH)
            except Exception as e:
                logger.warning(f"Training failed for {sym}: {e}")

    background_tasks.add_task(train_batch)
    return {
        "message": f"Training queued for {len(symbols)} assets in background.",
        "symbols": symbols,
    }


@router.get("/predict/{symbol}")
async def predict_symbol(
    symbol: str,
    _: User = Depends(get_current_active_user),
):
    """LightGBM prediction for any single asset using the shared model schema."""
    symbol = symbol.upper()
    try:
        from app.services.prediction_service import run_lightgbm_model_prediction

        result = await run_lightgbm_model_prediction(symbol)
        if result.get("status") == "error":
            raise HTTPException(status_code=404, detail=result.get("error") or result.get("message"))
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/assets")
def all_assets(_: User = Depends(get_current_active_user)):
    """Return all available assets (crypto + stocks) with metadata."""
    return {
        "crypto": list_crypto(),
        "stocks": list_stocks(),
        "etfs": list_etfs(),
        "total": len(ALL_ASSETS),
    }


@router.get("/assets/crypto")
def crypto_assets(_: User = Depends(get_current_active_user)):
    return list_crypto()


@router.get("/assets/stocks")
def stock_assets(_: User = Depends(get_current_active_user)):
    return list_stocks()
