from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class DateRangePreset(str, Enum):
    TODAY = "today"
    YESTERDAY = "yesterday"
    LAST_7_DAYS = "last_7_days"
    LAST_30_DAYS = "last_30_days"
    LAST_90_DAYS = "last_90_days"
    CURRENT_MONTH = "current_month"
    PREVIOUS_MONTH = "previous_month"
    CURRENT_YEAR = "current_year"
    PREVIOUS_YEAR = "previous_year"
    CUSTOM = "custom"


class ReportFormat(str, Enum):
    CSV = "csv"
    XLSX = "xlsx"
    PDF = "pdf"


class AnalyticsEventRecord(BaseModel):
    event_id: str
    event_type: str
    event_timestamp: str
    resource_id: Optional[str] = None
    file_id: Optional[str] = None
    user_id: Optional[str] = None
    session_id: Optional[str] = None
    source_id: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)


class AnalyticsReportRecord(BaseModel):
    report_id: str
    report_name: str
    report_type: str
    date_range: str
    filters: Dict[str, Any] = Field(default_factory=dict)
    file_path: str
    file_format: ReportFormat
    file_size_bytes: int = 0
    row_count: int = 0
    timezone: str = "Asia/Kolkata"
    status: str = "generated"
    generated_by: str
    generated_at: str
    expires_at: str


class ReportGenerateRequest(BaseModel):
    report_name: str = Field(..., min_length=2, max_length=200)
    report_type: str = Field(default="overview")
    file_format: ReportFormat = ReportFormat.CSV
    preset: DateRangePreset = DateRangePreset.LAST_30_DAYS
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    category: Optional[str] = None
    source_id: Optional[str] = None
    file_format_filter: Optional[str] = None
    state: Optional[str] = None


class AnalyticsSettingsConfig(BaseModel):
    default_timezone: str = "Asia/Kolkata"
    retention_days: int = Field(default=90, ge=7, le=3650)
    report_retention_days: int = Field(default=30, ge=1, le=365)
    refresh_interval_seconds: int = Field(default=60, ge=15, le=3600)
    anonymize_user_ids: bool = True
    track_resource_views: bool = False
    enabled_event_types: List[str] = Field(
        default_factory=lambda: [
            "download_requested",
            "download_authorized",
            "download_completed",
            "download_failed",
            "download_denied",
            "user_registered",
            "user_logged_in",
            "file_uploaded",
            "file_verified",
            "resource_published",
            "resource_updated",
            "ai_request_processed",
        ]
    )
    updated_by: Optional[str] = None
    updated_at: Optional[str] = None
