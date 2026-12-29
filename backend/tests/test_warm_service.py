"""Popular data is refreshed before it runs out, only while in use, and never replaced by a failure."""

import asyncio
import time
from datetime import datetime, timedelta

import pytest

from app.services import geopolitics_service as geo
from app.services import macro_service as macro
from app.services import market_service as market
from app.services import warm_service as warm


@pytest.fixture(autouse=True)
def clean(monkeypatch):
    for module, name in [(warm, "_watched"), (warm, "_running"), (warm, "_retry_at"),
                         (market, "_quote_cache"), (macro, "_cache"), (geo, "_cache"), (geo, "_locks")]:
        monkeypatch.setattr(module, name, {})


def tick():
    async def run():
        await asyncio.gather(*await warm.refresh_due())
    asyncio.run(run())


def quote_source(monkeypatch, *prices):
    answers = iter(prices)

    async def fetch(asset, _id):
        price = next(answers)
        if isinstance(price, Exception):
            raise price
        return {"asset": asset, "price": price, "source": "test" if price else "error"}

    monkeypatch.setattr(market, "fetch_coingecko_live_quote", fetch)


def age_quote(asset, seconds_left):
    market._quote_cache[asset] = (time.monotonic() + seconds_left, market._quote_cache[asset][1])


def test_a_price_in_use_is_replaced_before_it_runs_out(monkeypatch):
    quote_source(monkeypatch, 100, 101)
    warm.keep_quotes_warm(["BTC"])
    tick()
    tick()                     # still new, so nothing is fetched
    assert market._get_cached_quote("BTC")["price"] == 100
    age_quote("BTC", 10)
    tick()
    assert market._get_cached_quote("BTC")["price"] == 101


@pytest.mark.parametrize("failure", [0, RuntimeError("429 Too Many Requests")])
def test_a_failed_refresh_keeps_the_saved_price(monkeypatch, failure):
    quote_source(monkeypatch, 100, failure)
    warm.keep_quotes_warm(["BTC"])
    tick()
    age_quote("BTC", 10)
    tick()
    assert market._get_cached_quote("BTC")["price"] == 100


def test_it_waits_after_a_failure():
    calls = []

    async def broken():
        calls.append(1)
        raise RuntimeError("down")

    warm.keep_warm("x", broken, 100)
    tick()
    tick()
    assert len(calls) == 1
    warm._retry_at["x"] = 0
    tick()
    assert len(calls) == 2


def test_data_nobody_wants_is_left_alone():
    async def refresh():
        raise AssertionError("should not run")

    warm.keep_warm("old", refresh, -1)
    tick()
    assert not warm._watched


def test_a_slow_source_is_not_started_twice():
    calls = []

    async def run():
        gate = asyncio.Event()

        async def slow():
            calls.append(1)
            await gate.wait()

        warm.keep_warm("slow", slow, 100)
        first = await warm.refresh_due()
        await asyncio.sleep(0)
        assert await warm.refresh_due() == []
        gate.set()
        await asyncio.gather(*first)

    asyncio.run(run())
    assert calls == [1]


def test_headlines_stay_readable_during_an_early_refresh():
    async def run():
        gate = asyncio.Event()

        async def old():
            return {"n": 1}

        async def new():
            await gate.wait()
            return {"n": 2}

        await geo._cached("k", 30, 5, old)
        refresh = asyncio.create_task(geo._cached("k", 30, 5, new, early=60))
        await asyncio.sleep(0)
        assert (await asyncio.wait_for(geo._cached("k", 30, 5, new), 1))["n"] == 1
        gate.set()
        assert (await refresh)["n"] == 2

    asyncio.run(run())


def test_live_economic_figures_are_not_replaced_by_samples(monkeypatch):
    saved = {"live_series": ["cpi"], "fear_greed": {"source": "alternative.me"}, "marker": True}
    macro._cache["macro_snapshot"] = {"data": saved, "fetched_at": datetime.utcnow() - timedelta(minutes=58)}

    async def mood(*_, **__):
        return {"source": "alternative.me", "value": 40}

    monkeypatch.setattr(macro, "fetch_fear_greed", mood)
    with pytest.raises(RuntimeError):
        asyncio.run(macro.get_macro_snapshot("", early=300))   # no key: only samples
    assert asyncio.run(macro.get_macro_snapshot(""))["marker"]
