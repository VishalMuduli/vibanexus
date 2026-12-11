from datetime import datetime, timezone
from typing import List, Optional
from uuid import uuid4
from app.models.user import DownloadRecord, DownloadRecordCreate
from app.services.catalogue_service import catalogue_service
from app.services.firebase_service import firebase_service

COLLECTION = "resource_downloads"


class DownloadService:
    def record_download(
        self, payload: DownloadRecordCreate, uid: Optional[str] = None
    ) -> DownloadRecord:
        # Validate that the referenced resource exists in the catalogue
        catalogue_service.get_resource(payload.resource_id)

        now = datetime.now(timezone.utc).isoformat()
        download_id = f"dl-{uuid4().hex[:12]}"
        record = DownloadRecord(
            download_id=download_id,
            user_id=uid,
            resource_id=payload.resource_id,
            file_format=payload.file_format,
            download_source=payload.download_source,
            download_status=payload.download_status,
            timestamp=now,
        )
        firebase_service.set_document(COLLECTION, download_id, record.model_dump(mode="json"))
        return record

    def list_user_history(self, uid: str) -> List[DownloadRecord]:
        docs = firebase_service.list_documents(COLLECTION)
        items = [DownloadRecord(**d) for d in docs if d.get("user_id") == uid]
        return sorted(items, key=lambda d: d.timestamp, reverse=True)


download_service = DownloadService()
