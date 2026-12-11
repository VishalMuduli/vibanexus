from typing import Optional
from pydantic import BaseModel, Field, HttpUrl


class GovernmentSourceBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    short_code: str = Field(..., min_length=2, max_length=32)
    department: str = Field(..., min_length=2, max_length=200)
    connector_key: str = Field(..., min_length=2, max_length=64)
    base_url: HttpUrl
    portal_url: HttpUrl
    licence_default: str = Field(..., min_length=2, max_length=200)
    access_policy_notes: Optional[str] = None
    is_active: bool = True


class GovernmentSourceCreate(GovernmentSourceBase):
    pass


class GovernmentSourceUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    department: Optional[str] = Field(default=None, min_length=2, max_length=200)
    connector_key: Optional[str] = Field(default=None, min_length=2, max_length=64)
    base_url: Optional[HttpUrl] = None
    portal_url: Optional[HttpUrl] = None
    licence_default: Optional[str] = Field(default=None, min_length=2, max_length=200)
    access_policy_notes: Optional[str] = None
    is_active: Optional[bool] = None


class GovernmentSource(GovernmentSourceBase):
    id: str
    last_synced_at: Optional[str] = None
    created_at: str
    updated_at: str
