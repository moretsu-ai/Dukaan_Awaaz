"""3-Mode Gemini Vision: Single Packet, Supplier Bill Bulk Restock & Handwritten Parchi."""

from __future__ import annotations

import io
import json
import time
from datetime import date
from typing import Any, Optional

from PIL import Image, UnidentifiedImageError
from sqlalchemy.orm import Session

from backend.integrations.key_status import get_gemini_api_key
from backend.services.common import ServiceError, resolve_product, round_money, today_date

GEMINI_VISION_MODEL = "gemini-2.5-flash"
MAX_IMAGE_BYTES = 15 * 1024 * 1024  # 15 MB


def _create_gemini_client(api_key: str):
    """Instantiate Google GenAI client (isolated helper for clean unit-test mocking)."""
    from google import genai

    return genai.Client(api_key=api_key)


def validate_image_bytes(image_bytes: bytes, mime_type: Optional[str] = None) -> str:
    """Validate uploaded image bytes via Pillow and return canonical MIME type."""
    if not image_bytes:
        raise ServiceError("Uploaded image is empty.", status_code=400, code="invalid_image")
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise ServiceError(
            "Image exceeds the 15 MB upload limit.", status_code=400, code="image_too_large"
        )
    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            img.verify()
            fmt = (img.format or "JPEG").upper()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise ServiceError(
            f"Invalid image file: {exc}", status_code=400, code="invalid_image"
        ) from exc

    mime_map = {
        "JPEG": "image/jpeg",
        "JPG": "image/jpeg",
        "PNG": "image/png",
        "WEBP": "image/webp",
        "GIF": "image/gif",
    }
    return mime_type if (mime_type and mime_type.startswith("image/")) else mime_map.get(fmt, "image/jpeg")


def _parse_iso_date(raw: Any) -> Optional[date]:
    if not raw or not isinstance(raw, str):
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    try:
        return date.fromisoformat(cleaned[:10])
    except ValueError:
        return None


def _run_vision_json(
    image_bytes: bytes,
    mime_type: str,
    prompt: str,
) -> tuple[dict[str, Any], int]:
    """Call Gemini 2.5 Flash Vision with strict JSON output and return (parsed_dict, latency_ms)."""
    api_key = get_gemini_api_key()
    assert api_key is not None
    from google.genai import types

    t0 = time.perf_counter()
    client = _create_gemini_client(api_key)
    response = client.models.generate_content(
        model=GEMINI_VISION_MODEL,
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
            prompt,
        ],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            temperature=0.1,
        ),
    )
    latency_ms = int((time.perf_counter() - t0) * 1000)
    raw_text = (getattr(response, "text", None) or "").strip()
    parsed = json.loads(raw_text)
    return parsed, latency_ms


def _keyless_vision_response(mode: str) -> dict[str, Any]:
    return {
        "status": "key_not_set",
        "missing_key": "GEMINI_API_KEY",
        "mode": mode,
        "message": "GEMINI_API_KEY is not set. Add it in .env to enable AI Vision scanning.",
    }


def scan_packet(
    image_bytes: bytes, mime_type: Optional[str] = None
) -> dict[str, Any]:
    """Mode 1: Scan a retail product packet for name, MRP, MFG date & expiry date."""
    resolved_mime = validate_image_bytes(image_bytes, mime_type=mime_type)
    if not get_gemini_api_key():
        return _keyless_vision_response("scan_packet")

    prompt = (
        "Inspect this Indian retail product packet photo. Extract the printed product details.\n"
        "Return strict JSON with keys:\n"
        '{"product_name": string, "brand": string|null, "unit": string, '
        '"mrp": number|null, "mfg_date": "YYYY-MM-DD"|null, '
        '"expiry_date": "YYYY-MM-DD"|null, "raw_notes": string|null}'
    )
    try:
        data, latency_ms = _run_vision_json(image_bytes, resolved_mime, prompt)
    except Exception as exc:
        return {"status": "error", "mode": "scan_packet", "message": f"Packet scan failed: {exc}"}

    mfg_dt = _parse_iso_date(data.get("mfg_date"))
    exp_dt = _parse_iso_date(data.get("expiry_date"))
    today = today_date()
    days_to_expiry = (exp_dt - today).days if exp_dt is not None else None

    return {
        "status": "ok",
        "mode": "scan_packet",
        "latency_ms": latency_ms,
        "product_name": str(data.get("product_name") or "").strip(),
        "brand": data.get("brand"),
        "unit": str(data.get("unit") or "pack").strip(),
        "mrp": round_money(data["mrp"]) if data.get("mrp") is not None else None,
        "mfg_date": mfg_dt.isoformat() if mfg_dt else None,
        "expiry_date": exp_dt.isoformat() if exp_dt else None,
        "days_to_expiry": days_to_expiry,
        "is_expired": bool(days_to_expiry is not None and days_to_expiry < 0),
        "is_near_expiry": bool(days_to_expiry is not None and 0 <= days_to_expiry <= 30),
        "raw_notes": data.get("raw_notes"),
    }


def scan_supplier_bill(
    image_bytes: bytes, mime_type: Optional[str] = None
) -> dict[str, Any]:
    """Mode 2: Scan a wholesale/supplier invoice photo into editable bulk restock rows."""
    resolved_mime = validate_image_bytes(image_bytes, mime_type=mime_type)
    if not get_gemini_api_key():
        return _keyless_vision_response("scan_supplier_bill")

    prompt = (
        "Inspect this wholesale supplier bill / invoice photo for an Indian retail shop.\n"
        "Extract supplier_name, bill_date (YYYY-MM-DD or null), and every line item.\n"
        "Return strict JSON:\n"
        '{"supplier_name": string|null, "bill_date": "YYYY-MM-DD"|null, '
        '"items": [{"name": string, "quantity": number, "unit": string, '
        '"cost_price": number, "mrp": number|null, "expiry_date": "YYYY-MM-DD"|null}]}'
    )
    try:
        data, latency_ms = _run_vision_json(image_bytes, resolved_mime, prompt)
    except Exception as exc:
        return {
            "status": "error",
            "mode": "scan_supplier_bill",
            "message": f"Supplier bill scan failed: {exc}",
        }

    bill_dt = _parse_iso_date(data.get("bill_date"))
    normalized_items: list[dict[str, Any]] = []
    subtotal_estimate = 0.0

    for raw_item in data.get("items") or []:
        name = str(raw_item.get("name") or "").strip()
        if not name:
            continue
        qty = float(raw_item.get("quantity") or 1)
        cost = round_money(float(raw_item.get("cost_price") or 0))
        mrp = round_money(float(raw_item["mrp"])) if raw_item.get("mrp") is not None else None
        exp = _parse_iso_date(raw_item.get("expiry_date"))
        subtotal_estimate = round_money(subtotal_estimate + qty * cost)
        normalized_items.append(
            {
                "name": name,
                "quantity": qty,
                "unit": str(raw_item.get("unit") or "pack").strip(),
                "cost_price": cost,
                "mrp": mrp,
                "expiry_date": exp.isoformat() if exp else None,
            }
        )

    return {
        "status": "ok",
        "mode": "scan_supplier_bill",
        "latency_ms": latency_ms,
        "supplier_name": data.get("supplier_name"),
        "bill_date": bill_dt.isoformat() if bill_dt else None,
        "items": normalized_items,
        "subtotal_estimate": subtotal_estimate,
    }


def scan_customer_parchi(
    db: Session,
    shop_id: int,
    image_bytes: bytes,
    mime_type: Optional[str] = None,
) -> dict[str, Any]:
    """Mode 3: Scan handwritten customer parchi -> match shop DB products -> draft itemized bill."""
    resolved_mime = validate_image_bytes(image_bytes, mime_type=mime_type)
    if not get_gemini_api_key():
        return _keyless_vision_response("scan_parchi")

    prompt = (
        "Read this handwritten Indian grocery shopping list ('parchi') which may be in Hindi, Hinglish, or English.\n"
        "Extract optional customer_name and every handwritten item line with quantity and unit.\n"
        "Mark ambiguous=true if handwriting or quantity is unclear.\n"
        "Return strict JSON:\n"
        '{"customer_name": string|null, "items": [{"raw_text": string, "name": string, '
        '"quantity": number|null, "unit": string|null, "ambiguous": boolean, "note": string|null}]}'
    )
    try:
        data, latency_ms = _run_vision_json(image_bytes, resolved_mime, prompt)
    except Exception as exc:
        return {
            "status": "error",
            "mode": "scan_parchi",
            "message": f"Parchi scan failed: {exc}",
        }

    draft_items: list[dict[str, Any]] = []
    ambiguous_lines: list[dict[str, Any]] = []
    draft_grand_total = 0.0

    for raw_item in data.get("items") or []:
        raw_text = str(raw_item.get("raw_text") or raw_item.get("name") or "").strip()
        parsed_name = str(raw_item.get("name") or raw_text).strip()
        raw_qty = raw_item.get("quantity")
        qty = float(raw_qty) if raw_qty is not None and float(raw_qty) > 0 else 1.0
        is_ambiguous = bool(raw_item.get("ambiguous")) or raw_qty is None

        matched_product = resolve_product(db, shop_id, product_name=parsed_name)
        if matched_product is None and raw_text and raw_text.lower() != parsed_name.lower():
            matched_product = resolve_product(db, shop_id, product_name=raw_text)
        if matched_product is not None:
            unit_price = round_money(matched_product.default_selling_price)
            line_total = round_money(unit_price * qty)
            draft_grand_total = round_money(draft_grand_total + line_total)
            entry = {
                "raw_text": raw_text,
                "matched": True,
                "product_id": matched_product.id,
                "product_name": matched_product.name,
                "quantity": qty,
                "unit": matched_product.unit,
                "unit_price": unit_price,
                "line_total": line_total,
                "ambiguous": is_ambiguous,
                "note": raw_item.get("note"),
            }
        else:
            is_ambiguous = True
            entry = {
                "raw_text": raw_text,
                "matched": False,
                "product_id": None,
                "product_name": parsed_name,
                "quantity": qty,
                "unit": str(raw_item.get("unit") or "pcs"),
                "unit_price": None,
                "line_total": 0.0,
                "ambiguous": True,
                "note": raw_item.get("note") or "Product not found in shop inventory — please verify.",
            }

        draft_items.append(entry)
        if is_ambiguous:
            ambiguous_lines.append(entry)

    return {
        "status": "ok",
        "mode": "scan_parchi",
        "latency_ms": latency_ms,
        "customer_name": data.get("customer_name"),
        "items": draft_items,
        "ambiguous_lines": ambiguous_lines,
        "draft_grand_total": draft_grand_total,
    }
