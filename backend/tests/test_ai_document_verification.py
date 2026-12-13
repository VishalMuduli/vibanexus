import io
import os
import sys
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

os.environ.setdefault("API_ENVIRONMENT", "development")

from app.main import app  # noqa: E402
from app.models.subscription import KycReviewRequest, KycSubmissionRequest, PlanCode  # noqa: E402
from app.services.document_verification_engine import (  # noqa: E402
    compute_name_similarity,
    document_verification_engine,
    validate_pan_structure,
    verify_verhoeff,
)
from app.services.subscription_service import subscription_service  # noqa: E402

client = TestClient(app)
USER_HEADERS = {"Authorization": "Bearer dev-token"}
ADMIN_HEADERS = {"Authorization": "Bearer dev-admin-token"}


def _make_minimal_pdf(text: str, producer: str = "UIDAI e-Aadhaar Generator") -> bytes:
    """Create a valid single-page PDF containing the given text and /Producer metadata."""
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    lines = escaped.split("\n")
    tj_ops = " ".join(f"({ln}) Tj T*" for ln in lines)
    stream = f"BT /F1 12 Tf 50 750 Td 16 TL {tj_ops} ET".encode("latin-1", errors="ignore")

    objs = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
        f"4 0 obj << /Length {len(stream)} >> stream\n".encode("ascii") + stream + b"\nendstream endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
        f"6 0 obj << /Producer ({producer}) >> endobj\n".encode("latin-1"),
    ]
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = []
    for obj in objs:
        offsets.append(out.tell())
        out.write(obj)
    xref_pos = out.tell()
    out.write(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets:
        out.write(f"{off:010d} 00000 n \n".encode("ascii"))
    out.write(
        f"trailer << /Size {len(objs) + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )
    return out.getvalue()


def _make_jpeg_bytes(width: int = 800, height: int = 500, software: str = "") -> bytes:
    img = Image.new("RGB", (width, height), color=(240, 244, 248))
    draw = ImageDraw.Draw(img)
    for x in range(20, width - 20, 40):
        draw.rectangle([x, 40, x + 20, height - 40], outline=(30, 60, 120), width=2)
    draw.text((40, 80), "GOVERNMENT OF INDIA", fill=(10, 20, 40))
    exif = img.getexif()
    if software:
        exif[0x0131] = software  # Software tag
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=92, exif=exif)
    return buf.getvalue()


def test_verhoeff_and_pan_and_name_matching():
    # Valid 12-digit Verhoeff number: 23412341234 -> compute check digit or known valid
    # 999999990019 is a known Verhoeff-valid 12-digit test sequence; 111122223333 is invalid
    assert verify_verhoeff("111122223333") is False
    assert verify_verhoeff("012345678901") is False  # starts with 0

    pan_ok = validate_pan_structure("ABCDE1234F")
    assert pan_ok["valid_format"] is True
    assert pan_ok["is_individual"] is False  # 4th char is D
    pan_ind = validate_pan_structure("ABCPD1234F")
    assert pan_ind["is_individual"] is True

    lvl_exact, sim_exact, _ = compute_name_similarity("Vijay Kumar Sharma", "VIJAY KUMAR SHARMA")
    assert lvl_exact == "exact" and sim_exact == 1.0

    lvl_init, _, _ = compute_name_similarity("V K Sharma", "Vijay Kumar Sharma")
    assert lvl_init == "partial_or_initial_match"

    lvl_order, sim_order, _ = compute_name_similarity("Sharma Vijay Kumar", "Vijay Kumar Sharma")
    assert lvl_order == "strong_match" and sim_order >= 0.9

    lvl_bad, _, _ = compute_name_similarity("Ramesh Patel", "Suresh Iyer")
    assert lvl_bad == "mismatch"


def test_image_forensics_detects_low_quality_and_editing_software():
    tiny_jpg = _make_jpeg_bytes(width=120, height=80)
    rep_tiny = document_verification_engine.analyze_document("aadhaar_front", "tiny.jpg", tiny_jpg)
    assert rep_tiny.quality_passed is False
    assert "low_document_quality" in rep_tiny.risk_indicators

    edited_jpg = _make_jpeg_bytes(width=800, height=500, software="Adobe Photoshop CC 2025")
    rep_edited = document_verification_engine.analyze_document("pan_card", "pan_edited.jpg", edited_jpg)
    assert rep_edited.manipulation_detected is True
    assert any("photoshop" in ind for ind in rep_edited.manipulation_indicators)


def test_pdf_classification_masked_aadhaar_and_tampering():
    eaadhaar_pdf = _make_minimal_pdf(
        "Unique Identification Authority of India\nGovernment of India\nXXXX XXXX 4321\nRohan Verma\nDOB: 15/08/1995\nMALE",
        producer="UIDAI e-Aadhaar",
    )
    rep_a = document_verification_engine.analyze_document("e_aadhaar", "eaadhaar_masked.pdf", eaadhaar_pdf)
    assert rep_a.detected_class == "aadhaar_masked_pdf"
    assert rep_a.ocr_status == "extracted"
    assert rep_a.extracted_fields.get("aadhaar_masked") == "XXXX-XXXX-4321"
    assert rep_a.extracted_fields.get("is_masked_aadhaar") is True

    epan_pdf = _make_minimal_pdf(
        "Income Tax Department\nGOVT. OF INDIA\nPermanent Account Number\nABCPD1234F\nRohan Verma\n01/01/1995",
        producer="Adobe Photoshop PDF",
    )
    rep_p = document_verification_engine.analyze_document("e_pan", "epan.pdf", epan_pdf)
    assert rep_p.detected_class == "e_pan_pdf"
    assert rep_p.manipulation_detected is True
    assert any("photoshop" in ind for ind in rep_p.manipulation_indicators)


def test_end_to_end_ai_kyc_flow_duplicate_detection_and_download_gate(monkeypatch):
    u1 = "ai_kyc_user_1"
    u2 = "ai_kyc_user_2"

    # Submit KYC with masked Aadhaar (never requires full Aadhaar)
    rec1 = subscription_service.submit_kyc(
        u1,
        KycSubmissionRequest(
            full_name="Ananya Deshmukh",
            mobile_number="9888800001",
            email="ananya1@example.com",
            aadhaar_or_vid="XXXX-XXXX-5678",
            pan_number="ABCPD5678K",
            date_of_birth="12/04/1994",
            consent_accepted=True,
        ),
    )
    assert rec1.aadhaar_masked == "XXXX-XXXX-5678"
    assert rec1.status.value == "processing"

    # Upload clean e-Aadhaar and e-PAN PDFs via HTTP endpoint as dev-user or service
    eaadhaar_pdf = _make_minimal_pdf(
        "Unique Identification Authority of India\nGovernment of India\nXXXX XXXX 5678\nAnanya Deshmukh\nDOB: 12/04/1994\nFEMALE"
    )
    epan_pdf = _make_minimal_pdf(
        "Income Tax Department\nGOVT. OF INDIA\nPermanent Account Number\nABCPD5678K\nAnanya Deshmukh\n12/04/1994",
        producer="Protean eGov e-PAN",
    )

    from fastapi import UploadFile
    import asyncio

    async def _upload_both():
        await subscription_service.upload_kyc_document(
            u1, "e_aadhaar", UploadFile(filename="eaadhaar.pdf", file=io.BytesIO(eaadhaar_pdf))
        )
        return await subscription_service.upload_kyc_document(
            u1, "e_pan", UploadFile(filename="epan.pdf", file=io.BytesIO(epan_pdf))
        )

    evaluated = asyncio.run(_upload_both())
    # Because official UIDAI/PAN APIs are not configured, engine MUST NOT auto-approve!
    assert evaluated.status.value == "manual_review_required"
    assert evaluated.cross_document_match is not None
    assert evaluated.cross_document_match.classification_consistent is True
    assert evaluated.aadhaar_official_status in ("pending", "unavailable")
    assert evaluated.pan_official_status == "unavailable"

    # Download permission must be blocked while manual_review_required
    perm_before = subscription_service.check_download_permission(u1)
    assert perm_before["download_allowed"] is False

    # Now test duplicate document detection when u2 uploads the exact same e-Aadhaar PDF
    subscription_service.submit_kyc(
        u2,
        KycSubmissionRequest(
            full_name="Different Person",
            mobile_number="9888800002",
            email="diff2@example.com",
            aadhaar_or_vid="XXXX-XXXX-9999",
            pan_number="ABCPX9999M",
            consent_accepted=True,
        ),
    )

    async def _upload_dup():
        return await subscription_service.upload_kyc_document(
            u2, "e_aadhaar", UploadFile(filename="dup_eaadhaar.pdf", file=io.BytesIO(eaadhaar_pdf))
        )

    dup_eval = asyncio.run(_upload_dup())
    assert dup_eval.duplicate_alert is True
    assert dup_eval.status.value == "rejected"

    # Admin approves u1 -> activates free trial -> download permission becomes True
    subscription_service.review_kyc(u1, KycReviewRequest(decision="approved", remarks="Verified"), "dev-admin")
    subscription_service.activate_free_trial(u1)
    perm_after = subscription_service.check_download_permission(u1)
    assert perm_after["download_allowed"] is True
    assert perm_after["daily_limit"] == 1
    assert perm_after["downloads_used_today"] == 0

    # Test auto-approval ONLY when authoritative providers verify both Aadhaar and PAN
    monkeypatch.setattr(
        document_verification_engine,
        "verify_aadhaar_authoritative",
        lambda kyc_doc, rep: ("verified", "Mocked authorized UIDAI provider OK"),
    )
    monkeypatch.setattr(
        document_verification_engine,
        "verify_pan_authoritative",
        lambda kyc_doc, rep: ("verified", "Mocked authorized PAN provider OK"),
    )
    auto_eval = subscription_service.evaluate_kyc_documents(u1, actor_uid="ai_verification_engine")
    assert auto_eval.status.value == "approved"
    assert auto_eval.risk_score < 20.0
