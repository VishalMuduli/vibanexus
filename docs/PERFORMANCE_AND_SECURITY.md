# ViBa Nexus — Performance, Security, Backup & Deployment Guide

## 1. Architecture Summary
- **Frontend**: Next.js (App Router, React, TypeScript, Tailwind CSS) on Vercel (`poweredByHeader: false`, `image/avif` + `image/webp` optimization, security headers in `frontend/next.config.ts`).
- **Backend**: FastAPI (Python) with structured request IDs, `X-Response-Time-Ms` timing headers, per-instance sliding-window rate limiting, TTL caching for public catalogue reads, and server-side Firebase ID token + RBAC verification.
- **Database & Auth**: Firebase Firestore & Firebase Authentication (`public_user`, `admin`, `super_admin` roles).
- **Storage**: Private Firebase Storage buckets (`private-kyc/**` denied to all client SDKs; backend Admin SDK decryption/streaming only) and HMAC-signed backend streaming for verified resource downloads.
- **Government Resources / Sources**: Permanently removed from the platform.

## 2. Firestore Free-Tier Limits & Cost Control
Firebase Spark (free) tier daily limits:
- **Reads**: 50,000 / day
- **Writes**: 20,000 / day
- **Deletes**: 20,000 / day
- **Storage**: 1 GiB

Exact Firestore billing and quota usage require Google Cloud Monitoring / Firebase Console billing metrics; the `/admin/performance` dashboard explicitly labels database quota notes as `calculated_estimate` rather than fabricating live billing numbers.

Composite indexes are defined in `firebase/firestore.indexes.json` for `resources`, `security_events`, `security_alerts`, `saved_resources`, `resource_downloads`, and `search_history`.

## 3. Backup & Data Recovery Procedures
> **Status**: Automated scheduled backups are **not** active in this repository by default. To enable automated backups in production, configure a Google Cloud Scheduler job or run manual exports using the Firebase/Google Cloud CLI.

### Firestore Export (Backup)
```bash
gcloud firestore export gs://<YOUR_BACKUP_BUCKET>/firestore-backups/$(date +%Y-%m-%d) \
  --project=<YOUR_FIREBASE_PROJECT_ID>
```
Covers: `users`, `resources`, `resource_categories`, `resource_versions`, `resource_updates`, `user_kyc_profiles`, `kyc_documents`, `kyc_document_versions`, `user_subscriptions`, `payment_transactions`, `security_events`, `security_alerts`, and `role_audit_logs`.

### Firestore Import (Restore)
```bash
gcloud firestore import gs://<YOUR_BACKUP_BUCKET>/firestore-backups/<BACKUP_DATE> \
  --project=<YOUR_FIREBASE_PROJECT_ID>
```

### Firebase Storage Backup
```bash
gsutil -m cp -r gs://<YOUR_STORAGE_BUCKET> gs://<YOUR_BACKUP_BUCKET>/storage-backups/$(date +%Y-%m-%d)
```

### Recovery Limitations & Access Control
- Backup buckets must restrict IAM read/write access to project owners/admins only (no public read).
- Restoring `user_kyc_profiles` / `kyc_documents` requires keeping the same `API_SECRET_KEY` (Fernet key derivation) so encrypted KYC documents remain decryptable.
- Do not delete existing `kyc_document_versions` or `resource_versions` during routine maintenance.

## 4. Rate Limiting Scope
`SecurityAndPerformanceService.check_rate_limit` uses an in-memory sliding window per backend instance (`rate_limit_scope: "per_backend_instance"`). For multi-instance horizontal scaling, place a reverse proxy / WAF or shared Redis store in front of the FastAPI workers.
