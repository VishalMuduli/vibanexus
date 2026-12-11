# ViBa Nexus — Search & AI Discovery Architecture

## 1. Search Provider Abstraction (`backend/app/search/provider.py`)
- `BaseSearchProvider` decouples search execution from Firestore storage so providers like Meilisearch, Typesense, or PostgreSQL FTS can be swapped in without altering API routes or frontend code.
- Default `FirestoreIndexedSearchProvider` queries only `published` + `verified` resources and ranks matches across title, tags, geographic fields, agency, and description.

## 2. REST Search Endpoints (`backend/app/api/v1/search.py`)
- `GET /api/v1/search` — Full parameterized search (`q`, `category`, `state`, `district`, `department`, `source_id`, `format`, `licence`, `publication_year`, `sort_by`, `page_size`, `cursor`).
- `GET /api/v1/search/suggestions` — Prefix-matched autocomplete suggestions.
- `GET/POST/DELETE /api/v1/search/history` — User-owned private search history.
- `GET /api/v1/search/analytics` — Aggregated search telemetry (Admin only).

## 3. AI Natural-Language Search (`POST /api/v1/ai/search`)
- Extracts structured categories, Indian geographic locations, and file formats from natural-language queries.
- Queries only the real Central Resource Catalogue and falls back automatically to conventional keyword search when strict filters return zero matches or when no external LLM key is configured.
