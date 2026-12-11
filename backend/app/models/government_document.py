from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, HttpUrl

GOVERNMENT_DOCUMENT_CATEGORIES = [
    {"id": "notifications", "name": "Government Notifications"},
    {"id": "circulars", "name": "Government Circulars"},
    {"id": "orders", "name": "Government Orders"},
    {"id": "gazette", "name": "Gazette Publications"},
    {"id": "reports", "name": "Reports and Publications"},
    {"id": "policies_guidelines", "name": "Policies and Guidelines"},
    {"id": "acts_rules", "name": "Acts, Rules and Regulations"},
    {"id": "tenders", "name": "Tender and Procurement Documents"},
    {"id": "other", "name": "Other Official Documents"},
]


class DocumentAccessType(str, Enum):
    OFFICIAL_DOWNLOAD = "official_download"
    AUTHORIZED_HOSTED = "authorized_hosted"
    OFFICIAL_EXTERNAL = "official_external"
    METADATA_ONLY = "metadata_only"
    RESTRICTED = "restricted"


class GovernmentDocumentBase(BaseModel):
    title: str = Field(..., min_length=3, max_length=300)
    description: str = Field(..., min_length=5, max_length=4000)
    document_category: str = "reports"
    document_type: str = "Report"
    document_number: Optional[str] = Field(default=None, max_length=120)
    subject: Optional[str] = Field(default=None, max_length=250)
    keywords: List[str] = Field(default_factory=list)
    language: str = "English"

    government_level: str = Field(default="Central", pattern="^(Central|State|District|Local)$")
    ministry: Optional[str] = None
    department: Optional[str] = None
    organization: Optional[str] = None
    issuing_authority: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None

    publication_date: Optional[str] = None
    effective_date: Optional[str] = None
    expiry_date: Optional[str] = None
    document_year: Optional[str] = None
    edition: Optional[str] = None
    version: str = "1.0"

    file_format: str = "PDF"
    file_name: Optional[str] = None
    file_size: Optional[str] = None
    page_count: Optional[int] = None
    checksum_sha256: Optional[str] = None
    source_id: str = "src-datagovin"
    source_agency: str = "Government of India"
    original_url: HttpUrl
    authorized_download_url: Optional[HttpUrl] = None
    storage_path: Optional[str] = None

    licence: str = "Licence information not verified."
    attribution: Optional[str] = None
    access_restrictions: Optional[str] = None
    access_type: DocumentAccessType = DocumentAccessType.OFFICIAL_EXTERNAL
    preview_available: bool = False
    download_available: bool = False
    related_document_ids: List[str] = Field(default_factory=list)
    superseded_by: Optional[str] = None


class GovernmentDocumentCreate(GovernmentDocumentBase):
    pass


class GovernmentDocumentUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    document_category: Optional[str] = None
    document_type: Optional[str] = None
    document_number: Optional[str] = None
    subject: Optional[str] = None
    ministry: Optional[str] = None
    department: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    language: Optional[str] = None
    publication_date: Optional[str] = None
    effective_date: Optional[str] = None
    licence: Optional[str] = None
    access_type: Optional[DocumentAccessType] = None
    access_restrictions: Optional[str] = None
    preview_available: Optional[bool] = None
    download_available: Optional[bool] = None
    authorized_download_url: Optional[HttpUrl] = None
    related_document_ids: Optional[List[str]] = None
    superseded_by: Optional[str] = None


class GovernmentDocumentRecord(GovernmentDocumentBase):
    document_id: str
    verification_status: str = "pending_verification"
    resource_status: str = "draft"
    availability_status: str = "unavailable"
    ocr_status: str = "not_processed"
    text_extraction_status: str = "not_processed"
    last_verified_at: Optional[str] = None
    created_at: str
    updated_at: str


class DocumentProcessingResult(BaseModel):
    document_id: str
    ocr_status: str
    text_extraction_status: str
    method: str
    message: str
    processed_at: str


class GovernmentDocumentImportRowError(BaseModel):
    row_number: int
    title: Optional[str] = None
    reason: str


class GovernmentDocumentImportResult(BaseModel):
    dry_run: bool
    total_rows: int
    valid_count: int
    imported_count: int
    rejected_count: int
    errors: List[GovernmentDocumentImportRowError] = Field(default_factory=list)
    preview_items: List[Dict[str, Any]] = Field(default_factory=list)
