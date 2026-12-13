import time
from datetime import datetime, timezone
from fastapi import APIRouter

from app.core.config import get_settings
from app.services.firebase_service import firebase_service
from app.services.security_perf_service import security_perf_service

router = APIRouter(tags=["Health"])


@router.get("/health")
async def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/health/ready")
async def readiness_check():
    started = time.perf_counter()
    settings = get_settings()
    firebase_ok = firebase_service.is_initialized
    duration_ms = (time.perf_counter() - started) * 1000.0
    security_perf_service.record_health_check(
        component="backend_api",
        status="ready" if firebase_ok or settings.environment == "development" else "degraded",
        duration_ms=duration_ms,
    )
    return {
        "status": "ready" if firebase_ok or settings.environment == "development" else "degraded",
        "firebase_connected": firebase_ok,
        "environment": settings.environment,
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }
