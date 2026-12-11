from typing import Any, Dict, List
from fastapi import APIRouter, Depends, status
from app.core.security import get_current_user
from app.models.user import (
    SavedResource,
    SavedResourceCreate,
    UserProfile,
    UserProfileUpdate,
)
from app.services.user_service import user_service

router = APIRouter(
    prefix="/users",
    tags=["User Account"],
    dependencies=[Depends(get_current_user)],
)


@router.get("/me", response_model=UserProfile)
async def get_my_profile(user: Dict[str, Any] = Depends(get_current_user)):
    """Get or initialize the authenticated user's profile metadata."""
    return user_service.get_or_create_profile(user)


@router.patch("/me", response_model=UserProfile)
async def update_my_profile(
    payload: UserProfileUpdate,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """Update permitted profile fields for the authenticated user."""
    return user_service.update_profile(user, payload)


@router.get("/me/saved-resources", response_model=List[SavedResource])
async def list_saved_resources(user: Dict[str, Any] = Depends(get_current_user)):
    """List resources saved by the authenticated user."""
    return user_service.list_saved_resources(user["uid"])


@router.post(
    "/me/saved-resources",
    response_model=SavedResource,
    status_code=status.HTTP_201_CREATED,
)
async def save_resource(
    payload: SavedResourceCreate,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """Bookmark a resource for the authenticated user."""
    return user_service.save_resource(user["uid"], payload.resource_id)


@router.delete(
    "/me/saved-resources/{resource_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_saved_resource(
    resource_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """Remove a bookmarked resource for the authenticated user."""
    user_service.remove_saved_resource(user["uid"], resource_id)
