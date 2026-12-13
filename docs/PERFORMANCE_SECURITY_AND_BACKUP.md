# ViBa Nexus — Performance, Security & Backup Procedures

## 1. Technical Audit & Implemented Controls

- **Health & Readiness Endpoints**:
  - `GET /health`: Returns minimal status (`status`, `service`, `timestamp`) without exposing credentials, paths, or exception stack traces.
  - `GET /health/ready`: Verifies Firebase initialization readiness and logs a `system_health_logs` entry.
- **API Middleware & Security Headers**:
  - Every FastAPI response includes `X-Request-ID`, `X-Response-Time-Ms`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
  - Next.js `next.config.ts` sets `poweredByHeader: false`, AVIF/WebP image optimization, and matching security headers.
- **Rate Limiting**:
  - Configurable sliding-window rate limits per endpoint group (`auth`, `public_search`, `downloads`, `uploads`, `gis`, `ai`, `admin`) via `/api/v1/admin/security/settings`.
  - Note: In-memory sliding windows apply **per backend worker instance**. Multi-instance deployments require an external shared store (e.g., Redis) for global rate limiting.
- **Firestore Security Rules & Indexes**:
  - `firebase/firestore.rules` enforces `resource_status == 'published' && verification_status == 'verified'` for public reads, protects `kyc_profiles`, `kyc_documents`, `security_events`, `security_alerts`, `security_settings`, `performance_metrics`, and `system_health_logs`, and denies all unmatched collections by default.
  - Obsolete `source_id` index removed from `firebase/firestore.indexes.json`; replaced with `resources`, `security_events`, and `security_alerts` composite indexes.

## 2. Firestore Free-Tier Limits & Cost Optimization

- **Spark (Free) Tier Daily Quotas** (subject to Google Firebase terms):
  - Document reads: 50,000/day
  - Document writes: 20,000/day
  - Document deletes: 20,000/day
  - Stored data: 1 GiB
- **Exact billing & quota usage**: Not connected to Google Cloud Billing API in this codebase; view live usage in the Firebase Console / Google Cloud Monitoring.
- **Storage & Geometry Restrictions**: Large files, rasters, and GIS geometries must never be stored in Firestore documents; store them in Firebase Storage / configured storage vault and keep only metadata references in Firestore.

## 3. Backup & Data Recovery Procedures

> **Status**: Automated scheduled cloud backups are **not** pre-provisioned in this repository and require Blaze-plan `gcloud` scheduling in your GCP project.

### Manual Firestore Export
```bash
gcloud firestore export gs://<YOUR_BACKUP_BUCKET>/firestore-backups/$(date +%Y-%m-%d) \
  --project=<YOUR_FIREBASE_PROJECT_ID>
```

### Restore Firestore Export
```bash
gcloud firestore import gs://<YOUR_BACKUP_BUCKET>/firestore-backups/<BACKUP_DATE> \
  --project=<YOUR_FIREBASE_PROJECT_ID>
```

### Backup Uploaded Files (Cloud Storage)
```bash
gcloud storage cp -r gs://<YOUR_STORAGE_BUCKET>/* gs://<YOUR_BACKUP_BUCKET>/storage-backups/$(date +%Y-%m-%d)/
```
