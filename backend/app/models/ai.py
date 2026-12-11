from typing import List, Optional
from pydantic import BaseModel, Field
from app.models.resource import ResourceCategory, ResourceFormat


class AISearchRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=500)
    limit: int = Field(default=10, ge=1, le=50)


class QueryUnderstanding(BaseModel):
    original_query: str
    keywords: List[str]
    inferred_categories: List[ResourceCategory] = Field(default_factory=list)
    inferred_formats: List[ResourceFormat] = Field(default_factory=list)
    inferred_region: Optional[str] = None
    intent_summary: str


class AIClassifyRequest(BaseModel):
    title: str
    description: str
    source_agency: Optional[str] = None


class AIClassifyResponse(BaseModel):
    suggested_category: ResourceCategory
    suggested_format: Optional[ResourceFormat] = None
    suggested_tags: List[str] = Field(default_factory=list)
    confidence: float = Field(..., ge=0.0, le=1.0)
    provider_used: str


class GISAssistantRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=1500)
    context_resource_id: Optional[str] = None


class GISAssistantResponse(BaseModel):
    answer: str
    provider_used: str
    disclaimer: str = (
        "Guidance is informational. Always verify official agency licences and CRS specifications before production use."
    )
