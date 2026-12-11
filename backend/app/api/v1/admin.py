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
from app.services.firebase_service import firebase_service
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


@router.get("/dashboard/summary")
async def get_dashboard_summary():
    """Return real-time aggregated counts across all ViBa Nexus Firestore collections."""
    users = firebase_service.list_documents("users")
    resources = firebase_service.list_documents("resources")
    sources = firebase_service.list_documents("sources")
    gov_sources = firebase_service.list_documents("government_sources")
    downloads = firebase_service.list_documents("resource_downloads")
    updates = firebase_service.list_documents("resource_updates")
    ai_cfg = firebase_service.get_document("ai_settings", "active") or {}

    return {
        "users": {
            "total": len(users),
            "active": sum(1 for u in users if u.get("account_status", "active") == "active"),
        },
        "sources": {
            "total": len(sources) + len(gov_sources),
            "active": sum(1 for s in sources if s.get("is_active", True))
            + sum(1 for s in gov_sources if s.get("is_published") and s.get("is_verified")),
        },
        "resources": {
            "total": len(resources),
            "published": sum(1 for r in resources if r.get("resource_status") == ResourceStatus.PUBLISHED.value),
            "draft": sum(1 for r in resources if r.get("resource_status") == ResourceStatus.DRAFT.value),
            "pending_verification": sum(
                1 for r in resources if r.get("resource_status") == ResourceStatus.PENDING_VERIFICATION.value
            ),
            "verified": sum(1 for r in resources if r.get("verification_status") == VerificationStatus.VERIFIED.value),
            "rejected": sum(1 for r in resources if r.get("resource_status") == ResourceStatus.REJECTED.value),
            "archived": sum(1 for r in resources if r.get("resource_status") == ResourceStatus.ARCHIVED.value),
            "hosted_files": sum(1 for r in resources if r.get("download_origin") == "official_hosted"),
        },
        "downloads": {
            "total": len(downloads),
            "successful": sum(1 for d in downloads if d.get("download_status") in ("completed", "confirmed")),
            "failed": sum(1 for d in downloads if d.get("download_status") == "failed"),
        },
        "updates_count": len(updates),
        "ai": {
            "enabled": bool(ai_cfg.get("enabled", False)),
            "provider": ai_cfg.get("provider", "fallback"),
            "model": ai_cfg.get("model", "not-configured"),
        },
        "gis_modules": {
            "toposheets": len(firebase_service.list_documents("toposheets")),
            "gis_datasets": len(firebase_service.list_documents("gis_datasets")),
            "government_documents": len(firebase_service.list_documents("government_documents")),
            "satellite_products": len(firebase_service.list_documents("satellite_products")),
            "map_gallery": len(firebase_service.list_documents("map_gallery")),
            "administrative_boundaries": len(firebase_service.list_documents("administrative_boundaries")),
            "forest_environment": len(firebase_service.list_documents("forest_environment_metadata")),
            "data_gov_in": len(firebase_service.list_documents("data_gov_in_metadata")),
        },
    }


@router.get("/dashboard/pending-tasks")
async def get_pending_tasks():
    """Return real pending verification tasks without fabricating items."""
    resources = firebase_service.list_documents("resources")
    pending_res = [
        {
            "id": r.get("id"),
            "title": r.get("title"),
            "category": r.get("category"),
            "status": r.get("resource_status"),
            "href": f"/admin/resources/{r.get('id')}",
            "updated_at": r.get("updated_at"),
        }
        for r in resources
        if r.get("resource_status") in (ResourceStatus.DRAFT.value, ResourceStatus.PENDING_VERIFICATION.value)
    ][:20]
    gov_sources = firebase_service.list_documents("government_sources")
    pending_sources = [
        {
            "id": s.get("source_id"),
            "title": s.get("source_name"),
            "department": s.get("department_name"),
            "status": s.get("status"),
            "href": "/admin/government-connectors/sources",
        }
        for s in gov_sources
        if not s.get("is_verified")
    ][:20]
    return {"pending_resources": pending_res, "pending_sources": pending_sources}


@router.get("/dashboard/notifications")
async def get_admin_notifications(actor: Dict[str, Any] = Depends(require_admin)):
    """Derive real operational notifications from current system state."""
    reads = firebase_service.get_document("admin_notification_reads", actor["uid"]) or {}
    read_ids = set(reads.get("read_ids") or [])
    notifications: List[Dict[str, Any]] = []

    resources = firebase_service.list_documents("resources")
    for r in resources:
        if r.get("resource_status") == ResourceStatus.PENDING_VERIFICATION.value:
            nid = f"pending-res-{r.get('id')}"
            notifications.append(
                {
                    "id": nid,
                    "title": f"Resource awaiting verification: {r.get('title')}",
                    "module": "Resource Catalogue",
                    "href": f"/admin/resources/{r.get('id')}",
                    "timestamp": r.get("updated_at"),
                    "read": nid in read_ids,
                }
            )
        elif r.get("verification_status") == VerificationStatus.UNREACHABLE.value:
            nid = f"unreach-res-{r.get('id')}"
            notifications.append(
                {
                    "id": nid,
                    "title": f"Unreachable source URL detected: {r.get('title')}",
                    "module": "Download Verification",
                    "href": f"/admin/resources/{r.get('id')}",
                    "timestamp": r.get("updated_at"),
                    "read": nid in read_ids,
                }
            )
    return notifications[:25]


@router.post("/dashboard/notifications/{notification_id}/read")
async def mark_notification_read(notification_id: str, actor: Dict[str, Any] = Depends(require_admin)):
    reads = firebase_service.get_document("admin_notification_reads", actor["uid"]) or {"read_ids": []}
    read_ids = set(reads.get("read_ids") or [])
    read_ids.add(notification_id)
    firebase_service.set_document("admin_notification_reads", actor["uid"], {"read_ids": sorted(read_ids)})
    return {"notification_id": notification_id, "read": True}


@router.get("/dashboard/system-status")
async def get_system_status():
    """Report actual backend service health without fabricating metrics."""
    ai_cfg = firebase_service.get_document("ai_settings", "active") or {}
    try:
        import shapely  # noqa: F401
        shapely_ok = True
    except ImportError:
        shapely_ok = False
    return {
        "firebase_admin_initialized": firebase_service.is_initialized,
        "shapely_gis_available": shapely_ok,
        "ai_provider": ai_cfg.get("provider", "fallback"),
        "ai_enabled": bool(ai_cfg.get("enabled", False)),
    }


@router.get("/activity-logs")
async def get_activity_logs(limit: int = Query(default=30, ge=1, le=100)):
    """Combine non-sensitive resource updates and role audit logs."""
    updates = firebase_service.list_documents("resource_updates")
    audits = firebase_service.list_documents("role_audit_logs")
    combined: List[Dict[str, Any]] = []
    for u in updates:
        combined.append(
            {
                "id": u.get("update_id"),
                "actor": u.get("updated_by", "admin"),
                "action": "resource_update",
                "module": "Resource Catalogue",
                "target_id": u.get("resource_id"),
                "details": u.get("update_description"),
                "timestamp": u.get("updated_at"),
            }
        )
    for a in audits:
        combined.append(
            {
                "id": a.get("log_id"),
                "actor": a.get("actor_uid", "super_admin"),
                "action": "role_assignment",
                "module": "User Management",
                "target_id": a.get("target_uid"),
                "details": f"Role changed from {a.get('previous_role')} to {a.get('new_role')}",
                "timestamp": a.get("timestamp"),
            }
        )
    combined.sort(key=lambda item: str(item.get("timestamp") or ""), reverse=True)
    return combined[:limit]


@router.get("/search")
async def admin_global_search(
    q: str = Query(..., min_length=1),
    actor: Dict[str, Any] = Depends(require_admin),
):
    """Search across resources, government sources, and users (for super_admin)."""
    term = q.strip().lower()
    resources, _ = catalogue_service.list_resources(q=q, public_only=False, page_size=15)
    sources = [
        s
        for s in firebase_service.list_documents("government_sources")
        if term in str(s.get("source_name", "")).lower() or term in str(s.get("department_name", "")).lower()
    ][:10]
    users = []
    if actor.get("role") == "super_admin" or actor.get("super_admin"):
        users = [
            {"uid": u.get("uid"), "full_name": u.get("full_name"), "email": u.get("email"), "role": u.get("role")}
            for u in firebase_service.list_documents("users")
            if term in str(u.get("email", "")).lower() or term in str(u.get("full_name", "")).lower()
        ][:10]
    return {
        "resources": [{"id": r.id, "title": r.title, "category": r.category, "status": r.resource_status} for r in resources],
        "sources": [{"id": s.get("source_id"), "name": s.get("source_name"), "department": s.get("department_name")} for s in sources],
        "users": users,
    }


# ------------------------------------------------------------------
# Prompt 33: Metadata Completeness, History, Duplicates, Versions, Reject
# ------------------------------------------------------------------
@router.get("/resources/{resource_id}/metadata-completeness")
async def get_resource_metadata_completeness(resource_id: str):
    """Calculate actual metadata completeness for a catalogue resource."""
    res = catalogue_service.get_resource(resource_id, public_only=False)
    checks = {
        "title": bool(res.title),
        "description": bool(res.description),
        "source_agency": bool(res.source_agency),
        "original_url": bool(res.original_url),
        "licence": bool(res.licence and res.licence != "Licence information not verified."),
        "geographic_coverage": bool(res.geographic_coverage or res.state or res.district),
        "file_format": bool(res.file_format),
        "publication_date": bool(res.publication_date),
    }
    present = [k for k, ok in checks.items() if ok]
    missing = [k for k, ok in checks.items() if not ok]
    pct = round((len(present) / len(checks)) * 100)
    return {
        "resource_id": resource_id,
        "completeness_percent": pct,
        "present_fields": present,
        "missing_fields": missing,
    }


@router.get("/resources/{resource_id}/metadata-history")
async def get_resource_metadata_history(resource_id: str):
    catalogue_service.get_resource(resource_id, public_only=False)
    updates = [
        u for u in firebase_service.list_documents("resource_updates")
        if u.get("resource_id") == resource_id
    ]
    updates.sort(key=lambda u: str(u.get("updated_at") or ""), reverse=True)
    return updates


@router.get("/resources/{resource_id}/duplicates")
async def detect_resource_duplicates(resource_id: str):
    """Warn administrators of potential duplicate catalogue records by title or URL."""
    target = catalogue_service.get_resource(resource_id, public_only=False)
    t_title = target.title.strip().lower()
    t_url = str(target.original_url).strip().lower()
    all_docs = firebase_service.list_documents("resources")
    matches = []
    for d in all_docs:
        if d.get("id") == resource_id:
            continue
        same_title = str(d.get("title") or "").strip().lower() == t_title
        same_url = str(d.get("original_url") or "").strip().lower() == t_url
        if same_title or same_url:
            matches.append(
                {
                    "id": d.get("id"),
                    "title": d.get("title"),
                    "original_url": d.get("original_url"),
                    "resource_status": d.get("resource_status"),
                    "match_reason": "title_and_url" if (same_title and same_url) else ("title" if same_title else "url"),
                }
            )
    return {"resource_id": resource_id, "potential_duplicates": matches}


@router.get("/resources/{resource_id}/versions")
async def list_resource_versions(resource_id: str):
    catalogue_service.get_resource(resource_id, public_only=False)
    docs = [
        d for d in firebase_service.list_documents("resource_versions")
        if d.get("resource_id") == resource_id
    ]
    docs.sort(key=lambda d: str(d.get("created_at") or ""), reverse=True)
    return docs


@router.post("/resources/{resource_id}/versions", status_code=status.HTTP_201_CREATED)
async def create_resource_version(
    resource_id: str,
    version_number: str = Query(..., min_length=1),
    change_summary: str = Query(..., min_length=2),
    file_reference: Optional[str] = Query(default=None),
    actor: Dict[str, Any] = Depends(require_admin),
):
    from datetime import datetime, timezone
    from uuid import uuid4

    catalogue_service.get_resource(resource_id, public_only=False)
    vid = f"rver-{uuid4().hex[:10]}"
    doc = {
        "version_id": vid,
        "resource_id": resource_id,
        "version_number": version_number,
        "change_summary": change_summary,
        "file_reference": file_reference,
        "uploaded_by": actor["uid"],
        "verification_status": "pending",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    firebase_service.set_document("resource_versions", vid, doc)
    catalogue_service.update_resource(
        resource_id,
        CatalogueResourceUpdate(version=version_number, update_description=f"Registered version {version_number}: {change_summary}"),
        actor_uid=actor["uid"],
    )
    return doc


@router.post("/resources/{resource_id}/reject", response_model=CatalogueResource)
async def reject_resource(
    resource_id: str,
    reason: str = Query(..., min_length=2),
    actor: Dict[str, Any] = Depends(require_admin),
):
    catalogue_service.manual_verify(
        resource_id=resource_id,
        status=VerificationStatus.REJECTED,
        notes=reason,
        actor_uid=actor["uid"],
    )
    return catalogue_service.update_resource(
        resource_id,
        CatalogueResourceUpdate(resource_status=ResourceStatus.REJECTED, update_description=f"Rejected: {reason}"),
        actor_uid=actor["uid"],
    )
