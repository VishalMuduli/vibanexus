from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query

from app.core.security import require_admin
from app.models.seo import (
    ResourceSeoRecord,
    ResourceSeoUpdate,
    SeoRedirectCreate,
    SeoRedirectRecord,
    SeoSettingsConfig,
    SeoValidationReport,
)
from app.models.resource import ResourceCategory, ResourceFormat
from app.services.search_service import search_service
from app.services.seo_service import seo_service

public_router = APIRouter(prefix="/public", tags=["Public Discovery & SEO"])
admin_router = APIRouter(prefix="/admin/seo", tags=["Admin SEO Management"], dependencies=[Depends(require_admin)])


@public_router.get("/search")
async def public_search_resources(
    q: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    file_format: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    sort_by: str = Query(default="relevance"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
):
    cat_enum = ResourceCategory(category) if category else None
    fmt_enum = ResourceFormat(file_format) if file_format else None
    items, total, next_cursor = search_service.execute_search(
        q=q,
        category=cat_enum,
        file_format=fmt_enum,
        state=state,
        sort_by=sort_by,
        page_size=page_size,
    )
    return {
        "items": [item.model_dump(mode="json") for item in items],
        "meta": {
            "total": total,
            "page": page,
            "page_size": page_size,
            "next_cursor": next_cursor,
        },
    }


@public_router.get("/categories")
async def public_list_categories():
    return seo_service.public_categories()


@public_router.get("/categories/{slug}")
async def public_get_category(slug: str):
    return seo_service.public_category_detail(slug)


@public_router.get("/formats")
async def public_list_formats():
    return seo_service.public_formats()


@public_router.get("/formats/{slug}")
async def public_get_format(slug: str):
    return seo_service.public_format_detail(slug)


@public_router.get("/resources/{resource_id}/related")
async def public_related_resources(resource_id: str, limit: int = Query(default=6, ge=1, le=12)):
    return seo_service.public_related_resources(resource_id, limit=limit)


@public_router.get("/resources/{resource_id}/seo", response_model=ResourceSeoRecord)
async def public_resource_seo(resource_id: str):
    return seo_service.get_resource_seo(resource_id, public_only=True)


@public_router.get("/seo/sitemap-entries")
async def public_sitemap_entries():
    return seo_service.public_sitemap_entries()


@public_router.get("/seo/settings")
async def public_seo_settings():
    return seo_service.get_public_settings()


@admin_router.get("/overview")
async def admin_seo_overview():
    return seo_service.get_overview()


@admin_router.get("/resources")
async def admin_list_resource_seo():
    return seo_service.list_admin_resource_seo()


@admin_router.get("/resources/{resource_id}", response_model=ResourceSeoRecord)
async def admin_get_resource_seo(resource_id: str):
    return seo_service.get_resource_seo(resource_id, public_only=False)


@admin_router.patch("/resources/{resource_id}", response_model=ResourceSeoRecord)
async def admin_update_resource_seo(
    resource_id: str,
    payload: ResourceSeoUpdate,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return seo_service.update_resource_seo(resource_id, payload, actor_uid=actor["uid"])


@admin_router.post("/resources/{resource_id}/suggest", response_model=ResourceSeoRecord)
async def admin_suggest_resource_seo(resource_id: str):
    return seo_service.suggest_resource_seo(resource_id)


@admin_router.post("/resources/{resource_id}/reset", response_model=ResourceSeoRecord)
async def admin_reset_resource_seo(
    resource_id: str,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return seo_service.reset_resource_seo(resource_id, actor_uid=actor["uid"])


@admin_router.get("/settings", response_model=SeoSettingsConfig)
async def admin_get_seo_settings():
    return seo_service.get_settings()


@admin_router.patch("/settings", response_model=SeoSettingsConfig)
async def admin_update_seo_settings(
    payload: SeoSettingsConfig,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return seo_service.update_settings(payload, actor_uid=actor["uid"])


@admin_router.get("/redirects", response_model=List[SeoRedirectRecord])
async def admin_list_redirects():
    return seo_service.list_redirects()


@admin_router.post("/redirects", response_model=SeoRedirectRecord)
async def admin_create_redirect(
    payload: SeoRedirectCreate,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return seo_service.create_redirect(payload, actor_uid=actor["uid"])


@admin_router.get("/validation", response_model=Optional[SeoValidationReport])
async def admin_get_latest_validation():
    return seo_service.get_latest_validation()


@admin_router.post("/validation/run", response_model=SeoValidationReport)
async def admin_run_validation(actor: Dict[str, Any] = Depends(require_admin)):
    return seo_service.run_validation(actor_uid=actor["uid"])
