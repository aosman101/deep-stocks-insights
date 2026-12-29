"""Volatility forecasts, online income and geopolitics."""

import re
from datetime import date, datetime, timedelta, timezone

import numpy as np
import pandas as pd
import pytest

from app.services import business_service as business
from app.services import geopolitics_service as geo
from app.services import volatility_service as vol
from tests.conftest import make_ohlcv
from tests.test_api import auth, client, history  # noqa: F401  (shared fixtures)

NEWS_NOW = datetime(2026, 12, 29, 12, tzinfo=timezone.utc)


def test_forecast_is_reused_until_prices_change(monkeypatch):
    calls = []
    real = vol.forecast
    monkeypatch.setattr(vol, "forecast", lambda asset, df: calls.append(asset) or real(asset, df))
    monkeypatch.setattr(vol, "_forecasts", {})
    prices = make_ohlcv(400, seed=5)
    first = vol._forecast_once("AAPL", prices)
    expected = len(first["history"])
    first.pop("history")                       # what the ranking page does must not spoil the next answer
    assert len(vol._forecast_once("AAPL", prices.copy())["history"]) == expected and len(calls) == 1
    changed = prices.copy()
    changed.iloc[-1, changed.columns.get_loc("close")] *= 1.01
    vol._forecast_once("AAPL", changed)
    assert len(calls) == 2
    monkeypatch.setattr(vol, "FORECAST_REUSE_SECONDS", 0)
    vol._forecast_once("AAPL", changed)
    assert len(calls) == 3


def test_ranges_hold_most_moves_and_follow_volatility():
    calm, wild = make_ohlcv(900, vol=0.01, seed=1), make_ohlcv(900, vol=0.04, seed=2)
    small, large = vol.forecast("AAPL", calm), vol.forecast("AAPL", wild)
    assert large["horizons"][0]["expected_move_pct"] > 2.5 * small["horizons"][0]["expected_move_pct"]
    for result in (small, large):
        assert 82 <= result["track_record"]["inside_90_range_pct"] <= 99
        widths = [row["range_90"]["upper"] - row["range_90"]["lower"] for row in result["horizons"]]
        assert widths == sorted(widths)
        assert result["direction"] is None


def test_forecast_never_sees_the_future():
    daily = vol.daily_variance(make_ohlcv(400))
    full = vol.sigma_path(daily, True, "1d")
    cut = vol.sigma_path(daily.iloc[:300], True, "1d")
    np.testing.assert_allclose(full.iloc[:300].dropna(), cut.dropna())


def test_unfinished_session_is_not_read_as_calm():
    df = make_ohlcv(300)
    df["timestamp"] = pd.date_range(end=pd.Timestamp(datetime.utcnow()).normalize(), periods=300, freq="D")
    quiet = df.copy()
    quiet.loc[299, ["open", "high", "low", "close"]] = quiet.loc[298, "close"]
    assert vol.forecast("BTC", quiet, 100.0)["horizons"] == vol.forecast("BTC", df, 100.0)["horizons"]


def test_sessions_skip_weekends_only_for_stocks():
    friday = pd.DatetimeIndex(["2026-12-11"])
    assert vol.sessions_ahead(friday, 3, crypto=False)[0] == 1
    assert vol.sessions_ahead(friday, 7, crypto=False)[0] == 5
    assert vol.sessions_ahead(friday, 7, crypto=True)[0] == 7


def test_refit_gives_a_usable_model():
    histories = {
        symbol: make_ohlcv(500, vol=0.01 + 0.004 * i, seed=i) for i, symbol in enumerate(["AAPL", "BTC", "GOLD"])
    }
    model = vol.fit_model(histories)
    quantiles = model["horizons"]["1d"]["ratio_quantiles"]
    assert quantiles == sorted(quantiles) and model["assets"] == 3


def test_volatility_api(client, auth):  # noqa: F811
    body = client.get("/api/volatility/AAPL", headers=auth).json()
    assert [row["horizon"] for row in body["horizons"]] == ["1d", "3d", "7d"]
    ranked = client.get("/api/volatility?assets=AAPL,BTC", headers=auth).json()
    assert {row["asset"] for row in ranked["assets"]} == {"AAPL", "BTC"}
    assert client.get("/api/volatility/AAPL").status_code == 401


def test_agent_key_reads_every_new_section(client, monkeypatch):  # noqa: F811
    from app.config import settings
    from app.core import dependencies
    from app.models.user import User

    key = "k" * 40
    monkeypatch.setattr(settings, "AGENT_API_KEYS", key)
    service = User(id=999, email="a@service.local", username="agent", role="user", is_active=True)
    monkeypatch.setattr(dependencies, "get_agent_service_user", lambda db: service)

    async def overview(topic=None, limit=40):
        return {"headlines": []}

    monkeypatch.setattr("app.routers.geopolitics.get_overview", overview)
    for path in ("/api/volatility/BTC", "/api/business/guides", "/api/business/calculate/store", "/api/geopolitics"):
        assert client.get(path, headers={"X-API-Key": key}).status_code == 200, path


def test_store_profit():
    result = business.store_economics(
        price=40, product_cost=12, shipping_cost=4, ad_cost_per_order=12, refund_rate_pct=10, payment_pct=2,
        payment_fixed=0.2, monthly_costs=70, orders_per_month=100,
    )
    assert result["profit_per_order"] == 7.0      # 36 - 12 - 4 - 1 - 12
    assert result["max_ad_cost_per_order"] == 19.0
    assert result["monthly_profit"] == 630.0
    assert result["orders_to_break_even"] == 10


def youtube(**changes):
    values = dict(subscribers=900, watch_hours=3600, shorts_views=0, new_subscribers_per_month=200,
                  new_watch_hours_per_month=800, views_per_month=1000, revenue_per_1000_views=2)
    return business.youtube_progress(**{**values, **changes})


def test_youtube_uses_the_rules_in_force_on_arrival():
    soon = youtube(today=date(2026, 12, 17))
    assert soon["rules"]["watch_hours"] == 4000 and soon["months_to_qualify"] == 0.5
    late = youtube(watch_hours=1000, today=date(2026, 12, 17))
    assert late["rules"]["watch_hours"] == 8000 and late["rules_from"] == "2027-02-01"
    assert youtube(today=date(2027, 3, 1))["rules"]["watch_hours"] == 8000
    assert youtube(new_watch_hours_per_month=100, today=date(2027, 3, 1))["months_to_qualify"] is None


def test_guides_are_complete():
    data = business.load_guides()
    keys = [guide["key"] for guide in data["guides"]]
    assert len(keys) == len(set(keys)) and {"shopify-brand", "dropshipping", "youtube"} <= set(keys)
    for item in [fact for guide in data["guides"] for fact in guide["facts"]] + data["warning_signs"]:
        assert item["url"].startswith("https://") and item["source"]
    for guide in data["guides"]:
        for strategy in guide.get("strategies", []):
            assert strategy["title"] and strategy["text"], guide["key"]
        tasks = [task for stage in guide.get("plan", []) for task in stage["tasks"]]
        assert len(tasks) == len(set(tasks)), guide["key"]   # ticks are saved by the task's wording
        for number in guide.get("numbers", []):
            assert number["name"] and number["aim"] and number["why"]
            assert ("url" in number) == ("source" in number)
        assert guide.get("pairs_with", {}).get("key", guide["key"]) in keys
    for key in ("shopify-brand", "youtube"):
        guide = next(guide for guide in data["guides"] if guide["key"] == key)
        assert guide["strategies"] and guide["plan"] and guide["numbers"]


def _report(title, hours_old=1, source="BBC News"):
    return {
        "title": title, "url": f"https://example.com/{abs(hash(title))}", "source": source,
        "published_at": (NEWS_NOW - timedelta(hours=hours_old)).isoformat(),
        "topics": [name for name, (pattern, _) in geo.TOPICS.items() if re.search(pattern, title, re.IGNORECASE)],
    }


def test_top_stories_group_rank_and_drop():
    stories = geo.top_stories([
        _report("Oil jumps as Iran closes the Strait of Hormuz"),
        _report("Iran missile attack hits tanker", source="Al Jazeera"),
        _report("Tehran residents describe a tense night", 2),
        _report("Pope welcomes puppy to the Vatican"),
        _report("Village protests over new road", 40),
        _report("Russia attacks Ukraine power grid", 100),
        _report("Central bank warns of recession"),
    ], now=NEWS_NOW)
    assert [story["place"] for story in stories] == ["Iran and the Gulf", None]   # puppy, road and old news are out
    gulf = stories[0]
    assert gulf["reports"] == 3 and len(gulf["more"]) == 2 and gulf["sources"] == ["Al Jazeera", "BBC News"]
    assert "OIL" in gulf["markets_to_watch"] and gulf["why"]
    assert stories[1]["topic"] == "Economy"


def test_top_stories_stay_short_and_cover_empty_days():
    titles = [f"Tariffs on product{chr(97 + n) * 5} exports" for n in range(20)]
    assert len(geo.top_stories([_report(title) for title in titles], now=NEWS_NOW)) == geo.MAX_STORIES
    assert geo.top_stories([], now=NEWS_NOW) == []


def test_feed_parsing_is_strict():
    feed = b"""<rss><channel>
      <item><title>Oil jumps after pipeline attack</title><link>https://example.com/a</link>
        <pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate></item>
      <item><title>Bad link</title><link>javascript:alert(1)</link>
        <pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate></item>
    </channel></rss>"""
    (item,) = geo.parse_feed(feed, "Test")
    assert item["topics"] == ["Conflict", "Energy"] and "OIL" in item["markets_to_watch"]
    with pytest.raises(ValueError):
        geo.parse_feed(b'<!DOCTYPE x [<!ENTITY a "b">]><rss/>', "Test")
