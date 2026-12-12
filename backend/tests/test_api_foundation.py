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


def test_admin_government_sources_categories_urls_and_verification_history():
    admin_headers = {"Authorization": "Bearer dev-admin-token"}

    # Create category and verify duplicate check
    cat = client.post(
        "/api/v1/admin/source-categories",
        headers=admin_headers,
        json={"name": "Survey and Mapping", "description": "Topographic and cadastral agencies"},
    )
    assert cat.status_code == 201
    cat_id = cat.json()["category_id"]
    assert client.post(
        "/api/v1/admin/source-categories",
        headers=admin_headers,
        json={"name": "Survey and Mapping"},
    ).status_code == 409

    # Create source, add additional URL, record verification review
    src = client.post(
        "/api/v1/admin/government-sources",
        headers=admin_headers,
        json={
            "source_name": "Forest Survey of India",
            "department_name": "MoEFCC",
            "official_website": "https://fsi.nic.in",
            "source_url": "https://fsi.nic.in/forest-report",
            "category": "Survey and Mapping",
        },
    )
    assert src.status_code == 201
    sid = src.json()["source_id"]

    # Category in use cannot be deleted
    assert client.delete(f"/api/v1/admin/source-categories/{cat_id}", headers=admin_headers).status_code == 409

    url_resp = client.post(
        f"/api/v1/admin/government-sources/{sid}/urls",
        headers=admin_headers,
        json={"title": "Data Portal", "url": "https://fsi.nic.in/data", "url_type": "Data Portal"},
    )
    assert url_resp.status_code == 201

    rev = client.post(
        f"/api/v1/admin/government-sources/{sid}/review",
        headers=admin_headers,
        json={"decision": "verified", "evidence_notes": "Official NIC domain confirmed."},
    )
    assert rev.status_code == 200
    assert rev.json()["is_verified"] is True

    ver_hist = client.get(f"/api/v1/admin/government-sources/verification?source_id={sid}", headers=admin_headers)
    assert ver_hist.status_code == 200
    assert len(ver_hist.json()) == 1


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
    for path in ("/api/v1/health", "/api/v1/resources", "/api/v1/sources"):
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
        "/api/v1/admin/analytics/government-sources",
        "/api/v1/admin/analytics/users",
        "/api/v1/admin/analytics/storage",
        "/api/v1/admin/analytics/gis",
        "/api/v1/admin/analytics/toposheets",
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
