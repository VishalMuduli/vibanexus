import json
import os
from typing import Any, Dict, List, Optional
from app.core.config import get_settings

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


class FirebaseService:
    def __init__(self) -> None:
        self._initialized = False
        self._db = None
        self._bucket = None
        self._memory_collections: Dict[str, InMemoryCollection] = {}

    @property
    def is_initialized(self) -> bool:
        return self._initialized

    def initialize(self) -> None:
        if self._initialized or firebase_admin is None:
            return

        settings = get_settings()
        cred_path = settings.credentials_path
        cred_json = settings.FIREBASE_CREDENTIALS_JSON
        bucket_name = settings.storage_bucket
        has_emulator = bool(settings.FIRESTORE_EMULATOR_HOST or os.getenv("FIRESTORE_EMULATOR_HOST"))

        try:
            if not firebase_admin._apps:
                if cred_json:
                    cred = credentials.Certificate(json.loads(cred_json))
                    firebase_admin.initialize_app(
                        cred,
                        {
                            "projectId": settings.FIREBASE_PROJECT_ID,
                            "storageBucket": bucket_name,
                        },
                    )
                elif cred_path and os.path.exists(cred_path):
                    cred = credentials.Certificate(cred_path)
                    firebase_admin.initialize_app(
                        cred,
                        {
                            "projectId": settings.FIREBASE_PROJECT_ID,
                            "storageBucket": bucket_name,
                        },
                    )
                elif has_emulator:
                    firebase_admin.initialize_app(
                        options={
                            "projectId": settings.FIREBASE_PROJECT_ID,
                            "storageBucket": bucket_name,
                        }
                    )
                else:
                    # No credentials or emulator configured; stay in clean in-memory mode.
                    return

            self._db = firestore.client()
            if bucket_name:
                self._bucket = storage.bucket()
            self._initialized = True
        except Exception:
            # Fail safe to in-memory mode if environment lacks GCP metadata/credentials.
            self._initialized = False
            self._db = None
            self._bucket = None

    def _mem(self, collection_name: str) -> InMemoryCollection:
        if collection_name not in self._memory_collections:
            self._memory_collections[collection_name] = InMemoryCollection()
        return self._memory_collections[collection_name]

    def get_document(self, collection: str, doc_id: str) -> Optional[Dict[str, Any]]:
        if self._db is not None:
            snap = self._db.collection(collection).document(doc_id).get()
            return snap.to_dict() if snap.exists else None
        return self._mem(collection).get(doc_id)

    def set_document(self, collection: str, doc_id: str, data: Dict[str, Any]) -> None:
        if self._db is not None:
            self._db.collection(collection).document(doc_id).set(data)
        else:
            self._mem(collection).set(doc_id, data)

    def delete_document(self, collection: str, doc_id: str) -> bool:
        if self._db is not None:
            ref = self._db.collection(collection).document(doc_id)
            if not ref.get().exists:
                return False
            ref.delete()
            return True
        return self._mem(collection).delete(doc_id)

    def list_documents(self, collection: str) -> List[Dict[str, Any]]:
        if self._db is not None:
            return [doc.to_dict() for doc in self._db.collection(collection).stream() if doc.exists]
        return self._mem(collection).list_all()

    def verify_id_token(self, token: str) -> Dict[str, Any]:
        if fb_auth is None or not self._initialized:
            raise RuntimeError("Firebase Auth is not initialized.")
        return fb_auth.verify_id_token(token, check_revoked=True)

    def set_custom_user_claims(self, uid: str, claims: Dict[str, Any]) -> None:
        if fb_auth is not None and self._initialized:
            fb_auth.set_custom_user_claims(uid, claims)

    def revoke_refresh_tokens(self, uid: str) -> None:
        if fb_auth is not None and self._initialized:
            fb_auth.revoke_refresh_tokens(uid)

    def upload_bytes(self, destination_path: str, data: bytes, content_type: str) -> Optional[str]:
        if self._bucket is None:
            return None
        blob = self._bucket.blob(destination_path)
        blob.upload_from_string(data, content_type=content_type)
        return blob.public_url


firebase_service = FirebaseService()
