from fastapi import APIRouter
from app.core.config import get_settings
from app.services.firebase_service import firebase_service

router = APIRouter(tags=["Health"])


@router.get("/health")
async def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "environment": settings.APP_ENV,
        "firebase_connected": firebase_service.is_initialized,
    }
