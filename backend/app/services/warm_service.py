"""
Refreshes data shortly before its saved copy runs out, so a page seldom has to wait for an
outside provider. Only data somebody asked for lately is kept warm; the rest is left alone,
which keeps the site inside the providers' free limits.
"""

import asyncio
import logging
import time
from functools import partial
from typing import Awaitable, Callable, Dict, List

logger = logging.getLogger(__name__)

TICK_SECONDS = 15
RETRY_SECONDS = 60          # after a failure, e.g. when a provider says "too many requests"
QUOTE_IN_USE = 150          # open pages ask for prices every minute
PAGE_IN_USE = 1800
HOME_ASSETS = ("BTC", "ETH", "GOLD", "TSLA", "AAPL", "MSFT", "NVDA", "AMZN")

_watched: Dict[str, tuple[float, Callable[[], Awaitable]]] = {}
_running: Dict[str, "asyncio.Task"] = {}
_retry_at: Dict[str, float] = {}


def keep_warm(key: str, refresh: Callable[[], Awaitable], seconds: float) -> None:
    """Keep calling `refresh` for the next `seconds`. It must return at once if nothing is due."""
    _watched[key] = (time.monotonic() + seconds, refresh)


def keep_quotes_warm(assets) -> None:
    from app.services.market_service import get_live_quote
    for asset in assets:
        keep_warm(f"quote:{asset}", partial(get_live_quote, asset, early=20), QUOTE_IN_USE)


def keep_macro_warm() -> None:
    from app.config import settings
    from app.services.macro_service import fetch_fear_greed, get_macro_snapshot
    keep_warm("macro", partial(get_macro_snapshot, settings.FRED_API_KEY or "", early=300), PAGE_IN_USE)
    keep_warm("fear_greed", partial(fetch_fear_greed, early=300), PAGE_IN_USE)


def keep_world_warm() -> None:
    from app.services.geopolitics_service import get_overview
    keep_warm("world", partial(get_overview, early=60), PAGE_IN_USE)


def keep_scan_warm(asset_type: str, top_n: int) -> None:
    from app.config import settings
    from app.services.scanner_service import run_scanner
    if settings.SCANNER_CACHE_MINUTES > 2:
        refresh = partial(run_scanner, asset_type, top_n, max_age_minutes=settings.SCANNER_CACHE_MINUTES - 2)
        keep_warm(f"scan:{asset_type}:{top_n}", refresh, PAGE_IN_USE)


def warm_first_pages() -> None:
    """Called at start-up, so the first visit is as quick as later ones."""
    keep_quotes_warm(HOME_ASSETS)
    keep_macro_warm()
    keep_world_warm()


async def _refresh(key: str, refresh: Callable[[], Awaitable]) -> None:
    try:
        await refresh()
    except Exception as exc:
        _retry_at[key] = time.monotonic() + RETRY_SECONDS
        logger.info(f"Early refresh of {key} failed, saved copy kept: {exc}")
    finally:
        _running.pop(key, None)


async def refresh_due() -> List["asyncio.Task"]:
    """Start whatever is due. A slow source never holds up the others or the next round."""
    now = time.monotonic()
    started = []
    for key, (until, refresh) in list(_watched.items()):
        if until <= now:
            _watched.pop(key, None)
            _retry_at.pop(key, None)
        elif key not in _running and _retry_at.get(key, 0) <= now:
            _running[key] = asyncio.create_task(_refresh(key, refresh))
            started.append(_running[key])
    return started
