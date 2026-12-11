from typing import List, Optional
from fastapi import APIRouter, Query
from app.models.common import PaginatedResponse
from app.models.resource import (
    CatalogueResource,
    ResourceCategory,
    ResourceFormat,
    ResourceUpdateRecord,
)
from app.services.catalogue_service import catalogue_service

router = APIRouter(prefix="/resources", tags=["Resource Catalogue"])


@router.get("", response_model=PaginatedResponse[CatalogueResource])
async def list_resources(
    q: Optional[str] = Query(default=None, description="Keyword search across title, description, tags, agency"),
    category: Optional[ResourceCategory] = Query(default=None),
    source_id: Optional[str] = Query(default=None),
    file_format: Optional[ResourceFormat] = Query(default=None),
    state: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    department: Optional[str] = Query(default=None),
    licence: Optional[str] = Query(default=None),
    publication_year: Optional[str] = Query(default=None),
    sort_by: str = Query(default="updated_at", pattern="^(title|created_at|updated_at|source_agency)$"),
    sort_order: str = Query(default="desc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    """Search, filter, sort, and paginate published & verified public catalogue resources."""
    items, total = catalogue_service.list_resources(
        q=q,
        category=category,
        source_id=source_id,
        file_format=file_format,
        state=state,
        district=district,
        department=department,
        licence=licence,
        publication_year=publication_year,
        public_only=True,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@router.get("/featured", response_model=List[CatalogueResource])
async def get_featured_resources(limit: int = Query(default=6, ge=1, le=24)):
    """Return featured published resources from the central catalogue."""
    return catalogue_service.get_featured_resources(limit=limit)


@router.get("/recent", response_model=List[CatalogueResource])
async def get_recent_resources(limit: int = Query(default=6, ge=1, le=24)):
    """Return most recently published resources from the central catalogue."""
    return catalogue_service.get_recent_resources(limit=limit)


@router.get("/search", response_model=PaginatedResponse[CatalogueResource])
async def search_resources(
    q: Optional[str] = Query(default=None),
    category: Optional[ResourceCategory] = Query(default=None),
    state: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    file_format: Optional[ResourceFormat] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    """Dedicated search endpoint prepared for future search-index and AI integration."""
    items, total = catalogue_service.list_resources(
        q=q,
        category=category,
        state=state,
        district=district,
        file_format=file_format,
        public_only=True,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@router.get("/{resource_id}", response_model=CatalogueResource)
async def get_resource(resource_id: str):
    """Retrieve full metadata, attribution, and verification status for a published resource."""
    return catalogue_service.get_resource(resource_id, public_only=True)


@router.get("/{resource_id}/updates", response_model=List[ResourceUpdateRecord])
async def get_resource_updates(resource_id: str):
    """Retrieve update history for a published resource."""
    catalogue_service.get_resource(resource_id, public_only=True)
    return catalogue_service.get_resource_updates(resource_id)
