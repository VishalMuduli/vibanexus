from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from app.core.security import require_admin, require_super_admin
from app.models.admin import (
    AdminAnalyticsSummary,
    DownloadVerificationResult,
    FileUploadResult,
    ManualVerificationRequest,
)
from app.models.common import PaginatedResponse
from app.models.resource import (
    CatalogueResource,
    CatalogueResourceCreate,
    CatalogueResourceUpdate,
    ResourceCategory,
    ResourceStatus,
    VerificationStatus,
)
from app.models.source import (
    GovernmentSource,
    GovernmentSourceCreate,
    GovernmentSourceUpdate,
)
from app.models.user import RoleAuditLog, RoleUpdateRequest, UserProfile
from app.services.admin_service import admin_service
from app.services.catalogue_service import catalogue_service
from app.services.source_service import source_service
from app.services.user_service import user_service

router = APIRouter(
    prefix="/admin",
    tags=["Admin Dashboard"],
    dependencies=[Depends(require_admin)],
)


@router.get("/analytics", response_model=AdminAnalyticsSummary)
async def get_analytics():
    """Return catalogue and source health analytics for the Admin Dashboard."""
    return admin_service.get_analytics_summary()


@router.post("/sources", response_model=GovernmentSource, status_code=status.HTTP_201_CREATED)
async def create_source(payload: GovernmentSourceCreate):
    return source_service.create_source(payload)


@router.patch("/sources/{source_id}", response_model=GovernmentSource)
async def update_source(source_id: str, payload: GovernmentSourceUpdate):
    return source_service.update_source(source_id, payload)


@router.delete("/sources/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_source(source_id: str):
    source_service.delete_source(source_id)


@router.get("/resources", response_model=PaginatedResponse[CatalogueResource])
async def admin_list_resources(
    q: Optional[str] = Query(default=None),
    category: Optional[ResourceCategory] = Query(default=None),
    resource_status: Optional[ResourceStatus] = Query(default=None),
    verification_status: Optional[VerificationStatus] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
):
    """List all resources across draft, pending, verified, published, and archived states."""
    items, total = catalogue_service.list_resources(
        q=q,
        category=category,
        resource_status=resource_status,
        verification_status=verification_status,
        public_only=False,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@router.get("/resources/{resource_id}", response_model=CatalogueResource)
async def admin_get_resource(resource_id: str):
    return catalogue_service.get_resource(resource_id, public_only=False)


@router.post("/resources", response_model=CatalogueResource, status_code=status.HTTP_201_CREATED)
async def create_resource(
    payload: CatalogueResourceCreate,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return catalogue_service.create_resource(payload, actor_uid=actor["uid"])


@router.patch("/resources/{resource_id}", response_model=CatalogueResource)
async def update_resource(
    resource_id: str,
    payload: CatalogueResourceUpdate,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return catalogue_service.update_resource(resource_id, payload, actor_uid=actor["uid"])


@router.delete("/resources/{resource_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_resource(resource_id: str):
    catalogue_service.delete_resource(resource_id)


@router.post("/resources/{resource_id}/verify", response_model=DownloadVerificationResult)
async def verify_resource_download(resource_id: str):
    """Actively verify that the resource's official or download URL responds with HTTP 2xx/3xx."""
    return await admin_service.verify_resource_download(resource_id)


@router.post("/resources/{resource_id}/verify-manual", response_model=CatalogueResource)
async def verify_resource_manual(
    resource_id: str,
    payload: ManualVerificationRequest,
    actor: Dict[str, Any] = Depends(require_admin),
):
    """Manual verification fallback for government portals requiring browser sessions."""
    return catalogue_service.manual_verify(
        resource_id=resource_id,
        status=VerificationStatus(payload.status),
        notes=payload.notes,
        actor_uid=actor["uid"],
    )


@router.post("/resources/{resource_id}/publish", response_model=CatalogueResource)
async def publish_resource(
    resource_id: str,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return catalogue_service.publish_resource(resource_id, actor_uid=actor["uid"])


@router.post("/resources/{resource_id}/unpublish", response_model=CatalogueResource)
async def unpublish_resource(
    resource_id: str,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return catalogue_service.unpublish_resource(resource_id, actor_uid=actor["uid"])


@router.post("/resources/{resource_id}/archive", response_model=CatalogueResource)
async def archive_resource(
    resource_id: str,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return catalogue_service.archive_resource(resource_id, actor_uid=actor["uid"])


@router.post("/upload", response_model=FileUploadResult)
async def upload_file(file: UploadFile = File(...)):
    """Upload a verified file to Firebase Storage (or local staging if emulator/storage not configured)."""
    return await admin_service.upload_file(file)


@router.get("/users", response_model=List[UserProfile])
async def list_users(_: Dict[str, Any] = Depends(require_super_admin)):
    """List registered user profiles (Super Admin only)."""
    return user_service.list_users()


@router.patch("/users/{uid}/role", response_model=UserProfile)
async def assign_user_role(
    uid: str,
    payload: RoleUpdateRequest,
    actor: Dict[str, Any] = Depends(require_super_admin),
):
    """Assign a role to an existing user, sync custom claims, and log audit trail (Super Admin only)."""
    return user_service.assign_user_role(target_uid=uid, new_role=payload.role, actor_uid=actor["uid"])


@router.get("/audit-logs", response_model=List[RoleAuditLog])
async def list_role_audit_logs(_: Dict[str, Any] = Depends(require_super_admin)):
    """View administrative role-change audit logs (Super Admin only)."""
    return user_service.list_role_audit_logs()
