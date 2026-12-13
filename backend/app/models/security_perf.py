from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class SecurityEventRecord(BaseModel):
    event_id: str
    event_type: str
    severity: str = "low"  # low | medium | high | critical
    user_id: Optional[str] = None
    request_id: Optional[str] = None
    resource_id: Optional[str] = None
    file_id: Optional[str] = None
    event_timestamp: str
    outcome: str = "logged"
    error_code: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)


class SecurityAlertRecord(BaseModel):
    alert_id: str
    event_id: str
    severity: str = "medium"
    title: str
    description: str
    status: str = "open"  # open | investigating | resolved | dismissed
    reviewed_by: Optional[str] = None
    reviewed_at: Optional[str] = None
    resolution_notes: Optional[str] = None
    created_at: str


class SecurityAlertUpdate(BaseModel):
    status: str = Field(..., pattern="^(open|investigating|resolved|dismissed)$")
    resolution_notes: Optional[str] = Field(default=None, max_length=1000)


class SecuritySettingsConfig(BaseModel):
    rate_limit_configuration: Dict[str, int] = Field(
        default_factory=lambda: {
            "auth_per_minute": 30,
            "public_search_per_minute": 60,
            "downloads_per_minute": 20,
            "uploads_per_minute": 15,
            "gis_per_minute": 30,
            "ai_per_minute": 20,
            "admin_per_minute": 120,
        }
    )
    authentication_security: Dict[str, Any] = Field(
        default_factory=lambda: {
            "require_email_verification_for_downloads": True,
            "allow_self_role_assignment": False,
        }
    )
    upload_security: Dict[str, Any] = Field(
        default_factory=lambda: {
            "max_upload_mb": 100,
            "max_archive_entries": 500,
            "validate_magic_bytes": True,
        }
    )
    download_security: Dict[str, Any] = Field(
        default_factory=lambda: {
            "require_kyc_and_subscription": True,
            "signed_url_ttl_seconds": 300,
        }
    )
    session_configuration: Dict[str, Any] = Field(
        default_factory=lambda: {
            "token_verification": "firebase_id_token",
        }
    )
    log_retention_policy: Dict[str, int] = Field(
        default_factory=lambda: {
            "security_events_days": 90,
            "health_logs_days": 30,
        }
    )
    updated_by: Optional[str] = None
    updated_at: Optional[str] = None


class PerformanceMetricRecord(BaseModel):
    metric_id: str
    component: str
    metric_name: str
    metric_value: float
    measurement_unit: str
    measured_at: str
    measurement_source: str = "measured"


class SystemHealthLogRecord(BaseModel):
    health_check_id: str
    component: str
    status: str
    checked_at: str
    duration: float
    error_code: Optional[str] = None
