"""
Deep Stock Insights - Rate limiting

One limiter is shared by the whole app so the default limit and the stricter
per-route limits (login, registration) use the same client identity.
"""

from slowapi import Limiter
from slowapi.util import get_remote_address
from starlette.requests import Request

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


limiter = Limiter(key_func=client_ip, default_limits=[settings.RATE_LIMIT_DEFAULT])
