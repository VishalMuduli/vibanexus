from fastapi import APIRouter
from app.api.v1 import admin, ai, connectors, gis, health, resources, sources

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(sources.router)
api_router.include_router(resources.router)
api_router.include_router(connectors.router)
api_router.include_router(gis.router)
api_router.include_router(ai.router)
api_router.include_router(admin.router)
