import io
from fastapi.testclient import TestClient

from app.main import app
from app.models.subscription import KycReviewRequest, KycSubmissionRequest, PlanCode
from app.services.firebase_service import firebase_service
from app.services.subscription_service import subscription_service

client = TestClient(app)
ADMIN_HEADERS = {"Authorization": "Bearer dev-admin-token"}


def _submit_with_docs(uid: str, name: str, email: str, mobile: str, aadhaar: str, pan: str):
    subscription_service.submit_kyc(
        uid,
        KycSubmissionRequest(
            full_name=name,
            mobile_number=mobile,
            email=email,
            aadhaar_or_vid=aadhaar,
            pan_number=pan,
            consent_accepted=True,
        ),
    )
    import asyncio
    from fastapi import UploadFile

    async def _up():
        await subscription_service.upload_kyc_document(
            uid,
            "aadhaar_front",
            UploadFile(filename="aadhaar.png", file=io.BytesIO(b"\x89PNG\r\n\x1a\naadhaar-" + uid.encode())),
        )
        return await subscription_service.upload_kyc_document(
            uid,
            "pan_card",
            UploadFile(filename="pan.png", file=io.BytesIO(b"\x89PNG\r\n\x1a\npan-" + uid.encode())),
        )

    return asyncio.run(_up())


def test_kyc_visibility_legacy_status_and_notification_lifecycle():
    u1 = "kyc_notif_u1"
    u2 = "kyc_notif_u2"

    # Legacy/incomplete record in Firestore should not crash list_kyc_requests
    firebase_service.set_document(
        "user_kyc_profiles",
        "legacy_kyc_user",
        {
            "user_id": "legacy_kyc_user",
            "status": "Pending Verification",
            "full_name": "Legacy Customer",
            "email": "legacy@example.com",
        },
    )

    _submit_with_docs(u1, "Aarav Mehta", "aarav.notif@example.com", "9811111111", "XXXX-XXXX-1122", "ABCPM1122A")
    _submit_with_docs(u2, "Priya Nair", "priya.notif@example.com", "9822222222", "XXXX-XXXX-3344", "ABCPN3344B")

    # 1. Admin KYC list with status=pending_verification must return all pending-review records
    resp = client.get("/api/v1/admin/kyc?status=pending_verification", headers=ADMIN_HEADERS)
    assert resp.status_code == 200
    uids = {r["user_id"] for r in resp.json()}
    assert u1 in uids
    assert u2 in uids
    assert "legacy_kyc_user" in uids

    # 2. Pending admin KYC notifications must exist for u1 and u2 without duplicates
    notif_resp = client.get("/api/v1/admin/kyc-notifications?status=pending", headers=ADMIN_HEADERS)
    assert notif_resp.status_code == 200
    notifs = notif_resp.json()["notifications"]
    u1_notifs = [n for n in notifs if n["user_id"] == u1]
    u2_notifs = [n for n in notifs if n["user_id"] == u2]
    assert len(u1_notifs) == 1
    assert len(u2_notifs) == 1
    assert u1_notifs[0]["customer_name"] == "Aarav Mehta"
    assert u1_notifs[0]["submission_date"]
    assert u1_notifs[0]["submission_time"]

    # 3. Viewing profile/documents must NOT remove pending notification
    assert client.get(f"/api/v1/admin/kyc/{u1}/profile", headers=ADMIN_HEADERS).status_code == 200
    assert client.get(f"/api/v1/admin/kyc/{u1}/documents", headers=ADMIN_HEADERS).status_code == 200
    still_pending = client.get("/api/v1/admin/kyc-notifications?status=pending", headers=ADMIN_HEADERS).json()["notifications"]
    assert any(n["user_id"] == u1 for n in still_pending)

    # 4. Approving u1 removes ONLY u1's notification permanently, preserves u2's, and preserves KYC & docs
    rev = client.post(
        f"/api/v1/admin/kyc/{u1}/review",
        headers=ADMIN_HEADERS,
        json={"decision": "approved", "remarks": "Verified documents"},
    )
    assert rev.status_code == 200
    assert rev.json()["status"] == "approved"

    after_notifs = client.get("/api/v1/admin/kyc-notifications?status=pending", headers=ADMIN_HEADERS).json()["notifications"]
    assert not any(n["user_id"] == u1 for n in after_notifs)
    assert any(n["user_id"] == u2 for n in after_notifs)

    # Completed notification recorded and KYC documents still accessible
    completed = client.get("/api/v1/admin/kyc-notifications?status=completed", headers=ADMIN_HEADERS).json()["notifications"]
    assert any(n["user_id"] == u1 and n["action_taken"] == "approved" for n in completed)
    docs_after = client.get(f"/api/v1/admin/kyc/{u1}/documents", headers=ADMIN_HEADERS).json()
    assert len(docs_after) >= 2

    # 5. Admin customer profile update works and logs activity
    upd = client.patch(
        f"/api/v1/admin/customers/{u1}",
        headers=ADMIN_HEADERS,
        json={"organization": "Survey GIS Lab", "reason": "Updated org"},
    )
    assert upd.status_code == 200
    assert upd.json()["user"]["organization"] == "Survey GIS Lab"
    assert any(a["action"] == "customer_profile_updated" for a in upd.json()["activity_history"])

    # 6. Expired subscription shows status="expired" in admin_list_subscriptions
    sub = subscription_service.activate_free_trial(u1)
    sub_doc = firebase_service.get_document("user_subscriptions", sub.subscription_id)
    sub_doc["expires_at"] = "2020-01-01T00:00:00+00:00"
    firebase_service.set_document("user_subscriptions", sub.subscription_id, sub_doc)
    subs = client.get("/api/v1/admin/subscriptions", headers=ADMIN_HEADERS).json()
    u1_sub = next(s for s in subs if s["subscription_id"] == sub.subscription_id)
    assert u1_sub["status"] == "expired"
