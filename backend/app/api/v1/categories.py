from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel
from app.core.security import require_admin
from app.models.category import ResourceCategoryItem
from app.services.category_service import category_service

router = APIRouter(prefix="/categories", tags=["Categories"])


class CategoryCreatePayload(BaseModel):
    category_name: str
    slug: Optional[str] = None
    description: str = ""
    display_order: Optional[int] = None
    is_active: bool = True


class CategoryUpdatePayload(BaseModel):
    category_name: Optional[str] = None
    slug: Optional[str] = None
    description: Optional[str] = None
    display_order: Optional[int] = None
    is_active: Optional[bool] = None


@router.get("", response_model=List[ResourceCategoryItem])
async def list_categories(active_only: bool = Query(default=True)):
    """List active public geospatial resource categories."""
    return category_service.list_categories(active_only=active_only)


@router.get("/{category_id}", response_model=ResourceCategoryItem)
async def get_category(category_id: str):
    """Get a single resource category by ID."""
    return category_service.get_category(category_id)


@router.post("", response_model=ResourceCategoryItem, status_code=status.HTTP_201_CREATED)
async def create_category(
    payload: CategoryCreatePayload,
    _: Dict[str, Any] = Depends(require_admin),
):
    """Create a resource category (Admin only)."""
    return category_service.create_category(payload.model_dump())


@router.patch("/{category_id}", response_model=ResourceCategoryItem)
async def update_category(
    category_id: str,
    payload: CategoryUpdatePayload,
    _: Dict[str, Any] = Depends(require_admin),
):
    """Update or toggle a resource category (Admin only)."""
    return category_service.update_category(category_id, payload.model_dump(exclude_unset=True))
