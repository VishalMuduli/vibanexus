from typing import Optional
from fastapi import APIRouter, Query
from app.models.common import PaginatedResponse
from app.models.resource import (
    CatalogueResource,
    ResourceCategory,
    ResourceFormat,
    VerificationStatus,
)
from app.services.catalogue_service import catalogue_service

router = APIRouter(prefix="/resources", tags=["Resource Catalogue"])


@router.get("", response_model=PaginatedResponse[CatalogueResource])
async def list_resources(
    q: Optional[str] = Query(default=None, description="Keyword search across title, description, tags, agency"),
    category: Optional[ResourceCategory] = Query(default=None),
    source_id: Optional[str] = Query(default=None),
    file_format: Optional[ResourceFormat] = Query(default=None),
    verification_status: Optional[VerificationStatus] = Query(default=None),
    sort_by: str = Query(default="updated_at", pattern="^(title|created_at|updated_at|source_agency)$"),
    sort_order: str = Query(default="desc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    """Search, filter, sort, and paginate the central public resource catalogue."""
    items, total = catalogue_service.list_resources(
        q=q,
        category=category,
        source_id=source_id,
        file_format=file_format,
        verification_status=verification_status,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@router.get("/{resource_id}", response_model=CatalogueResource)
async def get_resource(resource_id: str):
    """Retrieve full metadata, attribution, and verification status for a resource."""
    return catalogue_service.get_resource(resource_id)
