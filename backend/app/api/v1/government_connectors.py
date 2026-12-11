from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Query, UploadFile, status

from app.core.security import require_admin, require_super_admin
from app.models.government_connector import (
    ApiConfigCreate,
    ApiConfigRecord,
    ApiConfigUpdate,
    ConnectorDashboardStats,
    DepartmentCreate,
    DepartmentRecord,
    DepartmentUpdate,
    GovSourceCreate,
    GovSourceRecord,
    GovSourceUpdate,
    MapServiceCreate,
    MapServiceRecord,
    MapServiceUpdate,
    SourceVersionRecord,
    SyncHistoryRecord,
    WebsiteCreate,
    WebsiteRecord,
    WebsiteUpdate,
)
from app.models.resource import CatalogueResource, CatalogueResourceCreate, CatalogueResourceUpdate
from app.services.catalogue_service import catalogue_service
from app.services.government_connector_service import government_connector_service

public_router = APIRouter(tags=["Public Government Sources Directory"])
admin_router = APIRouter(
    prefix="/admin",
    tags=["Admin Government Connectors"],
    dependencies=[Depends(require_admin)],
)


# ------------------------------------------------------------------
# Public Endpoints (Published & Verified Only)
# ------------------------------------------------------------------
@public_router.get("/government-sources", response_model=List[GovSourceRecord])
def public_list_government_sources(
    q: Optional[str] = None,
    government_level: Optional[str] = None,
    state: Optional[str] = None,
    category: Optional[str] = None,
) -> List[GovSourceRecord]:
    return government_connector_service.list_gov_sources(
        q=q,
        government_level=government_level,
        state=state,
        category=category,
        public_only=True,
    )


@public_router.get("/government-sources/{source_id}", response_model=GovSourceRecord)
def public_get_government_source(source_id: str) -> GovSourceRecord:
    return government_connector_service.get_gov_source(source_id, public_only=True)


@public_router.get("/government-sources/{source_id}/resources", response_model=List[CatalogueResource])
def public_list_source_resources(source_id: str) -> List[CatalogueResource]:
    government_connector_service.get_gov_source(source_id, public_only=True)
    items, _ = catalogue_service.list_resources(source_id=source_id, public_only=True, page_size=100)
    return items


@public_router.get("/government-departments", response_model=List[DepartmentRecord])
def public_list_departments() -> List[DepartmentRecord]:
    return government_connector_service.list_departments(active_only=True)


@public_router.get("/government-websites", response_model=List[WebsiteRecord])
def public_list_websites() -> List[WebsiteRecord]:
    return government_connector_service.list_websites(public_only=True)


@public_router.get("/government-map-services", response_model=List[MapServiceRecord])
def public_list_map_services(source_id: Optional[str] = None) -> List[MapServiceRecord]:
    return government_connector_service.list_map_services(source_id=source_id, public_only=True)


@public_router.get("/government-apis", response_model=List[ApiConfigRecord])
def public_list_approved_apis(source_id: Optional[str] = None) -> List[ApiConfigRecord]:
    return government_connector_service.list_api_configs(source_id=source_id, public_only=True)


# ------------------------------------------------------------------
# Admin Dashboard & Management Endpoints
# ------------------------------------------------------------------
@admin_router.get("/government-connectors/stats", response_model=ConnectorDashboardStats)
def admin_connector_stats() -> ConnectorDashboardStats:
    return government_connector_service.get_dashboard_stats()


# Departments
@admin_router.get("/government-departments", response_model=List[DepartmentRecord])
def admin_list_departments() -> List[DepartmentRecord]:
    return government_connector_service.list_departments(active_only=False)


@admin_router.post("/government-departments", response_model=DepartmentRecord, status_code=status.HTTP_201_CREATED)
def admin_create_department(
    payload: DepartmentCreate,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> DepartmentRecord:
    return government_connector_service.create_department(payload, str(current_user.get("uid", "admin")))


@admin_router.put("/government-departments/{department_id}", response_model=DepartmentRecord)
def admin_update_department(department_id: str, payload: DepartmentUpdate) -> DepartmentRecord:
    return government_connector_service.update_department(department_id, payload)


# Websites
@admin_router.get("/government-websites", response_model=List[WebsiteRecord])
def admin_list_websites() -> List[WebsiteRecord]:
    return government_connector_service.list_websites(public_only=False)


@admin_router.post("/government-websites", response_model=WebsiteRecord, status_code=status.HTTP_201_CREATED)
def admin_create_website(
    payload: WebsiteCreate,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> WebsiteRecord:
    return government_connector_service.create_website(payload, str(current_user.get("uid", "admin")))


@admin_router.put("/government-websites/{website_id}", response_model=WebsiteRecord)
def admin_update_website(website_id: str, payload: WebsiteUpdate) -> WebsiteRecord:
    return government_connector_service.update_website(website_id, payload)


@admin_router.post("/government-websites/{website_id}/verify", response_model=WebsiteRecord)
def admin_verify_website(
    website_id: str,
    publish: bool = Query(default=True),
    current_user: Dict[str, Any] = Depends(require_super_admin),
) -> WebsiteRecord:
    return government_connector_service.verify_website(website_id, str(current_user.get("uid", "admin")), publish=publish)


# Government Sources
@admin_router.get("/government-sources", response_model=List[GovSourceRecord])
def admin_list_sources(
    q: Optional[str] = None,
    government_level: Optional[str] = None,
    state: Optional[str] = None,
) -> List[GovSourceRecord]:
    return government_connector_service.list_gov_sources(
        q=q, government_level=government_level, state=state, public_only=False
    )


@admin_router.post("/government-sources", response_model=GovSourceRecord, status_code=status.HTTP_201_CREATED)
def admin_create_source(
    payload: GovSourceCreate,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> GovSourceRecord:
    return government_connector_service.create_gov_source(payload, str(current_user.get("uid", "admin")))


@admin_router.put("/government-sources/{source_id}", response_model=GovSourceRecord)
def admin_update_source(
    source_id: str,
    payload: GovSourceUpdate,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> GovSourceRecord:
    return government_connector_service.update_gov_source(source_id, payload, str(current_user.get("uid", "admin")))


@admin_router.post("/government-sources/{source_id}/verify", response_model=GovSourceRecord)
def admin_verify_source(
    source_id: str,
    current_user: Dict[str, Any] = Depends(require_super_admin),
) -> GovSourceRecord:
    return government_connector_service.verify_gov_source(source_id, str(current_user.get("uid", "admin")))


@admin_router.post("/government-sources/{source_id}/publish", response_model=GovSourceRecord)
def admin_publish_source(
    source_id: str,
    _super: Dict[str, Any] = Depends(require_super_admin),
) -> GovSourceRecord:
    return government_connector_service.publish_gov_source(source_id)


# API Configs
@admin_router.get("/government-api-configs", response_model=List[ApiConfigRecord])
def admin_list_api_configs() -> List[ApiConfigRecord]:
    return government_connector_service.list_api_configs(public_only=False)


@admin_router.post("/government-api-configs", response_model=ApiConfigRecord, status_code=status.HTTP_201_CREATED)
def admin_create_api_config(
    payload: ApiConfigCreate,
    current_user: Dict[str, Any] = Depends(require_super_admin),
) -> ApiConfigRecord:
    return government_connector_service.create_api_config(payload, str(current_user.get("uid", "admin")))


@admin_router.put("/government-api-configs/{api_id}", response_model=ApiConfigRecord)
def admin_update_api_config(
    api_id: str,
    payload: ApiConfigUpdate,
    _super: Dict[str, Any] = Depends(require_super_admin),
) -> ApiConfigRecord:
    return government_connector_service.update_api_config(api_id, payload)


@admin_router.post("/government-api-configs/{api_id}/sync", response_model=SyncHistoryRecord)
async def admin_sync_api_config(
    api_id: str,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> SyncHistoryRecord:
    return await government_connector_service.sync_api_config(api_id, str(current_user.get("uid", "admin")))


# Map Services (WMS / WMTS / WFS)
@admin_router.get("/government-map-services", response_model=List[MapServiceRecord])
def admin_list_map_services() -> List[MapServiceRecord]:
    return government_connector_service.list_map_services(public_only=False)


@admin_router.post("/government-map-services", response_model=MapServiceRecord, status_code=status.HTTP_201_CREATED)
def admin_create_map_service(
    payload: MapServiceCreate,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> MapServiceRecord:
    return government_connector_service.create_map_service(payload, str(current_user.get("uid", "admin")))


@admin_router.put("/government-map-services/{service_id}", response_model=MapServiceRecord)
def admin_update_map_service(service_id: str, payload: MapServiceUpdate) -> MapServiceRecord:
    return government_connector_service.update_map_service(service_id, payload)


@admin_router.post("/government-map-services/{service_id}/inspect", response_model=MapServiceRecord)
async def admin_inspect_map_service(service_id: str) -> MapServiceRecord:
    return await government_connector_service.inspect_map_service(service_id)


@admin_router.post("/government-map-services/{service_id}/verify", response_model=MapServiceRecord)
def admin_verify_map_service(
    service_id: str,
    publish: bool = Query(default=True),
    current_user: Dict[str, Any] = Depends(require_super_admin),
) -> MapServiceRecord:
    return government_connector_service.verify_and_publish_map_service(
        service_id, str(current_user.get("uid", "admin")), publish=publish
    )


# Manual Resource Addition & File Upload (Integrated with Central Resource Catalogue)
@admin_router.post("/government-resources", response_model=CatalogueResource, status_code=status.HTTP_201_CREATED)
def admin_create_manual_resource(
    payload: CatalogueResourceCreate,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> CatalogueResource:
    return government_connector_service.create_manual_resource(payload, str(current_user.get("uid", "admin")))


@admin_router.post("/government-resources/{resource_id}/upload", response_model=CatalogueResource)
async def admin_upload_resource_file(
    resource_id: str,
    file: UploadFile = File(...),
    current_user: Dict[str, Any] = Depends(require_admin),
) -> CatalogueResource:
    return await government_connector_service.upload_resource_file(
        resource_id, file, str(current_user.get("uid", "admin"))
    )


@admin_router.post("/government-resources/{resource_id}/update", response_model=CatalogueResource)
def admin_update_manual_resource(
    resource_id: str,
    payload: CatalogueResourceUpdate,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> CatalogueResource:
    return government_connector_service.update_manual_resource(
        resource_id, payload, str(current_user.get("uid", "admin"))
    )


# Sync History & Versions
@admin_router.get("/source-sync-history", response_model=List[SyncHistoryRecord])
def admin_list_sync_history() -> List[SyncHistoryRecord]:
    return government_connector_service.list_sync_history()


@admin_router.get("/source-versions", response_model=List[SourceVersionRecord])
def admin_list_versions(target_id: Optional[str] = None) -> List[SourceVersionRecord]:
    return government_connector_service.list_versions(target_id=target_id)
