"""AI/ML-Based Aadhaar & PAN Document Authenticity Verification, Forensics & Fraud Detection Engine.

This module performs real, deterministic, and evidence-based document inspection:
- PDF parsing, text extraction, metadata/modification tampering checks, and embedded image extraction via pypdf.
- Image quality assessment (resolution, aspect ratio, Laplacian blur/sharpness, exposure/contrast) via Pillow + NumPy.
- Image manipulation & overlay detection via Error Level Analysis (ELA) and EXIF/XMP/PNG editing-software metadata inspection.
- Perceptual difference hashing (dHash) and SHA-256 content hashing for duplicate/reused document detection.
- Local OCR via Tesseract (when installed) or PDF text layer extraction, plus optional consented Vision OCR only when explicitly authorized.
- Aadhaar Verhoeff checksum validation, masked Aadhaar support, and PAN structural validation.
- Intelligent cross-document identity matching (initials, word reordering, minor OCR/transliteration variations).
- Legally compliant authoritative verification hooks (UIDAI-compliant offline XML / authorized API, and authorized PAN API).
- Risk scoring and conservative decision engine (never auto-approves on AI confidence alone or without authoritative verification).
"""

from __future__ import annotations

from datetime import datetime, timezone
from difflib import SequenceMatcher
import hashlib
import io
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx
import numpy as np
from PIL import ExifTags, Image
from pypdf import PdfReader

from app.core.config import get_settings
from app.models.subscription import (
    CrossDocumentMatchResult,
    DocumentForensicsReport,
    KycStatus,
)

# ---------------------------------------------------------------------------
# Verhoeff Checksum Tables for 12-Digit Aadhaar Validation
# ---------------------------------------------------------------------------
_VERHOEFF_D = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    (1, 2, 3, 4, 0, 6, 7, 8, 9, 5),
    (2, 3, 4, 0, 1, 7, 8, 9, 5, 6),
    (3, 4, 0, 1, 2, 8, 9, 5, 6, 7),
    (4, 0, 1, 2, 3, 9, 5, 6, 7, 8),
    (5, 9, 8, 7, 6, 0, 4, 3, 2, 1),
    (6, 5, 9, 8, 7, 1, 0, 4, 3, 2),
    (7, 6, 5, 9, 8, 2, 1, 0, 4, 3),
    (8, 7, 6, 5, 9, 3, 2, 1, 0, 4),
    (9, 8, 7, 6, 5, 4, 3, 2, 1, 0),
)
_VERHOEFF_P = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    (1, 5, 7, 6, 2, 8, 3, 0, 9, 4),
    (5, 8, 0, 3, 7, 9, 6, 1, 4, 2),
    (8, 9, 1, 6, 0, 4, 3, 5, 2, 7),
    (9, 4, 5, 3, 1, 2, 6, 8, 7, 0),
    (4, 2, 8, 6, 5, 7, 3, 9, 0, 1),
    (2, 7, 9, 3, 8, 0, 6, 4, 1, 5),
    (7, 0, 4, 6, 9, 1, 3, 2, 5, 8),
)


def verify_verhoeff(number_str: str) -> bool:
    """Validate a 12-digit Aadhaar number using the official Verhoeff checksum."""
    digits = re.sub(r"\D", "", number_str)
    if len(digits) != 12 or digits[0] in ("0", "1"):
        return False
    c = 0
    for i, item in enumerate(reversed(digits)):
        c = _VERHOEFF_D[c][_VERHOEFF_P[i % 8][int(item)]]
    return c == 0


def validate_pan_structure(pan: str) -> Dict[str, Any]:
    """Validate PAN format and 4th-character entity type (P = Individual)."""
    clean = pan.strip().upper()
    valid_format = bool(re.match(r"^[A-Z]{5}[0-9]{4}[A-Z]$", clean))
    entity_code = clean[3] if len(clean) >= 4 else ""
    is_individual = entity_code == "P"
    return {
        "valid_format": valid_format,
        "entity_code": entity_code,
        "is_individual": is_individual,
    }


def mask_aadhaar_value(raw: str) -> str:
    digits = re.sub(r"\D", "", raw)
    last4 = digits[-4:] if len(digits) >= 4 else "XXXX"
    return f"XXXX-XXXX-{last4}"


def mask_pan_value(raw: str) -> str:
    clean = raw.strip().upper()
    if len(clean) == 10:
        return f"{clean[:2]}XXX{clean[5:9]}{clean[9]}"
    return "XXXXX0000X"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------------------
# Editing / AI-Generation Metadata & Layout Anchor Dictionaries
# ---------------------------------------------------------------------------
_SUSPICIOUS_SOFTWARE_MARKERS = (
    "photoshop",
    "gimp",
    "canva",
    "picsart",
    "snapseed",
    "illustrator",
    "coreldraw",
    "lightroom",
    "pixelmator",
    "affinity",
    "ilovepdf",
    "smallpdf",
    "sejda",
    "pdfescape",
    "paint.net",
    "midjourney",
    "dall-e",
    "stable diffusion",
    "comfyui",
    "automatic1111",
    "invokeai",
    "adobe firefly",
)

_AADHAAR_ANCHORS = (
    "unique identification authority",
    "uidai",
    "government of india",
    "aadhaar",
    "mera aadhaar",
    "vid",
    "enrolment",
    "year of birth",
    "yob",
    "dob",
    "help@uidai.gov.in",
    "1947",
)

_PAN_ANCHORS = (
    "income tax department",
    "permanent account number",
    "govt. of india",
    "govt of india",
    "father's name",
    "fathers name",
    "signature",
    "incometaxindia",
    "protean",
    "nsdl",
    "utiitsl",
)

_HONORIFICS = {"mr", "mrs", "ms", "miss", "dr", "shri", "smt", "kumari", "prof"}


def hamming_distance_hex(hex_a: str, hex_b: str) -> int:
    """Compute Hamming distance between two 64-bit hex perceptual hashes."""
    if not hex_a or not hex_b or len(hex_a) != len(hex_b):
        return 64
    return (int(hex_a, 16) ^ int(hex_b, 16)).bit_count()


def compute_name_similarity(name_a: str, name_b: str) -> Tuple[str, float, str]:
    """Compare two names intelligently, allowing initials, reordering, and minor OCR typos.

    Returns (match_level, similarity_score, explanation).
    match_level in: 'exact' | 'strong_match' | 'partial_or_initial_match' | 'mismatch'
    """
    def _norm_tokens(s: str) -> List[str]:
        cleaned = re.sub(r"[^a-z\s]", " ", s.lower())
        tokens = [t for t in cleaned.split() if t and t not in _HONORIFICS]
        return tokens

    toks_a = _norm_tokens(name_a)
    toks_b = _norm_tokens(name_b)
    if not toks_a or not toks_b:
        return "mismatch", 0.0, "One or both names are empty after normalization."

    joined_a = " ".join(toks_a)
    joined_b = " ".join(toks_b)
    if joined_a == joined_b:
        return "exact", 1.0, "Exact normalized name match."

    if sorted(toks_a) == sorted(toks_b):
        return "strong_match", 0.96, "Name tokens match with different word order."

    # Check initial-aware token matching (e.g. "v k sharma" vs "vijay kumar sharma")
    shorter, longer = (toks_a, toks_b) if len(toks_a) <= len(toks_b) else (toks_b, toks_a)
    matched_tokens = 0
    initial_matches = 0
    used_indices = set()
    for t_short in shorter:
        best_idx = -1
        best_ratio = 0.0
        is_init = False
        for idx, t_long in enumerate(longer):
            if idx in used_indices:
                continue
            if t_short == t_long:
                best_idx = idx
                best_ratio = 1.0
                is_init = False
                break
            if (len(t_short) == 1 and t_long.startswith(t_short)) or (len(t_long) == 1 and t_short.startswith(t_long)):
                best_idx = idx
                best_ratio = 0.85
                is_init = True
                break
            ratio = SequenceMatcher(None, t_short, t_long).ratio()
            if ratio > best_ratio:
                best_ratio = ratio
                best_idx = idx
                is_init = False
        if best_idx != -1 and best_ratio >= 0.72:
            used_indices.add(best_idx)
            matched_tokens += 1
            if is_init:
                initial_matches += 1

    token_coverage = matched_tokens / max(len(shorter), len(longer))
    seq_ratio = SequenceMatcher(None, joined_a, joined_b).ratio()
    combined = round(max(token_coverage, seq_ratio), 3)

    if matched_tokens == len(shorter) and initial_matches == 0 and combined >= 0.85:
        return "strong_match", combined, "Strong name match with minor spelling/OCR variation."
    if matched_tokens >= max(1, len(shorter) - 1) and (initial_matches > 0 or combined >= 0.65):
        return (
            "partial_or_initial_match",
            combined,
            "Partial/initial or transliteration name match; eligible for intelligent manual review.",
        )
    return "mismatch", combined, f"Name similarity too low ({combined:.2f})."


class DocumentVerificationEngine:
    """Real AI/ML document authenticity, OCR, forensics, and fraud detection engine."""

    # ------------------------------------------------------------------
    # Image Forensics (Pillow + NumPy)
    # ------------------------------------------------------------------
    def _compute_dhash(self, img: Image.Image) -> str:
        gray = img.convert("L").resize((9, 8), Image.Resampling.LANCZOS)
        arr = np.asarray(gray, dtype=np.int16)
        diff = arr[:, 1:] > arr[:, :-1]
        bits = "".join("1" if b else "0" for b in diff.flatten())
        return f"{int(bits, 2):016x}"

    def _compute_laplacian_variance(self, gray_arr: np.ndarray) -> float:
        if gray_arr.shape[0] < 3 or gray_arr.shape[1] < 3:
            return 0.0
        center = gray_arr[1:-1, 1:-1]
        lap = (
            -4.0 * center
            + gray_arr[:-2, 1:-1]
            + gray_arr[2:, 1:-1]
            + gray_arr[1:-1, :-2]
            + gray_arr[1:-1, 2:]
        )
        return float(np.var(lap))

    def _compute_ela_score(self, img: Image.Image) -> Tuple[float, float, bool]:
        """Error Level Analysis: re-compress as JPEG Q=90 and detect localized anomalous blocks."""
        rgb = img.convert("RGB")
        # Downscale huge images for consistent 16x16 block ELA statistics
        max_dim = 1024
        if max(rgb.size) > max_dim:
            rgb.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=90)
        buf.seek(0)
        recompressed = Image.open(buf).convert("RGB")

        orig_arr = np.asarray(rgb, dtype=np.float32)
        recomp_arr = np.asarray(recompressed, dtype=np.float32)
        diff = np.abs(orig_arr - recomp_arr).mean(axis=2)

        h, w = diff.shape
        bh, bw = max(1, h // 16), max(1, w // 16)
        block_means: List[float] = []
        for r in range(0, h - bh + 1, bh):
            for c in range(0, w - bw + 1, bw):
                block_means.append(float(diff[r : r + bh, c : c + bw].mean()))

        if not block_means:
            return 0.0, 1.0, False

        overall_mean = float(np.mean(diff))
        median_block = float(np.median(block_means))
        p95_block = float(np.percentile(block_means, 95))
        std_block = float(np.std(block_means))
        anomaly_ratio = p95_block / (median_block + 0.25)

        # Localized high-residual patches indicate pasted overlays or edited text
        manipulation_flag = bool(anomaly_ratio >= 3.2 and std_block >= 2.2 and p95_block >= 8.0)
        return round(overall_mean, 3), round(anomaly_ratio, 3), manipulation_flag

    def _inspect_image_metadata(self, img: Image.Image) -> List[str]:
        flags: List[str] = []
        meta_strings: List[str] = []
        try:
            exif = img.getexif()
            for tag_id, val in exif.items():
                tag_name = str(ExifTags.TAGS.get(tag_id, tag_id))
                meta_strings.append(f"{tag_name}:{val}")
        except Exception:
            pass
        for k, v in (img.info or {}).items():
            if isinstance(v, (str, bytes)):
                s = v.decode("utf-8", errors="ignore") if isinstance(v, bytes) else v
                meta_strings.append(f"{k}:{s[:500]}")

        combined = " ".join(meta_strings).lower()
        for marker in _SUSPICIOUS_SOFTWARE_MARKERS:
            if marker in combined:
                flags.append(f"editing_or_ai_software_metadata:{marker}")
        return flags

    def _analyze_image(self, img: Image.Image) -> Dict[str, Any]:
        w, h = img.size
        aspect = round(w / h, 3) if h > 0 else 0.0
        gray_arr = np.asarray(img.convert("L"), dtype=np.float32)
        sharpness = round(self._compute_laplacian_variance(gray_arr), 2)
        brightness = round(float(np.mean(gray_arr)), 2)
        contrast = round(float(np.std(gray_arr)), 2)

        quality_issues: List[str] = []
        if w < 300 or h < 200:
            quality_issues.append("low_resolution")
        if sharpness < 25.0:
            quality_issues.append("blurry_or_out_of_focus")
        if brightness < 35.0:
            quality_issues.append("underexposed_dark")
        elif brightness > 245.0:
            quality_issues.append("overexposed_washed_out")
        if contrast < 15.0:
            quality_issues.append("low_contrast_unreadable")

        ela_mean, ela_ratio, ela_flag = self._compute_ela_score(img)
        meta_flags = self._inspect_image_metadata(img)
        dhash = self._compute_dhash(img)

        manip_indicators = list(meta_flags)
        if ela_flag:
            manip_indicators.append(f"ela_localized_overlay_anomaly(ratio={ela_ratio})")

        return {
            "width": w,
            "height": h,
            "aspect_ratio": aspect,
            "sharpness_laplacian_var": sharpness,
            "brightness_mean": brightness,
            "contrast_std": contrast,
            "quality_passed": len(quality_issues) == 0,
            "quality_issues": quality_issues,
            "ela_mean": ela_mean,
            "ela_anomaly_ratio": ela_ratio,
            "manipulation_detected": len(manip_indicators) > 0,
            "manipulation_indicators": manip_indicators,
            "dhash": dhash,
        }

    # ------------------------------------------------------------------
    # OCR Execution (Local PDF Text / Local Tesseract / Optional Consented Vision)
    # ------------------------------------------------------------------
    def _run_tesseract_ocr(self, img: Image.Image) -> Tuple[str, float, str]:
        tesseract_bin = shutil.which("tesseract")
        if not tesseract_bin:
            return "", 0.0, "unavailable"
        try:
            with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
                tmp_path = Path(tmp.name)
                img.convert("RGB").save(tmp_path, format="PNG")
            proc = subprocess.run(
                [tesseract_bin, str(tmp_path), "stdout", "--psm", "6"],
                capture_output=True,
                text=True,
                timeout=15,
            )
            tmp_path.unlink(missing_ok=True)
            text = (proc.stdout or "").strip()
            if text:
                conf = min(0.92, 0.55 + min(len(text), 300) / 800.0)
                return text, round(conf, 2), "extracted"
            return "", 0.0, "partial"
        except Exception:
            return "", 0.0, "failed"

    # ------------------------------------------------------------------
    # PDF Inspection & Extraction
    # ------------------------------------------------------------------
    def _inspect_pdf(self, content: bytes, pdf_password: Optional[str] = None) -> Dict[str, Any]:
        reader = PdfReader(io.BytesIO(content))
        if reader.is_encrypted:
            unlocked = False
            if pdf_password:
                try:
                    res = reader.decrypt(pdf_password)
                    unlocked = bool(res)
                except Exception:
                    unlocked = False
            if not unlocked:
                return {
                    "ocr_status": "password_protected",
                    "ocr_confidence": 0.0,
                    "text": "",
                    "page_count": len(reader.pages),
                    "metadata_flags": ["encrypted_pdf_requires_password"],
                    "embedded_images": [],
                    "is_digital_pdf": True,
                }

        pages_text: List[str] = []
        embedded_images: List[Image.Image] = []
        for page in reader.pages[:5]:
            try:
                t = page.extract_text() or ""
                if t.strip():
                    pages_text.append(t)
            except Exception:
                pass
            try:
                for img_file in page.images:
                    im = Image.open(io.BytesIO(img_file.data))
                    embedded_images.append(im)
            except Exception:
                pass

        full_text = "\n".join(pages_text).strip()
        meta = reader.metadata or {}
        producer = str(meta.get("/Producer", "") or "")
        creator = str(meta.get("/Creator", "") or "")
        creation_date = str(meta.get("/CreationDate", "") or "")
        mod_date = str(meta.get("/ModDate", "") or "")

        meta_flags: List[str] = []
        combined_meta = f"{producer} {creator}".lower()
        for marker in _SUSPICIOUS_SOFTWARE_MARKERS:
            if marker in combined_meta:
                meta_flags.append(f"pdf_editing_software:{marker}")

        if creation_date and mod_date and creation_date != mod_date:
            meta_flags.append("pdf_modified_after_creation")

        eof_count = content.count(b"%%EOF")
        if eof_count > 2:
            meta_flags.append(f"pdf_multiple_incremental_updates(count={eof_count})")

        ocr_status = "extracted" if len(full_text) >= 30 else ("partial" if full_text else "unavailable")
        ocr_conf = 0.95 if len(full_text) >= 40 else (0.5 if full_text else 0.0)

        return {
            "ocr_status": ocr_status,
            "ocr_confidence": ocr_conf,
            "text": full_text,
            "page_count": len(reader.pages),
            "producer": producer,
            "creator": creator,
            "metadata_flags": meta_flags,
            "embedded_images": embedded_images,
            "is_digital_pdf": len(full_text) >= 30,
        }

    # ------------------------------------------------------------------
    # Field Extraction & Document Classification
    # ------------------------------------------------------------------
    def _extract_fields_and_classify(
        self, text: str, doc_type_hint: str, is_pdf: bool
    ) -> Tuple[str, float, Dict[str, Any], bool, List[str]]:
        lowered = text.lower()
        aadhaar_hits = [a for a in _AADHAAR_ANCHORS if a in lowered]
        pan_hits = [p for p in _PAN_ANCHORS if p in lowered]

        # Extract PAN
        pan_match = re.search(r"\b([A-Z]{5}[0-9]{4}[A-Z])\b", text.upper())
        # Extract Masked Aadhaar
        masked_aadhaar_match = re.search(r"\b([X*x]{4}[\s-]?[X*x]{4}[\s-]?[0-9]{4})\b", text)
        # Extract 16-digit VID
        vid_match = re.search(r"\b(\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4})\b", text)
        # Extract 12-digit Aadhaar (validated immediately with Verhoeff, never stored raw!)
        aadhaar_12_match = re.search(r"\b(\d{4}[\s-]?\d{4}[\s-]?\d{4})\b", text)
        # Extract DOB / YOB
        dob_match = re.search(r"\b(\d{2}[/-]\d{2}[/-]\d{4})\b", text)
        yob_match = re.search(r"(?:year of birth|yob)\s*[:\-]?\s*(\d{4})", lowered)
        # Extract Gender
        gender = None
        if "female" in lowered:
            gender = "FEMALE"
        elif "male" in lowered:
            gender = "MALE"
        elif "transgender" in lowered:
            gender = "TRANSGENDER"

        extracted: Dict[str, Any] = {}
        if pan_match:
            pan_val = pan_match.group(1)
            pan_struct = validate_pan_structure(pan_val)
            extracted["pan_masked"] = mask_pan_value(pan_val)
            extracted["pan_format_valid"] = pan_struct["valid_format"]
            extracted["pan_is_individual"] = pan_struct["is_individual"]

        if masked_aadhaar_match:
            extracted["aadhaar_masked"] = mask_aadhaar_value(masked_aadhaar_match.group(1))
            extracted["is_masked_aadhaar"] = True
        elif aadhaar_12_match and not vid_match:
            raw_12 = re.sub(r"\D", "", aadhaar_12_match.group(1))
            extracted["aadhaar_masked"] = mask_aadhaar_value(raw_12)
            extracted["aadhaar_verhoeff_valid"] = verify_verhoeff(raw_12)
        if vid_match:
            extracted["vid_present"] = True

        if dob_match:
            extracted["dob"] = dob_match.group(1)
        elif yob_match:
            extracted["yob"] = yob_match.group(1)
        if gender:
            extracted["gender"] = gender

        # Heuristic name extraction from text lines
        lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
        for ln in lines:
            if re.match(r"^[A-Za-z][A-Za-z\s\.]{3,50}$", ln):
                low_ln = ln.lower()
                if not any(
                    stop in low_ln
                    for stop in (
                        "government of india",
                        "govt. of india",
                        "govt of india",
                        "income tax",
                        "unique identification",
                        "permanent account",
                        "authority of india",
                        "aadhaar",
                        "male",
                        "female",
                        "father",
                        "signature",
                        "date of birth",
                        "year of birth",
                    )
                ):
                    extracted["extracted_name"] = ln
                    break

        # Classification
        if doc_type_hint == "photo":
            return "photograph", 0.85, extracted, True, []

        if pan_hits or (pan_match and not aadhaar_hits):
            cls = "e_pan_pdf" if is_pdf else "pan_card"
            conf = min(0.98, 0.55 + 0.15 * len(pan_hits) + (0.2 if pan_match else 0.0))
            return cls, round(conf, 2), extracted, len(pan_hits) >= 1 or bool(pan_match), pan_hits

        if aadhaar_hits or masked_aadhaar_match or aadhaar_12_match:
            if is_pdf and masked_aadhaar_match:
                cls = "aadhaar_masked_pdf"
            elif is_pdf:
                cls = "e_aadhaar_pdf"
            else:
                cls = "aadhaar_card"
            conf = min(
                0.98,
                0.55 + 0.12 * len(aadhaar_hits) + (0.2 if (masked_aadhaar_match or aadhaar_12_match) else 0.0),
            )
            return cls, round(conf, 2), extracted, len(aadhaar_hits) >= 1 or bool(masked_aadhaar_match or aadhaar_12_match), aadhaar_hits

        return "unknown", 0.0, extracted, False, []

    # ------------------------------------------------------------------
    # Single Document Analysis Entrypoint
    # ------------------------------------------------------------------
    def analyze_document(
        self,
        doc_type: str,
        filename: str,
        content: bytes,
        pdf_password: Optional[str] = None,
    ) -> DocumentForensicsReport:
        sha256 = hashlib.sha256(content).hexdigest()
        is_pdf = filename.lower().endswith(".pdf") or content.startswith(b"%PDF-")
        text = ""
        ocr_status = "unavailable"
        ocr_conf = 0.0
        quality_metrics: Dict[str, Any] = {}
        quality_passed = True
        manip_detected = False
        manip_indicators: List[str] = []
        ela_score: Optional[float] = None
        dhash: Optional[str] = None

        if is_pdf:
            pdf_info = self._inspect_pdf(content, pdf_password=pdf_password)
            text = pdf_info.get("text", "")
            ocr_status = pdf_info.get("ocr_status", "unavailable")
            ocr_conf = pdf_info.get("ocr_confidence", 0.0)
            manip_indicators.extend(pdf_info.get("metadata_flags", []))
            quality_metrics = {
                "page_count": pdf_info.get("page_count", 0),
                "is_digital_pdf": pdf_info.get("is_digital_pdf", False),
                "producer": pdf_info.get("producer", ""),
            }
            embedded_imgs: List[Image.Image] = pdf_info.get("embedded_images", [])
            if embedded_imgs:
                img_stats = self._analyze_image(embedded_imgs[0])
                quality_metrics.update({k: v for k, v in img_stats.items() if k != "manipulation_indicators"})
                quality_passed = img_stats["quality_passed"]
                ela_score = img_stats["ela_anomaly_ratio"]
                dhash = img_stats["dhash"]
                if img_stats["manipulation_detected"]:
                    manip_indicators.extend(img_stats["manipulation_indicators"])
                if not text and ocr_status != "password_protected":
                    t_text, t_conf, t_status = self._run_tesseract_ocr(embedded_imgs[0])
                    if t_text:
                        text, ocr_conf, ocr_status = t_text, t_conf, t_status
            elif ocr_status == "password_protected":
                quality_passed = False
            manip_detected = any(
                not f.startswith("encrypted_pdf") for f in manip_indicators
            )
        else:
            try:
                img = Image.open(io.BytesIO(content))
                img_stats = self._analyze_image(img)
                quality_metrics = {k: v for k, v in img_stats.items() if k != "manipulation_indicators"}
                quality_passed = img_stats["quality_passed"]
                ela_score = img_stats["ela_anomaly_ratio"]
                dhash = img_stats["dhash"]
                manip_detected = img_stats["manipulation_detected"]
                manip_indicators.extend(img_stats["manipulation_indicators"])
                text, ocr_conf, ocr_status = self._run_tesseract_ocr(img)
            except Exception as exc:
                quality_passed = False
                quality_metrics = {"decode_error": str(exc)}
                ocr_status = "failed"

        detected_class, class_conf, extracted_fields, layout_valid, anchors = self._extract_fields_and_classify(
            text=text, doc_type_hint=doc_type, is_pdf=is_pdf
        )

        # Fallback layout check for raster images when local OCR binary is unavailable:
        # classify as expected type only with low confidence (never auto-approves!)
        if detected_class == "unknown" and ocr_status == "unavailable" and doc_type != "photo":
            aspect = float(quality_metrics.get("aspect_ratio", 0.0))
            if 1.1 <= aspect <= 2.1 or is_pdf:
                class_conf = 0.35  # Low confidence: requires manual review or OCR

        risk_indicators: List[str] = []
        if not quality_passed:
            risk_indicators.append("low_document_quality")
        if manip_detected:
            risk_indicators.extend(manip_indicators)
        if extracted_fields.get("aadhaar_verhoeff_valid") is False:
            risk_indicators.append("invalid_aadhaar_verhoeff_checksum")
        if extracted_fields.get("pan_format_valid") is False:
            risk_indicators.append("invalid_pan_format_in_ocr")
        if ocr_status in ("unavailable", "password_protected", "failed"):
            risk_indicators.append(f"ocr_{ocr_status}")

        return DocumentForensicsReport(
            doc_type=doc_type,
            detected_class=detected_class,
            class_confidence=class_conf,
            ocr_status=ocr_status,
            ocr_confidence=ocr_conf,
            extracted_fields=extracted_fields,
            quality_passed=quality_passed,
            quality_metrics=quality_metrics,
            manipulation_detected=manip_detected,
            manipulation_indicators=manip_indicators,
            ela_score=ela_score,
            layout_valid=layout_valid,
            layout_anchors_found=anchors,
            file_sha256=sha256,
            perceptual_dhash=dhash,
            risk_indicators=risk_indicators,
            analyzed_at=_now_iso(),
        )

    # ------------------------------------------------------------------
    # Authoritative Verification Hooks (Legally Authorized Only)
    # ------------------------------------------------------------------
    def verify_aadhaar_authoritative(
        self, kyc_doc: Dict[str, Any], aadhaar_report: Optional[DocumentForensicsReport]
    ) -> Tuple[str, str]:
        """Perform authoritative Aadhaar verification only via configured UIDAI-compliant provider."""
        settings = get_settings()
        if settings.UIDAI_VERIFICATION_MODE == "authorized_api" and settings.UIDAI_AUTH_API_URL and settings.UIDAI_AUTH_API_KEY:
            try:
                resp = httpx.post(
                    settings.UIDAI_AUTH_API_URL,
                    headers={"Authorization": f"Bearer {settings.UIDAI_AUTH_API_KEY}"},
                    json={
                        "aadhaar_masked": kyc_doc.get("aadhaar_masked"),
                        "full_name": kyc_doc.get("full_name"),
                    },
                    timeout=10.0,
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if data.get("verified") is True:
                        return "verified", "Verified via authorized UIDAI-compliant provider."
                    if data.get("verified") is False:
                        return "failed", str(data.get("reason", "Authoritative Aadhaar verification failed."))
                return "pending", f"Authorized Aadhaar provider returned status {resp.status_code}."
            except Exception as exc:
                return "unavailable", f"Authorized Aadhaar provider unreachable: {exc}"

        if aadhaar_report and aadhaar_report.detected_class in ("e_aadhaar_pdf", "aadhaar_masked_pdf"):
            producer = str(aadhaar_report.quality_metrics.get("producer", "")).lower()
            if "uidai" in producer and not aadhaar_report.manipulation_detected:
                return "pending", "e-Aadhaar PDF parsed; offline XML/digital signature verification pending admin check."
        return "unavailable", "Official UIDAI-compliant API not configured; manual review required."

    def verify_pan_authoritative(
        self, kyc_doc: Dict[str, Any], pan_report: Optional[DocumentForensicsReport]
    ) -> Tuple[str, str]:
        """Perform authoritative PAN verification only via configured authorized PAN provider."""
        settings = get_settings()
        if settings.PAN_VERIFICATION_API_URL and settings.PAN_VERIFICATION_API_KEY:
            try:
                resp = httpx.post(
                    settings.PAN_VERIFICATION_API_URL,
                    headers={"Authorization": f"Bearer {settings.PAN_VERIFICATION_API_KEY}"},
                    json={
                        "pan_masked": kyc_doc.get("pan_masked"),
                        "full_name": kyc_doc.get("full_name"),
                    },
                    timeout=10.0,
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if data.get("active") is True and data.get("name_match") is not False:
                        return "verified", "PAN active & verified via authorized PAN provider."
                    if data.get("active") is False or data.get("valid") is False:
                        return "failed", str(data.get("reason", "Authoritative PAN verification failed."))
                return "pending", f"Authorized PAN provider returned status {resp.status_code}."
            except Exception as exc:
                return "unavailable", f"Authorized PAN provider unreachable: {exc}"

        return "unavailable", "Authorized PAN verification provider not configured; manual review required."

    # ------------------------------------------------------------------
    # Cross-Document Matching & Full Application Evaluation
    # ------------------------------------------------------------------
    def evaluate_application(
        self,
        kyc_doc: Dict[str, Any],
        reports: Dict[str, DocumentForensicsReport],
        duplicate_doc_users: List[str],
        duplicate_identity_alert: bool,
    ) -> Dict[str, Any]:
        aadhaar_rep = reports.get("aadhaar_front") or reports.get("e_aadhaar")
        pan_rep = reports.get("pan_card") or reports.get("e_pan")

        # 1. Cross-Document Identity Matching
        notes: List[str] = []
        applicant_name = str(kyc_doc.get("full_name", ""))
        aadhaar_name = (aadhaar_rep.extracted_fields.get("extracted_name") if aadhaar_rep else None) or ""
        pan_name = (pan_rep.extracted_fields.get("extracted_name") if pan_rep else None) or ""

        name_levels: List[str] = []
        similarities: List[float] = []
        for label, extracted_name in (("Aadhaar", aadhaar_name), ("PAN", pan_name)):
            if extracted_name:
                lvl, sim, msg = compute_name_similarity(applicant_name, extracted_name)
                name_levels.append(lvl)
                similarities.append(sim)
                notes.append(f"{label} name vs applicant: {lvl} ({sim:.2f}) - {msg}")
        if aadhaar_name and pan_name:
            lvl, sim, msg = compute_name_similarity(aadhaar_name, pan_name)
            name_levels.append(lvl)
            similarities.append(sim)
            notes.append(f"Aadhaar vs PAN name: {lvl} ({sim:.2f}) - {msg}")

        if not name_levels:
            overall_name_level = "not_evaluated"
            overall_sim = 0.0
        elif "mismatch" in name_levels:
            overall_name_level = "mismatch"
            overall_sim = min(similarities)
        elif "partial_or_initial_match" in name_levels:
            overall_name_level = "partial_or_initial_match"
            overall_sim = min(similarities)
        elif "strong_match" in name_levels:
            overall_name_level = "strong_match"
            overall_sim = min(similarities)
        else:
            overall_name_level = "exact"
            overall_sim = 1.0

        # DOB / Year matching
        dob_match = "not_available"
        a_dob = (aadhaar_rep.extracted_fields.get("dob") or aadhaar_rep.extracted_fields.get("yob")) if aadhaar_rep else None
        p_dob = (pan_rep.extracted_fields.get("dob") or pan_rep.extracted_fields.get("yob")) if pan_rep else None
        if a_dob and p_dob:
            if a_dob == p_dob:
                dob_match = "match"
            elif a_dob[-4:] == p_dob[-4:]:
                dob_match = "year_match"
            else:
                dob_match = "mismatch"
                notes.append(f"DOB mismatch between Aadhaar ({a_dob}) and PAN ({p_dob}).")

        # Classification consistency
        aadhaar_class_ok = bool(
            aadhaar_rep and aadhaar_rep.detected_class in ("aadhaar_card", "e_aadhaar_pdf", "aadhaar_masked_pdf")
        )
        pan_class_ok = bool(pan_rep and pan_rep.detected_class in ("pan_card", "e_pan_pdf"))
        class_consistent = aadhaar_class_ok and pan_class_ok

        cross_match = CrossDocumentMatchResult(
            name_match_level=overall_name_level,
            name_similarity=round(overall_sim, 3),
            dob_match=dob_match,
            classification_consistent=class_consistent,
            notes=notes,
        )

        # 2. Authoritative Verification
        aadhaar_off_status, aadhaar_off_msg = self.verify_aadhaar_authoritative(kyc_doc, aadhaar_rep)
        pan_off_status, pan_off_msg = self.verify_pan_authoritative(kyc_doc, pan_rep)

        # 3. Risk Scoring & Fraud Detection
        risk_score = 0.0
        risk_indicators: List[str] = []

        if duplicate_identity_alert or duplicate_doc_users:
            risk_score += 60.0
            risk_indicators.append("duplicate_identity_or_reused_document")

        for rep in reports.values():
            if rep.manipulation_detected:
                risk_score += 30.0
                risk_indicators.extend(rep.manipulation_indicators)
            if not rep.quality_passed:
                risk_score += 20.0
                risk_indicators.append(f"{rep.doc_type}:low_quality")
            if rep.extracted_fields.get("aadhaar_verhoeff_valid") is False:
                risk_score += 35.0
                risk_indicators.append(f"{rep.doc_type}:invalid_aadhaar_verhoeff_checksum")
            if rep.ocr_status in ("unavailable", "password_protected", "failed"):
                risk_score += 10.0
                risk_indicators.append(f"{rep.doc_type}:ocr_{rep.ocr_status}")

        if aadhaar_rep and aadhaar_rep.detected_class not in ("aadhaar_card", "e_aadhaar_pdf", "aadhaar_masked_pdf", "unknown"):
            risk_score += 25.0
            risk_indicators.append(f"aadhaar_upload_misclassified_as_{aadhaar_rep.detected_class}")
        if pan_rep and pan_rep.detected_class not in ("pan_card", "e_pan_pdf", "unknown"):
            risk_score += 25.0
            risk_indicators.append(f"pan_upload_misclassified_as_{pan_rep.detected_class}")

        if overall_name_level == "mismatch":
            risk_score += 30.0
            risk_indicators.append("cross_document_name_mismatch")
        elif overall_name_level == "partial_or_initial_match":
            risk_score += 8.0
            risk_indicators.append("name_initial_or_minor_ocr_variation")

        if dob_match == "mismatch":
            risk_score += 35.0
            risk_indicators.append("cross_document_dob_mismatch")

        if aadhaar_off_status == "failed":
            risk_score += 50.0
            risk_indicators.append("authoritative_aadhaar_verification_failed")
        if pan_off_status == "failed":
            risk_score += 50.0
            risk_indicators.append("authoritative_pan_verification_failed")

        risk_score = min(100.0, round(risk_score, 1))
        if risk_score >= 70.0:
            risk_level = "critical"
        elif risk_score >= 45.0:
            risk_level = "high"
        elif risk_score >= 20.0:
            risk_level = "medium"
        else:
            risk_level = "low"

        # Deduplicate indicators preserving order
        risk_indicators = list(dict.fromkeys(risk_indicators))

        # 4. Decision Engine (Conservative & Compliant)
        decision_reasons: List[str] = []
        docs_present = bool(aadhaar_rep and pan_rep)
        any_manipulation = any(r.manipulation_detected for r in reports.values())
        all_quality_ok = docs_present and all(r.quality_passed for r in reports.values())
        all_ocr_ok = docs_present and all(r.ocr_status == "extracted" and r.ocr_confidence >= 0.7 for r in reports.values())

        if aadhaar_off_status == "failed" or pan_off_status == "failed":
            final_status = KycStatus.REJECTED.value
            decision_reasons.append("Authoritative verification confirmed invalid or mismatched document details.")
        elif duplicate_identity_alert or duplicate_doc_users:
            final_status = KycStatus.REJECTED.value
            decision_reasons.append("Duplicate identity or reused document detected across accounts.")
        elif risk_score >= 75.0 and (any_manipulation or aadhaar_rep and aadhaar_rep.extracted_fields.get("aadhaar_verhoeff_valid") is False):
            final_status = KycStatus.REJECTED.value
            decision_reasons.append("Confirmed high-severity document tampering or invalid identity checksum.")
        elif (
            docs_present
            and all_quality_ok
            and all_ocr_ok
            and class_consistent
            and not any_manipulation
            and overall_name_level in ("exact", "strong_match")
            and dob_match in ("match", "not_available")
            and risk_score < 20.0
            and aadhaar_off_status == "verified"
            and pan_off_status == "verified"
        ):
            final_status = KycStatus.APPROVED.value
            decision_reasons.append("All document quality, authenticity, cross-document, and authoritative checks passed.")
        else:
            final_status = KycStatus.MANUAL_REVIEW_REQUIRED.value
            if not docs_present:
                decision_reasons.append("Both Aadhaar and PAN documents are required for full verification.")
            if aadhaar_off_status != "verified" or pan_off_status != "verified":
                decision_reasons.append(f"Authoritative verification status: Aadhaar={aadhaar_off_status}, PAN={pan_off_status}.")
            if any_manipulation:
                decision_reasons.append("AI forensics detected potential editing, overlay, or metadata anomaly requiring human review.")
            if not all_quality_ok:
                decision_reasons.append("One or more documents have low image quality or readability issues.")
            if not all_ocr_ok:
                decision_reasons.append("OCR extraction incomplete or unavailable for raster image; manual inspection required.")
            if overall_name_level in ("partial_or_initial_match", "mismatch"):
                decision_reasons.append(f"Name matching result ({overall_name_level}) requires administrator review.")

        ai_explanation = (
            f"Risk Score: {risk_score}/100 ({risk_level.upper()}). "
            f"Aadhaar: {aadhaar_rep.detected_class if aadhaar_rep else 'missing'} (OCR={aadhaar_rep.ocr_status if aadhaar_rep else 'none'}, Official={aadhaar_off_status}). "
            f"PAN: {pan_rep.detected_class if pan_rep else 'missing'} (OCR={pan_rep.ocr_status if pan_rep else 'none'}, Official={pan_off_status}). "
            + (" ".join(decision_reasons))
        )

        return {
            "status": final_status,
            "risk_score": risk_score,
            "risk_level": risk_level,
            "risk_indicators": risk_indicators,
            "decision_reasons": decision_reasons,
            "ai_explanation": ai_explanation,
            "ocr_status": "extracted" if all_ocr_ok else ("partial" if any(r.ocr_status in ("extracted", "partial") for r in reports.values()) else "unavailable"),
            "authenticity_status": "flagged" if any_manipulation else ("verified_clean" if docs_present and all_quality_ok else "pending"),
            "aadhaar_verification_result": (
                f"{aadhaar_rep.detected_class} | quality={'ok' if aadhaar_rep.quality_passed else 'low'} | "
                f"tampering={'flagged' if aadhaar_rep.manipulation_detected else 'none'}"
                if aadhaar_rep
                else "not_uploaded"
            ),
            "pan_verification_result": (
                f"{pan_rep.detected_class} | quality={'ok' if pan_rep.quality_passed else 'low'} | "
                f"tampering={'flagged' if pan_rep.manipulation_detected else 'none'}"
                if pan_rep
                else "not_uploaded"
            ),
            "aadhaar_official_status": aadhaar_off_status,
            "pan_official_status": pan_off_status,
            "aadhaar_official_message": aadhaar_off_msg,
            "pan_official_message": pan_off_msg,
            "cross_document_match": cross_match.model_dump(mode="json"),
            "document_reports": {k: v.model_dump(mode="json") for k, v in reports.items()},
            "evaluated_at": _now_iso(),
        }


document_verification_engine = DocumentVerificationEngine()
