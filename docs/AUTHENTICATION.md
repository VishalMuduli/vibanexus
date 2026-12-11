# ViBa Nexus — Authentication & RBAC Architecture

## 1. Roles & Permissions
- **`public_user`** (default on registration): Browse public resources, save favourites, view personal profile and download history. Cannot access `/admin` or modify public resources.
- **`admin`**: Manage resources, government sources, categories, file uploads, download verification, and analytics. Cannot manage roles or system/AI settings.
- **`super_admin`**: Full administrative access including user/role management (`PATCH /api/v1/admin/users/{uid}/role`), audit logs (`GET /api/v1/admin/audit-logs`), AI configuration, and system settings.

## 2. Security Boundaries
- **No self-promotion**: Registration always assigns `public_user`. `UserProfileUpdate` strips `uid`, `role`, `account_status`, and `email_verified`.
- **Server-side verification**: Every protected FastAPI endpoint verifies the Firebase ID token via `firebase_admin.auth.verify_id_token(token, check_revoked=True)`.
- **Role changes**: Assigning a role updates Firestore `users/{uid}`, updates Firebase custom claims, revokes refresh tokens, and records an entry in `role_audit_logs`.

## 3. Initial Super Admin Setup
Do **not** hardcode credentials or auto-promote the first registered user.
1. Register and verify the target user's email through `/register` and `/verify-email`.
2. From a trusted server environment with `GOOGLE_APPLICATION_CREDENTIALS` set:
```bash
cd backend
python scripts/init_super_admin.py --uid <FIREBASE_UID>
```
The script verifies `email_verified == True` and locks itself once a `super_admin` exists.
