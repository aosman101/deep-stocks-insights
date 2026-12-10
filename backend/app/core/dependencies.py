"""
Deep Stock Insights - FastAPI Dependencies
Reusable dependency functions injected into route handlers.
"""

import hmac
from typing import Optional

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import APIKeyHeader, OAuth2PasswordBearer
from sqlalchemy.orm import Session
from app.config import settings
from app.database import get_db
from app.core.security import decode_access_token
from app.models.user import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)
api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)


def match_agent_api_key(candidate: Optional[str]) -> bool:
    """Constant-time check of a presented key against AGENT_API_KEYS."""
    if not candidate:
        return False
    presented = candidate.encode()
    # Compare against every key, without stopping early, so timing reveals nothing.
    matched = False
    for key in settings.agent_api_keys:
        matched |= hmac.compare_digest(presented, key.encode())
    return matched


def get_agent_service_user(db: Session) -> Optional[User]:
    return db.query(User).filter(User.email == settings.AGENT_SERVICE_EMAIL).first()


def get_current_user(
    request: Request,
    token: Optional[str] = Depends(oauth2_scheme),
    api_key: Optional[str] = Depends(api_key_header),
    db: Session = Depends(get_db),
) -> User:
    """Return the caller: a user from a JWT, or the agent service account from an API key."""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    presented_key = api_key or (token if token and token.count(".") != 2 else None)
    if presented_key is not None:
        if not match_agent_api_key(presented_key):
            raise credentials_exception
        service_user = get_agent_service_user(db)
        if service_user is None or not service_user.is_active:
            raise credentials_exception
        request.state.via_api_key = True
        return service_user

    if not token:
        raise credentials_exception
    payload = decode_access_token(token)
    if not payload:
        raise credentials_exception

    email: str = payload.get("sub")
    if not email:
        raise credentials_exception

    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise credentials_exception
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive. Please contact an administrator.",
        )
    return user


def get_current_admin(
    current_user: User = Depends(get_current_user),
) -> User:
    """Require the current user to have the admin role."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges are required for this action.",
        )
    return current_user


def get_current_active_user(
    current_user: User = Depends(get_current_user),
) -> User:
    """Return any active authenticated user (admin or regular)."""
    return current_user
