"""
Secure Initial Super Admin Initialization Script.
Requires an existing verified Firebase Authentication UID.
Never hardcodes credentials or auto-promotes the first registered user.

Usage:
  python scripts/init_super_admin.py --uid <FIREBASE_UID>
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from firebase_admin import auth as fb_auth
from app.models.user import UserRole
from app.services.firebase_service import firebase_service
from app.services.user_service import user_service


def main() -> int:
    parser = argparse.ArgumentParser(description="Initialize first ViBa Nexus Super Admin.")
    parser.add_argument("--uid", required=True, help="Existing verified Firebase Auth UID")
    parser.add_argument("--force", action="store_true", help="Allow even if a super_admin already exists")
    args = parser.parse_args()

    firebase_service.initialize()
    if not firebase_service.is_initialized:
        print("ERROR: Firebase Admin SDK is not configured. Set GOOGLE_APPLICATION_CREDENTIALS in .env.")
        return 1

    existing_admins = [u for u in user_service.list_users() if u.role == UserRole.SUPER_ADMIN]
    if existing_admins and not args.force:
        print("ERROR: A super_admin already exists. Initialization is locked (pass --force to override).")
        return 1

    fb_user = fb_auth.get_user(args.uid)
    if not fb_user.email_verified:
        print("ERROR: Target user's email is not verified in Firebase Authentication.")
        return 1

    user_service.get_or_create_profile(
        {
            "uid": fb_user.uid,
            "email": fb_user.email or "",
            "name": fb_user.display_name or "",
            "email_verified": fb_user.email_verified,
        }
    )
    updated = user_service.assign_user_role(
        target_uid=fb_user.uid,
        new_role=UserRole.SUPER_ADMIN,
        actor_uid="cli-init-script",
    )
    print(f"SUCCESS: Assigned super_admin role to {updated.email} ({updated.uid}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
