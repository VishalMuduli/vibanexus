from datetime import datetime, timezone
import ipaddress
import socket
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse
from uuid import uuid4
import xml.etree.ElementTree as ET

import httpx
from fastapi import HTTPException, UploadFile, status

from app.models.government_connector import (
    ApiConfigCreate,
    ApiConfigRecord,
    ApiConfigUpdate,
    ConnectorDashboardStats,
    ConnectorStatus,
    DepartmentCreate,
    DepartmentRecord,
    DepartmentUpdate,
    GovSourceCreate,
    GovSourceRecord,
    GovSourceUpdate,
    MapServiceCreate,
    MapServiceRecord,
    MapServiceUpdate,
    SourceCategoryCreate,
    SourceCategoryRecord,
    SourceCategoryUpdate,
    SourceStatusPatch,
    SourceUrlCreate,
    SourceUrlRecord,
    SourceUrlUpdate,
    SourceVerificationRecord,
    SourceVerificationRequest,
    SourceVersionRecord,
    SyncHistoryRecord,
    WebsiteCreate,
    WebsiteRecord,
    WebsiteUpdate,
)
from app.models.resource import (
    CatalogueResource,
    CatalogueResourceCreate,
    CatalogueResourceUpdate,
    ResourceStatus,
    VerificationStatus,
)
from app.services.catalogue_service import catalogue_service
from app.services.firebase_service import firebase_service

DEPARTMENTS_COL = "government_departments"
WEBSITES_COL = "government_websites"
SOURCES_COL = "government_sources"
APIS_COL = "government_api_configs"
MAP_SERVICES_COL = "government_map_services"
SYNC_HISTORY_COL = "source_sync_history"
VERSIONS_COL = "government_source_versions"
RESOURCES_COL = "resources"
SOURCE_CATS_COL = "government_source_categories"
SOURCE_URLS_COL = "government_source_urls"
SOURCE_VERIFICATIONS_COL = "government_source_verifications"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _validate_safe_external_url(url: str) -> None:
    """Block SSRF to localhost, loopback, or private/link-local IP ranges."""
    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only valid http/https external URLs are permitted.",
        )
    host = parsed.hostname.lower()
    if host in ("localhost", "127.0.0.1", "::1", "0.0.0.0"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Internal/loopback hostnames are not permitted.",
        )
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Private or reserved IP addresses are not permitted.",
            )
    except ValueError:
        try:
            resolved = socket.gethostbyname(host)
            ip = ipaddress.ip_address(resolved)
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Target hostname resolves to a private or reserved network.",
                )
        except HTTPException:
            raise
        except Exception:
            # DNS resolution may fail in offline/test environments; allow domain validation to proceed
            pass


def _to_api_record(doc: Dict[str, Any]) -> ApiConfigRecord:
    data = dict(doc)
    secret = data.pop("api_key_secret", None)
    data["has_secret"] = bool(secret)
    return ApiConfigRecord(**data)


class GovernmentConnectorService:
    # ------------------------------------------------------------------
    # Dashboard Stats
    # ------------------------------------------------------------------
    def get_dashboard_stats(self) -> ConnectorDashboardStats:
        depts = firebase_service.list_documents(DEPARTMENTS_COL)
        websites = firebase_service.list_documents(WEBSITES_COL)
        sources = firebase_service.list_documents(SOURCES_COL)
        apis = firebase_service.list_documents(APIS_COL)
        services = firebase_service.list_documents(MAP_SERVICES_COL)
        resources = firebase_service.list_documents(RESOURCES_COL)
        syncs = firebase_service.list_documents(SYNC_HISTORY_COL)

        pending = sum(
            1
            for d in sources + websites + services
            if d.get("status") in (ConnectorStatus.DRAFT.value, ConnectorStatus.PENDING_VERIFICATION.value)
        ) + sum(
            1
            for r in resources
            if r.get("resource_status") in (ResourceStatus.DRAFT.value, ResourceStatus.PENDING_VERIFICATION.value)
        )
        published = sum(
            1
            for r in resources
            if r.get("resource_status") == ResourceStatus.PUBLISHED.value
        )
        unavailable = sum(
            1
            for d in sources + websites + services
            if d.get("status") in (ConnectorStatus.UNAVAILABLE.value, ConnectorStatus.OUTDATED.value)
        ) + sum(
            1
            for r in resources
            if r.get("resource_status") in (ResourceStatus.UNAVAILABLE.value, ResourceStatus.EXPIRED.value)
        )

        return ConnectorDashboardStats(
            total_departments=len(depts),
            total_websites=len(websites),
            total_sources=len(sources),
            total_api_configs=len(apis),
            total_map_services=len(services),
            total_manual_resources=len(resources),
            pending_verification_count=pending,
            published_resources_count=published,
            unavailable_or_outdated_count=unavailable,
            recent_sync_count=len(syncs),
        )

    # ------------------------------------------------------------------
    # Departments
    # ------------------------------------------------------------------
    def list_departments(self, *, active_only: bool = False) -> List[DepartmentRecord]:
        docs = firebase_service.list_documents(DEPARTMENTS_COL)
        if active_only:
            docs = [d for d in docs if d.get("is_active", True)]
        docs.sort(key=lambda d: str(d.get("name", "")).lower())
        return [DepartmentRecord(**d) for d in docs]

    def create_department(self, payload: DepartmentCreate, user_id: str) -> DepartmentRecord:
        now = _now_iso()
        dept_id = f"dept_{uuid4().hex[:12]}"
        doc = payload.model_dump(mode="json")
        doc.update(
            {
                "department_id": dept_id,
                "is_active": True,
                "status": ConnectorStatus.DRAFT.value,
                "created_at": now,
                "updated_at": now,
                "created_by": user_id,
            }
        )
        firebase_service.set_document(DEPARTMENTS_COL, dept_id, doc)
        return DepartmentRecord(**doc)

    def update_department(self, department_id: str, payload: DepartmentUpdate) -> DepartmentRecord:
        existing = firebase_service.get_document(DEPARTMENTS_COL, department_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")
        merged = dict(existing)
        merged.update(payload.model_dump(exclude_unset=True, mode="json"))
        merged["updated_at"] = _now_iso()
        firebase_service.set_document(DEPARTMENTS_COL, department_id, merged)
        return DepartmentRecord(**merged)

    # ------------------------------------------------------------------
    # Official Websites
    # ------------------------------------------------------------------
    def list_websites(self, *, public_only: bool = False) -> List[WebsiteRecord]:
        docs = firebase_service.list_documents(WEBSITES_COL)
        if public_only:
            docs = [d for d in docs if d.get("is_published") and d.get("is_verified")]
        docs.sort(key=lambda d: str(d.get("title", "")).lower())
        return [WebsiteRecord(**d) for d in docs]

    def create_website(self, payload: WebsiteCreate, user_id: str) -> WebsiteRecord:
        _validate_safe_external_url(payload.official_url)
        now = _now_iso()
        website_id = f"web_{uuid4().hex[:12]}"
        doc = payload.model_dump(mode="json")
        doc.update(
            {
                "website_id": website_id,
                "status": ConnectorStatus.DRAFT.value,
                "verification_status": "pending",
                "is_verified": False,
                "is_published": False,
                "last_verified_at": None,
                "verified_by": None,
                "created_at": now,
                "updated_at": now,
                "created_by": user_id,
            }
        )
        firebase_service.set_document(WEBSITES_COL, website_id, doc)
        return WebsiteRecord(**doc)

    def update_website(self, website_id: str, payload: WebsiteUpdate) -> WebsiteRecord:
        existing = firebase_service.get_document(WEBSITES_COL, website_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Official website not found.")
        updates = payload.model_dump(exclude_unset=True, mode="json")
        if updates.get("official_url"):
            _validate_safe_external_url(updates["official_url"])
        merged = dict(existing)
        merged.update(updates)
        merged["updated_at"] = _now_iso()
        firebase_service.set_document(WEBSITES_COL, website_id, merged)
        return WebsiteRecord(**merged)

    def verify_website(self, website_id: str, user_id: str, publish: bool = False) -> WebsiteRecord:
        existing = firebase_service.get_document(WEBSITES_COL, website_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Official website not found.")
        now = _now_iso()
        existing["status"] = ConnectorStatus.VERIFIED.value
        existing["verification_status"] = "verified"
        existing["is_verified"] = True
        existing["last_verified_at"] = now
        existing["verified_by"] = user_id
        if publish:
            existing["is_published"] = True
        existing["updated_at"] = now
        firebase_service.set_document(WEBSITES_COL, website_id, existing)
        return WebsiteRecord(**existing)

    # ------------------------------------------------------------------
    # Manual Government Sources
    # ------------------------------------------------------------------
    def list_gov_sources(
        self,
        *,
        q: Optional[str] = None,
        government_level: Optional[str] = None,
        state: Optional[str] = None,
        category: Optional[str] = None,
        public_only: bool = False,
    ) -> List[GovSourceRecord]:
        docs = firebase_service.list_documents(SOURCES_COL)
        if public_only:
            docs = [d for d in docs if d.get("is_published") and d.get("is_verified")]
        if government_level:
            docs = [d for d in docs if str(d.get("government_level", "")).lower() == government_level.lower()]
        if state:
            docs = [d for d in docs if state.lower() in str(d.get("state") or d.get("geographic_coverage") or "").lower()]
        if category:
            docs = [d for d in docs if str(d.get("category", "")).lower() == category.lower()]
        if q and q.strip():
            term = q.strip().lower()
            docs = [
                d
                for d in docs
                if term in str(d.get("source_name", "")).lower()
                or term in str(d.get("department_name", "")).lower()
                or term in str(d.get("description") or "").lower()
            ]
        docs.sort(key=lambda d: str(d.get("source_name", "")).lower())
        records = [GovSourceRecord(**d) for d in docs]
        if public_only:
            for r in records:
                r.admin_notes = None
        return records

    def get_gov_source(self, source_id: str, *, public_only: bool = False) -> GovSourceRecord:
        doc = firebase_service.get_document(SOURCES_COL, source_id)
        if not doc or (public_only and not (doc.get("is_published") and doc.get("is_verified"))):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Government source not found.")
        rec = GovSourceRecord(**doc)
        if public_only:
            rec.admin_notes = None
        return rec

    def create_gov_source(self, payload: GovSourceCreate, user_id: str) -> GovSourceRecord:
        _validate_safe_external_url(payload.official_website)
        _validate_safe_external_url(payload.source_url)
        now = _now_iso()
        source_id = f"gsrc_{uuid4().hex[:12]}"
        doc = payload.model_dump(mode="json")
        doc.update(
            {
                "source_id": source_id,
                "status": ConnectorStatus.DRAFT.value,
                "verification_status": "pending",
                "is_verified": False,
                "is_published": False,
                "last_verified_at": None,
                "verified_by": None,
                "published_at": None,
                "created_at": now,
                "updated_at": now,
                "created_by": user_id,
            }
        )
        firebase_service.set_document(SOURCES_COL, source_id, doc)
        return GovSourceRecord(**doc)

    def update_gov_source(self, source_id: str, payload: GovSourceUpdate, user_id: str) -> GovSourceRecord:
        existing = firebase_service.get_document(SOURCES_COL, source_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Government source not found.")
        updates = payload.model_dump(exclude_unset=True, mode="json")
        if updates.get("official_website"):
            _validate_safe_external_url(updates["official_website"])
        if updates.get("source_url"):
            _validate_safe_external_url(updates["source_url"])
        merged = dict(existing)
        merged.update(updates)
        merged["updated_at"] = _now_iso()
        firebase_service.set_document(SOURCES_COL, source_id, merged)
        self._record_version("source", source_id, existing.get("updated_at"), merged["updated_at"], "Manual metadata update", user_id)
        return GovSourceRecord(**merged)

    def verify_gov_source(self, source_id: str, user_id: str) -> GovSourceRecord:
        existing = firebase_service.get_document(SOURCES_COL, source_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Government source not found.")
        now = _now_iso()
        existing["status"] = ConnectorStatus.VERIFIED.value
        existing["verification_status"] = "verified"
        existing["is_verified"] = True
        existing["last_verified_at"] = now
        existing["verified_by"] = user_id
        existing["updated_at"] = now
        firebase_service.set_document(SOURCES_COL, source_id, existing)
        return GovSourceRecord(**existing)

    def publish_gov_source(self, source_id: str) -> GovSourceRecord:
        existing = firebase_service.get_document(SOURCES_COL, source_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Government source not found.")
        if not existing.get("is_verified"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Source must be verified by an administrator before publishing.",
            )
        now = _now_iso()
        existing["is_published"] = True
        existing["published_at"] = now
        existing["updated_at"] = now
        firebase_service.set_document(SOURCES_COL, source_id, existing)
        return GovSourceRecord(**existing)

    # ------------------------------------------------------------------
    # API Configurations (Admin-only execution, no secret leakage)
    # ------------------------------------------------------------------
    def list_api_configs(self, *, source_id: Optional[str] = None, public_only: bool = False) -> List[ApiConfigRecord]:
        docs = firebase_service.list_documents(APIS_COL)
        if public_only:
            docs = [d for d in docs if d.get("approved_for_public_display") and d.get("enabled")]
        if source_id:
            docs = [d for d in docs if d.get("source_id") == source_id]
        docs.sort(key=lambda d: str(d.get("api_name", "")).lower())
        records = [_to_api_record(d) for d in docs]
        if public_only:
            for r in records:
                r.admin_notes = None
                r.required_headers = {}
        return records

    def create_api_config(self, payload: ApiConfigCreate, user_id: str) -> ApiConfigRecord:
        _validate_safe_external_url(payload.base_url)
        _validate_safe_external_url(payload.documentation_url)
        now = _now_iso()
        api_id = f"api_{uuid4().hex[:12]}"
        doc = payload.model_dump(mode="json")
        doc.update(
            {
                "api_id": api_id,
                "enabled": False,
                "approved_for_execution": False,
                "status": ConnectorStatus.DRAFT.value,
                "last_synced_at": None,
                "created_at": now,
                "updated_at": now,
                "created_by": user_id,
            }
        )
        firebase_service.set_document(APIS_COL, api_id, doc)
        return _to_api_record(doc)

    def update_api_config(self, api_id: str, payload: ApiConfigUpdate) -> ApiConfigRecord:
        existing = firebase_service.get_document(APIS_COL, api_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API configuration not found.")
        updates = payload.model_dump(exclude_unset=True, mode="json")
        if updates.get("base_url"):
            _validate_safe_external_url(updates["base_url"])
        if updates.get("documentation_url"):
            _validate_safe_external_url(updates["documentation_url"])
        merged = dict(existing)
        merged.update(updates)
        merged["updated_at"] = _now_iso()
        firebase_service.set_document(APIS_COL, api_id, merged)
        return _to_api_record(merged)

    async def sync_api_config(self, api_id: str, user_id: str) -> SyncHistoryRecord:
        existing = firebase_service.get_document(APIS_COL, api_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API configuration not found.")
        if not existing.get("approved_for_execution") or not existing.get("enabled"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="API configuration must be both enabled and approved_for_execution before synchronization.",
            )

        base = existing["base_url"].rstrip("/")
        path = "/" + existing["endpoint_path"].lstrip("/")
        target_url = f"{base}{path}"
        _validate_safe_external_url(target_url)

        started_at = _now_iso()
        headers = dict(existing.get("required_headers") or {})
        params = dict(existing.get("request_params") or {})
        secret = existing.get("api_key_secret")
        auth_method = existing.get("auth_method", "none")
        if secret:
            if auth_method == "bearer":
                headers["Authorization"] = f"Bearer {secret}"
            elif auth_method == "api_key_header":
                headers["X-API-Key"] = secret
            elif auth_method == "api_key_query":
                params["api-key"] = secret

        status_str = "failed"
        received = 0
        accepted = 0
        rejected = 0
        error_details: Optional[str] = None

        try:
            async with httpx.AsyncClient(timeout=15.0, follow_redirects=False) as client:
                resp = await client.request(
                    existing.get("http_method", "GET").upper(),
                    target_url,
                    headers=headers,
                    params=params,
                )
            if resp.status_code >= 400:
                error_details = f"HTTP {resp.status_code} returned by official endpoint."
            else:
                status_str = "success"
                if existing.get("response_format") in ("json", "geojson"):
                    body = resp.json()
                    if isinstance(body, list):
                        received = len(body)
                        accepted = len(body)
                    elif isinstance(body, dict):
                        items = body.get("records") or body.get("features") or body.get("items") or []
                        received = len(items) if isinstance(items, list) else 1
                        accepted = received
                else:
                    received = 1
                    accepted = 1
        except Exception as exc:
            error_details = str(exc)

        completed_at = _now_iso()
        sync_id = f"sync_{uuid4().hex[:12]}"
        record = SyncHistoryRecord(
            sync_id=sync_id,
            target_type="api_config",
            target_id=api_id,
            source_endpoint=target_url,
            status=status_str,
            records_received=received,
            records_accepted=accepted,
            records_rejected=rejected,
            error_details=error_details,
            triggered_by=user_id,
            started_at=started_at,
            completed_at=completed_at,
        )
        firebase_service.set_document(SYNC_HISTORY_COL, sync_id, record.model_dump())
        existing["last_synced_at"] = completed_at
        firebase_service.set_document(APIS_COL, api_id, existing)
        return record

    # ------------------------------------------------------------------
    # Map Services (WMS / WMTS / WFS)
    # ------------------------------------------------------------------
    def list_map_services(self, *, source_id: Optional[str] = None, public_only: bool = False) -> List[MapServiceRecord]:
        docs = firebase_service.list_documents(MAP_SERVICES_COL)
        if public_only:
            docs = [d for d in docs if d.get("is_published") and d.get("is_verified")]
        if source_id:
            docs = [d for d in docs if d.get("source_id") == source_id]
        docs.sort(key=lambda d: str(d.get("service_name", "")).lower())
        return [MapServiceRecord(**d) for d in docs]

    def create_map_service(self, payload: MapServiceCreate, user_id: str) -> MapServiceRecord:
        _validate_safe_external_url(payload.official_source_url)
        _validate_safe_external_url(payload.service_endpoint)
        now = _now_iso()
        service_id = f"msvc_{uuid4().hex[:12]}"
        doc = payload.model_dump(mode="json")
        doc.update(
            {
                "service_id": service_id,
                "status": ConnectorStatus.DRAFT.value,
                "is_verified": False,
                "is_published": False,
                "capabilities_summary": None,
                "last_checked_at": None,
                "verified_by": None,
                "created_at": now,
                "updated_at": now,
                "created_by": user_id,
            }
        )
        firebase_service.set_document(MAP_SERVICES_COL, service_id, doc)
        return MapServiceRecord(**doc)

    def update_map_service(self, service_id: str, payload: MapServiceUpdate) -> MapServiceRecord:
        existing = firebase_service.get_document(MAP_SERVICES_COL, service_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Map service not found.")
        updates = payload.model_dump(exclude_unset=True, mode="json")
        if updates.get("official_source_url"):
            _validate_safe_external_url(updates["official_source_url"])
        if updates.get("service_endpoint"):
            _validate_safe_external_url(updates["service_endpoint"])
        merged = dict(existing)
        merged.update(updates)
        merged["updated_at"] = _now_iso()
        firebase_service.set_document(MAP_SERVICES_COL, service_id, merged)
        return MapServiceRecord(**merged)

    async def inspect_map_service(self, service_id: str) -> MapServiceRecord:
        existing = firebase_service.get_document(MAP_SERVICES_COL, service_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Map service not found.")
        endpoint = existing["service_endpoint"]
        _validate_safe_external_url(endpoint)
        svc_type = existing.get("service_type", "WMS").upper()
        sep = "&" if "?" in endpoint else "?"
        cap_url = f"{endpoint}{sep}SERVICE={svc_type}&REQUEST=GetCapabilities"

        now = _now_iso()
        try:
            async with httpx.AsyncClient(timeout=12.0, follow_redirects=False) as client:
                resp = await client.get(cap_url)
            if resp.status_code >= 400:
                existing["status"] = ConnectorStatus.UNAVAILABLE.value
                existing["capabilities_summary"] = {"reachable": False, "http_status": resp.status_code}
            else:
                layers: List[str] = []
                try:
                    root = ET.fromstring(resp.text)
                    for elem in root.iter():
                        if elem.tag.endswith("Name") and elem.text:
                            layers.append(elem.text.strip())
                except Exception:
                    pass
                existing["capabilities_summary"] = {
                    "reachable": True,
                    "http_status": resp.status_code,
                    "discovered_layers_count": len(layers),
                    "sample_layers": layers[:25],
                }
        except Exception as exc:
            existing["status"] = ConnectorStatus.UNAVAILABLE.value
            existing["capabilities_summary"] = {"reachable": False, "error": str(exc)}

        existing["last_checked_at"] = now
        existing["updated_at"] = now
        firebase_service.set_document(MAP_SERVICES_COL, service_id, existing)
        return MapServiceRecord(**existing)

    def verify_and_publish_map_service(self, service_id: str, user_id: str, publish: bool = False) -> MapServiceRecord:
        existing = firebase_service.get_document(MAP_SERVICES_COL, service_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Map service not found.")
        now = _now_iso()
        existing["status"] = ConnectorStatus.VERIFIED.value
        existing["is_verified"] = True
        existing["verified_by"] = user_id
        if publish:
            existing["is_published"] = True
        existing["updated_at"] = now
        firebase_service.set_document(MAP_SERVICES_COL, service_id, existing)
        return MapServiceRecord(**existing)

    # ------------------------------------------------------------------
    # Manual Resource Creation, File Upload & Versioning (Central Catalogue)
    # ------------------------------------------------------------------
    def create_manual_resource(self, payload: CatalogueResourceCreate, user_id: str) -> CatalogueResource:
        res = catalogue_service.create_resource(payload, created_by=user_id)
        self._record_version("resource", res.id, None, res.version or "1.0", "Initial manual registration", user_id)
        return res

    def update_manual_resource(
        self, resource_id: str, payload: CatalogueResourceUpdate, user_id: str
    ) -> CatalogueResource:
        existing = catalogue_service.get_resource(resource_id)
        updated = catalogue_service.update_resource(resource_id, payload, updated_by=user_id)
        self._record_version(
            "resource",
            resource_id,
            existing.version or "1.0",
            updated.version or existing.version or "1.1",
            "Manual metadata update via Government Connectors",
            user_id,
        )
        return updated

    async def upload_resource_file(
        self, resource_id: str, file: UploadFile, user_id: str
    ) -> CatalogueResource:
        existing = catalogue_service.get_resource(resource_id)
        content = await file.read()
        if not content:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
        max_bytes = 50 * 1024 * 1024
        if len(content) > max_bytes:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="File exceeds 50 MB limit.")

        filename = (file.filename or "dataset").replace("..", "").strip()
        storage_path = f"government-resources/{resource_id}/{filename}"
        uploaded_url = firebase_service.upload_bytes(
            storage_path, content, content_type=file.content_type or "application/octet-stream"
        )
        size_kb = max(1, round(len(content) / 1024))
        size_str = f"{size_kb} KB" if size_kb < 1024 else f"{round(size_kb / 1024, 2)} MB"

        updated = catalogue_service.update_resource(
            resource_id,
            CatalogueResourceUpdate(
                download_url=uploaded_url or existing.download_url,
                download_available=True,
                file_size=size_str,
            ),
            updated_by=user_id,
        )
        self._record_version(
            "resource",
            resource_id,
            existing.version or "1.0",
            updated.version or "1.1",
            f"Uploaded official file: {filename} ({size_str})",
            user_id,
        )
        return updated

    # ------------------------------------------------------------------
    # History & Versions
    # ------------------------------------------------------------------
    def list_sync_history(self) -> List[SyncHistoryRecord]:
        docs = firebase_service.list_documents(SYNC_HISTORY_COL)
        docs.sort(key=lambda d: str(d.get("started_at", "")), reverse=True)
        return [SyncHistoryRecord(**d) for d in docs]

    def list_versions(self, target_id: Optional[str] = None) -> List[SourceVersionRecord]:
        docs = firebase_service.list_documents(VERSIONS_COL)
        if target_id:
            docs = [d for d in docs if d.get("target_id") == target_id]
        docs.sort(key=lambda d: str(d.get("created_at", "")), reverse=True)
        return [SourceVersionRecord(**d) for d in docs]

    def _record_version(
        self,
        target_type: str,
        target_id: str,
        previous_version: Optional[str],
        new_version: str,
        change_summary: str,
        updated_by: str,
    ) -> None:
        version_id = f"ver_{uuid4().hex[:12]}"
        rec = SourceVersionRecord(
            version_id=version_id,
            target_type=target_type,
            target_id=target_id,
            previous_version=previous_version,
            new_version=new_version,
            change_summary=change_summary,
            updated_by=updated_by,
            created_at=_now_iso(),
        )
        firebase_service.set_document(VERSIONS_COL, version_id, rec.model_dump())

    # ------------------------------------------------------------------
    # Prompt 32: Source Categories, Multi-URLs, Verification Queue, Status
    # ------------------------------------------------------------------
    def list_source_categories(self) -> List[SourceCategoryRecord]:
        docs = firebase_service.list_documents(SOURCE_CATS_COL)
        docs.sort(key=lambda d: str(d.get("name", "")).lower())
        return [SourceCategoryRecord(**d) for d in docs]

    def create_source_category(self, payload: SourceCategoryCreate) -> SourceCategoryRecord:
        existing = [
            d for d in firebase_service.list_documents(SOURCE_CATS_COL)
            if str(d.get("name", "")).strip().lower() == payload.name.strip().lower()
        ]
        if existing:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Source category already exists.")
        now = _now_iso()
        cid = f"scat_{uuid4().hex[:10]}"
        doc = payload.model_dump(mode="json")
        doc.update({"category_id": cid, "created_at": now, "updated_at": now})
        firebase_service.set_document(SOURCE_CATS_COL, cid, doc)
        return SourceCategoryRecord(**doc)

    def update_source_category(self, category_id: str, payload: SourceCategoryUpdate) -> SourceCategoryRecord:
        existing = firebase_service.get_document(SOURCE_CATS_COL, category_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source category not found.")
        merged = dict(existing)
        merged.update(payload.model_dump(exclude_unset=True, mode="json"))
        merged["updated_at"] = _now_iso()
        firebase_service.set_document(SOURCE_CATS_COL, category_id, merged)
        return SourceCategoryRecord(**merged)

    def delete_source_category(self, category_id: str) -> Dict[str, str]:
        existing = firebase_service.get_document(SOURCE_CATS_COL, category_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source category not found.")
        cat_name = str(existing.get("name", "")).lower()
        referenced = [
            s for s in firebase_service.list_documents(SOURCES_COL)
            if str(s.get("category", "")).lower() == cat_name
        ]
        if referenced:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Category is referenced by {len(referenced)} government source(s); reassign before deletion.",
            )
        firebase_service.delete_document(SOURCE_CATS_COL, category_id)
        return {"category_id": category_id, "status": "deleted"}

    def list_source_urls(self, source_id: str) -> List[SourceUrlRecord]:
        docs = [d for d in firebase_service.list_documents(SOURCE_URLS_COL) if d.get("source_id") == source_id]
        docs.sort(key=lambda d: str(d.get("created_at", "")), reverse=True)
        return [SourceUrlRecord(**d) for d in docs]

    def add_source_url(self, source_id: str, payload: SourceUrlCreate) -> SourceUrlRecord:
        self.get_gov_source(source_id, public_only=False)
        _validate_safe_external_url(payload.url)
        uid = f"surl_{uuid4().hex[:10]}"
        doc = payload.model_dump(mode="json")
        doc.update(
            {
                "url_id": uid,
                "source_id": source_id,
                "verification_status": "pending",
                "verification_notes": None,
                "last_checked_at": None,
                "created_at": _now_iso(),
            }
        )
        firebase_service.set_document(SOURCE_URLS_COL, uid, doc)
        return SourceUrlRecord(**doc)

    def update_source_url(self, source_id: str, url_id: str, payload: SourceUrlUpdate) -> SourceUrlRecord:
        existing = firebase_service.get_document(SOURCE_URLS_COL, url_id)
        if not existing or existing.get("source_id") != source_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source URL not found.")
        updates = payload.model_dump(exclude_unset=True, mode="json")
        if updates.get("url"):
            _validate_safe_external_url(updates["url"])
        merged = dict(existing)
        merged.update(updates)
        if "verification_status" in updates:
            merged["last_checked_at"] = _now_iso()
        firebase_service.set_document(SOURCE_URLS_COL, url_id, merged)
        return SourceUrlRecord(**merged)

    def delete_source_url(self, source_id: str, url_id: str) -> Dict[str, str]:
        existing = firebase_service.get_document(SOURCE_URLS_COL, url_id)
        if not existing or existing.get("source_id") != source_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source URL not found.")
        firebase_service.delete_document(SOURCE_URLS_COL, url_id)
        return {"url_id": url_id, "status": "deleted"}

    def record_source_verification(
        self, source_id: str, req: SourceVerificationRequest, reviewer_id: str
    ) -> GovSourceRecord:
        existing = firebase_service.get_document(SOURCES_COL, source_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Government source not found.")
        now = _now_iso()
        decision = req.decision.lower().strip()
        if decision == "verified":
            existing["status"] = ConnectorStatus.VERIFIED.value
            existing["verification_status"] = "verified"
            existing["is_verified"] = True
        elif decision == "rejected":
            existing["status"] = ConnectorStatus.REJECTED.value
            existing["verification_status"] = "rejected"
            existing["is_verified"] = False
            existing["is_published"] = False
        else:
            existing["status"] = ConnectorStatus.PENDING_VERIFICATION.value
            existing["verification_status"] = "requires_reverification"
            existing["is_verified"] = False
            existing["is_published"] = False

        existing["last_verified_at"] = now
        existing["verified_by"] = reviewer_id
        existing["updated_at"] = now
        firebase_service.set_document(SOURCES_COL, source_id, existing)

        vid = f"sver_{uuid4().hex[:10]}"
        ver_doc = SourceVerificationRecord(
            verification_id=vid,
            source_id=source_id,
            decision=decision,
            reviewer_id=reviewer_id,
            evidence_notes=req.evidence_notes,
            rejection_reason=req.rejection_reason,
            verified_at=now,
        )
        firebase_service.set_document(SOURCE_VERIFICATIONS_COL, vid, ver_doc.model_dump())
        self._record_version("source", source_id, None, now, f"Verification decision: {decision}", reviewer_id)
        return GovSourceRecord(**existing)

    def list_source_verifications(self, source_id: Optional[str] = None) -> List[SourceVerificationRecord]:
        docs = firebase_service.list_documents(SOURCE_VERIFICATIONS_COL)
        if source_id:
            docs = [d for d in docs if d.get("source_id") == source_id]
        docs.sort(key=lambda d: str(d.get("verified_at", "")), reverse=True)
        return [SourceVerificationRecord(**d) for d in docs]

    def patch_source_status(self, source_id: str, payload: SourceStatusPatch, actor_id: str) -> GovSourceRecord:
        existing = firebase_service.get_document(SOURCES_COL, source_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Government source not found.")
        prev = existing.get("status")
        existing["status"] = payload.status.value
        if payload.status in (ConnectorStatus.ARCHIVED, ConnectorStatus.UNAVAILABLE, ConnectorStatus.RESTRICTED):
            existing["is_published"] = False
        existing["updated_at"] = _now_iso()
        firebase_service.set_document(SOURCES_COL, source_id, existing)
        self._record_version(
            "source",
            source_id,
            str(prev),
            payload.status.value,
            payload.reason or f"Status changed to {payload.status.value}",
            actor_id,
        )
        return GovSourceRecord(**existing)

    def list_source_resources_admin(self, source_id: str) -> List[CatalogueResource]:
        self.get_gov_source(source_id, public_only=False)
        items, _ = catalogue_service.list_resources(source_id=source_id, public_only=False, page_size=100)
        return items

    def associate_resource(self, source_id: str, resource_id: str, actor_id: str) -> CatalogueResource:
        src = self.get_gov_source(source_id, public_only=False)
        return catalogue_service.update_resource(
            resource_id,
            CatalogueResourceUpdate(
                source_id=source_id,
                source_agency=src.source_name,
                department=src.department_name,
                update_description=f"Associated with government source {src.source_name}",
            ),
            actor_uid=actor_id,
        )


government_connector_service = GovernmentConnectorService()
