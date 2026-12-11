from typing import List
from fastapi import APIRouter, Query
from app.models.category import ResourceCategoryItem
from app.services.category_service import category_service

router = APIRouter(prefix="/categories", tags=["Categories"])


@router.get("", response_model=List[ResourceCategoryItem])
async def list_categories(active_only: bool = Query(default=True)):
    """List active public geospatial resource categories."""
    return category_service.list_categories(active_only=active_only)


@router.get("/{category_id}", response_model=ResourceCategoryItem)
async def get_category(category_id: str):
    """Get a single resource category by ID."""
    return category_service.get_category(category_id)
