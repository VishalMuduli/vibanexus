# ViBa Nexus — Firebase & Firestore Setup Guide

## 1. Environment Configuration
1. **Frontend**: Copy `frontend/.env.example` to `frontend/.env.local` and populate `NEXT_PUBLIC_FIREBASE_*` keys from the Firebase Console.
2. **Backend**: Copy `backend/.env.example` to `backend/.env`.
   - Set `FIREBASE_PROJECT_ID=vibanexus`
   - Set `STORAGE_BUCKET_NAME=vibanexus.firebasestorage.app`
   - Set `GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json` (never commit this file).
   - For local emulator testing, set `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` and `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`.

## 2. Firestore Collections
- `users` — User profile metadata (`uid`, `role`: `public_user | admin | super_admin`). Passwords are never stored here.
- `resources` — Central public resource catalogue (`verification_status`, `source_id`, `category`, `licence`, `attribution`, `spatial_bounds`).
- `government_sources` (and `sources`) — Centrally managed official agency metadata.
- `resource_categories` — Active category definitions (`toposheet`, `gis_data`, `government_document`, `satellite_data`, `map_gallery`).
- `resource_downloads` — Genuine user download attempts and outcomes.
- `resource_updates` — Version history linked to `resources`.
- `saved_resources` — User-owned bookmarks.
- `search_history` — User-owned search logs.
- `ai_settings` / `system_settings` — Restricted to `super_admin` only.

## 3. Deploying Rules & Indexes
From `firebase/`:
```bash
firebase deploy --only firestore:rules,firestore:indexes,storage
```

## 4. Free-Tier & Cost Optimization
- All list endpoints use pagination (`page`, `page_size`) rather than loading entire collections.
- Public category and source metadata can be cached at the HTTP/CDN layer.
- External government files are linked via `original_url` unless redistribution is explicitly permitted by the agency licence.
- External LLM providers (`gemini`, `openai_compatible`) are optional; `AI_PROVIDER=fallback` runs at zero cost.
