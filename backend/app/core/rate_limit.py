"""
Deep Stock Insights - Rate limiting

RateLimitMiddleware caps how many API calls one visitor can make in total. Sensitive
routes (login, registration) add stricter limits with @limiter.limit.
"""

from limits import parse
from slowapi import Limiter
from slowapi.util import get_remote_address
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.config import settings


def client_ip(request: Request) -> str:
    """
    The visitor's address. Behind a reverse proxy every request arrives from the
    proxy, so TRUSTED_CLIENT_IP_HEADER names the header that carries the real one.
    Leave it unset when the app is reached directly: clients can forge headers.
    """
    header = settings.TRUSTED_CLIENT_IP_HEADER
    if header:
        forwarded = request.headers.get(header, "").strip()
        if forwarded:
            return forwarded
    return get_remote_address(request)


limiter = Limiter(key_func=client_ip)


class RateLimitMiddleware:
    """
    The overall limit for /api. SlowAPI's own middleware is not used: it looks each
    route up in app.routes, finds nothing inside FastAPI's nested routers, and then
    lets the request through without counting it.
    """

    def __init__(self, app, limit: str = settings.RATE_LIMIT_DEFAULT):
        self.app = app
        self.limit = parse(limit)

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["path"].startswith("/api"):
            visitor = client_ip(Request(scope))
            if not limiter.limiter.hit(self.limit, "api", visitor):
                response = JSONResponse(
                    {"detail": "Too many requests. Please wait a moment and try again."},
                    status_code=429,
                    headers={"Retry-After": str(self.limit.get_expiry())},
                )
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)
