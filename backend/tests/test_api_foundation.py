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
