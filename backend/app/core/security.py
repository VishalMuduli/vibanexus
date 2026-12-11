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
        if settings.environment == "development":
            if token == "dev-admin-token":
                return {
                    "uid": "dev-admin",
                    "email": "admin@vibanexus.local",
                    "admin": True,
                    "role": "super_admin",
                }
            if token == "dev-user-token":
                return {
                    "uid": "dev-user",
                    "email": "user@vibanexus.local",
                    "admin": False,
                    "role": "public_user",
                }
        raise UnauthorizedError("Firebase Auth is not configured for token verification.")

    try:
        decoded = firebase_service.verify_id_token(token)
        # Resolve trusted role from token claim or Firestore users/{uid}
        uid = decoded.get("uid")
        if uid and "role" not in decoded:
            user_doc = firebase_service.get_document("users", uid)
            if user_doc and user_doc.get("role"):
                decoded["role"] = user_doc["role"]
        return decoded
    except Exception as exc:
        raise UnauthorizedError(f"Invalid or expired authentication token: {exc}")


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
