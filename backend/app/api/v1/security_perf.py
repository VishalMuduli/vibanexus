from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.security import require_admin, require_super_admin
from app.models.security_perf import (
    SecurityAlertRecord,
    SecurityAlertUpdate,
    SecurityEventRecord,
    SecuritySettingsConfig,
)
from app.services.security_perf_service import security_perf_service

perf_router = APIRouter(
    prefix="/admin/performance",
    tags=["Admin Performance Monitoring"],
    dependencies=[Depends(require_admin)],
)

sec_router = APIRouter(
    prefix="/admin/security",
    tags=["Admin Security Monitoring"],
    dependencies=[Depends(require_admin)],
)


@perf_router.get("/overview")
async def performance_overview(
    date: Optional[str] = Query(default=None, description="Filter measured requests by YYYY-MM-DD"),
    component: Optional[str] = Query(default=None, description="Filter by component: all, api, database, storage, gis, ai"),
) -> Dict[str, Any]:
    return security_perf_service.get_performance_overview(date_filter=date, component_filter=component)


@perf_router.get("/{component}")
async def performance_component(component: str) -> Dict[str, Any]:
    if component not in ("api", "database", "storage", "gis", "ai"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unknown performance component.")
    return security_perf_service.get_component_performance(component)


@sec_router.get("/overview")
async def security_overview() -> Dict[str, Any]:
    return security_perf_service.get_security_overview()


@sec_router.get("/events", response_model=List[SecurityEventRecord])
async def list_security_events(
    severity: Optional[str] = Query(default=None),
    event_type: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
) -> List[SecurityEventRecord]:
    return security_perf_service.list_security_events(severity=severity, event_type=event_type, q=q, limit=limit)


@sec_router.get("/events/{event_id}", response_model=SecurityEventRecord)
async def get_security_event(event_id: str) -> SecurityEventRecord:
    ev = security_perf_service.get_security_event(event_id)
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Security event not found.")
    return ev


@sec_router.get("/alerts", response_model=List[SecurityAlertRecord])
async def list_security_alerts(
    alert_status: Optional[str] = Query(default=None, alias="status"),
    severity: Optional[str] = Query(default=None),
) -> List[SecurityAlertRecord]:
    return security_perf_service.list_security_alerts(status=alert_status, severity=severity)


@sec_router.patch("/alerts/{alert_id}", response_model=SecurityAlertRecord)
async def update_security_alert(
    alert_id: str,
    payload: SecurityAlertUpdate,
    actor: Dict[str, Any] = Depends(require_admin),
) -> SecurityAlertRecord:
    updated = security_perf_service.update_security_alert(alert_id, payload, actor_uid=actor["uid"])
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Security alert not found.")
    return updated


@sec_router.get("/settings", response_model=SecuritySettingsConfig)
async def get_security_settings() -> SecuritySettingsConfig:
    return security_perf_service.get_security_settings()


@sec_router.patch("/settings", response_model=SecuritySettingsConfig)
async def update_security_settings(
    payload: SecuritySettingsConfig,
    actor: Dict[str, Any] = Depends(require_super_admin),
) -> SecuritySettingsConfig:
    return security_perf_service.update_security_settings(payload, actor_uid=actor["uid"])
