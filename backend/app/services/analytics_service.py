from collections import Counter, defaultdict
import csv
from datetime import datetime, timedelta, timezone
import io
import os
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4
import xml.sax.saxutils as xml_escape
import zipfile
from zoneinfo import ZoneInfo

from app.core.config import get_settings
from app.core.exceptions import NotFoundError
from app.models.analytics import (
    AnalyticsEventRecord,
    AnalyticsReportRecord,
    AnalyticsSettingsConfig,
    DateRangePreset,
    ReportFormat,
    ReportGenerateRequest,
)
from app.services.firebase_service import firebase_service

EVENTS_COL = "analytics_events"
REPORTS_COL = "analytics_reports"
SETTINGS_COL = "analytics_settings"
AUDIT_COL = "audit_logs"
GLOBAL_DOC = "global"

_REPORT_BYTES: Dict[str, bytes] = {}


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _now_iso() -> str:
    return _now_utc().isoformat()


def _parse_dt(raw: Optional[str]) -> Optional[datetime]:
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def _build_xlsx_bytes(title: str, headers: List[str], rows: List[List[Any]]) -> bytes:
    """Build a valid Office Open XML (.xlsx) workbook using Python stdlib only."""
    def _col_ref(idx: int) -> str:
        s = ""
        n = idx + 1
        while n > 0:
            n, r = divmod(n - 1, 26)
            s = chr(65 + r) + s
        return s

    sheet_rows = [headers] + [["" if v is None else str(v) for v in r] for r in rows]
    xml_rows: List[str] = []
    for r_idx, row in enumerate(sheet_rows, start=1):
        cells = []
        for c_idx, val in enumerate(row):
            ref = f"{_col_ref(c_idx)}{r_idx}"
            esc = xml_escape.escape(str(val))
            cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{esc}</t></is></c>')
        xml_rows.append(f'<row r="{r_idx}">{"".join(cells)}</row>')

    sheet_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f'<sheetData>{"".join(xml_rows)}</sheetData></worksheet>'
    )
    wb_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f'<sheets><sheet name="{xml_escape.escape(title[:31] or "Report")}" sheetId="1" r:id="rId1"/></sheets>'
        "</workbook>"
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        "</Types>"
    )
    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )
    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        "</Relationships>"
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("xl/workbook.xml", wb_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        zf.writestr("xl/worksheets/sheet1.xml", sheet_xml)
    return buf.getvalue()


def _build_pdf_bytes(title: str, subtitle: str, headers: List[str], rows: List[List[Any]]) -> bytes:
    """Build a valid single/multi-page PDF 1.4 document with pure Python."""
    def _pdf_esc(s: str) -> str:
        return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)").encode("latin-1", "replace").decode("latin-1")

    lines: List[str] = [title, subtitle, "-" * 85, " | ".join(headers)]
    lines.append("-" * 85)
    if not rows:
        lines.append("No matching records found for the selected reporting period and filters.")
    else:
        for r in rows[:200]:
            lines.append(" | ".join(str(v if v is not None else "-")[:28] for v in r))

    per_page = 42
    pages_lines = [lines[i : i + per_page] for i in range(0, len(lines), per_page)] or [["Empty"]]

    objects: List[bytes] = []
    # 1: Catalog, 2: Pages, 3: Font
    objects.append(b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n")
    page_ids: List[int] = []
    next_id = 4
    page_objs: List[bytes] = []
    for plines in pages_lines:
        content_id = next_id
        page_id = next_id + 1
        next_id += 2
        page_ids.append(page_id)

        stream_cmds = ["BT", "/F1 9 Tf", "40 760 Td", "14 TL"]
        for ln in plines:
            stream_cmds.append(f"({_pdf_esc(ln)}) Tj T*")
        stream_cmds.append("ET")
        stream_bytes = "\n".join(stream_cmds).encode("latin-1")
        page_objs.append(
            f"{content_id} 0 obj << /Length {len(stream_bytes)} >> stream\n".encode("latin-1")
            + stream_bytes
            + b"\nendstream endobj\n"
        )
        page_objs.append(
            f"{page_id} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >> endobj\n".encode(
                "latin-1"
            )
        )

    kids = " ".join(f"{pid} 0 R" for pid in page_ids)
    objects.append(f"2 0 obj << /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >> endobj\n".encode("latin-1"))
    objects.append(b"3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n")
    objects.extend(page_objs)

    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    out.extend(f"trailer << /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF".encode("latin-1"))
    return bytes(out)


class AnalyticsService:
    def get_settings(self) -> AnalyticsSettingsConfig:
        doc = firebase_service.get_document(SETTINGS_COL, GLOBAL_DOC)
        return AnalyticsSettingsConfig(**doc) if doc else AnalyticsSettingsConfig()

    def update_settings(self, payload: AnalyticsSettingsConfig, actor_uid: str) -> AnalyticsSettingsConfig:
        payload.updated_by = actor_uid
        payload.updated_at = _now_iso()
        firebase_service.set_document(SETTINGS_COL, GLOBAL_DOC, payload.model_dump(mode="json"))
        self._audit(actor_uid, "analytics_settings_updated", GLOBAL_DOC, payload.model_dump(mode="json"))
        return payload

    def _audit(self, actor_uid: str, action: str, target_id: str, details: Dict[str, Any]) -> None:
        aid = f"aud_{uuid4().hex[:12]}"
        firebase_service.set_document(
            AUDIT_COL,
            aid,
            {
                "audit_id": aid,
                "actor_uid": actor_uid,
                "action": action,
                "target_id": target_id,
                "details": details,
                "timestamp": _now_iso(),
            },
        )

    def record_event(
        self,
        *,
        event_id: Optional[str] = None,
        event_type: str,
        resource_id: Optional[str] = None,
        file_id: Optional[str] = None,
        user_id: Optional[str] = None,
        session_id: Optional[str] = None,
        source_id: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Optional[AnalyticsEventRecord]:
        cfg = self.get_settings()
        if cfg.enabled_event_types and event_type not in cfg.enabled_event_types:
            return None
        eid = event_id or f"evt_{uuid4().hex[:12]}"
        if firebase_service.get_document(EVENTS_COL, eid):
            return None  # Prevent duplicate event counting
        rec = AnalyticsEventRecord(
            event_id=eid,
            event_type=event_type,
            event_timestamp=_now_iso(),
            resource_id=resource_id,
            file_id=file_id,
            user_id=user_id,
            session_id=session_id,
            source_id=source_id,
            metadata=metadata or {},
        )
        firebase_service.set_document(EVENTS_COL, eid, rec.model_dump(mode="json"))
        return rec

    def resolve_date_range(
        self,
        preset: str = "last_30_days",
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        tz_name: str = "Asia/Kolkata",
    ) -> Tuple[datetime, datetime, str]:
        try:
            tz = ZoneInfo(tz_name)
        except Exception:
            tz = timezone(timedelta(hours=5, minutes=30)) if tz_name == "Asia/Kolkata" else timezone.utc
        now_local = _now_utc().astimezone(tz)
        today_start = now_local.replace(hour=0, minute=0, second=0, microsecond=0)

        if preset == DateRangePreset.TODAY.value:
            s, e = today_start, now_local
        elif preset == DateRangePreset.YESTERDAY.value:
            s = today_start - timedelta(days=1)
            e = today_start - timedelta(microseconds=1)
        elif preset == DateRangePreset.LAST_7_DAYS.value:
            s, e = today_start - timedelta(days=6), now_local
        elif preset == DateRangePreset.LAST_90_DAYS.value:
            s, e = today_start - timedelta(days=89), now_local
        elif preset == DateRangePreset.CURRENT_MONTH.value:
            s, e = today_start.replace(day=1), now_local
        elif preset == DateRangePreset.PREVIOUS_MONTH.value:
            first_cur = today_start.replace(day=1)
            last_prev = first_cur - timedelta(microseconds=1)
            s, e = last_prev.replace(day=1, hour=0, minute=0, second=0, microsecond=0), last_prev
        elif preset == DateRangePreset.CURRENT_YEAR.value:
            s, e = today_start.replace(month=1, day=1), now_local
        elif preset == DateRangePreset.PREVIOUS_YEAR.value:
            y = today_start.year - 1
            s = today_start.replace(year=y, month=1, day=1)
            e = today_start.replace(year=y, month=12, day=31, hour=23, minute=59, second=59)
        elif preset == DateRangePreset.CUSTOM.value and start_date and end_date:
            ps = _parse_dt(start_date) or (today_start - timedelta(days=29)).astimezone(timezone.utc)
            pe = _parse_dt(end_date) or now_local.astimezone(timezone.utc)
            if len(str(end_date)) <= 10:
                pe = pe.replace(hour=23, minute=59, second=59)
            return ps, pe, f"{ps.date()} to {pe.date()}"
        else:
            s, e = today_start - timedelta(days=29), now_local

        return s.astimezone(timezone.utc), e.astimezone(timezone.utc), f"{s.date()} to {e.date()}"

    def _in_range(self, ts: Optional[str], start_utc: datetime, end_utc: datetime) -> bool:
        dt = _parse_dt(ts)
        if dt is None:
            return False
        return start_utc <= dt <= end_utc

    def _filter_resources(
        self,
        *,
        category: Optional[str] = None,
        source_id: Optional[str] = None,
        department: Optional[str] = None,
        file_format: Optional[str] = None,
        state: Optional[str] = None,
        publication_status: Optional[str] = None,
        verification_status: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        docs = firebase_service.list_documents("resources")
        if category:
            docs = [d for d in docs if str(d.get("category", "")).lower() == category.lower()]
        if source_id:
            docs = [d for d in docs if d.get("source_id") == source_id]
        if department:
            docs = [d for d in docs if department.lower() in str(d.get("department") or d.get("source_agency") or "").lower()]
        if file_format:
            docs = [d for d in docs if str(d.get("file_format", "")).upper() == file_format.upper()]
        if state:
            docs = [d for d in docs if str(d.get("state") or d.get("state_or_region") or "").lower() == state.lower()]
        if publication_status:
            docs = [d for d in docs if d.get("resource_status") == publication_status]
        if verification_status:
            docs = [d for d in docs if d.get("verification_status") == verification_status]
        return docs

    # ------------------------------------------------------------------
    # Platform Overview & Trends
    # ------------------------------------------------------------------
    def get_overview(
        self,
        *,
        preset: str = "last_30_days",
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        category: Optional[str] = None,
        source_id: Optional[str] = None,
        file_format: Optional[str] = None,
        state: Optional[str] = None,
    ) -> Dict[str, Any]:
        cfg = self.get_settings()
        start_utc, end_utc, period_label = self.resolve_date_range(preset, start_date, end_date, cfg.default_timezone)

        users = firebase_service.list_documents("users")
        resources = self._filter_resources(
            category=category, source_id=source_id, file_format=file_format, state=state
        )
        res_ids = {r["id"] for r in resources if "id" in r}
        files = firebase_service.list_documents("resource_files")
        dl_reqs = [
            d
            for d in firebase_service.list_documents("download_requests")
            if self._in_range(d.get("requested_at"), start_utc, end_utc)
            and (not (category or source_id or file_format or state) or d.get("resource_id") in res_ids)
        ]
        events = [
            e
            for e in firebase_service.list_documents(EVENTS_COL)
            if self._in_range(e.get("event_timestamp"), start_utc, end_utc)
        ]
        view_events = [e for e in events if e.get("event_type") == "resource_viewed"]
        ai_events = [e for e in events if e.get("event_type") == "ai_request_processed"]

        recorded_bytes = sum(int(f.get("file_size_bytes") or 0) for f in files)
        ai_enabled = get_settings().AI_PROVIDER != "fallback"

        return {
            "reporting_period": period_label,
            "timezone": cfg.default_timezone,
            "metrics": {
                "total_registered_users": len(users),
                "total_published_resources": sum(1 for r in resources if r.get("resource_status") == "published"),
                "total_verified_resources": sum(1 for r in resources if r.get("verification_status") == "verified"),
                "total_uploaded_files": len(files),
                "total_available_files": sum(1 for f in files if f.get("availability_status") == "available"),
                "total_download_requests": len(dl_reqs),
                "confirmed_completed_downloads": sum(1 for d in dl_reqs if d.get("status") == "completed"),
                "failed_downloads": sum(1 for d in dl_reqs if d.get("status") == "failed"),
                "denied_downloads": sum(1 for d in dl_reqs if d.get("status") == "denied"),
                "total_resource_views": len(view_events) if (cfg.track_resource_views or view_events) else None,
                "view_tracking_status": "active" if (cfg.track_resource_views or view_events) else "not_configured",
                "recorded_storage_bytes": recorded_bytes,
                "provider_storage_status": "configured" if firebase_service.is_initialized else "local_staging_only",
                "ai_requests_processed": len(ai_events) if (ai_enabled or ai_events) else None,
                "ai_tracking_status": "active" if (ai_enabled or ai_events) else "not_configured",
            },
        }

    def get_trends(
        self,
        *,
        preset: str = "last_30_days",
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> Dict[str, Any]:
        cfg = self.get_settings()
        start_utc, end_utc, period_label = self.resolve_date_range(preset, start_date, end_date, cfg.default_timezone)
        dl_reqs = [
            d for d in firebase_service.list_documents("download_requests")
            if self._in_range(d.get("requested_at"), start_utc, end_utc)
        ]
        by_date: Dict[str, Dict[str, int]] = defaultdict(
            lambda: {"requests": 0, "authorized": 0, "completed": 0, "failed": 0, "denied": 0}
        )
        for d in dl_reqs:
            day = str(d.get("requested_at", ""))[:10]
            if not day:
                continue
            by_date[day]["requests"] += 1
            st = d.get("status")
            if st in ("authorized", "in_progress", "completed"):
                by_date[day]["authorized"] += 1
            if st == "completed":
                by_date[day]["completed"] += 1
            elif st == "failed":
                by_date[day]["failed"] += 1
            elif st == "denied":
                by_date[day]["denied"] += 1

        series = [{"date": k, **v} for k, v in sorted(by_date.items())]
        return {"reporting_period": period_label, "timezone": cfg.default_timezone, "daily_downloads": series}

    # ------------------------------------------------------------------
    # Resource, Download, Source, User, Storage Analytics
    # ------------------------------------------------------------------
    def get_resource_analytics(
        self,
        *,
        category: Optional[str] = None,
        source_id: Optional[str] = None,
        file_format: Optional[str] = None,
        state: Optional[str] = None,
        publication_status: Optional[str] = None,
        verification_status: Optional[str] = None,
    ) -> Dict[str, Any]:
        resources = self._filter_resources(
            category=category,
            source_id=source_id,
            file_format=file_format,
            state=state,
            publication_status=publication_status,
            verification_status=verification_status,
        )
        dl_reqs = firebase_service.list_documents("download_requests")
        files = firebase_service.list_documents("resource_files")

        req_by_res = Counter(d.get("resource_id") for d in dl_reqs)
        comp_by_res = Counter(d.get("resource_id") for d in dl_reqs if d.get("status") == "completed")
        fail_by_res = Counter(d.get("resource_id") for d in dl_reqs if d.get("status") in ("failed", "denied"))
        files_by_res: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for f in files:
            files_by_res[str(f.get("resource_id", ""))].append(f)

        perf_rows = []
        for r in resources:
            rid = r.get("id", "")
            rfiles = files_by_res.get(rid, [])
            avail = (
                "available"
                if any(f.get("availability_status") == "available" for f in rfiles)
                else ("missing" if any(f.get("availability_status") == "missing" for f in rfiles) else ("external_link" if r.get("download_url") else "no_file"))
            )
            perf_rows.append(
                {
                    "resource_id": rid,
                    "title": r.get("title", ""),
                    "category": r.get("category", ""),
                    "source_agency": r.get("source_agency", ""),
                    "resource_status": r.get("resource_status", "draft"),
                    "verification_status": r.get("verification_status", "pending"),
                    "publication_date": r.get("publication_date"),
                    "updated_at": r.get("updated_at"),
                    "download_requests": req_by_res.get(rid, 0),
                    "confirmed_downloads": comp_by_res.get(rid, 0),
                    "failed_or_denied": fail_by_res.get(rid, 0),
                    "file_availability": avail,
                }
            )
        perf_rows.sort(key=lambda x: (x["confirmed_downloads"], x["download_requests"]), reverse=True)

        return {
            "total_resources": len(resources),
            "by_status": dict(Counter(r.get("resource_status", "draft") for r in resources)),
            "by_verification": dict(Counter(r.get("verification_status", "pending") for r in resources)),
            "by_category": dict(Counter(r.get("category", "other") for r in resources)),
            "by_format": dict(Counter(r.get("file_format", "OTHER") for r in resources)),
            "by_source": dict(Counter(r.get("source_agency", "Unspecified") for r in resources)),
            "by_state": dict(Counter(r.get("state") or r.get("state_or_region") or "Unspecified" for r in resources)),
            "performance": perf_rows,
        }

    def get_download_analytics(
        self,
        *,
        preset: str = "last_30_days",
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        download_status: Optional[str] = None,
    ) -> Dict[str, Any]:
        cfg = self.get_settings()
        start_utc, end_utc, period_label = self.resolve_date_range(preset, start_date, end_date, cfg.default_timezone)
        reqs = [
            d for d in firebase_service.list_documents("download_requests")
            if self._in_range(d.get("requested_at"), start_utc, end_utc)
        ]
        if download_status:
            reqs = [d for d in reqs if d.get("status") == download_status]

        status_counts = Counter(d.get("status", "initiated") for d in reqs)
        fmt_counts = Counter(d.get("file_format") or "UNKNOWN" for d in reqs if d.get("status") == "completed")
        unique_res = len({d.get("resource_id") for d in reqs if d.get("status") == "completed"})

        return {
            "reporting_period": period_label,
            "timezone": cfg.default_timezone,
            "total_requests": len(reqs),
            "authorized_requests": status_counts.get("authorized", 0) + status_counts.get("in_progress", 0) + status_counts.get("completed", 0),
            "confirmed_completed": status_counts.get("completed", 0),
            "failed": status_counts.get("failed", 0),
            "denied": status_counts.get("denied", 0),
            "expired": status_counts.get("expired", 0),
            "unique_resources_downloaded": unique_res,
            "by_outcome": dict(status_counts),
            "completed_by_format": dict(fmt_counts),
            "records": sorted(reqs, key=lambda x: str(x.get("requested_at", "")), reverse=True)[:100],
        }

    def get_source_analytics(self) -> Dict[str, Any]:
        sources = firebase_service.list_documents("government_sources")
        resources = firebase_service.list_documents("resources")
        files = firebase_service.list_documents("resource_files")
        dl_reqs = firebase_service.list_documents("download_requests")

        res_to_src = {r.get("id"): r.get("source_id") for r in resources}
        completed_by_src = Counter(
            res_to_src.get(d.get("resource_id"))
            for d in dl_reqs
            if d.get("status") == "completed" and d.get("resource_id") in res_to_src
        )
        files_by_src = Counter(
            res_to_src.get(f.get("resource_id"))
            for f in files
            if f.get("availability_status") == "available" and f.get("resource_id") in res_to_src
        )

        rows = []
        for s in sources:
            sid = s.get("id") or s.get("source_id", "")
            s_res = [r for r in resources if r.get("source_id") == sid]
            rows.append(
                {
                    "source_id": sid,
                    "name": s.get("name", ""),
                    "department": s.get("department") or s.get("organization") or "",
                    "is_active": bool(s.get("is_active", True)),
                    "verification_status": s.get("verification_status", "verified" if s.get("is_active") else "inactive"),
                    "total_resources": len(s_res),
                    "published_resources": sum(1 for r in s_res if r.get("resource_status") == "published"),
                    "available_files": files_by_src.get(sid, 0),
                    "confirmed_downloads": completed_by_src.get(sid, 0),
                    "last_verified_at": s.get("last_verified_at") or s.get("updated_at"),
                }
            )
        return {
            "total_sources": len(sources),
            "active_sources": sum(1 for s in sources if s.get("is_active")),
            "inactive_sources": sum(1 for s in sources if not s.get("is_active")),
            "sources": rows,
        }

    def get_user_analytics(self) -> Dict[str, Any]:
        cfg = self.get_settings()
        users = firebase_service.list_documents("users")
        dl_reqs = firebase_service.list_documents("download_requests")
        active_uids = {d.get("user_id") for d in dl_reqs if d.get("user_id")}
        reg_by_day = Counter(str(u.get("created_at", ""))[:10] for u in users if u.get("created_at"))
        return {
            "total_registered_users": len(users),
            "by_role": dict(Counter(u.get("role", "public_user") for u in users)),
            "verified_email_users": sum(1 for u in users if u.get("email_verified")),
            "active_download_users": len(active_uids),
            "registrations_by_date": [{"date": k, "count": v} for k, v in sorted(reg_by_day.items())],
            "privacy_note": "User emails, tokens, and identity documents are excluded from analytics responses." if cfg.anonymize_user_ids else "Restricted to administrators.",
        }

    def get_storage_analytics(self) -> Dict[str, Any]:
        files = firebase_service.list_documents("resource_files")
        by_fmt_bytes: Dict[str, int] = defaultdict(int)
        by_fmt_count: Dict[str, int] = defaultdict(int)
        for f in files:
            fmt = str(f.get("detected_format", "OTHER"))
            sz = int(f.get("file_size_bytes") or 0)
            by_fmt_bytes[fmt] += sz
            by_fmt_count[fmt] += 1
        largest = sorted(files, key=lambda f: int(f.get("file_size_bytes") or 0), reverse=True)[:10]
        return {
            "total_uploaded_files": len(files),
            "available_files": sum(1 for f in files if f.get("availability_status") == "available"),
            "archived_files": sum(1 for f in files if f.get("availability_status") == "archived"),
            "missing_files": sum(1 for f in files if f.get("availability_status") == "missing"),
            "recorded_total_bytes": sum(int(f.get("file_size_bytes") or 0) for f in files),
            "provider": "firebase_storage" if firebase_service.is_initialized else "local_staging",
            "provider_metrics_status": "recorded_metadata_only",
            "by_format_bytes": dict(by_fmt_bytes),
            "by_format_count": dict(by_fmt_count),
            "largest_files": [
                {
                    "file_id": f.get("file_id"),
                    "original_filename": f.get("original_filename"),
                    "detected_format": f.get("detected_format"),
                    "file_size_bytes": f.get("file_size_bytes"),
                    "availability_status": f.get("availability_status"),
                }
                for f in largest
            ],
        }

    # ------------------------------------------------------------------
    # Domain Analytics: GIS, Toposheets, Satellite, Documents, AI, Updates, Activity
    # ------------------------------------------------------------------
    def get_gis_analytics(self) -> Dict[str, Any]:
        resources = firebase_service.list_documents("resources")
        vector_fmts = {"SHP", "GEOJSON", "KML", "KMZ", "GPKG", "GML", "GPX"}
        raster_fmts = {"GEOTIFF", "TIFF", "DEM", "IMG", "JP2", "VRT", "HDF5", "NETCDF"}
        vector_count = sum(1 for r in resources if str(r.get("file_format", "")).upper() in vector_fmts)
        raster_count = sum(1 for r in resources if str(r.get("file_format", "")).upper() in raster_fmts)
        with_crs = sum(1 for r in resources if r.get("crs") or r.get("epsg_code"))
        return {
            "total_resources": len(resources),
            "vector_resources": vector_count,
            "raster_resources": raster_count,
            "by_crs": dict(Counter((r.get("epsg_code") or r.get("crs") or "Unspecified") for r in resources)),
            "by_state": dict(Counter((r.get("state") or r.get("state_or_region") or "Unspecified") for r in resources)),
            "with_verified_gis_metadata": with_crs,
            "missing_gis_metadata": len(resources) - with_crs,
        }

    def get_toposheet_analytics(self) -> Dict[str, Any]:
        sheets = firebase_service.list_documents("toposheets")
        return {
            "total_toposheets": len(sheets),
            "published_toposheets": sum(1 for s in sheets if s.get("publication_status") == "published"),
            "verified_toposheets": sum(1 for s in sheets if s.get("verification_status") == "verified"),
            "by_scale": dict(Counter(s.get("scale") or "Unspecified" for s in sheets)),
            "by_state": dict(Counter(s.get("state") or "Unspecified" for s in sheets)),
            "by_series": dict(Counter(s.get("map_series") or "Unspecified" for s in sheets)),
        }

    def get_satellite_analytics(self) -> Dict[str, Any]:
        items = firebase_service.list_documents("satellite_products")
        res_sat = [r for r in firebase_service.list_documents("resources") if r.get("category") == "satellite_data"]
        combined = items + res_sat
        return {
            "total_datasets": len(combined),
            "published_datasets": sum(1 for i in combined if i.get("publication_status") == "published" or i.get("resource_status") == "published"),
            "by_mission": dict(Counter(i.get("satellite_mission") or "Unspecified" for i in combined)),
            "by_sensor": dict(Counter(i.get("sensor_type") or "Unspecified" for i in combined)),
            "by_format": dict(Counter(i.get("file_format") or i.get("data_format") or "Unspecified" for i in combined)),
        }

    def get_document_analytics(self) -> Dict[str, Any]:
        docs = firebase_service.list_documents("government_documents")
        res_docs = [r for r in firebase_service.list_documents("resources") if r.get("category") == "government_document"]
        combined = docs + res_docs
        return {
            "total_documents": len(combined),
            "published_documents": sum(1 for d in combined if d.get("publication_status") == "published" or d.get("resource_status") == "published"),
            "by_department": dict(Counter(d.get("department") or d.get("source_agency") or "Unspecified" for d in combined)),
            "by_format": dict(Counter(d.get("file_format") or "PDF" for d in combined)),
        }

    def get_ai_analytics(self) -> Dict[str, Any]:
        settings = get_settings()
        ai_events = [e for e in firebase_service.list_documents(EVENTS_COL) if e.get("event_type") == "ai_request_processed"]
        return {
            "configured_provider": settings.AI_PROVIDER,
            "configured_model": settings.AI_MODEL,
            "ai_service_status": "configured" if settings.AI_PROVIDER != "fallback" else "fallback_mode",
            "total_ai_requests": len(ai_events) if ai_events else None,
            "token_usage": None,  # Never fabricate token counts or costs
            "estimated_cost_usd": None,
            "tracking_note": "Token usage and provider costs are only displayed when supplied by a configured LLM provider.",
        }

    def get_update_analytics(self) -> Dict[str, Any]:
        updates = firebase_service.list_documents("resource_updates")
        versions = firebase_service.list_documents("resource_versions")
        resources = firebase_service.list_documents("resources")
        recent_res = sorted(resources, key=lambda r: str(r.get("updated_at", "")), reverse=True)[:15]
        ver_by_res = Counter(v.get("resource_id") for v in versions if v.get("resource_id"))
        return {
            "total_resource_updates": len(updates),
            "pending_updates": sum(1 for u in updates if u.get("approval_status") == "pending_approval"),
            "approved_updates": sum(1 for u in updates if u.get("approval_status") == "approved"),
            "rejected_updates": sum(1 for u in updates if u.get("approval_status") == "rejected"),
            "published_updates": sum(1 for u in updates if u.get("approval_status") == "published"),
            "failed_verifications": sum(1 for u in updates if u.get("verification_status") == "verification_failed"),
            "file_replacements": sum(1 for u in updates if u.get("update_type") == "file_replacement"),
            "metadata_changes": sum(len(u.get("metadata_changes") or {}) for u in updates),
            "resources_with_multiple_versions": sum(1 for cnt in ver_by_res.values() if cnt > 1),
            "total_file_versions": len(versions),
            "pending_reverification": sum(1 for r in resources if r.get("verification_status") == "pending"),
            "recent_versions": sorted(versions, key=lambda v: str(v.get("created_at", "")), reverse=True)[:20],
            "recently_updated_resources": [
                {"id": r.get("id"), "title": r.get("title"), "updated_at": r.get("updated_at"), "verification_status": r.get("verification_status")}
                for r in recent_res
            ],
        }

    def get_activity_analytics(self) -> Dict[str, Any]:
        audits = firebase_service.list_documents(AUDIT_COL)
        audits.sort(key=lambda a: str(a.get("timestamp", "")), reverse=True)
        return {
            "total_audit_events": len(audits),
            "by_action": dict(Counter(a.get("action", "unknown") for a in audits)),
            "recent_events": audits[:50],
        }

    # ------------------------------------------------------------------
    # Report Generation & Export (CSV, XLSX, PDF)
    # ------------------------------------------------------------------
    def _build_report_table(self, payload: ReportGenerateRequest) -> Tuple[List[str], List[List[Any]], str]:
        cfg = self.get_settings()
        _, _, period_label = self.resolve_date_range(
            payload.preset.value, payload.start_date, payload.end_date, cfg.default_timezone
        )
        rt = payload.report_type
        if rt == "downloads":
            dl = self.get_download_analytics(preset=payload.preset.value, start_date=payload.start_date, end_date=payload.end_date)
            headers = ["Download ID", "Resource Title", "Resource ID", "File", "Format", "Status", "Requested At", "Reason"]
            rows = [
                [r.get("download_id"), r.get("resource_title"), r.get("resource_id"), r.get("file_name"), r.get("file_format"), r.get("status"), r.get("requested_at"), r.get("failure_reason")]
                for r in dl["records"]
            ]
        elif rt == "government_sources":
            src = self.get_source_analytics()
            headers = ["Source ID", "Name", "Department", "Active", "Total Resources", "Published", "Available Files", "Confirmed Downloads"]
            rows = [
                [s["source_id"], s["name"], s["department"], s["is_active"], s["total_resources"], s["published_resources"], s["available_files"], s["confirmed_downloads"]]
                for s in src["sources"]
            ]
        elif rt == "storage":
            st = self.get_storage_analytics()
            headers = ["File ID", "Filename", "Format", "Size (Bytes)", "Availability"]
            rows = [
                [f["file_id"], f["original_filename"], f["detected_format"], f["file_size_bytes"], f["availability_status"]]
                for f in st["largest_files"]
            ]
        else:
            res = self.get_resource_analytics(category=payload.category, source_id=payload.source_id, file_format=payload.file_format_filter, state=payload.state)
            headers = ["Resource ID", "Title", "Category", "Source", "Status", "Verification", "Requests", "Confirmed Downloads", "File Availability"]
            rows = [
                [r["resource_id"], r["title"], r["category"], r["source_agency"], r["resource_status"], r["verification_status"], r["download_requests"], r["confirmed_downloads"], r["file_availability"]]
                for r in res["performance"]
            ]
        return headers, rows, period_label

    def generate_report(self, payload: ReportGenerateRequest, actor_uid: str) -> AnalyticsReportRecord:
        cfg = self.get_settings()
        headers, rows, period_label = self._build_report_table(payload)
        report_id = f"rep_{uuid4().hex[:12]}"
        ext = payload.file_format.value
        now_dt = _now_utc()
        now_iso = now_dt.isoformat()
        exp_iso = (now_dt + timedelta(days=cfg.report_retention_days)).isoformat()

        if payload.file_format == ReportFormat.CSV:
            sio = io.StringIO()
            w = csv.writer(sio)
            w.writerow([f"ViBa Nexus Report: {payload.report_name}", f"Period: {period_label}", f"Timezone: {cfg.default_timezone}", f"Generated: {now_iso}"])
            w.writerow(headers)
            w.writerows(rows)
            raw = sio.getvalue().encode("utf-8")
        elif payload.file_format == ReportFormat.XLSX:
            raw = _build_xlsx_bytes(payload.report_name, headers, rows)
        else:
            raw = _build_pdf_bytes(
                f"ViBa Nexus - {payload.report_name}",
                f"Period: {period_label} | TZ: {cfg.default_timezone} | Generated: {now_iso}",
                headers,
                rows,
            )

        rel_path = f"analytics_reports/{report_id}.{ext}"
        _REPORT_BYTES[report_id] = raw
        local_dir = Path(get_settings().GIS_TEMP_DIR) / "reports"
        local_dir.mkdir(parents=True, exist_ok=True)
        (local_dir / f"{report_id}.{ext}").write_bytes(raw)
        firebase_service.upload_bytes(rel_path, raw, "application/octet-stream")

        rec = AnalyticsReportRecord(
            report_id=report_id,
            report_name=payload.report_name,
            report_type=payload.report_type,
            date_range=period_label,
            filters=payload.model_dump(mode="json", exclude_none=True),
            file_path=rel_path,
            file_format=payload.file_format,
            file_size_bytes=len(raw),
            row_count=len(rows),
            timezone=cfg.default_timezone,
            status="generated",
            generated_by=actor_uid,
            generated_at=now_iso,
            expires_at=exp_iso,
        )
        firebase_service.set_document(REPORTS_COL, report_id, rec.model_dump(mode="json"))
        self._audit(actor_uid, "analytics_report_generated", report_id, {"format": ext, "rows": len(rows)})
        return rec

    def list_reports(self) -> List[AnalyticsReportRecord]:
        docs = [AnalyticsReportRecord(**d) for d in firebase_service.list_documents(REPORTS_COL)]
        docs.sort(key=lambda r: r.generated_at, reverse=True)
        return docs

    def get_report(self, report_id: str) -> AnalyticsReportRecord:
        doc = firebase_service.get_document(REPORTS_COL, report_id)
        if not doc:
            raise NotFoundError("AnalyticsReport", report_id)
        return AnalyticsReportRecord(**doc)

    def get_report_bytes(self, report_id: str) -> Tuple[AnalyticsReportRecord, bytes]:
        rec = self.get_report(report_id)
        raw = _REPORT_BYTES.get(report_id)
        if raw is None:
            local_file = Path(get_settings().GIS_TEMP_DIR) / "reports" / f"{report_id}.{rec.file_format.value}"
            if local_file.exists():
                raw = local_file.read_bytes()
        if raw is None:
            raw = firebase_service.download_storage_bytes(rec.file_path)
        if raw is None:
            raise NotFoundError("AnalyticsReportFile", report_id)
        return rec, raw


analytics_service = AnalyticsService()
