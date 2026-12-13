import base64
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status

from app.core.security import get_optional_current_user, is_admin_user, require_admin
from app.models.popup_upload import (
    PopupCreateRequest,
    PopupRecord,
    PopupUpdateRequest,
    UploadSettingsConfig,
)
from app.services.popup_service import popup_service
from app.services.subscription_service import subscription_service
from app.services.upload_config_service import upload_config_service

public_router = APIRouter(tags=["Popups & Upload Config"])
admin_router = APIRouter(
    prefix="/admin",
    tags=["Admin Popups & Upload Config"],
    dependencies=[Depends(require_admin)],
)


@public_router.get("/upload-config", response_model=UploadSettingsConfig)
def get_public_upload_config() -> UploadSettingsConfig:
    return upload_config_service.get_settings()


@public_router.get("/popups/active", response_model=List[PopupRecord])
def get_active_customer_popups(
    user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
) -> List[PopupRecord]:
    if is_admin_user(user):
        return []
    kyc_status: Optional[str] = None
    has_paid = False
    if user and user.get("uid"):
        try:
            kyc = subscription_service.get_kyc(user["uid"])
            kyc_status = kyc.status.value if kyc else "not_submitted"
            sub = subscription_service.get_active_subscription(user["uid"])
            has_paid = bool(sub and sub.plan_code.value != "free_trial")
        except Exception:
            pass
    return popup_service.list_active_for_customer(
        is_authenticated=bool(user and user.get("uid")),
        kyc_status=kyc_status,
        has_paid_subscription=has_paid,
    )


@admin_router.get("/upload-config", response_model=UploadSettingsConfig)
def admin_get_upload_config() -> UploadSettingsConfig:
    return upload_config_service.get_settings()


@admin_router.put("/upload-config", response_model=UploadSettingsConfig)
def admin_update_upload_config(
    payload: UploadSettingsConfig,
    actor: Dict[str, Any] = Depends(require_admin),
) -> UploadSettingsConfig:
    return upload_config_service.update_settings(payload, actor["uid"])


@admin_router.get("/popups", response_model=List[PopupRecord])
def admin_list_popups() -> List[PopupRecord]:
    return popup_service.list_all_admin()


@admin_router.post("/popups", response_model=PopupRecord, status_code=status.HTTP_201_CREATED)
def admin_create_popup(
    payload: PopupCreateRequest,
    actor: Dict[str, Any] = Depends(require_admin),
) -> PopupRecord:
    return popup_service.create_popup(payload, actor["uid"])


@admin_router.patch("/popups/{popup_id}", response_model=PopupRecord)
def admin_update_popup(
    popup_id: str,
    payload: PopupUpdateRequest,
    actor: Dict[str, Any] = Depends(require_admin),
) -> PopupRecord:
    return popup_service.update_popup(popup_id, payload, actor["uid"])


@admin_router.post("/popups/{popup_id}/publish", response_model=PopupRecord)
def admin_publish_popup(
    popup_id: str,
    actor: Dict[str, Any] = Depends(require_admin),
) -> PopupRecord:
    return popup_service.set_publish_state(popup_id, True, actor["uid"])


@admin_router.post("/popups/{popup_id}/unpublish", response_model=PopupRecord)
def admin_unpublish_popup(
    popup_id: str,
    actor: Dict[str, Any] = Depends(require_admin),
) -> PopupRecord:
    return popup_service.set_publish_state(popup_id, False, actor["uid"])


@admin_router.delete("/popups/{popup_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_popup(
    popup_id: str,
    actor: Dict[str, Any] = Depends(require_admin),
) -> None:
    popup_service.delete_popup(popup_id, actor["uid"])


@admin_router.post("/popups/upload-banner")
async def admin_upload_popup_banner(
    file: UploadFile = File(...),
) -> Dict[str, str]:
    filename = (file.filename or "banner.png").lower()
    if not any(filename.endswith(ext) for ext in (".png", ".jpg", ".jpeg", ".webp")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PNG, JPG, JPEG, and WEBP banner images are supported.",
        )
    content = await file.read()
    if not content or len(content) > 2 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Banner image must be between 1 byte and 2 MB.",
        )
    ct = file.content_type or "image/png"
    b64 = base64.b64encode(content).decode("ascii")
    return {"banner_url": f"data:{ct};base64,{b64}"}
