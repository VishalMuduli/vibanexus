from fastapi import APIRouter, Depends, File, UploadFile, status
from app.core.security import require_admin
from app.models.admin import (
    AdminAnalyticsSummary,
    DownloadVerificationResult,
    FileUploadResult,
)
from app.models.resource import (
    CatalogueResource,
    CatalogueResourceCreate,
    CatalogueResourceUpdate,
)
from app.models.source import (
    GovernmentSource,
    GovernmentSourceCreate,
    GovernmentSourceUpdate,
)
from app.services.admin_service import admin_service
from app.services.catalogue_service import catalogue_service
from app.services.source_service import source_service

router = APIRouter(
    prefix="/admin",
    tags=["Admin Dashboard"],
    dependencies=[Depends(require_admin)],
)


@router.get("/analytics", response_model=AdminAnalyticsSummary)
async def get_analytics():
    """Return catalogue and source health analytics for the Admin Dashboard."""
    return admin_service.get_analytics_summary()


@router.post("/sources", response_model=GovernmentSource, status_code=status.HTTP_201_CREATED)
async def create_source(payload: GovernmentSourceCreate):
    return source_service.create_source(payload)


@router.patch("/sources/{source_id}", response_model=GovernmentSource)
async def update_source(source_id: str, payload: GovernmentSourceUpdate):
    return source_service.update_source(source_id, payload)


@router.delete("/sources/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_source(source_id: str):
    source_service.delete_source(source_id)


@router.post("/resources", response_model=CatalogueResource, status_code=status.HTTP_201_CREATED)
async def create_resource(payload: CatalogueResourceCreate):
    return catalogue_service.create_resource(payload)


@router.patch("/resources/{resource_id}", response_model=CatalogueResource)
async def update_resource(resource_id: str, payload: CatalogueResourceUpdate):
    return catalogue_service.update_resource(resource_id, payload)


@router.delete("/resources/{resource_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_resource(resource_id: str):
    catalogue_service.delete_resource(resource_id)


@router.post("/resources/{resource_id}/verify", response_model=DownloadVerificationResult)
async def verify_resource_download(resource_id: str):
    """Actively verify that the resource's official or download URL responds with HTTP 2xx/3xx."""
    return await admin_service.verify_resource_download(resource_id)


@router.post("/upload", response_model=FileUploadResult)
async def upload_file(file: UploadFile = File(...)):
    """Upload a verified file to Firebase Storage (or local staging if emulator/storage not configured)."""
    return await admin_service.upload_file(file)
