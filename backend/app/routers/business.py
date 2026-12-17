"""
Business Router - /api/business
  GET /guides                - ways to earn online, with sources and warning signs
  GET /guides/{key}          - one guide
  GET /calculate/store       - Shopify, dropshipping and reselling profit per order
  GET /calculate/service     - sales and hours needed for a target income
  GET /calculate/youtube     - progress to YouTube ad revenue
"""

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.dependencies import get_current_active_user
from app.models.user import User
from app.services import business_service

router = APIRouter(prefix="/api/business", tags=["Online Income"])


def _amount(default: float, description: str):
    return Query(default=default, ge=0, le=1e9, allow_inf_nan=False, description=description)


def _percent(default: float, description: str):
    return Query(default=default, ge=0, le=100, allow_inf_nan=False, description=description)


@router.get("/guides", response_model=dict)
def guides(_: User = Depends(get_current_active_user)):
    return business_service.load_guides()


@router.get("/guides/{key}", response_model=dict)
def guide(key: str, _: User = Depends(get_current_active_user)):
    found = next((item for item in business_service.load_guides()["guides"] if item["key"] == key), None)
    if found is None:
        raise HTTPException(status_code=404, detail="Guide not found")
    return found


@router.get("/calculate/store", response_model=dict)
def store(
    price: float = _amount(40, "Selling price"),
    product_cost: float = _amount(12, "Product cost"),
    shipping_cost: float = _amount(4, "Shipping cost"),
    ad_cost_per_order: float = _amount(12, "Advertising spent for each order"),
    refund_rate_pct: float = _percent(8, "Share of orders refunded"),
    payment_pct: float = _percent(2, "Card fee, percent"),
    payment_fixed: float = _amount(0.25, "Card fee, fixed part"),
    monthly_costs: float = _amount(25, "Shop subscription and apps"),
    orders_per_month: float = _amount(100, "Orders a month"),
    _: User = Depends(get_current_active_user),
):
    return business_service.store_economics(
        price=price, product_cost=product_cost, shipping_cost=shipping_cost, ad_cost_per_order=ad_cost_per_order,
        refund_rate_pct=refund_rate_pct, payment_pct=payment_pct, payment_fixed=payment_fixed,
        monthly_costs=monthly_costs, orders_per_month=orders_per_month,
    )


@router.get("/calculate/service", response_model=dict)
def service(
    price: float = _amount(200, "Price of one job or sale, or commission earned"),
    platform_fee_pct: float = _percent(10, "Marketplace or payment fee"),
    cost_per_sale: float = _amount(0, "Other cost for each sale"),
    hours_per_sale: float = _amount(5, "Hours worked for each sale"),
    monthly_costs: float = _amount(20, "Tools and subscriptions"),
    target_income: float = _amount(1000, "Income wanted each month, before tax"),
    _: User = Depends(get_current_active_user),
):
    return business_service.service_income(
        price=price, platform_fee_pct=platform_fee_pct, cost_per_sale=cost_per_sale, hours_per_sale=hours_per_sale,
        monthly_costs=monthly_costs, target_income=target_income,
    )


@router.get("/calculate/youtube", response_model=dict)
def youtube(
    subscribers: int = Query(default=0, ge=0, le=10**10),
    watch_hours: float = _amount(0, "Public watch hours in the last 12 months"),
    shorts_views: int = Query(default=0, ge=0, le=10**12, description="Public Shorts views in the last 90 days"),
    new_subscribers_per_month: float = _amount(100, "New subscribers a month"),
    new_watch_hours_per_month: float = _amount(400, "Watch hours gained a month"),
    views_per_month: int = Query(default=20000, ge=0, le=10**12),
    revenue_per_1000_views: float = _amount(2, "Your own estimate, or the figure in YouTube Studio"),
    _: User = Depends(get_current_active_user),
):
    return business_service.youtube_progress(
        subscribers=subscribers, watch_hours=watch_hours, shorts_views=shorts_views,
        new_subscribers_per_month=new_subscribers_per_month, new_watch_hours_per_month=new_watch_hours_per_month,
        views_per_month=views_per_month, revenue_per_1000_views=revenue_per_1000_views,
    )
