import time
from collections import defaultdict, deque
from typing import Any, Deque, Dict, Optional
from fastapi import Depends, Header, Request
from app.core.config import get_settings
from app.core.exceptions import AppException, ForbiddenError, UnauthorizedError
from app.services.firebase_service import firebase_service

_RATE_BUCKETS: Dict[str, Deque[float]] = defaultdict(deque)


async def rate_limit_auth(request: Request) -> None:
    """Simple sliding-window rate limiter for authentication-sensitive endpoints."""
    client_ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    window = 60.0
    max_requests = 30
    bucket = _RATE_BUCKETS[client_ip]
    while bucket and now - bucket[0] > window:
        bucket.popleft()
    if len(bucket) >= max_requests:
        raise AppException(
            code="RATE_LIMITED",
            message="Too many requests. Please try again shortly.",
            status_code=429,
        )
    bucket.append(now)


async def get_current_user(
    authorization: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    """Verify Firebase ID token from Authorization: Bearer <token> header."""
    if not authorization or not authorization.startswith("Bearer "):
        raise UnauthorizedError("Missing or invalid Bearer token.")

    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise UnauthorizedError("Empty authentication token.")

    settings = get_settings()
    if not firebase_service.is_initialized:
        if settings.environment == "development":
            if token == "dev-admin-token":
                return {
                    "uid": "dev-admin",
                    "email": "admin@vibanexus.local",
                    "email_verified": True,
                    "admin": True,
                    "role": "super_admin",
                }
            if token == "dev-user-token":
                return {
                    "uid": "dev-user",
                    "email": "user@vibanexus.local",
                    "email_verified": True,
                    "admin": False,
                    "role": "public_user",
                }
        raise UnauthorizedError("Firebase Auth is not configured for token verification.")

    try:
        decoded = firebase_service.verify_id_token(token)
        uid = decoded.get("uid")
        email = (decoded.get("email") or "").strip().lower()
        is_verified_super_admin = bool(
            decoded.get("email_verified") and email and email in settings.super_admin_email_set
        )
        if uid:
            user_doc = firebase_service.get_document("users", uid)
            if user_doc:
                if user_doc.get("account_status") in ("suspended", "disabled"):
                    raise ForbiddenError("Your account has been suspended or disabled.")
                if not is_verified_super_admin and "role" not in decoded and user_doc.get("role"):
                    decoded["role"] = user_doc["role"]
        if is_verified_super_admin:
            decoded["role"] = "super_admin"
            decoded["admin"] = True
            decoded["super_admin"] = True
        return decoded
    except ForbiddenError:
        raise
    except Exception as exc:
        raise UnauthorizedError(f"Invalid or expired authentication token: {exc}")


async def get_optional_current_user(
    authorization: Optional[str] = Header(default=None),
) -> Optional[Dict[str, Any]]:
    """Return authenticated user if Bearer token is supplied; None for anonymous public requests."""
    if not authorization:
        return None
    return await get_current_user(authorization=authorization)


async def require_authenticated_user(
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    return user


async def require_admin(
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Ensure the authenticated Firebase user has admin or super_admin privileges."""
    role = user.get("role", "public_user")
    if not (user.get("admin", False) or role in ("admin", "super_admin")):
        raise ForbiddenError("Administrator role is required for this operation.")
    return user


async def require_super_admin(
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Ensure the authenticated Firebase user has super_admin privileges."""
    role = user.get("role", "public_user")
    if not (user.get("super_admin", False) or role == "super_admin"):
        raise ForbiddenError("Super administrator role is required for this operation.")
    return user
