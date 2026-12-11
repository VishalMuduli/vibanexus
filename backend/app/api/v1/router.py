from fastapi import APIRouter
from app.api.v1 import (
    admin,
    ai,
    categories,
    connectors,
    downloads,
    gis,
    gis_data,
    government_documents,
    health,
    india_gis,
    maps,
    resources,
    satellite_data,
    search,
    sources,
    toposheets,
    users,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(sources.router)
api_router.include_router(categories.router)
api_router.include_router(resources.router)
api_router.include_router(toposheets.public_router)
api_router.include_router(toposheets.admin_router)
api_router.include_router(gis_data.public_router)
api_router.include_router(gis_data.admin_router)
api_router.include_router(government_documents.public_router)
api_router.include_router(government_documents.admin_router)
api_router.include_router(satellite_data.public_router)
api_router.include_router(satellite_data.admin_router)
api_router.include_router(maps.public_router)
api_router.include_router(maps.export_router)
api_router.include_router(maps.admin_router)
api_router.include_router(india_gis.public_router)
api_router.include_router(india_gis.admin_router)
api_router.include_router(search.router)
api_router.include_router(downloads.router)
api_router.include_router(users.router)
api_router.include_router(connectors.router)
api_router.include_router(gis.router)
api_router.include_router(ai.router)
api_router.include_router(admin.router)
