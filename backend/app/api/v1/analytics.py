from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query, Response

from app.core.security import require_admin
from app.models.analytics import (
    AnalyticsReportRecord,
    AnalyticsSettingsConfig,
    ReportGenerateRequest,
)
from app.services.analytics_service import analytics_service

admin_router = APIRouter(
    prefix="/admin/analytics",
    tags=["Admin Analytics & Reporting"],
    dependencies=[Depends(require_admin)],
)


@admin_router.get("/overview")
@admin_router.get("/summary")
async def analytics_overview(
    preset: str = Query(default="last_30_days"),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    source_id: Optional[str] = Query(default=None),
    file_format: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
):
    return analytics_service.get_overview(
        preset=preset,
        start_date=start_date,
        end_date=end_date,
        category=category,
        source_id=source_id,
        file_format=file_format,
        state=state,
    )


@admin_router.get("/trends")
async def analytics_trends(
    preset: str = Query(default="last_30_days"),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
):
    return analytics_service.get_trends(preset=preset, start_date=start_date, end_date=end_date)


@admin_router.get("/resources")
@admin_router.get("/resources/performance")
async def analytics_resources(
    category: Optional[str] = Query(default=None),
    source_id: Optional[str] = Query(default=None),
    file_format: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    publication_status: Optional[str] = Query(default=None),
    verification_status: Optional[str] = Query(default=None),
):
    return analytics_service.get_resource_analytics(
        category=category,
        source_id=source_id,
        file_format=file_format,
        state=state,
        publication_status=publication_status,
        verification_status=verification_status,
    )


@admin_router.get("/downloads")
async def analytics_downloads(
    preset: str = Query(default="last_30_days"),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    download_status: Optional[str] = Query(default=None),
):
    return analytics_service.get_download_analytics(
        preset=preset, start_date=start_date, end_date=end_date, download_status=download_status
    )


@admin_router.get("/downloads/trends")
async def analytics_download_trends(
    preset: str = Query(default="last_30_days"),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
):
    return analytics_service.get_trends(preset=preset, start_date=start_date, end_date=end_date)


@admin_router.get("/government-sources")
async def analytics_sources():
    return analytics_service.get_source_analytics()


@admin_router.get("/users")
async def analytics_users():
    return analytics_service.get_user_analytics()


@admin_router.get("/storage")
async def analytics_storage():
    return analytics_service.get_storage_analytics()


@admin_router.get("/gis")
async def analytics_gis():
    return analytics_service.get_gis_analytics()


@admin_router.get("/toposheets")
async def analytics_toposheets():
    return analytics_service.get_toposheet_analytics()


@admin_router.get("/satellite-data")
async def analytics_satellite():
    return analytics_service.get_satellite_analytics()


@admin_router.get("/documents")
async def analytics_documents():
    return analytics_service.get_document_analytics()


@admin_router.get("/ai")
async def analytics_ai():
    return analytics_service.get_ai_analytics()


@admin_router.get("/updates")
async def analytics_updates():
    return analytics_service.get_update_analytics()


@admin_router.get("/activity")
async def analytics_activity():
    return analytics_service.get_activity_analytics()


@admin_router.post("/reports/generate", response_model=AnalyticsReportRecord)
async def generate_report(
    payload: ReportGenerateRequest,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return analytics_service.generate_report(payload, actor_uid=actor["uid"])


@admin_router.get("/reports", response_model=List[AnalyticsReportRecord])
async def list_reports():
    return analytics_service.list_reports()


@admin_router.get("/reports/{report_id}", response_model=AnalyticsReportRecord)
async def get_report(report_id: str):
    return analytics_service.get_report(report_id)


@admin_router.get("/reports/{report_id}/download")
async def download_report(report_id: str):
    rec, raw = analytics_service.get_report_bytes(report_id)
    media_map = {
        "csv": "text/csv",
        "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "pdf": "application/pdf",
    }
    return Response(
        content=raw,
        media_type=media_map.get(rec.file_format.value, "application/octet-stream"),
        headers={"Content-Disposition": f'attachment; filename="{rec.report_id}.{rec.file_format.value}"'},
    )


@admin_router.get("/settings", response_model=AnalyticsSettingsConfig)
async def get_analytics_settings():
    return analytics_service.get_settings()


@admin_router.patch("/settings", response_model=AnalyticsSettingsConfig)
async def update_analytics_settings(
    payload: AnalyticsSettingsConfig,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return analytics_service.update_settings(payload, actor_uid=actor["uid"])
