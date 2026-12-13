import time
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1 import health, razorpay, security_perf
from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.services.firebase_service import firebase_service
from app.services.security_perf_service import security_perf_service


@asynccontextmanager
async def lifespan(_: FastAPI):
    firebase_service.initialize()
    yield


def _rate_bucket_for_path(path: str, limits: dict[str, int]) -> tuple[str, int]:
    if path.startswith("/api/v1/public/search") or path.startswith("/api/v1/search"):
        return "search", limits.get("public_search_per_minute", 60)
    if "/download" in path:
        return "downloads", limits.get("downloads_per_minute", 20)
    if "/upload" in path:
        return "uploads", limits.get("uploads_per_minute", 15)
    if path.startswith("/api/v1/gis"):
        return "gis", limits.get("gis_per_minute", 30)
    if path.startswith("/api/v1/ai"):
        return "ai", limits.get("ai_per_minute", 20)
    if path.startswith("/api/v1/admin") or path.startswith("/api/admin"):
        return "admin", limits.get("admin_per_minute", 120)
    return "general", 240


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.APP_NAME,
        description="Centralized GIS & Digital Geospatial Resource Discovery API",
        version="0.1.0",
        debug=settings.APP_DEBUG,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def security_and_performance_middleware(request: Request, call_next):
        request_id = request.headers.get("X-Request-ID") or f"req_{uuid4().hex[:12]}"
        path = request.url.path
        started = time.perf_counter()

        # Apply configurable per-instance rate limiting (bypassed in TestClient unless X-Enforce-Rate-Limit is set)
        client_host = request.client.host if request.client else "unknown"
        enforce_limit = client_host != "testclient" or request.headers.get("X-Enforce-Rate-Limit") == "true"
        if enforce_limit and not path.startswith("/health") and not path.startswith("/api/v1/health"):
            sec_cfg = security_perf_service.get_security_settings()
            bucket_name, limit = _rate_bucket_for_path(path, sec_cfg.rate_limit_configuration)
            auth_hdr = request.headers.get("Authorization", "")
            session_key = auth_hdr[-12:] if len(auth_hdr) >= 12 else client_host
            if not security_perf_service.check_rate_limit(f"{bucket_name}:{client_host}:{session_key}", limit):
                security_perf_service.record_security_event(
                    event_type="rate_limit_exceeded",
                    severity="medium",
                    request_id=request_id,
                    outcome="blocked",
                    error_code="RATE_LIMITED",
                    metadata={"bucket": bucket_name, "path": path},
                )
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Rate limit exceeded. Please try again shortly.", "request_id": request_id},
                    headers={"X-Request-ID": request_id},
                )

        response = await call_next(request)
        duration_ms = (time.perf_counter() - started) * 1000.0

        response.headers["X-Request-ID"] = request_id
        response.headers["X-Response-Time-Ms"] = f"{duration_ms:.2f}"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "geolocation=(self), camera=(), microphone=()"

        security_perf_service.record_api_timing(
            path=path,
            method=request.method,
            status_code=response.status_code,
            duration_ms=duration_ms,
            request_id=request_id,
        )
        return response

    register_exception_handlers(app)
    app.include_router(health.router)
    app.include_router(api_router, prefix=settings.API_V1_PREFIX)
    app.include_router(razorpay.router, prefix="/api")
    app.include_router(security_perf.perf_router, prefix="/api")
    app.include_router(security_perf.sec_router, prefix="/api")
    return app


app = create_app()
