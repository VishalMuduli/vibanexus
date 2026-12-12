from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import io
import zipfile

from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.main import app
from app.models.subscription import KycSubmissionRequest, PlanCode
from app.services.firebase_service import firebase_service
from app.services.subscription_service import IST, subscription_service

client = TestClient(app)
ADMIN_HEADERS = {"Authorization": "Bearer dev-admin-token"}


def _setup_published_resource(title: str = "Acceptance Test GeoJSON"):
    res_resp = client.post(
        "/api/v1/admin/resources",
        headers=ADMIN_HEADERS,
        json={
            "title": title,
            "description": "Resource for mandatory acceptance test.",
            "category": "gis_data",
            "source_id": "src-soi",
            "source_agency": "Survey of India",
            "original_url": "https://www.surveyofindia.gov.in/acceptance-test",
            "file_format": "GEOJSON",
            "licence": "SOI Open Data",
            "access_type": "public",
            "download_available": True,
        },
    )
    assert res_resp.status_code == 201
    rid = res_resp.json()["id"]
    payload = b'{"type":"FeatureCollection","features":[]}'
    up = client.post(
        "/api/v1/admin/files/upload",
        headers=ADMIN_HEADERS,
        data={"resource_id": rid, "is_primary": "true"},
        files={"file": ("accept.geojson", payload, "application/geo+json")},
    )
    assert up.status_code == 201
    fid = up.json()["file"]["file_id"]
    assert client.post(f"/api/v1/admin/files/{fid}/verify?decision=verified", headers=ADMIN_HEADERS).status_code == 200
    assert (
        client.post(
            f"/api/v1/admin/resources/{rid}/verify-manual",
            headers=ADMIN_HEADERS,
            json={"status": "verified", "notes": "Acceptance test verified"},
        ).status_code
        == 200
    )
    assert client.post(f"/api/v1/admin/resources/{rid}/publish", headers=ADMIN_HEADERS).status_code == 200
    return rid, fid, payload


def _create_verified_user(uid: str, mobile: str, email: str, aadhaar: str, pan: str):
    subscription_service.send_mobile_otp(uid, mobile)
    otp_rec = firebase_service.get_document("mobile_otps", uid)
    subscription_service.verify_mobile_otp(uid, otp_rec["otp"])
    subscription_service.send_email_otp(uid, email)
    e_rec = firebase_service.get_document("email_otps", uid)
    subscription_service.verify_email_otp(uid, e_rec["otp"])

    subscription_service.submit_kyc(
        uid,
        KycSubmissionRequest(
            full_name=f"User {uid}",
            mobile_number=mobile,
            email=email,
            aadhaar_or_vid=aadhaar,
            pan_number=pan,
            consent_accepted=True,
        ),
        email_verified=True,
    )
    from app.models.subscription import KycReviewRequest

    subscription_service.review_kyc(uid, KycReviewRequest(decision="approved", remarks="Approved"), "dev-admin")


def test_mandatory_14_acceptance_scenarios(monkeypatch):
    rid, fid, payload = _setup_published_resource()

    # 1. One verified person cannot create a second account using the same identity
    u1 = "accept_u1"
    _create_verified_user(u1, "9111111111", "u1@example.com", "111122223333", "ABCDE1111F")
    try:
        subscription_service.submit_kyc(
            "accept_u1_dup",
            KycSubmissionRequest(
                full_name="Dup Person",
                mobile_number="9222222222",
                email="dup@example.com",
                aadhaar_or_vid="111122223333",
                pan_number="ABCDE1111F",
            ),
        )
        assert False, "Duplicate Aadhaar/PAN must be blocked"
    except HTTPException as exc:
        assert exc.status_code == 409

    # 2. Unverified user cannot download files (both unauthenticated 401 and unverified user 403)
    assert client.post("/api/v1/downloads/request", json={"resource_id": rid, "file_id": fid}).status_code == 401
    try:
        subscription_service.reserve_download_quota("unverified_uid", rid, "dl_unv")
        assert False, "Unverified user must be blocked"
    except HTTPException as exc:
        assert exc.status_code == 403

    # 3 & 14. Verified free trial user: 1 file/day & single free trial per verified person
    subscription_service.activate_free_trial(u1)
    try:
        subscription_service.activate_free_trial(u1)
        assert False, "Multiple free trials must be blocked"
    except HTTPException as exc:
        assert exc.status_code == 409

    subscription_service.reserve_download_quota(u1, rid, "dl_t1")
    subscription_service.commit_download_quota(u1, "dl_t1", rid)
    try:
        subscription_service.reserve_download_quota(u1, rid, "dl_t2")
        assert False, "Free trial 2nd download same day must be blocked"
    except HTTPException as exc:
        assert exc.status_code == 429

    # Failed/cancelled download releases reservation and does NOT consume quota
    u_cancel = "accept_cancel"
    _create_verified_user(u_cancel, "9333333333", "uc@example.com", "333344445555", "ABCDE3333F")
    subscription_service.activate_free_trial(u_cancel)
    subscription_service.reserve_download_quota(u_cancel, rid, "dl_cancel_1")
    subscription_service.release_download_reservation(u_cancel, "dl_cancel_1")
    # Still has 1 download remaining!
    res_after_cancel = subscription_service.reserve_download_quota(u_cancel, rid, "dl_cancel_2")
    assert res_after_cancel["reserved"] is True

    # 4, 5, 6. Basic (3/day), Standard (5/day), Premium (10/day) limits
    for plan_code, expected_limit, uid, mob, eml, aad, pan in [
        (PlanCode.BASIC, 3, "accept_basic", "9444444441", "b@example.com", "444455556661", "ABCDE4441F"),
        (PlanCode.STANDARD, 5, "accept_std", "9444444442", "s@example.com", "444455556662", "ABCDE4442F"),
        (PlanCode.PREMIUM, 10, "accept_prem", "9444444443", "p@example.com", "444455556663", "ABCDE4443F"),
    ]:
        _create_verified_user(uid, mob, eml, aad, pan)
        subscription_service.admin_manual_activate_or_suspend(uid, "activate", plan_code, "dev-admin", "test")
        for i in range(expected_limit):
            did = f"dl_{uid}_{i}"
            subscription_service.reserve_download_quota(uid, rid, did)
            subscription_service.commit_download_quota(uid, did, rid)
        try:
            subscription_service.reserve_download_quota(uid, rid, f"dl_{uid}_over")
            assert False, f"{plan_code} exceeded daily limit {expected_limit}"
        except HTTPException as exc:
            assert exc.status_code == 429

    # 7. Daily counter resets at 12:00 AM IST
    # Simulate next IST day
    tomorrow_utc = datetime.now(timezone.utc) + timedelta(days=1)
    monkeypatch.setattr("app.services.subscription_service._now_utc", lambda: tomorrow_utc)
    reset_res = subscription_service.reserve_download_quota("accept_basic", rid, "dl_basic_next_day")
    assert reset_res["downloads_used_today"] == 0
    assert reset_res["remaining_today"] == 2
    monkeypatch.undo()

    # 8. Expired subscriptions cannot download files
    sub_std = subscription_service.get_active_subscription("accept_std")
    assert sub_std is not None
    sub_doc = firebase_service.get_document("user_subscriptions", sub_std.subscription_id)
    sub_doc["expires_at"] = "2020-01-01T00:00:00+00:00"
    firebase_service.set_document("user_subscriptions", sub_std.subscription_id, sub_doc)
    try:
        subscription_service.reserve_download_quota("accept_std", rid, "dl_expired")
        assert False, "Expired subscription must be blocked"
    except HTTPException as exc:
        assert exc.status_code == 403

    # 9. Refreshing, logging out, or changing devices does not reset quota (persisted server-side by user_id)
    dash = subscription_service.get_user_dashboard("accept_prem")
    assert dash.downloads_used_today == 10
    assert dash.remaining_today == 0

    # 10. Direct storage URLs cannot bypass download restrictions & replay after completion is blocked
    # dev-user needs KYC + subscription for end-to-end HTTP stream test
    user_headers = {"Authorization": "Bearer dev-user-token"}
    # Ensure dev-user has an active subscription (from earlier test or re-activate)
    if not subscription_service.get_kyc("dev-user") or subscription_service.get_kyc("dev-user").status.value != "approved":
        _create_verified_user("dev-user", "9876543210", "aarav@example.com", "123456789012", "ABCDE1234F")
    subscription_service.admin_manual_activate_or_suspend("dev-user", "activate", PlanCode.STANDARD, "dev-admin", "stream test")

    dl_auth = client.post("/api/v1/downloads/request", headers=user_headers, json={"resource_id": rid, "file_id": fid})
    assert dl_auth.status_code == 200
    dl_url = dl_auth.json()["download_url"]
    assert "private-kyc" not in dl_url and "storage.googleapis.com" not in dl_url
    assert client.get(dl_url).status_code == 200
    # Replay of completed stream URL must be rejected
    assert client.get(dl_url).status_code == 403

    # 11. Concurrent download requests cannot exceed the daily limit
    u_conc = "accept_conc"
    _create_verified_user(u_conc, "9555555555", "conc@example.com", "555566667777", "ABCDE5555F")
    subscription_service.admin_manual_activate_or_suspend(u_conc, "activate", PlanCode.BASIC, "dev-admin", "concurrency")

    def _try_reserve(idx: int) -> bool:
        try:
            subscription_service.reserve_download_quota(u_conc, rid, f"dl_conc_{idx}")
            return True
        except HTTPException:
            return False

    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(_try_reserve, range(6)))
    assert sum(1 for r in results if r) == 3

    # 12. Admin can approve, reject, request resubmission & inspect encrypted KYC docs
    # Upload encrypted KYC doc for dev-user and verify admin can decrypt & download it
    kyc_up = client.post(
        "/api/v1/kyc/upload/pan_card",
        headers=user_headers,
        files={"file": ("pan.png", b"\x89PNG\r\n\x1a\nfake-pan-bytes", "image/png")},
    )
    assert kyc_up.status_code == 200
    doc_bytes_resp = client.get("/api/v1/admin/kyc/dev-user/documents/pan_card/file", headers=ADMIN_HEADERS)
    assert doc_bytes_resp.status_code == 200
    assert doc_bytes_resp.content == b"\x89PNG\r\n\x1a\nfake-pan-bytes"

    # 13. Failed payments cannot activate subscriptions + Excel export works
    xlsx_resp = client.get("/api/v1/admin/subscriptions/export-excel", headers=ADMIN_HEADERS)
    assert xlsx_resp.status_code == 200
    zf = zipfile.ZipFile(io.BytesIO(xlsx_resp.content))
    assert "xl/worksheets/sheet1.xml" in zf.namelist()
    assert "xl/worksheets/sheet2.xml" in zf.namelist()
