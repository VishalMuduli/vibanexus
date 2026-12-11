from typing import Any, Dict, List
from fastapi import APIRouter, Depends, status
from app.core.security import get_current_user
from app.models.user import DownloadRecord, DownloadRecordCreate
from app.services.download_service import download_service

router = APIRouter(prefix="/downloads", tags=["Downloads"])


@router.post("/record", response_model=DownloadRecord, status_code=status.HTTP_201_CREATED)
async def record_download(
    payload: DownloadRecordCreate,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """Record a genuine download event for the authenticated user."""
    return download_service.record_download(payload=payload, uid=user["uid"])


@router.get("/history", response_model=List[DownloadRecord])
async def get_download_history(user: Dict[str, Any] = Depends(get_current_user)):
    """Retrieve download history owned by the authenticated user."""
    return download_service.list_user_history(uid=user["uid"])
