from typing import Any, Dict, Optional
from fastapi import Depends, Header
from app.core.config import get_settings
from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.services.firebase_service import firebase_service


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
        if settings.APP_ENV == "development" and token == "dev-admin-token":
            return {"uid": "dev-admin", "email": "admin@vibanexus.local", "admin": True}
        raise UnauthorizedError("Firebase Auth is not configured for token verification.")

    try:
        decoded = firebase_service.verify_id_token(token)
        return decoded
    except Exception as exc:
        raise UnauthorizedError(f"Invalid authentication token: {exc}")


async def require_admin(
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Ensure the authenticated Firebase user has the custom `admin: true` claim."""
    if not user.get("admin", False):
        raise ForbiddenError("Administrator role is required for this operation.")
    return user
