from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from app.core.security import get_current_user, require_admin
from app.models.common import PaginatedResponse
from app.models.resource import CatalogueResource, ResourceCategory, ResourceFormat
from app.services.search_service import search_service

router = APIRouter(prefix="/search", tags=["Search Engine"])


class SearchHistoryCreate(BaseModel):
    search_query: str
    category: Optional[str] = None
    filters: Optional[Dict[str, Any]] = None


class CursorSearchResponse(PaginatedResponse[CatalogueResource]):
    next_cursor: Optional[str] = None
    search_provider: str = "firestore_indexed"


@router.get("", response_model=CursorSearchResponse)
async def search_catalogue(
    q: Optional[str] = Query(default=None),
    category: Optional[ResourceCategory] = Query(default=None),
    state: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    department: Optional[str] = Query(default=None),
    source_id: Optional[str] = Query(default=None),
    format: Optional[ResourceFormat] = Query(default=None),
    licence: Optional[str] = Query(default=None),
    publication_year: Optional[str] = Query(default=None),
    sort_by: str = Query(default="relevance", pattern="^(relevance|newest|title)$"),
    page_size: int = Query(default=20, ge=1, le=100),
    cursor: Optional[str] = Query(default=None),
):
    """Centralized public search endpoint with indexed filtering, ranking, and cursor pagination."""
    items, total, next_cursor = search_service.execute_search(
        q=q,
        category=category,
        state=state,
        district=district,
        department=department,
        source_id=source_id,
        file_format=format,
        licence=licence,
        publication_year=publication_year,
        sort_by=sort_by,
        page_size=page_size,
        cursor=cursor,
    )
    offset = int(cursor) if cursor and cursor.isdigit() else 0
    page_num = (offset // page_size) + 1
    base = PaginatedResponse.create(items=items, page=page_num, page_size=page_size, total_items=total)
    return CursorSearchResponse(
        items=base.items,
        meta=base.meta,
        next_cursor=next_cursor,
        search_provider=search_service.provider_name,
    )


@router.get("/suggestions", response_model=List[str])
async def get_search_suggestions(
    q: str = Query(..., min_length=2, max_length=120),
    limit: int = Query(default=8, ge=1, le=20),
):
    """Prefix-matched autocomplete suggestions from published resources and common terms."""
    return search_service.get_suggestions(prefix=q, limit=limit)


@router.get("/history")
async def get_my_search_history(user: Dict[str, Any] = Depends(get_current_user)):
    """Retrieve authenticated user's private search history."""
    return search_service.list_user_history(uid=user["uid"])


@router.post("/history")
async def save_my_search_history(
    payload: SearchHistoryCreate,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """Record a search query in the authenticated user's private search history."""
    return search_service.save_user_history(
        uid=user["uid"],
        search_query=payload.search_query,
        category=payload.category,
        filters=payload.filters,
    )


@router.delete("/history")
async def clear_my_search_history(user: Dict[str, Any] = Depends(get_current_user)):
    """Clear the authenticated user's private search history."""
    removed = search_service.clear_user_history(uid=user["uid"])
    return {"cleared": removed}


@router.get("/analytics", dependencies=[Depends(require_admin)])
async def get_search_analytics():
    """Return aggregated search analytics from genuine search events (Admin only)."""
    return search_service.get_analytics()
