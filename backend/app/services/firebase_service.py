import base64
import json
import os
from datetime import datetime
from pathlib import Path
import tempfile
import threading
from typing import Any, Dict, List, Optional
from app.core.config import get_settings
from app.core.exceptions import AppException
from app.core.logging import logger

try:
    import firebase_admin
    from firebase_admin import auth as fb_auth
    from firebase_admin import credentials, firestore, storage
except ImportError:  # pragma: no cover
    firebase_admin = None
    fb_auth = None
    credentials = None
    firestore = None
    storage = None


class InMemoryCollection:
    """Lightweight Firestore-compatible collection store for local/test runs without emulator."""

    def __init__(self) -> None:
        self._docs: Dict[str, Dict[str, Any]] = {}

    def get(self, doc_id: str) -> Optional[Dict[str, Any]]:
        doc = self._docs.get(doc_id)
        return dict(doc) if doc is not None else None

    def set(self, doc_id: str, data: Dict[str, Any]) -> None:
        self._docs[doc_id] = dict(data)

    def delete(self, doc_id: str) -> bool:
        return self._docs.pop(doc_id, None) is not None

    def list_all(self) -> List[Dict[str, Any]]:
        return [dict(v) for v in self._docs.values()]


_LOCAL_DB_LOCK = threading.Lock()
_LOCAL_DB_PATH = Path(__file__).resolve().parents[2] / "storage_vault" / "local_db.json"
_LOCAL_TMP_DB_PATH = Path(tempfile.gettempdir()) / "viba_local_db.json"


class FirebaseService:
    def __init__(self) -> None:
        self._initialized = False
        self._auth_initialized = False
        self._init_error: Optional[str] = None
        self._db: Any = None
        self._bucket: Any = None
        self._memory_collections: Dict[str, InMemoryCollection] = {}
        self._local_loaded = False

    def _load_local_db(self) -> None:
        if self._local_loaded:
            return
        self._local_loaded = True
        for path in (_LOCAL_DB_PATH, _LOCAL_TMP_DB_PATH):
            if path.exists():
                try:
                    raw = json.loads(path.read_text(encoding="utf-8"))
                    if isinstance(raw, dict):
                        for col_name, docs in raw.items():
                            if isinstance(docs, dict):
                                col = InMemoryCollection()
                                col._docs = {str(k): dict(v) for k, v in docs.items() if isinstance(v, dict)}
                                self._memory_collections[str(col_name)] = col
                    return
                except Exception:
                    continue

    def _save_local_db(self) -> None:
        payload = {name: col._docs for name, col in self._memory_collections.items()}
        with _LOCAL_DB_LOCK:
            for path in (_LOCAL_DB_PATH, _LOCAL_TMP_DB_PATH):
                try:
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_text(json.dumps(payload, default=str), encoding="utf-8")
                    return
                except OSError:
                    continue

    @property
    def is_initialized(self) -> bool:
        return self._initialized

    @property
    def is_auth_initialized(self) -> bool:
        return self.is_initialized or self._auth_initialized

    def _resolve_cred_path(self, raw_path: str) -> Optional[Path]:
        candidates = [raw_path] if raw_path else []
        candidates.extend(["serviceAccountKey.json", "firebase-adminsdk.json"])
        backend_dir = Path(__file__).resolve().parents[2]
        for cand in candidates:
            p = Path(cand)
            if p.exists():
                return p
            backend_rel = backend_dir / cand
            if backend_rel.exists():
                return backend_rel
        return None

    def _parse_cred_json(self, raw_json: str) -> Dict[str, Any]:
        text = raw_json.strip()
        if not text.startswith("{"):
            text = base64.b64decode(text).decode("utf-8")
        info = json.loads(text)
        if isinstance(info.get("private_key"), str):
            info["private_key"] = info["private_key"].replace("\\n", "\n")
        return info

    def initialize(self) -> None:
        if self._initialized or firebase_admin is None:
            return

        settings = get_settings()
        cred_path = self._resolve_cred_path(settings.credentials_path)
        cred_json = (settings.FIREBASE_CREDENTIALS_JSON or "").strip()
        bucket_name = settings.storage_bucket
        has_emulator = bool(settings.FIRESTORE_EMULATOR_HOST or os.getenv("FIRESTORE_EMULATOR_HOST"))
        app_options: Dict[str, Any] = {"projectId": settings.FIREBASE_PROJECT_ID}
        if bucket_name:
            app_options["storageBucket"] = bucket_name

        try:
            if not firebase_admin._apps:
                if cred_json:
                    cred = credentials.Certificate(self._parse_cred_json(cred_json))
                    firebase_admin.initialize_app(cred, app_options)
                elif cred_path is not None:
                    cred = credentials.Certificate(str(cred_path))
                    firebase_admin.initialize_app(cred, app_options)
                elif has_emulator:
                    firebase_admin.initialize_app(options=app_options)
                else:
                    adc_candidates = [
                        Path.home() / ".config" / "gcloud" / "application_default_credentials.json",
                        Path(os.getenv("APPDATA", "")) / "gcloud" / "application_default_credentials.json",
                    ]
                    if any(p.exists() for p in adc_candidates):
                        cred = credentials.ApplicationDefault()
                        firebase_admin.initialize_app(cred, app_options)
                        used_adc_fallback = True
                    else:
                        if settings.FIREBASE_PROJECT_ID:
                            self._auth_initialized = True
                        self._init_error = "No Firebase service-account credentials or ADC configured."
                        logger.warning("Firebase Admin SDK not initialized: %s", self._init_error)
                        return

            db_id = (settings.FIRESTORE_DATABASE_ID or "(default)").strip()
            try:
                self._db = firestore.client(database_id=db_id) if db_id and db_id != "(default)" else firestore.client()
            except TypeError:
                self._db = firestore.client()
            if locals().get("used_adc_fallback"):
                # Verify ADC actually has permission on this Firebase project before enabling Firestore mode
                next(self._db.collection("resource_categories").limit(1).stream(), None)
            if bucket_name:
                self._bucket = storage.bucket(bucket_name)
            self._initialized = True
            self._init_error = None
            logger.info(
                "Firebase Admin SDK initialized for project=%s db=%s bucket=%s",
                settings.FIREBASE_PROJECT_ID,
                db_id,
                bucket_name,
            )
        except Exception as exc:
            self._initialized = False
            self._db = None
            self._bucket = None
            self._init_error = str(exc)
            if settings.FIREBASE_PROJECT_ID:
                self._auth_initialized = True
            logger.exception("Firebase Admin SDK initialization failed: %s", exc)

    def _mem(self, collection_name: str) -> InMemoryCollection:
        self._load_local_db()
        if collection_name not in self._memory_collections:
            self._memory_collections[collection_name] = InMemoryCollection()
        return self._memory_collections[collection_name]

    def _normalize_value(self, value: Any) -> Any:
        if isinstance(value, datetime):
            return value.isoformat()
        if isinstance(value, dict):
            return {k: self._normalize_value(v) for k, v in value.items()}
        if isinstance(value, list):
            return [self._normalize_value(v) for v in value]
        return value

    def get_document(self, collection: str, doc_id: str) -> Optional[Dict[str, Any]]:
        if self._db is not None:
            try:
                snap = self._db.collection(collection).document(doc_id).get()
                if not snap.exists:
                    return None
                raw = snap.to_dict()
                return self._normalize_value(raw) if raw is not None else None
            except Exception as exc:
                logger.exception("Firestore get_document failed for %s/%s: %s", collection, doc_id, exc)
                raise AppException(
                    code="DATABASE_UNAVAILABLE",
                    message="Unable to read from the database right now. Please try again.",
                    status_code=503,
                )
        return self._mem(collection).get(doc_id)

    def set_document(self, collection: str, doc_id: str, data: Dict[str, Any]) -> None:
        if self._db is not None:
            try:
                self._db.collection(collection).document(doc_id).set(data)
            except Exception as exc:
                logger.exception("Firestore set_document failed for %s/%s: %s", collection, doc_id, exc)
                raise AppException(
                    code="DATABASE_UNAVAILABLE",
                    message="Unable to save to the database right now. Please try again.",
                    status_code=503,
                )
        else:
            self._mem(collection).set(doc_id, data)
            self._save_local_db()

    def update_document(self, collection: str, doc_id: str, updates: Dict[str, Any]) -> None:
        """Partial merge update so unrelated fields in Firestore are never overwritten."""
        if not updates:
            return
        if self._db is not None:
            try:
                self._db.collection(collection).document(doc_id).set(updates, merge=True)
            except Exception as exc:
                logger.exception("Firestore update_document failed for %s/%s: %s", collection, doc_id, exc)
                raise AppException(
                    code="DATABASE_UNAVAILABLE",
                    message="Unable to update the database right now. Please try again.",
                    status_code=503,
                )
        else:
            existing = self._mem(collection).get(doc_id) or {}
            existing.update(updates)
            self._mem(collection).set(doc_id, existing)
            self._save_local_db()

    def delete_document(self, collection: str, doc_id: str) -> bool:
        if self._db is not None:
            try:
                ref = self._db.collection(collection).document(doc_id)
                if not ref.get().exists:
                    return False
                ref.delete()
                return True
            except Exception as exc:
                logger.exception("Firestore delete_document failed for %s/%s: %s", collection, doc_id, exc)
                raise AppException(
                    code="DATABASE_UNAVAILABLE",
                    message="Unable to delete from the database right now. Please try again.",
                    status_code=503,
                )
        deleted = self._mem(collection).delete(doc_id)
        if deleted:
            self._save_local_db()
        return deleted

    def list_documents(self, collection: str) -> List[Dict[str, Any]]:
        if self._db is not None:
            try:
                docs: List[Dict[str, Any]] = []
                for doc in self._db.collection(collection).stream():
                    if not doc.exists:
                        continue
                    data = self._normalize_value(doc.to_dict()) or {}
                    if isinstance(data, dict):
                        if collection in ("user_kyc_profiles", "kyc_profiles") and not data.get("user_id"):
                            data["user_id"] = doc.id
                        elif collection == "users" and not data.get("uid"):
                            data["uid"] = doc.id
                        elif collection == "kyc_documents":
                            data.setdefault("doc_key", doc.id)
                            if not data.get("user_id") and ":" in doc.id:
                                data["user_id"] = doc.id.split(":", 1)[0]
                        elif collection == "kyc_document_versions":
                            data.setdefault("version_id", doc.id)
                    docs.append(data)
                return docs
            except Exception as exc:
                logger.exception("Firestore list_documents failed for %s: %s", collection, exc)
                raise AppException(
                    code="DATABASE_UNAVAILABLE",
                    message="Unable to query the database right now. Please try again.",
                    status_code=503,
                )
        return self._mem(collection).list_all()

    def run_transaction_updates(self, operations: List[tuple]) -> None:
        """Execute multiple (collection, doc_id, data) writes atomically when Firestore is active."""
        if self._db is not None and firestore is not None:
            try:
                @firestore.transactional
                def _apply(transaction: Any) -> None:
                    for col, doc_id, data in operations:
                        ref = self._db.collection(col).document(doc_id)
                        transaction.set(ref, data)

                _apply(self._db.transaction())
                return
            except Exception as exc:
                logger.exception("Firestore transaction failed: %s", exc)
                raise AppException(
                    code="DATABASE_UNAVAILABLE",
                    message="Unable to complete database transaction right now. Please try again.",
                    status_code=503,
                )
        for col, doc_id, data in operations:
            self._mem(col).set(doc_id, data)
        self._save_local_db()

    def verify_id_token(self, token: str) -> Dict[str, Any]:
        if self._initialized and fb_auth is not None:
            return fb_auth.verify_id_token(token, check_revoked=False)
        if self._auth_initialized:
            from google.auth.transport import requests as google_requests
            from google.oauth2 import id_token as google_id_token

            project_id = get_settings().FIREBASE_PROJECT_ID
            decoded = google_id_token.verify_firebase_token(
                token,
                google_requests.Request(),
                audience=project_id,
            )
            if not decoded:
                raise ValueError("Invalid Firebase ID token.")
            decoded.setdefault("uid", decoded.get("user_id") or decoded.get("sub"))
            return decoded
        raise RuntimeError("Firebase Auth is not initialized.")

    def set_custom_user_claims(self, uid: str, claims: Dict[str, Any]) -> None:
        if fb_auth is not None and self._initialized:
            fb_auth.set_custom_user_claims(uid, claims)

    def revoke_refresh_tokens(self, uid: str) -> None:
        if fb_auth is not None and self._initialized:
            fb_auth.revoke_refresh_tokens(uid)

    @staticmethod
    def _blob_doc_id(storage_path: str) -> str:
        import hashlib
        return hashlib.sha256(storage_path.encode("utf-8")).hexdigest()

    def upload_bytes(self, destination_path: str, data: bytes, content_type: str) -> Optional[str]:
        if self._bucket is not None:
            try:
                blob = self._bucket.blob(destination_path)
                blob.upload_from_string(data, content_type=content_type)
                return f"gs://{self._bucket.name}/{destination_path}"
            except Exception as exc:
                logger.warning("Firebase Storage upload failed for %s (%s); attempting Firestore blob fallback.", destination_path, exc)
        if self._db is not None and len(data) <= 700 * 1024:
            try:
                doc_id = self._blob_doc_id(destination_path)
                self.set_document(
                    "_storage_blobs",
                    doc_id,
                    {
                        "storage_path": destination_path,
                        "content_type": content_type,
                        "size_bytes": len(data),
                        "data_b64": base64.b64encode(data).decode("ascii"),
                    },
                )
                return f"firestore://_storage_blobs/{doc_id}"
            except Exception as exc:
                logger.warning("Firestore blob fallback failed for %s: %s", destination_path, exc)
        return None

    def storage_object_info(self, storage_path: str) -> Optional[Dict[str, Any]]:
        """Check whether an object genuinely exists in Firebase Storage or Firestore blob store."""
        if self._bucket is not None:
            try:
                blob = self._bucket.blob(storage_path)
                if blob.exists():
                    blob.reload()
                    return {
                        "exists": True,
                        "size": blob.size,
                        "content_type": blob.content_type,
                        "md5_hash": blob.md5_hash,
                        "updated": blob.updated.isoformat() if blob.updated else None,
                    }
            except Exception:
                pass
        if self._db is not None:
            try:
                doc = self.get_document("_storage_blobs", self._blob_doc_id(storage_path))
                if doc and doc.get("data_b64"):
                    return {
                        "exists": True,
                        "size": int(doc.get("size_bytes") or 0),
                        "content_type": doc.get("content_type"),
                    }
            except Exception:
                pass
        if self._bucket is None and self._db is None:
            return None
        return {"exists": False}

    def download_storage_bytes(self, storage_path: str) -> Optional[bytes]:
        """Download raw bytes from Firebase Storage or Firestore blob fallback."""
        if self._bucket is not None:
            try:
                blob = self._bucket.blob(storage_path)
                if blob.exists():
                    return blob.download_as_bytes()
            except Exception:
                pass
        if self._db is not None:
            try:
                doc = self.get_document("_storage_blobs", self._blob_doc_id(storage_path))
                if doc and doc.get("data_b64"):
                    return base64.b64decode(doc["data_b64"])
            except Exception:
                pass
        return None

    def generate_signed_download_url(
        self,
        storage_path: str,
        expiration_seconds: int,
        download_filename: Optional[str] = None,
    ) -> Optional[str]:
        """Generate a temporary V4 signed URL via Firebase Storage when signing credentials are available."""
        if self._bucket is None:
            return None
        try:
            from datetime import timedelta

            blob = self._bucket.blob(storage_path)
            if not blob.exists():
                return None
            kwargs: Dict[str, Any] = {
                "version": "v4",
                "expiration": timedelta(seconds=expiration_seconds),
                "method": "GET",
            }
            if download_filename:
                kwargs["response_disposition"] = f'attachment; filename="{download_filename}"'
            return blob.generate_signed_url(**kwargs)
        except Exception:
            return None


firebase_service = FirebaseService()
