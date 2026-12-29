"""Price history caching and connection handling."""

import asyncio
import time

import pandas as pd
import pytest

from app.services import market_service as market
from tests.conftest import make_ohlcv


@pytest.fixture
def downloads(monkeypatch):
    calls = []
    df = make_ohlcv(1200)
    df["timestamp"] = pd.date_range(end=pd.Timestamp.now(tz="UTC").normalize(), periods=1200, freq="D")

    def download(ticker, period, interval):
        calls.append((ticker, period))
        time.sleep(0.05)
        return df.copy()

    monkeypatch.setattr(market, "_yfinance_ohlcv", download)
    market._hist_cache.clear()
    yield calls
    market._hist_cache.clear()


def test_concurrent_requests_share_one_download(downloads):
    async def run():
        return await asyncio.gather(*(market.get_historical_data("AAPL", "2y") for _ in range(8)))

    frames = asyncio.run(run())
    assert len(downloads) == 1
    frames[0].loc[:, "close"] = 0   # a caller's copy must not affect the cache
    assert asyncio.run(market.get_historical_data("AAPL", "2y"))["close"].min() > 0


def test_shorter_period_is_cut_from_a_longer_one(downloads):
    asyncio.run(market.get_historical_data("AAPL", "2y"))
    short = asyncio.run(market.get_historical_data("AAPL", "3mo"))
    assert len(downloads) == 1
    assert 88 <= len(short) <= 94


def test_each_event_loop_gets_its_own_client():
    async def use():
        client = market._get_client()
        assert market._get_client() is client
        await market.close_shared_client()
        assert client.is_closed

    for _ in range(3):
        asyncio.run(use())


def test_failed_quotes_are_never_stored():
    assert not market.quote_is_valid({"price": 0.0, "source": "error"})
    assert not market.quote_is_valid(None)
    assert market.quote_is_valid({"price": 12.5, "source": "yfinance"})


@pytest.mark.parametrize("quote", [
    lambda: market._yfinance_generic_quote("TSLA", "TSLA"),
    market._yfinance_gold_quote,
])
@pytest.mark.parametrize("closes, expected", [
    ([100.0, 110.0], 10.0),
    ([100.0, float("nan"), 110.0], 10.0),   # an empty day is skipped
    ([110.0], None),                        # nothing to compare with: unknown, not zero
])
def test_change_is_unknown_without_a_previous_close(monkeypatch, quote, closes, expected):
    class Ticker:
        fast_info = type("Info", (), {"last_price": 110.0})()

        def __init__(self, _):
            pass

        def history(self, **_):
            return pd.DataFrame({name: closes for name in ("Close", "High", "Low", "Volume")})

    monkeypatch.setattr(market.yf, "Ticker", Ticker)
    result = quote()
    assert result["price"] == 110.0
    assert result["change_24h_pct"] == expected
    assert result["change_24h"] == expected
