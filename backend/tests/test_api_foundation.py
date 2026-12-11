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


def test_sources_registry_seeded_without_fake_datasets():
    sources_resp = client.get("/api/v1/sources")
    assert sources_resp.status_code == 200
    sources = sources_resp.json()
    assert len(sources) >= 6
    codes = {s["short_code"] for s in sources}
    assert {"SOI", "BHUVAN", "BHARATMAPS", "OGD", "FSI", "WRIS"}.issubset(codes)

    # Catalogue starts empty rather than fabricating fake government datasets
    res_resp = client.get("/api/v1/resources")
    assert res_resp.status_code == 200
    assert res_resp.json()["meta"]["total_items"] == 0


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
    u_resp = client.post("/api/v1/ai/understand-query", json={"query": "toposheet 1:50000 shapefile"})
    assert u_resp.status_code == 200
    assert "toposheet" in u_resp.json()["inferred_categories"]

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

    sug_resp = client.get("/api/v1/search/suggestions?q=Od")
    assert sug_resp.status_code == 200
    assert any("Odisha" in item for item in sug_resp.json())

    ai_resp = client.post(
        "/api/v1/ai/search",
        json={"query": "Find Odisha district boundary shapefiles"},
    )
    assert ai_resp.status_code == 200
    body = ai_resp.json()
    assert body["detected_location"] == "Odisha"
    assert "explanation" in body


def test_toposheet_lifecycle_spatial_search_and_import():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    # Public endpoint starts empty (no fake sheets)
    assert client.get("/api/v1/toposheets").json()["meta"]["total_items"] == 0

    # Create a sheet with verified footprint
    create_resp = client.post(
        "/api/v1/admin/toposheets",
        headers=admin_headers,
        json={
            "sheet_number": "73C/1",
            "sheet_name": "Sundargarh Test Sheet",
            "map_series": "Open Series Map",
            "scale": "1:50,000",
            "state": "Odisha",
            "district": "Sundargarh",
            "bounding_box": [84.0, 22.0, 84.25, 22.25],
            "official_source_url": "https://onlinemaps.surveyofindia.gov.in/",
            "available_formats": ["PDF"],
            "licence": "SOI Open Series Map Terms",
        },
    )
    assert create_resp.status_code == 201
    sheet_id = create_resp.json()["sheet_id"]

    # Draft sheet must not appear publicly
    assert client.get("/api/v1/toposheets").json()["meta"]["total_items"] == 0

    # Verify and publish
    assert client.post(
        f"/api/v1/admin/toposheets/{sheet_id}/verify",
        headers=admin_headers,
        json={"status": "verified", "notes": "Verified index."},
    ).status_code == 200
    assert client.post(
        f"/api/v1/admin/toposheets/{sheet_id}/publish",
        headers=admin_headers,
    ).status_code == 200

    # Spatial point-in-bbox search inside [84.0..84.25, 22.0..22.25]
    spatial = client.get("/api/v1/toposheets/search?lat=22.1&lon=84.1")
    assert spatial.status_code == 200
    assert spatial.json()["meta"]["total_items"] == 1
    assert spatial.json()["items"][0]["sheet_number"] == "73C/1"

    # Invalid coordinate validation
    assert client.get("/api/v1/toposheets/search?lat=999&lon=84.1").status_code == 422

    # CSV import dry-run rejects invalid/duplicate rows cleanly
    csv_data = "sheet_number,official_source_url,scale\n73C/2,https://www.surveyofindia.gov.in/,1:50,000\n,https://www.surveyofindia.gov.in/,1:50,000\n"
    imp = client.post(
        "/api/v1/admin/toposheets/import?dry_run=true",
        headers=admin_headers,
        files={"file": ("sheets.csv", csv_data.encode("utf-8"), "text/csv")},
    )
    assert imp.status_code == 200
    assert imp.json()["valid_count"] == 1
    assert imp.json()["rejected_count"] == 1


def test_gis_data_library_endpoints_and_format_detection():
    from app.gis.processor import gis_processor

    assert gis_processor.detect_format_from_bytes("unknown.bin", b"II*\x00\x08\x00") == "GEOTIFF"
    assert gis_processor.detect_format_from_bytes("unknown.bin", b"SQLite format 3\x00") == "GPKG"

    # Empty public state before any verified dataset is published
    resp = client.get("/api/v1/gis-data")
    assert resp.status_code == 200


def test_government_documents_library_endpoints():
    cats = client.get("/api/v1/government-documents/categories")
    assert cats.status_code == 200
    assert len(cats.json()) == 9

    depts = client.get("/api/v1/government-documents/departments")
    assert depts.status_code == 200

    # Empty public state before any verified document is published
    docs = client.get("/api/v1/government-documents")
    assert docs.status_code == 200
    assert docs.json()["meta"]["total_items"] == 0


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


def test_government_connectors_manual_workflow_and_ssrf_guard():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    # Public directory starts empty (no fabricated sources)
    assert client.get("/api/v1/government-sources").json() == []
    assert client.get("/api/v1/admin/government-connectors/stats").status_code == 401

    # Admin creates a department, website, and source manually
    dept = client.post(
        "/api/v1/admin/government-departments",
        headers=admin_headers,
        json={"name": "Department of Science & Technology", "government_level": "central"},
    )
    assert dept.status_code == 201

    # SSRF guard blocks localhost URLs
    bad_web = client.post(
        "/api/v1/admin/government-websites",
        headers=admin_headers,
        json={
            "title": "Localhost Test",
            "department_name": "DST",
            "official_url": "http://127.0.0.1:8080/internal",
        },
    )
    assert bad_web.status_code == 400

    src = client.post(
        "/api/v1/admin/government-sources",
        headers=admin_headers,
        json={
            "source_name": "Survey of India Official Portal",
            "department_name": "Department of Science & Technology",
            "official_website": "https://www.surveyofindia.gov.in",
            "source_url": "https://onlinemaps.surveyofindia.gov.in",
            "licence": "SOI Terms",
        },
    )
    assert src.status_code == 201
    source_id = src.json()["source_id"]

    # Draft source must not be visible publicly
    assert client.get("/api/v1/government-sources").json() == []

    # Super admin verifies and publishes
    assert client.post(
        f"/api/v1/admin/government-sources/{source_id}/verify",
        headers=admin_headers,
    ).status_code == 200
    assert client.post(
        f"/api/v1/admin/government-sources/{source_id}/publish",
        headers=admin_headers,
    ).status_code == 200

    pub = client.get("/api/v1/government-sources")
    assert pub.status_code == 200
    assert len(pub.json()) == 1
    assert pub.json()[0]["admin_notes"] is None


def test_data_gov_in_manual_workflow_upload_preview_and_bulk_import():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    # Public endpoint starts empty (no fabricated datasets)
    assert client.get("/api/v1/data-gov-in/datasets").json()["meta"]["total_items"] == 0
    assert len(client.get("/api/v1/data-gov-in/categories").json()) >= 22

    # Admin creates a dataset manually
    create_resp = client.post(
        "/api/v1/admin/data-gov-in/datasets",
        headers=admin_headers,
        json={
            "title": "Odisha District Forest Cover Statistics",
            "description": "Official district-level forest cover table from Data.gov.in.",
            "dataset_category": "Forest and Wildlife",
            "official_dataset_url": "https://www.data.gov.in/resource/test-forest-cover",
            "dataset_identifier": "ogd-odisha-forest-01",
            "publishing_department": "Ministry of Environment, Forest and Climate Change",
            "file_format": "CSV",
            "state": "Odisha",
        },
    )
    assert create_resp.status_code == 201
    dataset_id = create_resp.json()["dataset_id"]

    # Draft dataset must not appear publicly
    assert client.get("/api/v1/data-gov-in/datasets").json()["meta"]["total_items"] == 0

    # Upload a real CSV file and verify + publish
    csv_bytes = b"district,forest_sq_km\nSundargarh,4123\n"
    up_resp = client.post(
        f"/api/v1/admin/data-gov-in/datasets/{dataset_id}/upload",
        headers=admin_headers,
        files={"file": ("odisha_forest.csv", csv_bytes, "text/csv")},
    )
    assert up_resp.status_code == 200
    assert up_resp.json()["preview_available"] is True

    assert client.post(
        f"/api/v1/admin/data-gov-in/datasets/{dataset_id}/verify",
        headers=admin_headers,
    ).status_code == 200
    assert client.post(
        f"/api/v1/admin/data-gov-in/datasets/{dataset_id}/publish",
        headers=admin_headers,
    ).status_code == 200

    # Public preview works for uploaded CSV
    prev = client.get(f"/api/v1/data-gov-in/datasets/{dataset_id}/preview")
    assert prev.status_code == 200
    assert prev.json()["columns"] == ["district", "forest_sq_km"]
    assert prev.json()["rows"][0]["district"] == "Sundargarh"

    # Bulk import dry-run detects duplicates and invalid rows
    bulk = client.post(
        "/api/v1/admin/data-gov-in/bulk-import",
        headers=admin_headers,
        json={
            "filename": "batch.json",
            "dry_run": True,
            "rows": [
                {
                    "title": "Duplicate ID Row",
                    "official_dataset_url": "https://www.data.gov.in/resource/dup",
                    "publishing_department": "NIC",
                    "dataset_identifier": "ogd-odisha-forest-01",
                },
                {
                    "title": "Valid Row",
                    "official_dataset_url": "https://www.data.gov.in/resource/valid-row",
                    "publishing_department": "NIC",
                    "dataset_identifier": "ogd-valid-02",
                },
            ],
        },
    )
    assert bulk.status_code == 200
    assert bulk.json()["valid_count"] == 1
    assert bulk.json()["rejected_count"] == 1
