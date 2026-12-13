import json
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_endpoint():
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["service"] == "ViBa Nexus"


def test_admin_requires_authentication():
    resp = client.get("/api/v1/admin/analytics")
    assert resp.status_code == 401


def test_admin_create_resource_and_filter():
    headers = {"Authorization": "Bearer dev-admin-token"}
    create_resp = client.post(
        "/api/v1/admin/resources",
        headers=headers,
        json={
            "title": "Test Official Boundary Reference",
            "description": "Verified test entry for API foundation validation.",
            "category": "gis_data",
            "source_id": "src-soi",
            "source_agency": "Survey of India",
            "original_url": "https://www.surveyofindia.gov.in/",
            "download_origin": "external_official",
            "file_format": "GEOJSON",
            "licence": "SOI Open Series Map Terms",
            "tags": ["boundary", "test"],
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    res_id = created["id"]
    assert created["verification_status"] == "pending"
    assert created["resource_status"] == "draft"

    # Unverified/draft resource must not be exposed on public catalogue API
    pre_list = client.get("/api/v1/resources?category=gis_data&file_format=GEOJSON")
    assert pre_list.status_code == 200
    assert pre_list.json()["meta"]["total_items"] == 0

    # Verify manually and publish
    verify_resp = client.post(
        f"/api/v1/admin/resources/{res_id}/verify-manual",
        headers=headers,
        json={"status": "verified", "notes": "Checked official portal."},
    )
    assert verify_resp.status_code == 200
    assert verify_resp.json()["verification_status"] == "verified"

    pub_resp = client.post(f"/api/v1/admin/resources/{res_id}/publish", headers=headers)
    assert pub_resp.status_code == 200
    assert pub_resp.json()["resource_status"] == "published"

    list_resp = client.get("/api/v1/resources?category=gis_data&file_format=GEOJSON")
    assert list_resp.status_code == 200
    assert list_resp.json()["meta"]["total_items"] >= 1

    # Update history recorded
    upd_resp = client.get(f"/api/v1/resources/{res_id}/updates")
    assert upd_resp.status_code == 200
    assert len(upd_resp.json()) >= 1


def test_gis_inspect_geojson():
    sample = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"name": "Delhi"},
                "geometry": {"type": "Point", "coordinates": [77.209, 28.6139]},
            }
        ],
    }
    resp = client.post(
        "/api/v1/gis/inspect",
        files={"file": ("sample.geojson", json.dumps(sample).encode("utf-8"), "application/geo+json")},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["format"] == "GEOJSON"
    assert data["feature_count"] == 1
    assert "Point" in data["geometry_types"]


def test_ai_understand_query_and_assistant():
    u_resp = client.post("/api/v1/ai/understand-query", json={"query": "shapefile kml geojson"})
    assert u_resp.status_code == 200
    assert "shapefiles" in u_resp.json()["inferred_categories"]

    a_resp = client.post("/api/v1/ai/assistant", json={"question": "What CRS does WGS84 use?"})
    assert a_resp.status_code == 200
    assert a_resp.json()["provider_used"] == "fallback"


def test_categories_featured_recent_and_user_endpoints():
    cat_resp = client.get("/api/v1/categories")
    assert cat_resp.status_code == 200
    assert len(cat_resp.json()) >= 5

    feat_resp = client.get("/api/v1/resources/featured")
    assert feat_resp.status_code == 200

    recent_resp = client.get("/api/v1/resources/recent")
    assert recent_resp.status_code == 200

    # Private user endpoints require authentication
    assert client.get("/api/v1/users/me").status_code == 401
    assert client.get("/api/v1/downloads/history").status_code == 401

    user_headers = {"Authorization": "Bearer dev-user-token"}
    me_resp = client.get("/api/v1/users/me", headers=user_headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["role"] == "public_user"

    # Public user cannot access admin endpoints
    assert client.get("/api/v1/admin/analytics", headers=user_headers).status_code == 403

    # Super Admin can list users, promote public user to admin, and inspect audit logs
    admin_headers = {"Authorization": "Bearer dev-admin-token"}
    users_resp = client.get("/api/v1/admin/users", headers=admin_headers)
    assert users_resp.status_code == 200
    assert any(u["uid"] == "dev-user" for u in users_resp.json())

    role_resp = client.patch(
        "/api/v1/admin/users/dev-user/role",
        headers=admin_headers,
        json={"role": "admin"},
    )
    assert role_resp.status_code == 200
    assert role_resp.json()["role"] == "admin"

    audit_resp = client.get("/api/v1/admin/audit-logs", headers=admin_headers)
    assert audit_resp.status_code == 200
    assert len(audit_resp.json()) >= 1


def test_search_suggestions_history_and_ai_search():
    s_resp = client.get("/api/v1/search?q=Boundary")
    assert s_resp.status_code == 200
    assert "search_provider" in s_resp.json()

    sug_resp = client.get("/api/v1/search/suggestions?q=Shap")
    assert sug_resp.status_code == 200
    assert any("Shapefile" in item for item in sug_resp.json())

    ai_resp = client.post(
        "/api/v1/ai/search",
        json={"query": "Find Odisha district boundary shapefiles"},
    )
    assert ai_resp.status_code == 200
    body = ai_resp.json()
    assert body["detected_location"] == "Odisha"
    assert "explanation" in body


def test_government_endpoints_removed_and_private_categories_active():
    assert client.get("/api/v1/toposheets").status_code == 404
    assert client.get("/api/v1/government-documents").status_code == 404
    cats = client.get("/api/v1/categories").json()
    cat_ids = {c["category_id"] for c in cats}
    assert "kml_kmz" in cat_ids
    assert "shapefiles" in cat_ids
    assert "toposheet" not in cat_ids
    assert "government_document" not in cat_ids


def test_gis_data_library_endpoints_and_format_detection():
    from app.gis.processor import gis_processor

    assert gis_processor.detect_format_from_bytes("unknown.bin", b"II*\x00\x08\x00") == "GEOTIFF"
    assert gis_processor.detect_format_from_bytes("unknown.bin", b"SQLite format 3\x00") == "GPKG"

    # Empty public state before any verified dataset is published
    resp = client.get("/api/v1/gis-data")
    assert resp.status_code == 200


def test_satellite_data_library_endpoints():
    cats = client.get("/api/v1/satellite-data/categories")
    assert cats.status_code == 200
    assert len(cats.json()) == 5

    srcs = client.get("/api/v1/satellite-data/sources")
    assert srcs.status_code == 200

    # Empty public state before any verified satellite product is published
    sat = client.get("/api/v1/satellite-data")
    assert sat.status_code == 200
    assert sat.json()["meta"]["total_items"] == 0


def test_map_gallery_endpoints():
    cats = client.get("/api/v1/maps/categories")
    assert cats.status_code == 200
    assert len(cats.json()) == 7

    # Empty public state before any verified map is published
    maps_resp = client.get("/api/v1/maps")
    assert maps_resp.status_code == 200
    assert maps_resp.json()["meta"]["total_items"] == 0

    # Admin exports list requires auth
    assert client.get("/api/v1/admin/maps/exports").status_code == 401


def test_india_gis_explorer_hierarchy_search_and_lookup():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    # Empty public state before any verified boundary is published (no fake boundaries)
    assert client.get("/api/v1/india-gis/states").json()["meta"]["total_items"] == 0
    assert client.get("/api/v1/india-gis/layers").json() == []

    # Admin boundary creation requires auth
    assert client.get("/api/v1/admin/administrative-boundaries").status_code == 401

    # Create a state boundary with a valid polygon geometry
    state_poly = {
        "type": "Polygon",
        "coordinates": [[[81.0, 17.5], [87.5, 17.5], [87.5, 22.6], [81.0, 22.6], [81.0, 17.5]]],
    }
    state_resp = client.post(
        "/api/v1/admin/administrative-boundaries",
        headers=admin_headers,
        json={
            "name": "Odisha",
            "level": "state",
            "state_name": "Odisha",
            "official_code": "21",
            "source_name": "Survey of India",
            "source_url": "https://www.surveyofindia.gov.in/",
            "licence": "SOI Open Data Terms",
            "geometry": state_poly,
        },
    )
    assert state_resp.status_code == 201
    state_id = state_resp.json()["boundary_id"]

    # Draft boundary must not appear publicly
    assert client.get("/api/v1/india-gis/states").json()["meta"]["total_items"] == 0

    # Verify and publish state boundary
    assert client.post(
        f"/api/v1/admin/administrative-boundaries/{state_id}/verify",
        headers=admin_headers,
    ).status_code == 200
    assert client.post(
        f"/api/v1/admin/administrative-boundaries/{state_id}/publish",
        headers=admin_headers,
    ).status_code == 200

    # Now state appears in public states & layers
    states_pub = client.get("/api/v1/india-gis/states")
    assert states_pub.status_code == 200
    assert states_pub.json()["meta"]["total_items"] == 1

    # Create, verify, publish child district boundary
    dist_poly = {
        "type": "Polygon",
        "coordinates": [[[83.5, 21.8], [85.2, 21.8], [85.2, 22.5], [83.5, 22.5], [83.5, 21.8]]],
    }
    dist_resp = client.post(
        "/api/v1/admin/administrative-boundaries",
        headers=admin_headers,
        json={
            "name": "Sundargarh",
            "level": "district",
            "parent_id": state_id,
            "state_name": "Odisha",
            "district_name": "Sundargarh",
            "official_code": "374",
            "source_name": "Survey of India",
            "source_url": "https://www.surveyofindia.gov.in/",
            "geometry": dist_poly,
        },
    )
    assert dist_resp.status_code == 201
    dist_id = dist_resp.json()["boundary_id"]
    assert client.post(
        f"/api/v1/admin/administrative-boundaries/{dist_id}/verify",
        headers=admin_headers,
    ).status_code == 200
    assert client.post(
        f"/api/v1/admin/administrative-boundaries/{dist_id}/publish",
        headers=admin_headers,
    ).status_code == 200

    # Hierarchy check: district -> ancestor Odisha; state -> child Sundargarh
    hier = client.get(f"/api/v1/india-gis/hierarchy/{dist_id}")
    assert hier.status_code == 200
    assert len(hier.json()["ancestors"]) == 1
    assert hier.json()["ancestors"][0]["name"] == "Odisha"

    # Point-in-polygon coordinate lookup inside Sundargarh
    lookup = client.get("/api/v1/india-gis/lookup?lat=22.1&lon=84.0")
    assert lookup.status_code == 200
    names = [m["name"] for m in lookup.json()["matches"]]
    assert "Odisha" in names
    assert "Sundargarh" in names

    # Search by name
    search_resp = client.get("/api/v1/india-gis/search?q=Sundar")
    assert search_resp.status_code == 200
    assert search_resp.json()["meta"]["total_items"] == 1


def test_forest_environment_manual_workflow_geojson_validation_and_odisha_filter():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    # Public endpoint starts empty (no fake forest boundaries)
    assert client.get("/api/v1/forest-environment/datasets").json()["meta"]["total_items"] == 0
    assert len(client.get("/api/v1/forest-environment/categories").json()) == 11

    # Admin creates a forest boundary dataset for Odisha
    create_resp = client.post(
        "/api/v1/admin/forest-environment/datasets",
        headers=admin_headers,
        json={
            "title": "Sundargarh Forest Division Boundary",
            "description": "Verified forest division boundary in Odisha.",
            "environment_category": "forest_boundaries",
            "boundary_legal_status": "notified_legal_boundary",
            "department": "Odisha Forest, Environment and Climate Change Department",
            "source_name": "Forest Survey of India / Odisha Forest Dept",
            "official_source_website": "https://forest.odisha.gov.in",
            "source_url": "https://forest.odisha.gov.in/divisions",
            "state": "Odisha",
            "district": "Sundargarh",
            "forest_division": "Sundargarh Division",
            "file_format": "GEOJSON",
        },
    )
    assert create_resp.status_code == 201
    rid = create_resp.json()["resource_id"]

    # Draft must not appear publicly
    assert client.get("/api/v1/forest-environment/datasets").json()["meta"]["total_items"] == 0

    # Upload valid GeoJSON and verify + publish
    geojson_bytes = (
        b'{"type":"FeatureCollection","features":[{"type":"Feature","properties":{"name":"Sundargarh"},'
        b'"geometry":{"type":"Polygon","coordinates":[[[83.8,22.0],[84.2,22.0],[84.2,22.3],[83.8,22.3],[83.8,22.0]]]}}]}'
    )
    up = client.post(
        f"/api/v1/admin/forest-environment/datasets/{rid}/upload",
        headers=admin_headers,
        files={"file": ("sundargarh_forest.geojson", geojson_bytes, "application/geo+json")},
    )
    assert up.status_code == 200
    assert up.json()["validation_report"]["is_valid"] is True

    assert client.post(
        f"/api/v1/admin/forest-environment/datasets/{rid}/verify",
        headers=admin_headers,
    ).status_code == 200
    assert client.post(
        f"/api/v1/admin/forest-environment/datasets/{rid}/publish",
        headers=admin_headers,
    ).status_code == 200

    # Odisha filter & public GeoJSON preview work
    odisha = client.get("/api/v1/forest-environment/datasets?state=Odisha")
    assert odisha.status_code == 200
    assert odisha.json()["meta"]["total_items"] == 1

    prev = client.get(f"/api/v1/forest-environment/datasets/{rid}/preview")
    assert prev.status_code == 200
    assert prev.json()["preview_available"] is True


def test_interactive_map_preview_bundle_and_settings():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    # Global settings accessible
    assert client.get("/api/v1/map-preview/settings").status_code == 200
    assert client.put(
        "/api/v1/admin/map-preview/settings",
        headers=admin_headers,
        json={"default_crs": "EPSG:4326", "max_features_per_response": 500},
    ).status_code == 200

    # Reuse the published forest-environment GeoJSON resource created above or check 404 for unknown
    assert client.get("/api/v1/map-preview/nonexistent-id").status_code == 404

    # Find published forest resource from previous test and inspect its map preview bundle
    listed = client.get("/api/v1/forest-environment/datasets?state=Odisha").json()["items"]
    assert len(listed) >= 1
    rid = listed[0]["resource_id"]

    bundle = client.get(f"/api/v1/map-preview/{rid}")
    assert bundle.status_code == 200
    data = bundle.json()
    assert data["metadata"]["preview_available"] is True
    assert data["metadata"]["feature_count"] == 1
    assert data["attribute_fields"] == ["name"]
    assert client.get(f"/api/v1/map-preview/{rid}/legend").status_code == 200


def test_admin_dashboard_summary_tasks_logs_and_search():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    assert client.get("/api/v1/admin/dashboard/summary").status_code == 401

    summary = client.get("/api/v1/admin/dashboard/summary", headers=admin_headers)
    assert summary.status_code == 200
    body = summary.json()
    assert "resources" in body
    assert "gis_modules" in body
    assert "downloads" in body

    assert client.get("/api/v1/admin/dashboard/pending-tasks", headers=admin_headers).status_code == 200
    assert client.get("/api/v1/admin/dashboard/notifications", headers=admin_headers).status_code == 200
    assert client.get("/api/v1/admin/dashboard/system-status", headers=admin_headers).status_code == 200
    assert client.get("/api/v1/admin/activity-logs", headers=admin_headers).status_code == 200

    srch = client.get("/api/v1/admin/search?q=Odisha", headers=admin_headers)
    assert srch.status_code == 200
    assert "resources" in srch.json()


def test_admin_resources_metadata_completeness_duplicates_versions_and_reject():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    r1 = client.post(
        "/api/v1/admin/resources",
        headers=admin_headers,
        json={
            "title": "Odisha Drainage Network",
            "description": "Verified drainage vector layer.",
            "category": "water_resources",
            "source_id": "src-wris",
            "source_agency": "India-WRIS",
            "original_url": "https://indiawris.gov.in/drainage",
            "file_format": "GEOJSON",
            "licence": "India-WRIS Open Terms",
        },
    )
    assert r1.status_code == 201
    rid = r1.json()["id"]

    comp = client.get(f"/api/v1/admin/resources/{rid}/metadata-completeness", headers=admin_headers)
    assert comp.status_code == 200
    assert comp.json()["completeness_percent"] > 0

    ver = client.post(
        f"/api/v1/admin/resources/{rid}/versions?version_number=2.0&change_summary=Updated+topology",
        headers=admin_headers,
    )
    assert ver.status_code == 201
    assert len(client.get(f"/api/v1/admin/resources/{rid}/versions", headers=admin_headers).json()) == 1

    dups = client.get(f"/api/v1/admin/resources/{rid}/duplicates", headers=admin_headers)
    assert dups.status_code == 200

    rej = client.post(
        f"/api/v1/admin/resources/{rid}/reject?reason=Incomplete+CRS+documentation",
        headers=admin_headers,
    )
    assert rej.status_code == 200
    assert rej.json()["resource_status"] == "rejected"


def test_subscription_kyc_duplicate_prevention_and_daily_quota_limits():
    from app.services.subscription_service import subscription_service
    from app.services.firebase_service import firebase_service

    user_headers = {"Authorization": "Bearer dev-user-token"}
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    # Plans endpoint lists all 4 plans with exact pricing
    plans = client.get("/api/v1/subscriptions/plans").json()
    assert len(plans) == 4
    assert {p["plan_code"]: p["daily_download_limit"] for p in plans} == {
        "free_trial": 1,
        "basic": 3,
        "standard": 5,
        "premium": 10,
    }

    # Unverified user cannot activate free trial or download
    assert client.post("/api/v1/subscriptions/free-trial", headers=user_headers).status_code == 403
    assert client.post("/api/v1/downloads/authorize/any-id", headers=user_headers).status_code in (403, 404)

    # Submit KYC + verify OTP + upload document
    otp_resp = client.post("/api/v1/kyc/send-otp?mobile_number=9876543210", headers=user_headers)
    assert otp_resp.status_code == 200
    assert client.post(
        f"/api/v1/kyc/verify-otp?otp={otp_resp.json()['dev_otp']}", headers=user_headers
    ).status_code == 200

    kyc_resp = client.post(
        "/api/v1/kyc/submit",
        headers=user_headers,
        json={
            "full_name": "Aarav Kumar",
            "mobile_number": "9876543210",
            "email": "aarav@example.com",
            "aadhaar_or_vid": "123456789012",
            "pan_number": "ABCDE1234F",
        },
    )
    assert kyc_resp.status_code == 201
    assert kyc_resp.json()["aadhaar_masked"] == "XXXX-XXXX-9012"

    # Duplicate identity fingerprint prevention (another user with same Aadhaar/PAN)
    from fastapi import HTTPException
    from app.models.subscription import KycSubmissionRequest
    try:
        subscription_service.submit_kyc(
            "another-user-uid",
            KycSubmissionRequest(
                full_name="Duplicate Person",
                mobile_number="9999988888",
                email="other@example.com",
                aadhaar_or_vid="123456789012",
                pan_number="ABCDE1234F",
            ),
        )
        assert False, "Duplicate identity should have raised 409"
    except HTTPException as exc:
        assert exc.status_code == 409

    # Admin requests resubmission, then approves KYC
    assert client.post(
        "/api/v1/admin/kyc/dev-user/review",
        headers=admin_headers,
        json={"decision": "resubmission_required", "remarks": "Upload clearer PAN"},
    ).status_code == 200
    assert client.post(
        "/api/v1/admin/kyc/dev-user/review",
        headers=admin_headers,
        json={"decision": "approved", "remarks": "Verified"},
    ).status_code == 200

    # Free trial activation (1 file/day) & single claim per person
    trial = client.post("/api/v1/subscriptions/free-trial", headers=user_headers)
    assert trial.status_code == 201
    assert client.post("/api/v1/subscriptions/free-trial", headers=user_headers).status_code == 409

    # First download succeeds, second download on Free Trial is blocked (429)
    assert subscription_service.check_and_consume_download_quota("dev-user", "res-1")["remaining_today"] == 0
    try:
        subscription_service.check_and_consume_download_quota("dev-user", "res-2")
        assert False, "Free trial 2nd download same day should be blocked"
    except HTTPException as exc:
        assert exc.status_code == 429

    # Failed payment cannot activate Basic plan
    ord_resp = client.post(
        "/api/v1/subscriptions/orders",
        headers=user_headers,
        json={"plan_code": "basic", "payment_method": "upi"},
    )
    assert ord_resp.status_code == 200
    fail_pay = client.post(
        "/api/v1/subscriptions/verify-payment",
        headers=user_headers,
        json={"order_id": ord_resp.json()["order_id"], "transaction_id": "tx_fail_1", "payment_status": "failed"},
    )
    assert fail_pay.status_code == 402

    # Successful payment activates Basic plan (3/day), preserving today's 1 used download!
    ok_pay = client.post(
        "/api/v1/subscriptions/verify-payment",
        headers=user_headers,
        json={"order_id": ord_resp.json()["order_id"], "transaction_id": "tx_ok_1", "payment_status": "paid"},
    )
    assert ok_pay.status_code == 200
    assert ok_pay.json()["subscription"]["plan_code"] == "basic"

    # Remaining today is 2 (3 limit - 1 already used today), 4th download blocked
    assert subscription_service.check_and_consume_download_quota("dev-user", "res-2")["remaining_today"] == 1
    assert subscription_service.check_and_consume_download_quota("dev-user", "res-3")["remaining_today"] == 0
    try:
        subscription_service.check_and_consume_download_quota("dev-user", "res-4")
        assert False, "4th download on Basic plan should be blocked"
    except HTTPException as exc:
        assert exc.status_code == 429

    # Expired subscription cannot download
    active_sub = subscription_service.get_active_subscription("dev-user")
    assert active_sub is not None
    sub_doc = firebase_service.get_document("user_subscriptions", active_sub.subscription_id)
    sub_doc["expires_at"] = "2020-01-01T00:00:00+00:00"
    firebase_service.set_document("user_subscriptions", active_sub.subscription_id, sub_doc)
    try:
        subscription_service.check_and_consume_download_quota("dev-user", "res-5")
        assert False, "Expired subscription should be blocked"
    except HTTPException as exc:
        assert exc.status_code == 403


def test_file_upload_magic_bytes_zip_security_and_storage_summary():
    import io
    import zipfile

    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    # Create a resource to attach files to
    r = client.post(
        "/api/v1/admin/resources",
        headers=admin_headers,
        json={
            "title": "Test Storage Resource",
            "description": "Resource for file upload validation.",
            "category": "gis_data",
            "source_id": "src-soi",
            "source_agency": "Survey of India",
            "original_url": "https://www.surveyofindia.gov.in/test-file",
            "file_format": "SHP",
            "licence": "SOI Terms",
        },
    )
    assert r.status_code == 201
    rid = r.json()["id"]

    # Executable files must be rejected
    bad = client.post(
        "/api/v1/admin/files/upload",
        headers=admin_headers,
        data={"resource_id": rid},
        files={"file": ("malware.exe", b"MZ\x90\x00", "application/octet-stream")},
    )
    assert bad.status_code == 400

    # Valid Shapefile ZIP package passes validation and computes SHA-256
    zbuf = io.BytesIO()
    with zipfile.ZipFile(zbuf, "w") as zf:
        zf.writestr("odisha.shp", b"shp-bytes")
        zf.writestr("odisha.shx", b"shx-bytes")
        zf.writestr("odisha.dbf", b"dbf-bytes")
    zbuf.seek(0)

    good = client.post(
        "/api/v1/admin/files/upload",
        headers=admin_headers,
        data={"resource_id": rid, "is_primary": "true"},
        files={"file": ("odisha_shp.zip", zbuf.read(), "application/zip")},
    )
    assert good.status_code == 201
    file_rec = good.json()["file"]
    report = good.json()["validation_report"]
    assert report["is_valid"] is True
    assert report["details"]["archive_type"] == "shapefile_package"
    assert file_rec["malware_scan_status"] == "not_configured"

    # Verify file and check storage summary
    assert client.post(
        f"/api/v1/admin/files/{file_rec['file_id']}/verify?decision=verified",
        headers=admin_headers,
    ).status_code == 200

    summary = client.get("/api/v1/admin/files/storage/summary", headers=admin_headers)
    assert summary.status_code == 200
    assert summary.json()["total_files"] >= 1
    assert len(client.get("/api/v1/admin/files/history", headers=admin_headers).json()) >= 2


def test_super_admin_email_isolation_and_role_resolution(monkeypatch):
    from app.services.firebase_service import firebase_service

    # 1. Public endpoints must never expose admin emails or admin details
    for path in ("/api/v1/health", "/api/v1/resources", "/api/v1/categories"):
        resp = client.get(path)
        assert resp.status_code == 200
        assert "mudulivishal6@gmail.com" not in resp.text.lower()

    # 2. Verify Firebase ID token role resolution for verified super_admin email
    monkeypatch.setattr(type(firebase_service), "is_initialized", property(lambda self: True))

    def _fake_verify_super_admin(_token: str):
        return {
            "uid": "uid-super-admin",
            "email": "mudulivishal6@gmail.com",
            "email_verified": True,
            "name": "Vishal Muduli",
        }

    monkeypatch.setattr(firebase_service, "verify_id_token", _fake_verify_super_admin)
    me_resp = client.get("/api/v1/users/me", headers={"Authorization": "Bearer fake-token"})
    assert me_resp.status_code == 200
    assert me_resp.json()["role"] == "super_admin"
    assert client.get("/api/v1/admin/analytics", headers={"Authorization": "Bearer fake-token"}).status_code == 200

    # 3. Unverified email or non-admin email must not receive super_admin role
    def _fake_verify_unverified(_token: str):
        return {
            "uid": "uid-unverified",
            "email": "mudulivishal6@gmail.com",
            "email_verified": False,
            "name": "Unverified",
        }

    monkeypatch.setattr(firebase_service, "verify_id_token", _fake_verify_unverified)
    assert client.get("/api/v1/admin/analytics", headers={"Authorization": "Bearer fake-token"}).status_code == 403


def test_download_verification_workflow_and_security():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    # Admin endpoints require authentication
    assert client.get("/api/v1/admin/download-verification/overview").status_code == 401

    # Create, verify, and publish a public resource
    res_resp = client.post(
        "/api/v1/admin/resources",
        headers=admin_headers,
        json={
            "title": "Verified Downloadable GeoJSON",
            "description": "Public dataset for download verification test.",
            "category": "gis_data",
            "source_id": "src-soi",
            "source_agency": "Survey of India",
            "original_url": "https://www.surveyofindia.gov.in/public-geojson",
            "file_format": "GEOJSON",
            "licence": "SOI Open Data",
            "access_type": "public",
            "download_available": True,
        },
    )
    assert res_resp.status_code == 201
    rid = res_resp.json()["id"]

    # Upload a valid GeoJSON file and verify it
    geojson_bytes = b'{"type":"FeatureCollection","features":[]}'
    up = client.post(
        "/api/v1/admin/files/upload",
        headers=admin_headers,
        data={"resource_id": rid, "is_primary": "true"},
        files={"file": ("sample.geojson", geojson_bytes, "application/geo+json")},
    )
    assert up.status_code == 201
    fid = up.json()["file"]["file_id"]

    # Unpublished resource must be denied for public download
    denied_unpub = client.post("/api/v1/downloads/request", json={"resource_id": rid, "file_id": fid})
    assert denied_unpub.status_code == 403

    # Verify file, verify resource, and publish resource
    assert client.post(f"/api/v1/admin/files/{fid}/verify?decision=verified", headers=admin_headers).status_code == 200
    assert (
        client.post(
            f"/api/v1/admin/resources/{rid}/verify-manual",
            headers=admin_headers,
            json={"status": "verified", "notes": "Verified for download test."},
        ).status_code
        == 200
    )
    assert client.post(f"/api/v1/admin/resources/{rid}/publish", headers=admin_headers).status_code == 200

    # Public files listing shows genuine availability
    pub_files = client.get(f"/api/v1/downloads/resource/{rid}/files")
    assert pub_files.status_code == 200
    assert len(pub_files.json()) == 1
    assert pub_files.json()[0]["downloadable"] is True

    # Unauthenticated download request must be denied (401)
    assert client.post("/api/v1/downloads/request", json={"resource_id": rid, "file_id": fid}).status_code == 401

    # Authenticated admin download request succeeds
    auth_dl = client.post("/api/v1/downloads/request", headers=admin_headers, json={"resource_id": rid, "file_id": fid})
    assert auth_dl.status_code == 200
    dl_data = auth_dl.json()
    assert dl_data["status"] == "authorized"
    dl_id = dl_data["download_id"]

    # Status is 'authorized' (not falsely marked 'completed' before actual transfer)
    assert client.get(f"/api/v1/downloads/{dl_id}/status").json()["status"] == "authorized"

    # Tampered token must be rejected
    tampered = dl_data["download_url"].replace("token=", "token=deadbeef")
    assert client.get(tampered).status_code == 403

    # Actual stream succeeds and marks download as 'completed'
    stream_resp = client.get(dl_data["download_url"])
    assert stream_resp.status_code == 200
    assert stream_resp.content == geojson_bytes
    assert client.get(f"/api/v1/downloads/{dl_id}/status").json()["status"] == "completed"

    # Admin overview & logs reflect real counts
    ov = client.get("/api/v1/admin/download-verification/overview", headers=admin_headers)
    assert ov.status_code == 200
    assert ov.json()["completed_downloads"] >= 1
    assert ov.json()["denied_downloads"] >= 1

    # Admin can inspect detail and update settings
    detail = client.get(f"/api/v1/admin/download-verification/requests/{dl_id}", headers=admin_headers)
    assert detail.status_code == 200
    assert len(detail.json()["logs"]) >= 2


def test_universal_file_upload_svg_sanitization_replace_and_delete():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}
    res_resp = client.post(
        "/api/v1/admin/resources",
        headers=admin_headers,
        json={
            "title": "Universal Upload Resource",
            "description": "Resource for testing universal formats, SVG sanitization, replace, and delete.",
            "category": "gis_data",
            "source_id": "src-soi",
            "source_agency": "Survey of India",
            "original_url": "https://www.surveyofindia.gov.in/universal-test",
            "file_format": "OTHER",
            "licence": "SOI Open Data",
        },
    )
    assert res_resp.status_code == 201
    rid = res_resp.json()["id"]

    # Disguised executable (MZ header inside .png) must be rejected
    fake_exe = client.post(
        "/api/v1/admin/files/upload",
        headers=admin_headers,
        data={"resource_id": rid},
        files={"file": ("renamed.png", b"MZ\x90\x00binary-payload", "image/png")},
    )
    assert fake_exe.status_code == 400

    # SVG upload must sanitize scripts/handlers
    dirty_svg = b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><circle cx="5" cy="5" r="4"/></svg>'
    svg_up = client.post(
        "/api/v1/admin/files/upload",
        headers=admin_headers,
        data={"resource_id": rid, "relative_path": "icons/marker.svg"},
        files={"file": ("marker.svg", dirty_svg, "image/svg+xml")},
    )
    assert svg_up.status_code == 201
    fid = svg_up.json()["file"]["file_id"]
    assert svg_up.json()["file"]["detected_format"] == "SVG"
    assert svg_up.json()["file"]["relative_path"] == "icons/marker.svg"
    assert svg_up.json()["validation_report"]["details"]["svg_sanitized"] is True

    # GPX XML upload accepted with CRS EPSG:4326 extracted
    gpx_bytes = b'<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1"></gpx>'
    gpx_up = client.post(
        "/api/v1/admin/files/upload",
        headers=admin_headers,
        data={"resource_id": rid, "is_primary": "false"},
        files={"file": ("track.gpx", gpx_bytes, "application/gpx+xml")},
    )
    assert gpx_up.status_code == 201
    assert gpx_up.json()["file"]["detected_format"] == "GPX"
    assert gpx_up.json()["file"]["crs"] == "EPSG:4326"

    # Replace file and verify version increment
    rep = client.post(
        f"/api/v1/admin/files/{fid}/replace",
        headers=admin_headers,
        files={"file": ("marker_v2.svg", b'<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>', "image/svg+xml")},
    )
    assert rep.status_code == 200
    vers = client.get(f"/api/v1/admin/files/{fid}/versions", headers=admin_headers)
    assert vers.status_code == 200
    assert len(vers.json()) >= 2

    # Delete file
    del_resp = client.delete(f"/api/v1/admin/files/{fid}", headers=admin_headers)
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted"] is True

    # Direct upload without resource_id and with any non-executable GIS extension
    direct_up = client.post(
        "/api/v1/admin/files/upload",
        headers=admin_headers,
        files={"file": ("elevation.xyz", b"85.12 20.45 120.5\n", "text/plain")},
    )
    assert direct_up.status_code == 201
    assert direct_up.json()["file"]["resource_id"] == "direct_upload"
    assert direct_up.json()["file"]["detected_format"] == "XYZ"

    # Chunked upload for large GeoTIFFs avoids 413 payload limits
    tif_part1 = b"II*\x00" + (b"A" * 1024)
    tif_part2 = b"B" * 1024
    c1 = client.post(
        "/api/v1/admin/files/upload-chunk",
        headers=admin_headers,
        data={
            "upload_id": "upl-test-tif",
            "chunk_index": "0",
            "total_chunks": "2",
            "filename": "39L_12.tif",
            "relative_path": "odisha_tifs/39L_12.tif",
        },
        files={"chunk": ("39L_12.tif", tif_part1, "image/tiff")},
    )
    assert c1.status_code == 200
    assert c1.json()["completed"] is False

    c2 = client.post(
        "/api/v1/admin/files/upload-chunk",
        headers=admin_headers,
        data={
            "upload_id": "upl-test-tif",
            "chunk_index": "1",
            "total_chunks": "2",
            "filename": "39L_12.tif",
            "relative_path": "odisha_tifs/39L_12.tif",
        },
        files={"chunk": ("39L_12.tif", tif_part2, "image/tiff")},
    )
    assert c2.status_code == 200
    assert c2.json()["completed"] is True
    assert c2.json()["file"]["detected_format"] == "GEOTIFF"
    assert c2.json()["file"]["file_size_bytes"] == len(tif_part1) + len(tif_part2)

    # Link direct-uploaded file to a new catalogue resource created WITHOUT any external original_url
    hosted_fid = c2.json()["file"]["file_id"]
    hosted_res = client.post(
        "/api/v1/admin/resources",
        headers=admin_headers,
        json={
            "title": "Local Hosted Odisha GeoTIFF",
            "description": "Uploaded directly from Admin computer without external URL.",
            "category": "gis_data",
            "source_id": "src-soi",
            "source_agency": "Survey of India",
            "file_format": "GEOTIFF",
            "download_origin": "official_hosted",
            "licence": "SOI Open Data",
        },
    )
    assert hosted_res.status_code == 201
    hosted_rid = hosted_res.json()["id"]
    linked = client.post(
        f"/api/v1/admin/files/{hosted_fid}/link-resource?resource_id={hosted_rid}",
        headers=admin_headers,
    )
    assert linked.status_code == 200
    assert linked.json()["resource_id"] == hosted_rid


def test_analytics_and_reporting_suite():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    # Analytics endpoints require admin auth
    assert client.get("/api/v1/admin/analytics/overview").status_code == 401

    for endpoint in (
        "/api/v1/admin/analytics/overview?preset=last_30_days",
        "/api/v1/admin/analytics/trends",
        "/api/v1/admin/analytics/resources",
        "/api/v1/admin/analytics/downloads",
        "/api/v1/admin/analytics/users",
        "/api/v1/admin/analytics/storage",
        "/api/v1/admin/analytics/gis",
        "/api/v1/admin/analytics/satellite-data",
        "/api/v1/admin/analytics/documents",
        "/api/v1/admin/analytics/ai",
        "/api/v1/admin/analytics/updates",
        "/api/v1/admin/analytics/activity",
        "/api/v1/admin/analytics/settings",
    ):
        resp = client.get(endpoint, headers=admin_headers)
        assert resp.status_code == 200

    ov = client.get("/api/v1/admin/analytics/overview", headers=admin_headers).json()
    assert ov["timezone"] == "Asia/Kolkata"
    assert ov["metrics"]["view_tracking_status"] == "not_configured"
    assert ov["metrics"]["total_resource_views"] is None

    # Generate and download CSV, XLSX, and PDF reports
    for fmt, sig in (("csv", b"ViBa Nexus Report"), ("xlsx", b"PK\x03\x04"), ("pdf", b"%PDF-1.4")):
        gen = client.post(
            "/api/v1/admin/analytics/reports/generate",
            headers=admin_headers,
            json={
                "report_name": f"Test {fmt.upper()} Report",
                "report_type": "resources",
                "file_format": fmt,
                "preset": "last_30_days",
            },
        )
        assert gen.status_code == 200
        rep_id = gen.json()["report_id"]
        dl = client.get(f"/api/v1/admin/analytics/reports/{rep_id}/download", headers=admin_headers)
        assert dl.status_code == 200
        assert dl.content.startswith(sig)

def test_removed_government_source_routes_return_404():
    assert client.get('/api/v1/sources').status_code == 404
    assert client.get('/api/v1/data-gov-in/datasets').status_code == 404
    assert client.get('/api/v1/government-connectors/departments').status_code == 404


def test_resource_update_tracking_versioning_and_restore():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    # Admin update routes require auth
    assert client.get("/api/v1/admin/resource-updates").status_code == 401

    # Create & publish a resource
    r = client.post(
        "/api/v1/admin/resources",
        headers=admin_headers,
        json={
            "title": "District Vector Map",
            "description": "Initial version of district vector dataset.",
            "category": "gis_data",
            "file_format": "GEOJSON",
            "licence": "ViBa Open Data",
        },
    )
    assert r.status_code == 201
    rid = r.json()["id"]
    assert client.post(
        f"/api/v1/admin/resources/{rid}/verify-manual",
        headers=admin_headers,
        json={"status": "verified", "notes": "Verified"},
    ).status_code == 200
    assert client.post(f"/api/v1/admin/resources/{rid}/publish", headers=admin_headers).status_code == 200

    # Submit update v2.0 with metadata change
    upd = client.post(
        "/api/v1/admin/resource-updates",
        headers=admin_headers,
        json={
            "resource_id": rid,
            "update_type": "metadata_update",
            "new_version": "2.0",
            "update_description": "Updated title and description for 2026 release.",
            "updated_metadata": {"title": "District Vector Map 2026"},
            "internal_remarks": "Confidential admin note",
        },
    )
    assert upd.status_code == 201
    uid = upd.json()["update_id"]
    assert upd.json()["metadata_changes"]["title"]["new"] == "District Vector Map 2026"

    # Draft/pending update must NOT appear on public published-version endpoint
    pub_before = client.get(f"/api/v1/resources/{rid}/published-version")
    assert pub_before.status_code == 200
    assert pub_before.json()["current_version"] == "1.0"
    assert "Confidential admin note" not in pub_before.text

    # Cannot approve before verification
    assert client.post(f"/api/v1/admin/resource-updates/{uid}/approve", headers=admin_headers, json={}).status_code == 400

    # Verify, approve & publish
    assert client.post(f"/api/v1/admin/resource-updates/{uid}/verify", headers=admin_headers).status_code == 200
    app_resp = client.post(f"/api/v1/admin/resource-updates/{uid}/approve", headers=admin_headers, json={"publish_immediately": True})
    assert app_resp.status_code == 200
    ver_id = app_resp.json()["new_version_id"]

    # Public endpoint now reflects v2.0 without internal remarks
    pub_after = client.get(f"/api/v1/resources/{rid}/published-version")
    assert pub_after.status_code == 200
    assert pub_after.json()["current_version"] == "2.0"

    # Submit v3.0 and reject it
    rej_upd = client.post(
        "/api/v1/admin/resource-updates",
        headers=admin_headers,
        json={"resource_id": rid, "update_type": "correction", "new_version": "3.0", "update_description": "Bad update"},
    )
    assert rej_upd.status_code == 201
    assert client.post(
        f"/api/v1/admin/resource-updates/{rej_upd.json()['update_id']}/reject",
        headers=admin_headers,
        json={"notes": "Incomplete"},
    ).status_code == 200

    # Restore v2.0 creates a new restoration version entry without erasing history
    restored = client.post(f"/api/v1/admin/resources/{rid}/versions/{ver_id}/restore", headers=admin_headers)
    assert restored.status_code == 200
    assert "restored" in restored.json()["version_number"]
    assert len(client.get(f"/api/v1/admin/resources/{rid}/versions", headers=admin_headers).json()) >= 2


def test_seo_and_public_discovery_suite():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    # Create two published public resources and one draft resource
    r1 = client.post(
        "/api/v1/admin/resources",
        headers=admin_headers,
        json={
            "title": "Odisha Coastal Elevation DEM",
            "description": "High-resolution digital elevation model for coastal Odisha.",
            "category": "gis_data",
            "file_format": "TIFF",
            "state": "Odisha",
            "tags": ["elevation", "coastal"],
        },
    )
    assert r1.status_code == 201
    rid1 = r1.json()["id"]
    assert client.post(f"/api/v1/admin/resources/{rid1}/verify-manual", headers=admin_headers, json={"status": "verified", "notes": "ok"}).status_code == 200
    assert client.post(f"/api/v1/admin/resources/{rid1}/publish", headers=admin_headers).status_code == 200

    r2 = client.post(
        "/api/v1/admin/resources",
        headers=admin_headers,
        json={
            "title": "Odisha River Basin GeoTIFF",
            "description": "River basin raster dataset for Odisha.",
            "category": "gis_data",
            "file_format": "TIFF",
            "state": "Odisha",
            "tags": ["river", "coastal"],
        },
    )
    assert r2.status_code == 201
    rid2 = r2.json()["id"]
    assert client.post(f"/api/v1/admin/resources/{rid2}/verify-manual", headers=admin_headers, json={"status": "verified", "notes": "ok"}).status_code == 200
    assert client.post(f"/api/v1/admin/resources/{rid2}/publish", headers=admin_headers).status_code == 200

    r_draft = client.post(
        "/api/v1/admin/resources",
        headers=admin_headers,
        json={
            "title": "Unpublished Internal Layer",
            "description": "Should never appear in public discovery or sitemap.",
            "category": "gis_data",
            "file_format": "SHP",
        },
    )
    assert r_draft.status_code == 201
    rid_draft = r_draft.json()["id"]

    r_noindex = client.post(
        "/api/v1/admin/resources",
        headers=admin_headers,
        json={
            "title": "Published Noindex Dataset",
            "description": "Published but excluded from search engine indexing.",
            "category": "gis_data",
            "file_format": "PDF",
        },
    )
    assert r_noindex.status_code == 201
    rid_noindex = r_noindex.json()["id"]
    assert client.post(f"/api/v1/admin/resources/{rid_noindex}/verify-manual", headers=admin_headers, json={"status": "verified", "notes": "ok"}).status_code == 200
    assert client.post(f"/api/v1/admin/resources/{rid_noindex}/publish", headers=admin_headers).status_code == 200
    assert client.patch(
        f"/api/v1/admin/seo/resources/{rid_noindex}",
        headers=admin_headers,
        json={"indexing_enabled": False},
    ).status_code == 200

    # Public categories & formats
    cats = client.get("/api/v1/public/categories")
    assert cats.status_code == 200
    assert any(c["slug"] == "gis_data" for c in cats.json())

    fmts = client.get("/api/v1/public/formats")
    assert fmts.status_code == 200
    assert any(f["slug"] == "tiff" for f in fmts.json())

    # Public search
    srch = client.get("/api/v1/public/search", params={"q": "Coastal Elevation"})
    assert srch.status_code == 200
    srch_ids = [item["id"] for item in srch.json()["items"]]
    assert rid1 in srch_ids
    assert rid_draft not in srch_ids

    # Related resources
    rel = client.get(f"/api/v1/public/resources/{rid1}/related")
    assert rel.status_code == 200
    rel_ids = [item["id"] for item in rel.json()]
    assert rid2 in rel_ids
    assert rel.json()[0]["relation_reasons"]

    # Sitemap entries exclude draft and noindex
    sm = client.get("/api/v1/public/seo/sitemap-entries")
    assert sm.status_code == 200
    sm_ids = [entry["resource_id"] for entry in sm.json()["resources"]]
    assert rid1 in sm_ids
    assert rid2 in sm_ids
    assert rid_draft not in sm_ids
    assert rid_noindex not in sm_ids

    # Slug change automatically creates a 301 redirect
    initial_seo = client.get(f"/api/v1/admin/seo/resources/{rid1}", headers=admin_headers)
    assert initial_seo.status_code == 200
    old_slug = initial_seo.json()["slug"]
    upd_seo = client.patch(
        f"/api/v1/admin/seo/resources/{rid1}",
        headers=admin_headers,
        json={"slug": "odisha-coastal-elevation-dem-v2"},
    )
    assert upd_seo.status_code == 200
    redirects = client.get("/api/v1/admin/seo/redirects", headers=admin_headers)
    assert redirects.status_code == 200
    assert any(
        rd["old_path"] == f"/resources/{old_slug}" and rd["new_path"] == f"/resource/{rid1}" and rd["redirect_type"] == 301
        for rd in redirects.json()
    )

    # Overview & validation
    ov = client.get("/api/v1/admin/seo/overview", headers=admin_headers)
    assert ov.status_code == 200
    assert ov.json()["search_console_status"] == "not_connected"
    assert ov.json()["excluded_from_indexing"] >= 1

    val = client.post("/api/v1/admin/seo/validation/run", headers=admin_headers)
    assert val.status_code == 200
    assert val.json()["total_checked"] >= 2


def test_razorpay_checkout_endpoints(monkeypatch):
    import hashlib
    import hmac
    import razorpay as rzp_sdk
    from app.core.config import get_settings

    # Ensure minimum amount validation (< 100 paise -> 400)
    low = client.post("/api/create-order", json={"amount": 50, "currency": "INR"})
    assert low.status_code == 400

    # Mock Razorpay order creation API call
    class DummyOrderApi:
        def create(self, data):
            return {
                "id": "order_test_123456",
                "amount": data["amount"],
                "currency": data["currency"],
                "receipt": data["receipt"],
            }

    class DummyClient:
        def __init__(self, auth=None):
            self.order = DummyOrderApi()

    monkeypatch.setattr(rzp_sdk, "Client", DummyClient)

    order_resp = client.post(
        "/api/create-order",
        json={"amount": 34900, "currency": "INR", "receipt": "rcpt_test_1"},
    )
    assert order_resp.status_code == 200
    order_data = order_resp.json()
    assert order_data["order_id"] == "order_test_123456"
    assert order_data["amount"] == 34900
    assert order_data["currency"] == "INR"

    # Missing fields -> 400
    missing = client.post("/api/verify-payment", json={"razorpay_order_id": "order_test_123456"})
    assert missing.status_code == 400

    # Signature mismatch -> 400
    bad_sig = client.post(
        "/api/verify-payment",
        json={
            "razorpay_order_id": "order_test_123456",
            "razorpay_payment_id": "pay_test_999",
            "razorpay_signature": "invalid_sig",
        },
    )
    assert bad_sig.status_code == 400

    # Valid HMAC-SHA256 signature -> 200 verified
    secret = get_settings().RAZORPAY_KEY_SECRET
    msg = b"order_test_123456|pay_test_999"
    valid_sig = hmac.new(secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    ok = client.post(
        "/api/verify-payment",
        json={
            "razorpay_order_id": "order_test_123456",
            "razorpay_payment_id": "pay_test_999",
            "razorpay_signature": valid_sig,
        },
    )
    assert ok.status_code == 200
    assert ok.json()["verified"] is True
    assert ok.json()["razorpay_payment_id"] == "pay_test_999"


def test_performance_and_security_suite():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    # Public health & readiness expose minimal info and security headers
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"
    assert "X-Request-ID" in h.headers
    assert "X-Response-Time-Ms" in h.headers
    assert h.headers.get("X-Content-Type-Options") == "nosniff"
    assert h.headers.get("X-Frame-Options") == "DENY"

    rdy = client.get("/health/ready")
    assert rdy.status_code == 200
    assert rdy.json()["status"] in ("ready", "degraded")

    # Admin performance & security endpoints reject unauthenticated callers
    assert client.get("/api/v1/admin/performance/overview").status_code == 401
    assert client.get("/api/v1/admin/security/overview").status_code == 401

    # Admin performance overview returns real measured timings
    perf = client.get("/api/v1/admin/performance/overview", headers=admin_headers)
    assert perf.status_code == 200
    assert perf.json()["measured_requests_count"] >= 1
    assert perf.json()["measurement_source"] == "measured"

    # Super-admin updates security settings and logs security_configuration_changed event
    sec_set = client.patch(
        "/api/v1/admin/security/settings",
        headers=admin_headers,
        json={"rate_limit_configuration": {"public_search_per_minute": 80, "admin_per_minute": 200}},
    )
    assert sec_set.status_code == 200
    assert sec_set.json()["rate_limit_configuration"]["public_search_per_minute"] == 80

    events = client.get("/api/v1/admin/security/events", headers=admin_headers)
    assert events.status_code == 200
    assert any(ev["event_type"] == "security_configuration_changed" for ev in events.json())

    sec_ov = client.get("/api/v1/admin/security/overview", headers=admin_headers)
    assert sec_ov.status_code == 200
    assert sec_ov.json()["total_events"] >= 1

    # Verify rate-limit enforcement returns 429 and records rate_limit_exceeded
    client.patch(
        "/api/v1/admin/security/settings",
        headers=admin_headers,
        json={"rate_limit_configuration": {"public_search_per_minute": 2}},
    )
    assert client.get("/api/v1/public/search", headers={"X-Enforce-Rate-Limit": "true"}).status_code == 200
    assert client.get("/api/v1/public/search", headers={"X-Enforce-Rate-Limit": "true"}).status_code == 200
    rl_resp = client.get("/api/v1/public/search", headers={"X-Enforce-Rate-Limit": "true"})
    assert rl_resp.status_code == 429
    events_after_rl = client.get("/api/v1/admin/security/events", headers=admin_headers).json()
    assert any(ev["event_type"] == "rate_limit_exceeded" for ev in events_after_rl)
