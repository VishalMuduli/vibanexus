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


def _record_sec_event(
    event_type: str,
    severity: str,
    user_id: Optional[str] = None,
    error_code: Optional[str] = None,
    outcome: str = "blocked",
) -> None:
    try:
        from app.services.security_perf_service import security_perf_service
        security_perf_service.record_security_event(
            event_type=event_type,
            severity=severity,
            user_id=user_id,
            outcome=outcome,
            error_code=error_code,
        )
    except Exception:
        pass


async def get_current_user(
    authorization: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    """Verify Firebase ID token from Authorization: Bearer <token> header."""
    if not authorization or not authorization.startswith("Bearer "):
        raise UnauthorizedError("Missing or invalid Bearer token.")

    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise UnauthorizedError("Empty authentication token.")

    if not firebase_service.is_auth_initialized:
        raise UnauthorizedError("Firebase Auth is not configured for token verification.")

    try:
        decoded = firebase_service.verify_id_token(token)
        uid = decoded.get("uid")
        email = (decoded.get("email") or "").strip().lower()
        is_verified_super_admin = bool(
            decoded.get("email_verified") and email and email in get_settings().super_admin_email_set
        )
        if uid:
            user_doc = None
            try:
                from app.services.security_perf_service import security_perf_service
                user_doc = security_perf_service.cache_get(f"user_doc:{uid}")
                if user_doc is None:
                    user_doc = firebase_service.get_document("users", uid) or {}
                    security_perf_service.cache_set(f"user_doc:{uid}", user_doc, ttl_seconds=30)
            except Exception:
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
        _record_sec_event("permission_denied", "medium", error_code="ACCOUNT_SUSPENDED")
        raise
    except Exception as exc:
        _record_sec_event("authentication_failed", "low", error_code="INVALID_TOKEN")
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


def is_admin_user(user: Optional[Dict[str, Any]]) -> bool:
    """Return True when the authenticated user has admin or super_admin privileges."""
    if not user:
        return False
    role = str(user.get("role") or "").strip().lower()
    return bool(user.get("admin") or user.get("super_admin") or role in ("admin", "super_admin"))


async def require_admin(
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Ensure the authenticated Firebase user has admin or super_admin privileges."""
    if not is_admin_user(user):
        _record_sec_event("permission_denied", "medium", user_id=user.get("uid"), error_code="ADMIN_REQUIRED")
        raise ForbiddenError("Administrator role is required for this operation.")
    return user


async def require_super_admin(
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Ensure the authenticated Firebase user has super_admin privileges."""
    role = user.get("role", "public_user")
    if not (user.get("super_admin", False) or role == "super_admin"):
        _record_sec_event("permission_denied", "high", user_id=user.get("uid"), error_code="SUPER_ADMIN_REQUIRED")
        raise ForbiddenError("Super administrator role is required for this operation.")
    return user
