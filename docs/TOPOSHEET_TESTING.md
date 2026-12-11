# ViBa Nexus — Toposheet Library Testing & Operations

## 1. Automated Verification
- **Backend (`pytest`)**: `test_toposheet_lifecycle_spatial_search_and_import` in `backend/tests/test_api_foundation.py` verifies:
  - Empty state when no verified sheets exist.
  - Admin creation (`POST /api/v1/admin/toposheets`).
  - Public visibility isolation (draft/unverified sheets hidden from `/api/v1/toposheets`).
  - Verification & publishing workflow.
  - Spatial point-in-bbox search (`GET /api/v1/toposheets/search?lat=...&lon=...`).
  - Invalid coordinate rejection (HTTP 422).
  - CSV index import dry-run validation & invalid row rejection.

## 2. External Data & Credentials Required
- Authorized Survey of India sheet-index CSV/GeoJSON (imported via `/admin/toposheets/import`).
- Firebase Admin credentials (`FIREBASE_CREDENTIALS_JSON` or `GOOGLE_APPLICATION_CREDENTIALS`) for persistent Firestore storage.

## 3. Known Limitations
- Direct Shapefile (`.shp/.shx/.dbf/.prj`) bulk import requires `geopandas`/`fiona` from `backend/requirements-gis.txt` (not included in the lightweight Vercel serverless bundle); use GeoJSON or CSV for serverless imports.
