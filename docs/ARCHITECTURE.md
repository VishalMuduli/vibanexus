# ViBa Nexus — Foundational Architecture

## 1. Architectural Separation
- **Frontend (`frontend/`)** communicates exclusively via REST (`frontend/src/lib/api-client.ts`) and Firebase Auth.
- **Backend (`backend/`)** exposes versioned REST endpoints under `/api/v1` with centralized exception handling (`app/core/exceptions.py`) and Firebase Admin Auth verification (`app/core/security.py`).
- **Centralized Source Registry (`sources` collection)**: Government department metadata and base URLs are stored in Firestore rather than hardcoded across the codebase.
- **Government Connectors (`backend/app/connectors/`)**: Plugin-style `BaseGovConnector` registry (`ConnectorRegistry`) supporting Survey of India, ISRO Bhuvan, Bharat Maps, Data.gov.in, Forest Survey of India, India-WRIS, and any additional department via `GenericDepartmentConnector`.
- **GIS Engine (`backend/app/gis/processor.py`)**: Handles GeoJSON, KML/KMZ, SHP, WMS/WMTS GetCapabilities, and GeoTIFF/DEM inspection.
- **Provider-Independent AI Engine (`backend/app/ai/`)**: Supports `gemini`, `openai_compatible`, `ollama`, and a zero-cost `fallback` mode.

## 2. Data Integrity Guarantees
- No fabricated government datasets are seeded or returned.
- Every `CatalogueResource` preserves `source_agency`, `original_url`, `file_format`, `licence`, and `download_origin` (`official_hosted` vs `external_official`).
- Download verification (`POST /api/v1/admin/resources/{id}/verify`) performs a live HTTP HEAD/GET check and only marks `verified` when confirmed by a 2xx/3xx response.
