from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class ResourceSeoRecord(BaseModel):
    resource_id: str
    seo_title: str = ""
    meta_description: str = ""
    slug: str = ""
    focus_keyword: Optional[str] = None
    secondary_keywords: List[str] = Field(default_factory=list)
    social_title: Optional[str] = None
    social_description: Optional[str] = None
    social_image: Optional[str] = None
    canonical_url: str = ""
    indexing_enabled: bool = True
    follow_links: bool = True
    seo_status: str = "active"
    updated_by: Optional[str] = None
    updated_at: Optional[str] = None


class ResourceSeoUpdate(BaseModel):
    seo_title: Optional[str] = Field(default=None, max_length=160)
    meta_description: Optional[str] = Field(default=None, max_length=320)
    slug: Optional[str] = Field(default=None, max_length=160)
    focus_keyword: Optional[str] = Field(default=None, max_length=80)
    secondary_keywords: Optional[List[str]] = None
    social_title: Optional[str] = Field(default=None, max_length=160)
    social_description: Optional[str] = Field(default=None, max_length=320)
    social_image: Optional[str] = Field(default=None, max_length=500)
    canonical_url: Optional[str] = Field(default=None, max_length=500)
    indexing_enabled: Optional[bool] = None
    follow_links: Optional[bool] = None
    seo_status: Optional[str] = Field(default=None, max_length=40)


class SeoRedirectCreate(BaseModel):
    old_path: str = Field(..., min_length=1, max_length=300)
    new_path: str = Field(..., min_length=1, max_length=300)
    redirect_type: int = Field(default=301)
    resource_id: Optional[str] = None


class SeoRedirectRecord(BaseModel):
    redirect_id: str
    old_path: str
    new_path: str
    redirect_type: int = 301
    resource_id: Optional[str] = None
    created_by: str
    created_at: str
    active: bool = True


class SeoSettingsConfig(BaseModel):
    site_name: str = "ViBa Nexus"
    production_base_url: str = "https://vibanexus.vercel.app"
    default_title_template: str = "{title} | ViBa Nexus"
    default_description: str = (
        "Discover, explore and access topographic maps, GIS datasets, satellite data and geospatial resources on ViBa Nexus."
    )
    default_social_image: Optional[str] = "/viba-nexus-logo-uhd.png"
    google_verification_token: Optional[str] = None
    bing_verification_token: Optional[str] = None
    robots_disallow_paths: List[str] = Field(
        default_factory=lambda: ["/admin", "/api", "/profile", "/account-settings", "/kyc", "/dashboard", "/login", "/register"]
    )
    sitemap_enabled: bool = True
    canonical_enabled: bool = True
    updated_by: Optional[str] = None
    updated_at: Optional[str] = None


class SeoValidationReport(BaseModel):
    report_id: str
    checked_at: str
    checked_by: str
    total_checked: int = 0
    issues_count: int = 0
    issues: List[Dict[str, Any]] = Field(default_factory=list)
