"""FastAPI entry point for DukaanAwaaz backend (zero-key boot safe)."""

from __future__ import annotations

import os
import sys
import types
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal, Optional

# Ensure `backend.*` imports work in all run modes:
# - `uvicorn backend.main:app` from repo root
# - `uvicorn main:app` from inside `backend/` (local or Docker)
# - Vercel Services (`root: "backend"`), where the service root may not be named `backend`
_THIS_DIR = Path(__file__).resolve().parent
_REPO_ROOT = str(_THIS_DIR.parent)
if _THIS_DIR.name == "backend":
    if _REPO_ROOT not in sys.path:
        sys.path.insert(0, _REPO_ROOT)
elif "backend" not in sys.modules:
    _backend_pkg = types.ModuleType("backend")
    _backend_pkg.__path__ = [str(_THIS_DIR)]
    _backend_pkg.__package__ = "backend"
    _init_file = _THIS_DIR / "__init__.py"
    if _init_file.is_file():
        _backend_pkg.__file__ = str(_init_file)
    sys.modules["backend"] = _backend_pkg

from dotenv import load_dotenv

_ROOT_ENV = Path(__file__).resolve().parent.parent / ".env"
if _ROOT_ENV.is_file():
    load_dotenv(dotenv_path=_ROOT_ENV, override=False)

from fastapi import Depends, FastAPI, File, Form, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from sqlalchemy.orm import Session

from backend import schemas
from backend.database import SessionLocal, get_db, init_db
from backend.integrations import (
    gemini_agent,
    gemini_vision,
    key_status,
    market_price_service,
    tts_service,
    wispr_client,
)
from backend.seed import ensure_seeded
from backend.services import (
    inventory_service,
    khata_service,
    ledger_service,
    shop_service,
)
from backend.services.common import ServiceError


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize SQLite/PostgreSQL tables and auto-seed Gupta Kirana Store on empty DB."""
    init_db()
    with SessionLocal() as db:
        ensure_seeded(db)
    yield


app = FastAPI(
    title="DukaanAwaaz API",
    description="Voice-first Indian retail ledger, FEFO/FIFO batch inventory & Relative Khata API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ServiceError)
async def service_error_handler(_request: Request, exc: ServiceError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail, "code": exc.code},
    )


# ---------------------------------------------------------------------------
# Health & Keyless System Status
# ---------------------------------------------------------------------------


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/system/status", response_model=schemas.SystemStatusOut)
def system_status(db: Session = Depends(get_db)) -> schemas.SystemStatusOut:
    shop = shop_service.get_active_shop(db)
    return schemas.SystemStatusOut(**key_status.get_system_status(demo_shop_name=shop.name))


# ---------------------------------------------------------------------------
# Shop, Owner PIN Auth, Presets & Audit Logs
# ---------------------------------------------------------------------------


@app.get("/api/shop", response_model=schemas.ShopOut)
def get_shop(
    shop_id: Optional[int] = None, db: Session = Depends(get_db)
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return shop_service.serialize_shop(shop)


@app.post("/api/auth/verify-pin", response_model=schemas.VerifyPinOut)
def verify_owner_pin(
    payload: schemas.VerifyPinIn, db: Session = Depends(get_db)
):
    return shop_service.verify_pin(db, pin=payload.pin, shop_id=payload.shop_id)


@app.patch("/api/shop/settings", response_model=schemas.ShopOut)
def update_shop(
    payload: schemas.ShopSettingsUpdateIn,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return shop_service.update_shop_settings(
        db,
        shop.id,
        name=payload.name,
        owner_name=payload.owner_name,
        business_types=payload.business_types,
        language=payload.language,
        voice_gender=payload.voice_gender,
        bolkar_batao_enabled=payload.bolkar_batao_enabled,
        step_learn_enabled=payload.step_learn_enabled,
        opening_cash=payload.opening_cash,
        new_pin=payload.new_pin,
    )


@app.put("/api/shop/accessibility", response_model=schemas.ShopOut)
def update_shop_accessibility(
    payload: schemas.ShopAccessibilityUpdateIn,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return shop_service.update_shop_settings(
        db,
        shop.id,
        language=payload.language,
        voice_gender=payload.voice_gender,
        bolkar_batao_enabled=payload.bolkar_batao_enabled,
        step_learn_enabled=payload.step_learn_enabled,
    )


@app.get("/api/shop/presets", response_model=list[schemas.BusinessPresetOut])
def list_presets():
    return shop_service.list_business_presets()


@app.post("/api/shop/presets/merge")
def merge_presets(payload: schemas.MergeBusinessesIn):
    return shop_service.merge_business_presets(payload.business_keys)


@app.get("/api/shop/dictionary-terms")
def get_dictionary_terms(
    shop_id: Optional[int] = None, db: Session = Depends(get_db)
) -> dict[str, object]:
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    terms = shop_service.get_dictionary_terms(db, shop.id)
    return {"shop_id": shop.id, "count": len(terms), "terms": terms}


@app.get("/api/shop/audit-logs", response_model=list[schemas.AuditLogOut])
def get_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return shop_service.get_audit_logs(db, shop.id, limit=limit)


@app.post("/api/shop/reset-demo")
def reset_demo(
    payload: schemas.ResetDemoIn,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    return shop_service.reset_demo_shop(db, pin=payload.pin, shop_id=shop_id)


# ---------------------------------------------------------------------------
# Dashboard, Billing, P&L & Ledger Exports
# ---------------------------------------------------------------------------


@app.get("/api/dashboard")
def get_dashboard(
    period: Literal["day", "week", "month"] = Query(default="day"),
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    pnl = ledger_service.get_pnl_summary(db, shop.id, period=period)
    inv = inventory_service.get_inventory_intelligence(db, shop.id)
    reminders = khata_service.get_udhaar_reminders(db, shop.id)
    return {
        "shop": shop_service.serialize_shop(shop),
        "pnl": pnl,
        "alerts": {
            "low_stock_count": inv["low_stock_count"],
            "low_stock_items": inv["low_stock_items"],
            "expiring_soon_count": inv["expiring_soon_count"],
            "expiring_soon_batches": inv["expiring_soon_batches"],
            "expired_blocked_count": inv["expired_blocked_count"],
            "expired_blocked_batches": inv["expired_blocked_batches"],
            "udhaar_due_count": reminders["due_customers_count"],
            "total_receivable": reminders["total_receivable"],
            "due_customers": reminders["due_customers"],
        },
    }


@app.get("/api/pnl", response_model=schemas.PnLSummaryOut)
def get_pnl(
    period: Literal["day", "week", "month"] = Query(default="day"),
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return ledger_service.get_pnl_summary(db, shop.id, period=period)


@app.post("/api/bills", response_model=schemas.BillOut)
def create_bill(
    payload: schemas.CreateBillIn,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return ledger_service.create_bill_and_record_sales(
        db,
        shop.id,
        items=[item.model_dump() for item in payload.items],
        source=payload.source,
        customer_id=payload.customer_id,
        customer_name=payload.customer_name,
        payment_mode=payload.payment_mode,
        cash_amount=payload.cash_amount,
        upi_amount=payload.upi_amount,
        credit_amount=payload.credit_amount,
        notes=payload.notes,
    )


@app.post("/api/bills/{bill_id}/print")
def mark_bill_printed(
    bill_id: int,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return ledger_service.mark_bill_printed(db, shop.id, bill_id=bill_id)


@app.get("/api/ledger")
def get_ledger(
    period: Optional[Literal["day", "week", "month"]] = None,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    entries = ledger_service.list_ledger_entries(db, shop.id, period=period)
    return {
        "sales": [schemas.SaleOut.model_validate(s) for s in entries["sales"]],
        "wastage": [schemas.WastageOut.model_validate(w) for w in entries["wastage"]],
    }


@app.get("/api/ledger/export/csv")
def export_csv(
    period: Optional[Literal["day", "week", "month"]] = None,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
) -> Response:
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    content = ledger_service.export_ledger_csv(db, shop.id, period=period)
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="dukaanawaaz_ledger.csv"'},
    )


@app.get("/api/ledger/export/excel")
def export_excel(
    period: Optional[Literal["day", "week", "month"]] = None,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
) -> Response:
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    content = ledger_service.export_ledger_excel(db, shop.id, period=period)
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="dukaanawaaz_ledger.xlsx"'},
    )


# ---------------------------------------------------------------------------
# Inventory, FIFO Batches, Wastage & Clearance Offers
# ---------------------------------------------------------------------------


@app.get("/api/inventory", response_model=schemas.InventoryIntelligenceOut)
def get_inventory(
    shop_id: Optional[int] = None, db: Session = Depends(get_db)
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return inventory_service.get_inventory_intelligence(db, shop.id)


@app.post("/api/inventory/batches")
def add_batch(
    payload: schemas.AddProductBatchIn,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return inventory_service.add_product_batch(
        db,
        shop.id,
        product_id=payload.product_id,
        product_name=payload.product_name,
        hindi_aliases=payload.hindi_aliases,
        unit=payload.unit,
        default_selling_price=payload.default_selling_price,
        low_stock_threshold=payload.low_stock_threshold,
        batch_label=payload.batch_label,
        quantity=payload.quantity,
        cost_price=payload.cost_price,
        mrp=payload.mrp,
        expiry_date=payload.expiry_date,
        received_at=payload.received_at,
    )


@app.post("/api/inventory/bulk-restock")
def bulk_restock(
    payload: schemas.BulkRestockIn,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return inventory_service.bulk_restock_from_bill(
        db,
        shop.id,
        supplier_name=payload.supplier_name,
        bill_date=payload.bill_date,
        items=[item.model_dump() for item in payload.items],
    )


@app.post("/api/inventory/wastage")
def log_wastage(
    payload: schemas.WastageIn,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    result = inventory_service.record_wastage(
        db,
        shop.id,
        product_id=payload.product_id,
        product_name=payload.product_name,
        quantity=payload.quantity,
        reason=payload.reason,
        note=payload.note,
        batch_id=payload.batch_id,
    )
    return {
        "product_id": result["product_id"],
        "product_name": result["product_name"],
        "unit": result["unit"],
        "total_quantity": result["total_quantity"],
        "total_loss_amount": result["total_loss_amount"],
        "reason": result["reason"],
        "wastage_logs": [
            schemas.WastageOut.model_validate(w) for w in result["wastage_logs"]
        ],
    }


@app.post("/api/inventory/clearance", response_model=schemas.ClearanceOfferOut)
def set_clearance(
    payload: schemas.ClearanceOfferIn,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return inventory_service.set_clearance_offer(
        db,
        shop.id,
        product_id=payload.product_id,
        batch_id=payload.batch_id,
        discount_pct=payload.discount_pct,
    )


# ---------------------------------------------------------------------------
# Khata, Relative/Household Graph, Contacts & Reminders
# ---------------------------------------------------------------------------


@app.get("/api/khata/customers")
def list_khata_customers(
    shop_id: Optional[int] = None, db: Session = Depends(get_db)
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return khata_service.list_customers_with_households(db, shop.id)


@app.get("/api/khata/customers/{customer_id}/household")
def get_household(
    customer_id: int,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return khata_service.get_customer_household_view(db, shop.id, customer_id)


@app.post("/api/khata/udhaar")
def post_udhaar(
    payload: schemas.RecordUdhaarIn,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return khata_service.record_udhaar(
        db,
        shop.id,
        customer_id=payload.customer_id,
        customer_name=payload.customer_name,
        amount=payload.amount,
        txn_type=payload.txn_type,
        payment_mode=payload.payment_mode,
        note=payload.note,
    )


@app.post("/api/khata/relatives")
def link_relative(
    payload: schemas.LinkRelativeIn,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return khata_service.link_customer_relative(
        db,
        shop.id,
        parent_customer_id=payload.parent_customer_id,
        parent_name=payload.parent_name,
        relative_customer_id=payload.relative_customer_id,
        relative_name=payload.relative_name,
        relation_label=payload.relation_label,
        phone=payload.phone,
    )


@app.post("/api/khata/contacts")
def save_contact(
    payload: schemas.SaveContactIn,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return khata_service.save_customer_contact(
        db,
        shop.id,
        customer_id=payload.customer_id,
        customer_name=payload.customer_name,
        phone=payload.phone,
    )


@app.get("/api/khata/reminders")
def get_reminders(
    shop_id: Optional[int] = None, db: Session = Depends(get_db)
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return khata_service.get_udhaar_reminders(db, shop.id)


@app.post("/api/khata/reminders/{reminder_id}/resolve")
def resolve_reminder_route(
    reminder_id: int,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return khata_service.resolve_reminder(db, shop.id, reminder_id=reminder_id)


@app.get("/api/suppliers")
def list_suppliers_route(
    shop_id: Optional[int] = None, db: Session = Depends(get_db)
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return khata_service.list_suppliers(db, shop.id)


# ---------------------------------------------------------------------------
# Phase 2: Wispr Flow Voice, Gemini Brain, 3-Mode Vision, Translate & Market
# ---------------------------------------------------------------------------


@app.post("/api/voice/transcribe")
async def voice_transcribe(
    file: UploadFile = File(...),
    language: Optional[str] = Form(default=None),
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    audio_bytes = await file.read()
    return wispr_client.transcribe_audio_wav(
        db, shop.id, audio_bytes, language=language
    )


@app.post("/api/voice/command")
def voice_command(
    payload: schemas.VoiceCommandIn,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return gemini_agent.process_voice_command(
        db,
        shop.id,
        transcript=payload.transcript,
        session_id=payload.session_id,
        language=payload.language,
    )


@app.post("/api/voice/audio-command")
async def voice_audio_command(
    file: UploadFile = File(...),
    session_id: Optional[str] = Form(default=None),
    language: Optional[str] = Form(default=None),
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    audio_bytes = await file.read()
    stt = wispr_client.transcribe_audio_wav(
        db, shop.id, audio_bytes, language=language
    )
    if stt["status"] != "ok":
        return {
            "status": stt["status"],
            "missing_key": stt.get("missing_key"),
            "message": stt.get("message"),
            "session_id": session_id or "",
            "transcript": None,
            "latency_ms": stt.get("latency_ms", 0),
            "spoken_reply": stt.get("message") or "Voice transcription unavailable.",
            "action_taken": stt["status"],
            "needs_confirmation": False,
            "pending_action_id": None,
            "clarification_question": None,
            "ui_action": {"navigate": None, "filter": None, "highlight_id": None},
            "bill_preview": None,
            "tool_trace": [],
        }

    transcript = stt.get("transcript") or ""
    if not transcript.strip():
        return {
            "status": "error",
            "message": "No speech detected in audio. Please try speaking again.",
            "session_id": session_id or "",
            "transcript": "",
            "latency_ms": stt.get("latency_ms", 0),
            "spoken_reply": "Awaaz samajh nahi aayi, kripya dubara bolein.",
            "action_taken": "empty_transcript",
            "needs_confirmation": False,
            "pending_action_id": None,
            "clarification_question": None,
            "ui_action": {"navigate": None, "filter": None, "highlight_id": None},
            "bill_preview": None,
            "tool_trace": [],
        }

    return gemini_agent.process_voice_command(
        db,
        shop.id,
        transcript=transcript,
        session_id=session_id,
        language=language,
        stt_latency_ms=int(stt.get("latency_ms") or 0),
    )


@app.post("/api/voice/confirm")
def voice_confirm(
    payload: schemas.VoiceConfirmIn,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return gemini_agent.confirm_pending_action(
        db,
        shop.id,
        pending_action_id=payload.pending_action_id,
        approved=payload.approved,
    )


@app.post("/api/vision/scan-packet")
async def vision_scan_packet(file: UploadFile = File(...)):
    image_bytes = await file.read()
    return gemini_vision.scan_packet(image_bytes, mime_type=file.content_type)


@app.post("/api/vision/scan-supplier-bill")
async def vision_scan_supplier_bill(file: UploadFile = File(...)):
    image_bytes = await file.read()
    return gemini_vision.scan_supplier_bill(image_bytes, mime_type=file.content_type)


@app.post("/api/vision/scan-parchi")
async def vision_scan_parchi(
    file: UploadFile = File(...),
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    image_bytes = await file.read()
    return gemini_vision.scan_customer_parchi(
        db, shop.id, image_bytes, mime_type=file.content_type
    )


@app.post("/api/translate")
def translate_text(payload: schemas.TranslateIn):
    return gemini_agent.translate_bol_chaal(
        text=payload.text,
        target_language=payload.target_language,
        source_language=payload.source_language,
    )


@app.post("/api/market/check-prices")
def market_check_prices(
    payload: Optional[schemas.MarketPriceCheckIn] = None,
    shop_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    return market_price_service.check_market_prices(
        db,
        shop.id,
        product_ids=payload.product_ids if payload else None,
        product_names=payload.product_names if payload else None,
    )


# ---------------------------------------------------------------------------
# Free Zero-Key Pan-India Male & Female Neural TTS
# ---------------------------------------------------------------------------


@app.get("/api/tts/voices")
def get_tts_voices():
    return tts_service.list_supported_voices()


@app.post("/api/tts")
async def synthesize_tts(payload: schemas.TtsRequestIn) -> Response:
    audio_bytes, selected_voice, engine_name = await tts_service.synthesize_speech_with_meta(
        text=payload.text,
        language=payload.language,
        gender=payload.gender,
        rate=payload.rate,
    )
    return Response(
        content=audio_bytes,
        media_type="audio/mpeg",
        headers={
            "X-TTS-Voice": selected_voice,
            "X-TTS-Engine": engine_name,
            "Cache-Control": "no-store",
        },
    )
