"""
Deep Stock Insights — FastAPI Application Entry Point
=====================================================
Title   : Deep Stock Insights
Purpose : Market research, geopolitics and online-income workspace

API Groups:
  /api/auth        — Authentication (login, register, profile)
  /api/admin       — Admin-only (user management, model training)
  /api/market      — Live quotes, historical data, indicators, risk levels
  /api/volatility  — How far prices could move (pooled volatility model)
  /api/direction   — Direction calls, shown only where they beat guessing on unseen prices
  /api/predictions — Direction forecasts
  /api/geopolitics — Risk index and world headlines
  /api/business    — Online-income guides and calculators
  /api/analytics   — Estimated / statistical predictions
  /ws/prices/{asset} — WebSocket live price feed
"""

import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.config import settings
from app.core.rate_limit import RateLimitMiddleware, limiter
from app.logging_config import setup_logging, generate_request_id, request_id_var
from app.services.model_output_service import get_model_disk_status

setup_logging()
logger = logging.getLogger(__name__)


# ─────────────────────────────────────────────────────────────
#  Lifespan (startup + shutdown)
# ─────────────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Runs on startup and shutdown."""
    logger.info("=" * 60)
    logger.info("  Deep Stock Insights — starting up")
    logger.info("=" * 60)

    # 1. Create DB tables + seed admin
    from init_db import init
    init()

    # 2. Create model save directory
    os.makedirs(settings.MODEL_SAVE_PATH, exist_ok=True)

    # 3. Keep startup lightweight; N-HiTS models load lazily on first use
    from app.services.asset_registry import NHITS_FEATURED, TFT_FEATURED
    for asset in sorted(NHITS_FEATURED):
        status = get_model_disk_status(asset, "nhits")
        if status["trained"]:
            logger.info(f"  [{asset}] N-HiTS weights detected ✓ ({status['version']})")
        else:
            logger.info(f"  [{asset}] N-HiTS not trained yet — trigger /api/admin/train/{asset}")

    for asset in sorted(TFT_FEATURED):
        status = get_model_disk_status(asset, "tft")
        if status["trained"]:
            logger.info(f"  [{asset}] TFT weights detected ✓ ({status['version']})")
        else:
            logger.info(f"  [{asset}] TFT not trained yet — trigger /api/admin/train/{asset} with model_key=tft")

    # 4. Optional: retrain on startup if configured
    if settings.MODEL_RETRAIN_ON_STARTUP:
        from app.services.training_job_service import create_training_job
        for asset in sorted(NHITS_FEATURED):
            logger.info(f"  Queueing {asset} retrain")
            create_training_job(asset=asset, model_key="nhits")

    # 5. Start inference workers and schedule hot-asset refreshes
    from app.services.inference_worker_service import queue_priority_asset_refreshes, start_inference_workers
    priority_assets = [
        asset.strip().upper()
        for asset in settings.PREDICTION_PRIORITY_ASSETS.split(",")
        if asset.strip()
    ]
    await start_inference_workers(settings.INFERENCE_WORKER_COUNT)
    if priority_assets:
        logger.info("  Priority assets for warm refresh: %s", ", ".join(priority_assets))

    # 6. Start background scheduler
    from apscheduler.schedulers.asyncio import AsyncIOScheduler
    from app.services.market_service import get_live_quote, upsert_live_quote
    from app.database import SessionLocal

    from app.services.maintenance_service import retrain_stale_sequence_models, score_and_trim

    # After the laptop sleeps, run each missed job once instead of skipping it.
    scheduler = AsyncIOScheduler(job_defaults={"coalesce": True, "misfire_grace_time": 3600})

    async def refresh_quotes():
        """Background task: refresh live quotes every minute."""
        db = SessionLocal()
        try:
            for asset in ("BTC", "GOLD"):
                try:
                    quote = await get_live_quote(asset)
                    upsert_live_quote(db, quote)
                except Exception as e:
                    logger.warning(f"Quote refresh failed for {asset}: {e}")
        finally:
            db.close()

    async def refresh_priority_predictions():
        if not priority_assets:
            return
        await queue_priority_asset_refreshes(
            priority_assets,
            include_analytics=True,
            trigger_source="scheduled_refresh",
        )

    scheduler.add_job(refresh_quotes, "interval", minutes=1, id="quote_refresh")
    from app.services.warm_service import TICK_SECONDS, refresh_due, warm_first_pages
    warm_first_pages()
    scheduler.add_job(
        refresh_due,
        "interval",
        seconds=TICK_SECONDS,
        id="keep_warm",
        next_run_time=datetime.now() + timedelta(seconds=2),
    )
    scheduler.add_job(
        score_and_trim,
        "interval",
        hours=6,
        id="score_and_trim",
        next_run_time=datetime.now() + timedelta(minutes=2),
    )
    from app.services.volatility_service import refit_if_stale
    scheduler.add_job(
        refit_if_stale,
        "interval",
        hours=12,
        id="volatility_refit",
        next_run_time=datetime.now() + timedelta(minutes=10),
    )
    # Weekly test of the direction models; checks twice a day whether a week has passed.
    from app.services.direction_service import run_checks
    scheduler.add_job(
        run_checks,
        "interval",
        hours=12,
        id="direction_checks",
        next_run_time=datetime.now() + timedelta(minutes=20),
    )
    if settings.DEEP_MODELS_ENABLED and settings.SEQUENCE_RETRAIN_PER_RUN > 0:
        scheduler.add_job(
            retrain_stale_sequence_models,
            "interval",
            hours=settings.SEQUENCE_RETRAIN_INTERVAL_HOURS,
            id="retrain_stale_models",
        )
    scheduler.add_job(
        refresh_priority_predictions,
        "interval",
        minutes=settings.PREDICTION_REFRESH_MINUTES,
        id="priority_prediction_refresh",
        next_run_time=datetime.now() + timedelta(seconds=settings.STARTUP_WARM_DELAY_SECONDS),
    )
    scheduler.start()
    logger.info(
        "  Background scheduler started (quotes every 60s, predictions every %ss)",
        settings.PREDICTION_REFRESH_MINUTES * 60,
    )
    logger.info("=" * 60)

    yield   # ← app runs here

    scheduler.shutdown()
    from app.services.inference_worker_service import stop_inference_workers
    from app.services.market_service import close_shared_client
    await stop_inference_workers()
    await close_shared_client()
    logger.info("Deep Stock Insights — shutdown complete")


# ─────────────────────────────────────────────────────────────
#  FastAPI app
# ─────────────────────────────────────────────────────────────

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=(
        "Expected price moves, direction forecasts, geopolitics and online-income tools, for people and AI agents. "
        "Predictions are generated by machine learning models and should not be used as sole investment advice."
    ),
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(RateLimitMiddleware)

# ─────────────────────────────────────────────────────────────
#  CORS
# ─────────────────────────────────────────────────────────────

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Added last of the three, so it compresses every response.
app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=5)

# ─────────────────────────────────────────────────────────────
#  Request ID middleware
# ─────────────────────────────────────────────────────────────

@app.middleware("http")
async def add_request_id(request: Request, call_next):
    rid = request.headers.get("X-Request-ID", generate_request_id())
    token = request_id_var.set(rid)
    response = await call_next(request)
    response.headers["X-Request-ID"] = rid
    request_id_var.reset(token)
    return response

# ─────────────────────────────────────────────────────────────
#  Routers
# ─────────────────────────────────────────────────────────────

from app.routers import (
    admin, agent, analytics, auth, business, finnhub, geopolitics, macro, market, predictions, scanner,
    twelvedata, volatility, direction, ws,
)
from app.services.asset_registry import NHITS_FEATURED, TFT_FEATURED

app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(market.router)
app.include_router(predictions.router)
app.include_router(analytics.router)
app.include_router(volatility.router)
app.include_router(direction.router)
app.include_router(macro.router)
app.include_router(geopolitics.router)
app.include_router(business.router)
app.include_router(scanner.router)
app.include_router(finnhub.router)
app.include_router(twelvedata.router)
app.include_router(agent.router)
app.include_router(ws.router)

# ─────────────────────────────────────────────────────────────
#  Health check
# ─────────────────────────────────────────────────────────────

@app.get("/api", tags=["Health"])
def api_info():
    return {
        "name": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "status": "running",
        "docs": "/docs",
        "assets_supported": {
            "nhits": sorted(NHITS_FEATURED),
            "tft": sorted(TFT_FEATURED),
        },
    }


@app.get("/health", tags=["Health"])
def health():
    return {
        "status": "healthy",
        "models": {
            asset: {
                "nhits": get_model_disk_status(asset, "nhits"),
                "tft": get_model_disk_status(asset, "tft"),
            }
            for asset in sorted(NHITS_FEATURED | TFT_FEATURED)
        },
    }


# ─────────────────────────────────────────────────────────────
#  Website
# ─────────────────────────────────────────────────────────────
# With a built frontend (npm run build) this one process serves the whole site, so a
# home server needs neither Docker nor nginx. Without one, "/" describes the API.

_dist = (Path(__file__).parent / settings.FRONTEND_DIST).resolve()

if (_dist / "index.html").is_file():

    class _ImmutableAssets(StaticFiles):
        """Vite puts a content hash in these names, so browsers can keep them for good."""

        def file_response(self, *args, **kwargs):
            response = super().file_response(*args, **kwargs)
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            return response

    app.mount("/assets", _ImmutableAssets(directory=_dist / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def website(path: str):
        if path.startswith(("api/", "ws/")):
            raise HTTPException(status_code=404, detail="Not found")
        # Only files at the top of dist are served by name; anything else is a page route.
        if path and "/" not in path and "\\" not in path:
            candidate = (_dist / path).resolve()
            if candidate.parent == _dist and candidate.is_file():
                return FileResponse(candidate)
        return FileResponse(_dist / "index.html", headers={"Cache-Control": "no-cache"})

else:
    app.add_api_route("/", api_info, include_in_schema=False)


# ─────────────────────────────────────────────────────────────
#  Run directly
# ─────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host="127.0.0.1",
        port=8000,
        reload=settings.DEBUG,
        log_level="debug" if settings.DEBUG else "info",
    )
