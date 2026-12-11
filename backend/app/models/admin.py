from typing import Dict, Optional
from pydantic import BaseModel


class DownloadVerificationResult(BaseModel):
    resource_id: str
    checked_url: str
    reachable: bool
    http_status: Optional[int] = None
    content_type: Optional[str] = None
    content_length: Optional[int] = None
    verified_at: str
    message: str


class ManualVerificationRequest(BaseModel):
    status: str = "verified"
    notes: str = "Verified manually by administrator."


class FileUploadResult(BaseModel):
    filename: str
    storage_path: str
    public_url: str
    content_type: str
    size_bytes: int


class AdminAnalyticsSummary(BaseModel):
    total_sources: int
    active_sources: int
    total_resources: int
    verified_resources: int
    published_resources: int = 0
    pending_resources: int = 0
    expired_resources: int = 0
    unreachable_resources: int
    resources_by_category: Dict[str, int]
    resources_by_format: Dict[str, int]
    resources_by_state: Dict[str, int] = {}
    resources_by_source: Dict[str, int] = {}
