import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from typing import Any, Deque, Dict, List, Optional
from uuid import uuid4

from app.models.security_perf import (
    SecurityAlertRecord,
    SecurityAlertUpdate,
    SecurityEventRecord,
    SecuritySettingsConfig,
    SystemHealthLogRecord,
)
from app.services.firebase_service import firebase_service

SEC_EVENTS_COL = "security_events"
SEC_ALERTS_COL = "security_alerts"
SEC_SETTINGS_COL = "security_settings"
HEALTH_LOGS_COL = "system_health_logs"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class SecurityAndPerformanceService:
    def __init__(self) -> None:
        self._api_timings: Deque[Dict[str, Any]] = deque(maxlen=500)
        self._rate_buckets: Dict[str, Deque[float]] = defaultdict(deque)
        self._cache: Dict[str, tuple[float, Any]] = {}
        self._cache_hits = 0
        self._cache_misses = 0

    # ------------------------------------------------------------------
    # Lightweight TTL Cache (Public Non-Sensitive Data Only)
    # ------------------------------------------------------------------
    def cache_get(self, key: str) -> Optional[Any]:
        entry = self._cache.get(key)
        if not entry:
            self._cache_misses += 1
            return None
        expires_at, val = entry
        if time.monotonic() > expires_at:
            self._cache.pop(key, None)
            self._cache_misses += 1
            return None
        self._cache_hits += 1
        return val

    def cache_set(self, key: str, value: Any, ttl_seconds: int = 60) -> None:
        self._cache[key] = (time.monotonic() + ttl_seconds, value)

    def cache_invalidate_prefix(self, prefix: str) -> None:
        for k in [k for k in self._cache if k.startswith(prefix)]:
            self._cache.pop(k, None)

    # ------------------------------------------------------------------
    # Rate Limiting (Per-Instance Sliding Window)
    # ------------------------------------------------------------------
    def check_rate_limit(self, bucket_key: str, limit_per_minute: int) -> bool:
        if limit_per_minute <= 0:
            return True
        now = time.monotonic()
        bucket = self._rate_buckets[bucket_key]
        while bucket and now - bucket[0] > 60.0:
            bucket.popleft()
        if len(bucket) >= limit_per_minute:
            return False
        bucket.append(now)
        return True

    # ------------------------------------------------------------------
    # Security Settings, Events & Alerts
    # ------------------------------------------------------------------
    def get_security_settings(self) -> SecuritySettingsConfig:
        cached = self.cache_get("sec_settings:default")
        if cached is not None:
            return cached
        try:
            doc = firebase_service.get_document(SEC_SETTINGS_COL, "default")
            if doc:
                cfg = SecuritySettingsConfig(**doc)
                self.cache_set("sec_settings:default", cfg, ttl_seconds=60)
                return cfg
        except Exception:
            pass
        cfg = SecuritySettingsConfig()
        self.cache_set("sec_settings:default", cfg, ttl_seconds=60)
        return cfg

    def update_security_settings(self, payload: SecuritySettingsConfig, actor_uid: str) -> SecuritySettingsConfig:
        data = payload.model_dump(mode="json")
        data["updated_by"] = actor_uid
        data["updated_at"] = _now_iso()
        firebase_service.set_document(SEC_SETTINGS_COL, "default", data)
        self.cache_invalidate_prefix("sec_settings:")
        self.record_security_event(
            event_type="security_configuration_changed",
            severity="medium",
            user_id=actor_uid,
            outcome="updated",
            metadata={"updated_fields": list(data.keys())},
        )
        return SecuritySettingsConfig(**data)

    def record_security_event(
        self,
        *,
        event_type: str,
        severity: str = "low",
        user_id: Optional[str] = None,
        request_id: Optional[str] = None,
        resource_id: Optional[str] = None,
        file_id: Optional[str] = None,
        outcome: str = "blocked",
        error_code: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> SecurityEventRecord:
        event = SecurityEventRecord(
            event_id=f"sec_{uuid4().hex[:12]}",
            event_type=event_type,
            severity=severity,
            user_id=user_id,
            request_id=request_id,
            resource_id=resource_id,
            file_id=file_id,
            event_timestamp=_now_iso(),
            outcome=outcome,
            error_code=error_code,
            metadata=metadata or {},
        )
        firebase_service.set_document(SEC_EVENTS_COL, event.event_id, event.model_dump(mode="json"))

        if severity in ("high", "critical"):
            alert = SecurityAlertRecord(
                alert_id=f"alrt_{uuid4().hex[:10]}",
                event_id=event.event_id,
                severity=severity,
                title=event_type.replace("_", " ").title(),
                description=f"Security event {event_type} ({outcome}) recorded.",
                status="open",
                created_at=event.event_timestamp,
            )
            firebase_service.set_document(SEC_ALERTS_COL, alert.alert_id, alert.model_dump(mode="json"))

        return event

    def list_security_events(
        self,
        severity: Optional[str] = None,
        event_type: Optional[str] = None,
        q: Optional[str] = None,
        limit: int = 100,
    ) -> List[SecurityEventRecord]:
        rows = [SecurityEventRecord(**d) for d in firebase_service.list_documents(SEC_EVENTS_COL)]
        if severity:
            rows = [r for r in rows if r.severity == severity]
        if event_type:
            rows = [r for r in rows if r.event_type == event_type]
        if q:
            ql = q.strip().lower()
            rows = [
                r
                for r in rows
                if ql in r.event_type.lower()
                or ql in (r.user_id or "").lower()
                or ql in (r.error_code or "").lower()
                or ql in r.event_id.lower()
            ]
        rows.sort(key=lambda r: r.event_timestamp, reverse=True)
        return rows[:limit]

    def get_security_event(self, event_id: str) -> Optional[SecurityEventRecord]:
        doc = firebase_service.get_document(SEC_EVENTS_COL, event_id)
        return SecurityEventRecord(**doc) if doc else None

    def list_security_alerts(self, status: Optional[str] = None, severity: Optional[str] = None) -> List[SecurityAlertRecord]:
        rows = [SecurityAlertRecord(**d) for d in firebase_service.list_documents(SEC_ALERTS_COL)]
        if status:
            rows = [r for r in rows if r.status == status]
        if severity:
            rows = [r for r in rows if r.severity == severity]
        rows.sort(key=lambda r: r.created_at, reverse=True)
        return rows

    def update_security_alert(
        self, alert_id: str, payload: SecurityAlertUpdate, actor_uid: str
    ) -> Optional[SecurityAlertRecord]:
        doc = firebase_service.get_document(SEC_ALERTS_COL, alert_id)
        if not doc:
            return None
        doc["status"] = payload.status
        doc["reviewed_by"] = actor_uid
        doc["reviewed_at"] = _now_iso()
        if payload.resolution_notes is not None:
            doc["resolution_notes"] = payload.resolution_notes
        firebase_service.set_document(SEC_ALERTS_COL, alert_id, doc)
        return SecurityAlertRecord(**doc)

    def get_security_overview(self) -> Dict[str, Any]:
        events = self.list_security_events(limit=500)
        alerts = self.list_security_alerts()
        return {
            "total_events": len(events),
            "open_alerts": sum(1 for a in alerts if a.status == "open"),
            "high_or_critical_events": sum(1 for e in events if e.severity in ("high", "critical")),
            "rate_limit_violations": sum(1 for e in events if e.event_type == "rate_limit_exceeded"),
            "unauthorized_attempts": sum(1 for e in events if e.event_type in ("unauthorized_access", "permission_denied", "authentication_failed")),
            "upload_validation_failures": sum(1 for e in events if e.event_type in ("invalid_upload", "file_validation_failed")),
            "rate_limit_scope": "per_backend_instance",
        }

    # ------------------------------------------------------------------
    # Real API & Component Performance Tracking
    # ------------------------------------------------------------------
    def record_api_timing(
        self,
        *,
        path: str,
        method: str,
        status_code: int,
        duration_ms: float,
        request_id: str,
    ) -> None:
        self._api_timings.append(
            {
                "path": path,
                "method": method,
                "status_code": status_code,
                "duration_ms": round(duration_ms, 2),
                "request_id": request_id,
                "measured_at": _now_iso(),
            }
        )

    def record_health_check(
        self, component: str, status: str, duration_ms: float, error_code: Optional[str] = None
    ) -> SystemHealthLogRecord:
        rec = SystemHealthLogRecord(
            health_check_id=f"hc_{uuid4().hex[:10]}",
            component=component,
            status=status,
            checked_at=_now_iso(),
            duration=round(duration_ms, 2),
            error_code=error_code,
        )
        firebase_service.set_document(HEALTH_LOGS_COL, rec.health_check_id, rec.model_dump(mode="json"))
        return rec

    def get_performance_overview(
        self,
        date_filter: Optional[str] = None,
        component_filter: Optional[str] = None,
    ) -> Dict[str, Any]:
        timings = list(self._api_timings)
        if date_filter:
            timings = [t for t in timings if str(t.get("measured_at", "")).startswith(date_filter)]
        if component_filter and component_filter != "all":
            comp_prefixes = {
                "gis": ("/api/v1/gis", "/api/v1/india-gis", "/api/v1/map"),
                "ai": ("/api/v1/ai",),
                "storage": ("/api/v1/files", "/api/v1/downloads", "/api/v1/admin/files"),
                "database": ("/api/v1/resources", "/api/v1/categories", "/api/v1/search"),
                "api": ("/api",),
            }
            prefixes = comp_prefixes.get(component_filter, ())
            if prefixes:
                timings = [t for t in timings if any(str(t.get("path", "")).startswith(p) for p in prefixes)]
        durations = sorted(t["duration_ms"] for t in timings)
        avg_ms = round(sum(durations) / len(durations), 2) if durations else None
        p95_ms = durations[int(len(durations) * 0.95)] if durations else None
        error_count = sum(1 for t in timings if t["status_code"] >= 500)
        total_cache_lookups = self._cache_hits + self._cache_misses
        hit_rate = round((self._cache_hits / total_cache_lookups) * 100, 1) if total_cache_lookups else None

        return {
            "backend_status": "ok",
            "firebase_connected": firebase_service.is_initialized,
            "measured_requests_count": len(timings),
            "avg_response_time_ms": avg_ms,
            "p95_response_time_ms": p95_ms,
            "server_error_count": error_count,
            "cache_hits": self._cache_hits,
            "cache_misses": self._cache_misses,
            "cache_hit_rate_percent": hit_rate,
            "measurement_source": "measured" if timings else "not_yet_available",
            "recent_requests": timings[-15:][::-1],
        }

    def get_component_performance(self, component: str) -> Dict[str, Any]:
        timings = list(self._api_timings)
        if component == "api":
            return {
                "component": "api",
                "measurement_source": "measured" if timings else "not_yet_available",
                "requests": timings[-50:][::-1],
            }
        if component == "database":
            return {
                "component": "database",
                "firebase_connected": firebase_service.is_initialized,
                "measurement_source": "calculated_estimate",
                "note": "Exact Firestore billing/read-quota metrics require Google Cloud Monitoring.",
                "free_tier_limits": {
                    "firestore_reads_per_day": 50000,
                    "firestore_writes_per_day": 20000,
                    "firestore_deletes_per_day": 20000,
                    "firestore_storage_gib": 1,
                },
                "collections_tracked": ["resources", "users", "security_events", "resource_downloads", "resource_versions"],
            }
        if component == "storage":
            files = firebase_service.list_documents("uploaded_files")
            total_bytes = sum(int(f.get("size_bytes") or 0) for f in files)
            return {
                "component": "storage",
                "measurement_source": "measured",
                "total_files": len(files),
                "total_bytes": total_bytes,
            }
        if component in ("gis", "ai"):
            prefix = "/api/v1/gis" if component == "gis" else "/api/v1/ai"
            comp_timings = [t for t in timings if t["path"].startswith(prefix)]
            avg = round(sum(t["duration_ms"] for t in comp_timings) / len(comp_timings), 2) if comp_timings else None
            return {
                "component": component,
                "measurement_source": "measured" if comp_timings else "not_yet_available",
                "request_count": len(comp_timings),
                "avg_response_time_ms": avg,
                "recent_requests": comp_timings[-20:][::-1],
            }
        return {"component": component, "measurement_source": "not_yet_available"}


security_perf_service = SecurityAndPerformanceService()
