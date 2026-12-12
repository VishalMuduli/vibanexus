from collections import Counter
from datetime import datetime, timezone
import re
from typing import Any, Dict, List, Optional
from uuid import uuid4

from app.core.exceptions import BadRequestError, NotFoundError
from app.models.resource import ResourceStatus, VerificationStatus
from app.models.seo import (
    ResourceSeoRecord,
    ResourceSeoUpdate,
    SeoRedirectCreate,
    SeoRedirectRecord,
    SeoSettingsConfig,
    SeoValidationReport,
)
from app.services.analytics_service import analytics_service
from app.services.catalogue_service import catalogue_service
from app.services.firebase_service import firebase_service

SEO_COL = "resource_seo"
REDIRECTS_COL = "seo_redirects"
SEO_AUDIT_COL = "seo_audit_logs"
SETTINGS_COL = "seo_settings"
VALIDATION_COL = "seo_validation_reports"
GLOBAL_DOC = "global"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _sanitize_meta(val: Optional[str], max_len: int = 320) -> str:
    if not val:
        return ""
    clean = re.sub(r"<[^>]+>", "", str(val))
    clean = re.sub(r"[\r\n\t]+", " ", clean).strip()
    return clean[:max_len]


def _slugify(val: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", val.lower()).strip("-")
    return s[:120] or "resource"


class SeoService:
    def get_settings(self) -> SeoSettingsConfig:
        doc = firebase_service.get_document(SETTINGS_COL, GLOBAL_DOC)
        return SeoSettingsConfig(**doc) if doc else SeoSettingsConfig()

    def update_settings(self, payload: SeoSettingsConfig, actor_uid: str) -> SeoSettingsConfig:
        payload.site_name = _sanitize_meta(payload.site_name, 100) or "ViBa Nexus"
        payload.production_base_url = payload.production_base_url.rstrip("/")
        payload.default_description = _sanitize_meta(payload.default_description, 320)
        payload.updated_by = actor_uid
        payload.updated_at = _now_iso()
        firebase_service.set_document(SETTINGS_COL, GLOBAL_DOC, payload.model_dump(mode="json"))
        self._audit_seo(actor_uid, "global", "seo_settings_updated", None, payload.model_dump(mode="json"))
        return payload

    def get_public_settings(self) -> Dict[str, Any]:
        cfg = self.get_settings()
        return {
            "site_name": cfg.site_name,
            "production_base_url": cfg.production_base_url,
            "google_verification_token": cfg.google_verification_token,
            "bing_verification_token": cfg.bing_verification_token,
            "robots_disallow_paths": cfg.robots_disallow_paths,
            "sitemap_enabled": cfg.sitemap_enabled,
        }

    def _audit_seo(
        self, actor_uid: str, resource_id: str, action: str, prev: Any, new: Any
    ) -> None:
        lid = f"slog_{uuid4().hex[:10]}"
        firebase_service.set_document(
            SEO_AUDIT_COL,
            lid,
            {
                "log_id": lid,
                "resource_id": resource_id,
                "action": action,
                "previous_value": prev,
                "new_value": new,
                "changed_by": actor_uid,
                "changed_at": _now_iso(),
            },
        )

    def _is_public_eligible(self, res_dict: Dict[str, Any]) -> bool:
        restriction = str(res_dict.get("access_restrictions") or "").strip().lower()
        return (
            res_dict.get("resource_status") == ResourceStatus.PUBLISHED.value
            and res_dict.get("verification_status") == VerificationStatus.VERIFIED.value
            and restriction not in ("restricted", "admin_only", "private")
        )

    def _default_seo_for_resource(self, res_dict: Dict[str, Any], base_url: str) -> ResourceSeoRecord:
        rid = res_dict["id"]
        title = _sanitize_meta(res_dict.get("title"), 120)
        seo_title = f"{title} | ViBa Nexus"
        meta_desc = _sanitize_meta(
            f"Explore and access {title}, including its available GIS metadata, file formats, geographic coverage and download information on ViBa Nexus.",
            300,
        )
        slug = res_dict.get("slug") or _slugify(title)
        return ResourceSeoRecord(
            resource_id=rid,
            seo_title=seo_title,
            meta_description=meta_desc,
            slug=slug,
            focus_keyword=title.split(" ")[0].lower() if title else None,
            secondary_keywords=[str(t) for t in (res_dict.get("tags") or [])[:5]],
            social_title=seo_title,
            social_description=meta_desc,
            canonical_url=f"{base_url.rstrip('/')}/resource/{rid}",
            indexing_enabled=True,
            follow_links=True,
            seo_status="auto",
        )

    def get_resource_seo(self, resource_id: str, public_only: bool = False) -> ResourceSeoRecord:
        res = catalogue_service.get_resource(resource_id, public_only=public_only)
        res_dict = res.model_dump(mode="json")
        if public_only and not self._is_public_eligible(res_dict):
            raise NotFoundError("Resource", resource_id)
        cfg = self.get_settings()
        default_rec = self._default_seo_for_resource(res_dict, cfg.production_base_url)
        stored = firebase_service.get_document(SEO_COL, resource_id)
        if not stored:
            return default_rec
        merged = default_rec.model_dump(mode="json")
        for k, v in stored.items():
            if v is not None and v != "":
                merged[k] = v
        return ResourceSeoRecord(**merged)

    def update_resource_seo(
        self, resource_id: str, payload: ResourceSeoUpdate, actor_uid: str
    ) -> ResourceSeoRecord:
        res = catalogue_service.get_resource(resource_id, public_only=False)
        current = self.get_resource_seo(resource_id, public_only=False)
        doc = current.model_dump(mode="json")
        updates = payload.model_dump(mode="json", exclude_unset=True)

        if "seo_title" in updates:
            updates["seo_title"] = _sanitize_meta(updates["seo_title"], 160)
        if "meta_description" in updates:
            updates["meta_description"] = _sanitize_meta(updates["meta_description"], 320)
        if "social_title" in updates:
            updates["social_title"] = _sanitize_meta(updates["social_title"], 160)
        if "social_description" in updates:
            updates["social_description"] = _sanitize_meta(updates["social_description"], 320)
        if "canonical_url" in updates and updates["canonical_url"]:
            c_url = str(updates["canonical_url"]).strip()
            if not c_url.startswith(("http://", "https://", "/")):
                raise BadRequestError("Canonical URL must start with http://, https://, or /.")
            updates["canonical_url"] = c_url
        if "slug" in updates and updates["slug"]:
            new_slug = _slugify(updates["slug"])
            if current.slug and new_slug != current.slug:
                self.create_redirect(
                    SeoRedirectCreate(
                        old_path=f"/resources/{current.slug}",
                        new_path=f"/resource/{res.id}",
                        redirect_type=301,
                        resource_id=res.id,
                    ),
                    actor_uid=actor_uid,
                )
            updates["slug"] = new_slug

        doc.update(updates)
        doc["seo_status"] = updates.get("seo_status") or "configured"
        doc["updated_by"] = actor_uid
        doc["updated_at"] = _now_iso()
        firebase_service.set_document(SEO_COL, resource_id, doc)
        self._audit_seo(actor_uid, resource_id, "resource_seo_updated", current.model_dump(mode="json"), doc)
        analytics_service.record_event(
            event_type="seo_metadata_updated", resource_id=resource_id, user_id=actor_uid
        )
        return ResourceSeoRecord(**doc)

    def suggest_resource_seo(self, resource_id: str) -> ResourceSeoRecord:
        res = catalogue_service.get_resource(resource_id, public_only=False)
        cfg = self.get_settings()
        return self._default_seo_for_resource(res.model_dump(mode="json"), cfg.production_base_url)

    def reset_resource_seo(self, resource_id: str, actor_uid: str) -> ResourceSeoRecord:
        firebase_service.delete_document(SEO_COL, resource_id)
        self._audit_seo(actor_uid, resource_id, "resource_seo_reset", None, None)
        return self.get_resource_seo(resource_id, public_only=False)

    # ------------------------------------------------------------------
    # Redirects
    # ------------------------------------------------------------------
    def list_redirects(self) -> List[SeoRedirectRecord]:
        items = [SeoRedirectRecord(**d) for d in firebase_service.list_documents(REDIRECTS_COL)]
        items.sort(key=lambda r: r.created_at, reverse=True)
        return items

    def create_redirect(self, payload: SeoRedirectCreate, actor_uid: str) -> SeoRedirectRecord:
        old_p = payload.old_path if payload.old_path.startswith("/") else f"/{payload.old_path}"
        new_p = payload.new_path if payload.new_path.startswith(("/", "http://", "https://")) else f"/{payload.new_path}"
        if old_p == new_p:
            raise BadRequestError("Redirect source and destination cannot be identical.")
        rid = f"redir_{uuid4().hex[:10]}"
        rec = SeoRedirectRecord(
            redirect_id=rid,
            old_path=old_p,
            new_path=new_p,
            redirect_type=301 if payload.redirect_type not in (301, 302, 307, 308) else payload.redirect_type,
            resource_id=payload.resource_id,
            created_by=actor_uid,
            created_at=_now_iso(),
            active=True,
        )
        firebase_service.set_document(REDIRECTS_COL, rid, rec.model_dump(mode="json"))
        return rec

    # ------------------------------------------------------------------
    # Public Discovery (Categories, Formats, Related, Sitemap, Search)
    # ------------------------------------------------------------------
    def _published_public_resources(self) -> List[Dict[str, Any]]:
        return [d for d in firebase_service.list_documents("resources") if self._is_public_eligible(d)]

    def public_categories(self) -> List[Dict[str, Any]]:
        pubs = self._published_public_resources()
        counts = Counter(str(r.get("category") or "other") for r in pubs)
        return [
            {
                "slug": cat,
                "name": cat.replace("_", " ").title(),
                "resource_count": cnt,
            }
            for cat, cnt in sorted(counts.items())
            if cnt > 0
        ]

    def public_category_detail(self, slug: str) -> Dict[str, Any]:
        pubs = [r for r in self._published_public_resources() if str(r.get("category", "")).lower() == slug.lower()]
        if not pubs:
            raise NotFoundError("Category", slug)
        formats = sorted({str(r.get("file_format", "")) for r in pubs if r.get("file_format")})
        return {
            "slug": slug,
            "name": slug.replace("_", " ").title(),
            "resource_count": len(pubs),
            "formats": formats,
            "resources": pubs,
        }

    def public_formats(self) -> List[Dict[str, Any]]:
        pubs = self._published_public_resources()
        counts = Counter(str(r.get("file_format") or "OTHER").upper() for r in pubs)
        return [
            {"slug": fmt.lower(), "name": fmt, "resource_count": cnt}
            for fmt, cnt in sorted(counts.items())
            if cnt > 0
        ]

    def public_format_detail(self, slug: str) -> Dict[str, Any]:
        pubs = [r for r in self._published_public_resources() if str(r.get("file_format", "")).lower() == slug.lower()]
        if not pubs:
            raise NotFoundError("Format", slug)
        return {
            "slug": slug.lower(),
            "name": slug.upper(),
            "resource_count": len(pubs),
            "resources": pubs,
        }

    def public_related_resources(self, resource_id: str, limit: int = 6) -> List[Dict[str, Any]]:
        target = catalogue_service.get_resource(resource_id, public_only=True).model_dump(mode="json")
        pubs = [r for r in self._published_public_resources() if r.get("id") != resource_id]
        scored: List[tuple[int, Dict[str, Any]]] = []
        t_tags = {str(t).lower() for t in (target.get("tags") or [])}
        for r in pubs:
            reasons: List[str] = []
            score = 0
            if r.get("category") == target.get("category"):
                score += 3
                reasons.append(f"Same category ({r.get('category')})")
            if r.get("file_format") == target.get("file_format"):
                score += 2
                reasons.append(f"Same format ({r.get('file_format')})")
            if target.get("state") and r.get("state") == target.get("state"):
                score += 2
                reasons.append(f"Same geographic area ({r.get('state')})")
            r_tags = {str(t).lower() for t in (r.get("tags") or [])}
            overlap = t_tags.intersection(r_tags)
            if overlap:
                score += len(overlap)
                reasons.append("Matching tags")
            if score > 0:
                scored.append((score, {**r, "relation_reasons": reasons}))
        scored.sort(key=lambda x: x[0], reverse=True)
        return [item for _, item in scored[:limit]]

    def public_sitemap_entries(self) -> Dict[str, Any]:
        cfg = self.get_settings()
        if not cfg.sitemap_enabled:
            return {"base_url": cfg.production_base_url, "resources": [], "categories": [], "formats": []}
        pubs = self._published_public_resources()
        eligible_resources = []
        for r in pubs:
            rid = r["id"]
            seo = self.get_resource_seo(rid, public_only=False)
            if not seo.indexing_enabled:
                continue
            eligible_resources.append(
                {
                    "resource_id": rid,
                    "url": seo.canonical_url or f"{cfg.production_base_url}/resource/{rid}",
                    "last_modified": r.get("updated_at") or r.get("created_at"),
                }
            )
        return {
            "base_url": cfg.production_base_url,
            "resources": eligible_resources,
            "categories": self.public_categories(),
            "formats": self.public_formats(),
        }

    # ------------------------------------------------------------------
    # Admin SEO Overview & Broken Link / Canonical Validation
    # ------------------------------------------------------------------
    def get_overview(self) -> Dict[str, Any]:
        pubs = self._published_public_resources()
        seo_rows = [self.get_resource_seo(r["id"], public_only=False) for r in pubs]
        title_counts = Counter(s.seo_title for s in seo_rows if s.seo_title)
        desc_counts = Counter(s.meta_description for s in seo_rows if s.meta_description)
        latest_val = self.get_latest_validation()

        return {
            "total_published_public_resources": len(pubs),
            "resources_with_seo_titles": sum(1 for s in seo_rows if bool(s.seo_title)),
            "resources_with_descriptions": sum(1 for s in seo_rows if bool(s.meta_description)),
            "resources_missing_descriptions": sum(1 for s in seo_rows if not s.meta_description),
            "duplicate_titles": sum(1 for c in title_counts.values() if c > 1),
            "duplicate_descriptions": sum(1 for c in desc_counts.values() if c > 1),
            "missing_canonical_urls": sum(1 for s in seo_rows if not s.canonical_url),
            "excluded_from_indexing": sum(1 for s in seo_rows if not s.indexing_enabled),
            "included_in_sitemap": sum(1 for s in seo_rows if s.indexing_enabled),
            "broken_internal_links": latest_val.issues_count if latest_val else 0,
            "search_console_status": "not_connected",
            "bing_webmaster_status": "not_connected",
        }

    def list_admin_resource_seo(self) -> List[Dict[str, Any]]:
        all_res = firebase_service.list_documents("resources")
        rows = []
        for r in all_res:
            rid = r.get("id", "")
            if not rid:
                continue
            seo = self.get_resource_seo(rid, public_only=False)
            rows.append(
                {
                    "resource_id": rid,
                    "title": r.get("title", ""),
                    "resource_status": r.get("resource_status", "draft"),
                    "seo": seo.model_dump(mode="json"),
                }
            )
        return rows

    def run_validation(self, actor_uid: str) -> SeoValidationReport:
        pubs = self._published_public_resources()
        issues: List[Dict[str, Any]] = []
        seen_urls: Dict[str, str] = {}

        for r in pubs:
            rid = r["id"]
            seo = self.get_resource_seo(rid, public_only=False)
            if not seo.seo_title:
                issues.append({"resource_id": rid, "type": "missing_seo_title", "detail": "SEO title is empty."})
            if not seo.meta_description:
                issues.append({"resource_id": rid, "type": "missing_meta_description", "detail": "Meta description is empty."})
            if not seo.canonical_url:
                issues.append({"resource_id": rid, "type": "missing_canonical_url", "detail": "Canonical URL is missing."})
            elif seo.canonical_url in seen_urls:
                issues.append(
                    {
                        "resource_id": rid,
                        "type": "duplicate_canonical_url",
                        "detail": f"Canonical URL '{seo.canonical_url}' duplicates {seen_urls[seo.canonical_url]}.",
                    }
                )
            else:
                seen_urls[seo.canonical_url] = rid

        for redir in self.list_redirects():
            if redir.resource_id and not firebase_service.get_document("resources", redir.resource_id):
                issues.append(
                    {
                        "resource_id": redir.resource_id,
                        "type": "broken_redirect_target",
                        "detail": f"Redirect {redir.old_path} -> {redir.new_path} points to missing resource.",
                    }
                )

        rep = SeoValidationReport(
            report_id=f"sval_{uuid4().hex[:10]}",
            checked_at=_now_iso(),
            checked_by=actor_uid,
            total_checked=len(pubs),
            issues_count=len(issues),
            issues=issues,
        )
        firebase_service.set_document(VALIDATION_COL, rep.report_id, rep.model_dump(mode="json"))
        return rep

    def get_latest_validation(self) -> Optional[SeoValidationReport]:
        docs = [SeoValidationReport(**d) for d in firebase_service.list_documents(VALIDATION_COL)]
        if not docs:
            return None
        docs.sort(key=lambda r: r.checked_at, reverse=True)
        return docs[0]


seo_service = SeoService()
