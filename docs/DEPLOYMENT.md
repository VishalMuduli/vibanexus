# ViBa Nexus — Free-Tier Deployment Guide (Vercel + FastAPI + Firebase)

## 1. Git Repository Setup
1. Initialize Git at the repository root and push to GitHub/GitLab/Bitbucket.
2. Verify `.gitignore` excludes `.env`, `.env.local`, and all `*firebase-adminsdk*.json` / `serviceAccountKey.json` files.

## 2. Vercel Account Setup (Frontend)
1. Sign in to [Vercel](https://vercel.com) (Hobby plan is free for eligible personal/non-commercial projects; review current Vercel plan terms before commercial or organizational use).

## 3. Frontend Project Import
1. Click **Add New Project** in Vercel and import your repository.
2. Set **Root Directory** to `frontend`.
3. Confirm **Framework Preset** is `Next.js` (matches `frontend/vercel.json`).

## 4. Frontend Environment Variables
Configure in Vercel **Project Settings → Environment Variables**:
- `NEXT_PUBLIC_API_BASE_URL` = `https://<your-fastapi-backend-domain>/api/v1`
- `NEXT_PUBLIC_SITE_URL` = `https://<your-vercel-domain>`
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_DATABASE_URL`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID`

## 5. Firebase Project Connection
1. Deploy Firestore rules, indexes, and Storage rules from `firebase/`:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```
2. Add your Vercel production and preview domains to **Firebase Console → Authentication → Settings → Authorized domains**.

## 6. FastAPI Backend Hosting (Independent from Vercel)
Deploy `backend/` to a Python-compatible host (e.g., Render Free Web Service, Railway, Fly.io, or Google Cloud Run) using `infrastructure/docker/backend.Dockerfile` or:
```bash
uvicorn app.main:app --host 0.0.0.0 --port $PORT
```
Configure backend environment variables:
- `API_ENVIRONMENT=production`
- `API_SECRET_KEY=<strong-random-secret>`
- `FIREBASE_PROJECT_ID=vibanexus`
- `STORAGE_BUCKET_NAME=vibanexus.firebasestorage.app`
- `GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/serviceAccountKey.json`

## 7. CORS Configuration
Set `CORS_ALLOWED_ORIGINS` on the FastAPI backend to your Vercel production URL (e.g., `https://vibanexus.vercel.app`).

## 8. Production API Connection
Verify `GET https://<your-backend>/api/v1/health` returns `{"status": "ok", "firebase_connected": true}` before routing traffic.

## 9. Custom Domain Configuration
Add your custom domain in **Vercel → Project Settings → Domains**, update DNS records, and add the custom domain to Firebase Authorized Domains and backend `CORS_ALLOWED_ORIGINS`.

## 10. Troubleshooting
- **CORS errors**: Ensure `CORS_ALLOWED_ORIGINS` includes the exact `https://` origin without a trailing slash.
- **401 Unauthorized on `/admin/*`**: Ensure the signed-in user has verified their email and was assigned `admin` or `super_admin` via `backend/scripts/init_super_admin.py`.
- **Large GIS files**: Prefer official government `original_url` links rather than proxying large rasters through free-tier serverless functions.
