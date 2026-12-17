"""Online income: researched guides and the sums behind them."""

from __future__ import annotations

import json
import math
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Optional

GUIDES_FILE = Path(__file__).resolve().parent.parent / "content" / "income_guides.json"

# YouTube Partner Programme entry rules for ad revenue.
# Source: support.google.com/youtube/answer/12843009 and 13429240, checked 2026-12-17.
YOUTUBE_OLD_RULES = {"subscribers": 1000, "watch_hours": 4000, "shorts_views": 10_000_000}
YOUTUBE_NEW_RULES = {"subscribers": 1000, "watch_hours": 8000, "shorts_views": 20_000_000}
YOUTUBE_CHANGE_DATE = date(2027, 2, 1)


@lru_cache(maxsize=1)
def load_guides() -> dict:
    return json.loads(GUIDES_FILE.read_text(encoding="utf-8"))


def store_economics(
    *, price: float, product_cost: float, shipping_cost: float, ad_cost_per_order: float, refund_rate_pct: float,
    payment_pct: float, payment_fixed: float, monthly_costs: float, orders_per_month: float,
) -> dict:
    """
    Profit per order placed. A refunded order is assumed to return the whole price while
    the product, shipping, advertising and card fee stay spent, the usual dropshipping case.
    """
    kept_revenue = price * (1 - refund_rate_pct / 100)
    card_fee = price * payment_pct / 100 + payment_fixed
    before_ads = kept_revenue - product_cost - shipping_cost - card_fee
    profit = before_ads - ad_cost_per_order
    monthly = profit * orders_per_month - monthly_costs
    sales = price * orders_per_month
    return {
        "profit_per_order": round(profit, 2),
        "card_fee_per_order": round(card_fee, 2),
        "lost_to_refunds_per_order": round(price - kept_revenue, 2),
        "max_ad_cost_per_order": round(before_ads, 2),
        "monthly_profit": round(monthly, 2),
        "net_margin_pct": round(monthly / sales * 100, 1) if sales else None,
        "orders_to_break_even": math.ceil(round(monthly_costs / profit, 6)) if profit > 0 else None,
    }


def service_income(
    *, price: float, platform_fee_pct: float, cost_per_sale: float, hours_per_sale: float, monthly_costs: float,
    target_income: float,
) -> dict:
    """Sales needed for a target monthly income, and what each working hour earns."""
    kept = price * (1 - platform_fee_pct / 100) - cost_per_sale
    sales = math.ceil(round((target_income + monthly_costs) / kept, 6)) if kept > 0 else None
    return {
        "kept_per_sale": round(kept, 2),
        "sales_needed": sales,
        "hours_needed": round(sales * hours_per_sale, 1) if sales is not None else None,
        "earned_per_hour": round(kept / hours_per_sale, 2) if hours_per_sale else None,
    }


def youtube_progress(
    *, subscribers: int, watch_hours: float, shorts_views: int, new_subscribers_per_month: float,
    new_watch_hours_per_month: float, views_per_month: int, revenue_per_1000_views: float,
    today: Optional[date] = None,
) -> dict:
    """Progress to ad revenue, under the rules in force when the channel would get there."""
    today = today or date.today()

    def months_left(rules: dict) -> Optional[float]:
        missing_subscribers = max(rules["subscribers"] - subscribers, 0)
        enough_watching = watch_hours >= rules["watch_hours"] or shorts_views >= rules["shorts_views"]
        missing_hours = 0 if enough_watching else rules["watch_hours"] - watch_hours
        if missing_subscribers and new_subscribers_per_month <= 0:
            return None
        # Only the last 12 months count, so too slow a pace never gets there.
        if missing_hours and new_watch_hours_per_month * 12 < rules["watch_hours"]:
            return None
        return max(
            missing_subscribers / new_subscribers_per_month if missing_subscribers else 0.0,
            missing_hours / new_watch_hours_per_month if missing_hours else 0.0,
        )

    use_new = today >= YOUTUBE_CHANGE_DATE
    months = months_left(YOUTUBE_NEW_RULES if use_new else YOUTUBE_OLD_RULES)
    if not use_new and (months is None or months * 30.4 >= (YOUTUBE_CHANGE_DATE - today).days):
        use_new = True   # it would only get there after the rules change
        months = months_left(YOUTUBE_NEW_RULES)
    rules = YOUTUBE_NEW_RULES if use_new else YOUTUBE_OLD_RULES
    return {
        "rules": rules,
        "rules_from": YOUTUBE_CHANGE_DATE.isoformat() if use_new else None,
        "qualifies_now": months == 0,
        "subscribers_pct": round(min(subscribers / rules["subscribers"], 1) * 100, 1),
        "watch_hours_pct": round(min(watch_hours / rules["watch_hours"], 1) * 100, 1),
        "months_to_qualify": round(months, 1) if months is not None else None,
        "monthly_ad_income": round(views_per_month / 1000 * revenue_per_1000_views, 2),
    }
