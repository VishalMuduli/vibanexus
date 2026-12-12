from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query, status

from app.core.security import require_admin
from app.models.resource_update import (
    ResourceChangeLogRecord,
    ResourceUpdateCreate,
    ResourceUpdatePatch,
    ResourceUpdateRecord,
    ResourceUpdateSettingsConfig,
    ResourceVersionRecord,
    UpdateDecisionPayload,
    UpdateNotificationRecord,
)
from app.services.resource_update_service import resource_update_service

public_router = APIRouter(prefix="/resources", tags=["Resource Versions"])
admin_router = APIRouter(prefix="/admin", tags=["Admin Resource Update Tracking"], dependencies=[Depends(require_admin)])


@public_router.get("/{resource_id}/published-version")
async def get_public_published_version(resource_id: str):
    """Return only published version metadata (never drafts, rejections, or internal remarks)."""
    return resource_update_service.get_public_published_version(resource_id)


@admin_router.post("/resource-updates", response_model=ResourceUpdateRecord, status_code=status.HTTP_201_CREATED)
async def create_resource_update(
    payload: ResourceUpdateCreate,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return resource_update_service.create_update(payload, actor_uid=actor["uid"])


@admin_router.get("/resource-updates")
async def list_resource_updates(
    approval_status: Optional[str] = Query(default=None),
    verification_status: Optional[str] = Query(default=None),
    resource_id: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
):
    items, total = resource_update_service.list_updates(
        approval_status=approval_status,
        verification_status=verification_status,
        resource_id=resource_id,
        q=q,
        page=page,
        page_size=page_size,
    )
    return {"items": [i.model_dump(mode="json") for i in items], "total": total, "page": page, "page_size": page_size}


@admin_router.get("/resource-updates/settings", response_model=ResourceUpdateSettingsConfig)
async def get_update_settings():
    return resource_update_service.get_settings()


@admin_router.patch("/resource-updates/settings", response_model=ResourceUpdateSettingsConfig)
async def update_update_settings(
    payload: ResourceUpdateSettingsConfig,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return resource_update_service.update_settings(payload, actor_uid=actor["uid"])


@admin_router.get("/resource-updates/notifications", response_model=List[UpdateNotificationRecord])
async def list_update_notifications():
    return resource_update_service.list_notifications()


@admin_router.get("/resource-updates/versions", response_model=List[ResourceVersionRecord])
async def list_all_versions(resource_id: Optional[str] = Query(default=None)):
    return resource_update_service.list_versions(resource_id=resource_id)


@admin_router.get("/resource-updates/{update_id}", response_model=ResourceUpdateRecord)
async def get_resource_update(update_id: str):
    return resource_update_service.get_update(update_id)


@admin_router.patch("/resource-updates/{update_id}", response_model=ResourceUpdateRecord)
async def patch_resource_update(
    update_id: str,
    payload: ResourceUpdatePatch,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return resource_update_service.patch_update(update_id, payload, actor_uid=actor["uid"])


@admin_router.delete("/resource-updates/{update_id}")
async def delete_resource_update(
    update_id: str,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return resource_update_service.delete_update(update_id, actor_uid=actor["uid"])


@admin_router.post("/resource-updates/{update_id}/verify", response_model=ResourceUpdateRecord)
async def verify_resource_update(
    update_id: str,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return resource_update_service.verify_update(update_id, actor_uid=actor["uid"])


@admin_router.post("/resource-updates/{update_id}/approve", response_model=ResourceUpdateRecord)
async def approve_resource_update(
    update_id: str,
    payload: UpdateDecisionPayload = UpdateDecisionPayload(),
    actor: Dict[str, Any] = Depends(require_admin),
):
    return resource_update_service.approve_update(update_id, payload, actor_uid=actor["uid"])


@admin_router.post("/resource-updates/{update_id}/reject", response_model=ResourceUpdateRecord)
async def reject_resource_update(
    update_id: str,
    payload: UpdateDecisionPayload = UpdateDecisionPayload(),
    actor: Dict[str, Any] = Depends(require_admin),
):
    return resource_update_service.reject_update(update_id, payload, actor_uid=actor["uid"])


@admin_router.post("/resource-updates/{update_id}/request-correction", response_model=ResourceUpdateRecord)
async def request_correction_resource_update(
    update_id: str,
    payload: UpdateDecisionPayload = UpdateDecisionPayload(),
    actor: Dict[str, Any] = Depends(require_admin),
):
    return resource_update_service.request_correction(update_id, payload, actor_uid=actor["uid"])


@admin_router.get("/resources/{resource_id}/versions", response_model=List[ResourceVersionRecord])
async def list_resource_versions(resource_id: str):
    return resource_update_service.list_versions(resource_id=resource_id)


@admin_router.get("/resources/{resource_id}/versions/{version_id}", response_model=ResourceVersionRecord)
async def get_resource_version(resource_id: str, version_id: str):
    return resource_update_service.get_version(resource_id, version_id)


@admin_router.post("/resources/{resource_id}/versions/{version_id}/restore", response_model=ResourceVersionRecord)
async def restore_resource_version(
    resource_id: str,
    version_id: str,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return resource_update_service.restore_version(resource_id, version_id, actor_uid=actor["uid"])


@admin_router.get("/resources/{resource_id}/changes", response_model=List[ResourceChangeLogRecord])
async def list_resource_changes(resource_id: str):
    return resource_update_service.list_changes(resource_id)
