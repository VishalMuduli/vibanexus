from typing import List
from fastapi import APIRouter, Query
from app.models.source import GovernmentSource
from app.services.source_service import source_service

router = APIRouter(prefix="/sources", tags=["Government Sources"])


@router.get("", response_model=List[GovernmentSource])
async def list_sources(active_only: bool = Query(default=False)):
    """List centrally registered official government geospatial sources."""
    return source_service.list_sources(active_only=active_only)


@router.get("/{source_id}", response_model=GovernmentSource)
async def get_source(source_id: str):
    """Get a single registered government source by ID."""
    return source_service.get_source(source_id)
