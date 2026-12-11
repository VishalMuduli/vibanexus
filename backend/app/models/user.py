from enum import Enum
from typing import Optional
from pydantic import BaseModel, Field


class UserRole(str, Enum):
    PUBLIC_USER = "public_user"
    ADMIN = "admin"
    SUPER_ADMIN = "super_admin"


class UserProfile(BaseModel):
    uid: str
    full_name: str = ""
    email: str = ""
    profile_image: Optional[str] = None
    organization: Optional[str] = None
    designation: Optional[str] = None
    auth_provider: str = "password"
    role: UserRole = UserRole.PUBLIC_USER
    account_status: str = "active"
    email_verified: bool = False
    created_at: str
    updated_at: str
    last_login: Optional[str] = None


class UserProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    profile_image: Optional[str] = None
    organization: Optional[str] = Field(default=None, max_length=150)
    designation: Optional[str] = Field(default=None, max_length=120)


class RoleUpdateRequest(BaseModel):
    role: UserRole


class RoleAuditLog(BaseModel):
    audit_id: str
    target_uid: str
    previous_role: UserRole
    new_role: UserRole
    changed_by_uid: str
    timestamp: str


class SavedResourceCreate(BaseModel):
    resource_id: str = Field(..., min_length=3, max_length=128)


class SavedResource(BaseModel):
    saved_id: str
    user_id: str
    resource_id: str
    created_at: str


class DownloadRecordCreate(BaseModel):
    resource_id: str = Field(..., min_length=3, max_length=128)
    file_format: str = Field(..., min_length=2, max_length=32)
    download_source: str = Field(..., min_length=2, max_length=64)
    download_status: str = Field(..., pattern="^(initiated|completed|failed)$")


class DownloadRecord(DownloadRecordCreate):
    download_id: str
    user_id: Optional[str] = None
    timestamp: str
