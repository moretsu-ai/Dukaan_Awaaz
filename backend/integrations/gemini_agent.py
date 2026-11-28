"""Gemini 2.5 Flash Voice Brain, strict Function Calling router, multi-turn sessions & Bol-Chaal."""

from __future__ import annotations

import json
import time
import uuid
from datetime import date
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.integrations.key_status import get_gemini_api_key
from backend.models import Bill, Customer, Product
from backend.services import (
    inventory_service,
    khata_service,
    ledger_service,
    shop_service,
)
from backend.services.common import ServiceError, resolve_customer, resolve_product, round_money

GEMINI_MODEL = "gemini-2.5-flash"
LARGE_CREDIT_THRESHOLD = 2000.0
LARGE_WASTAGE_THRESHOLD = 2000.0

VALID_UI_ROUTES = {
    "/dashboard",
    "/khata",
    "/stock",
    "/translate",
    "/scanner",
    "/settings",
}

# In-memory multi-turn conversation & pending confirmation stores
_SESSIONS: dict[str, dict[str, Any]] = {}
_PENDING_CONFIRMATIONS: dict[str, dict[str, Any]] = {}

LANGUAGE_NAME_MAP: dict[str, str] = {
    "hi-IN": "Hindi / Hinglish",
    "en-IN": "Indian English",
    "ta-IN": "Tamil",
    "te-IN": "Telugu",
    "bn-IN": "Bengali",
    "mr-IN": "Marathi",
    "gu-IN": "Gujarati",
    "kn-IN": "Kannada",
    "ml-IN": "Malayalam",
    "pa-IN": "Punjabi",
    "or-IN": "Odia",
    "ur-IN": "Urdu",
    "as-IN": "Assamese",
}


def clear_agent_state() -> None:
    """Clear in-memory sessions and pending confirmations (useful in tests)."""
    _SESSIONS.clear()
    _PENDING_CONFIRMATIONS.clear()


def _create_gemini_client(api_key: str):
    """Instantiate Google GenAI client (isolated helper for clean unit-test mocking)."""
    from google import genai

    return genai.Client(api_key=api_key)


def _json_safe(obj: Any) -> Any:
    """Recursively convert ORM objects, dates, and decimals into JSON-serializable primitives."""
    if obj is None or isinstance(obj, (str, int, float, bool)):
        return obj
    if isinstance(obj, date):
        return obj.isoformat()
    if isinstance(obj, dict):
        return {str(k): _json_safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_json_safe(v) for v in obj]
    if hasattr(obj, "__table__"):
        return {
            col.name: _json_safe(getattr(obj, col.name))
            for col in obj.__table__.columns
        }
    return str(obj)


def _build_bill_preview(db: Session, shop_id: int, bill_id: int) -> Optional[dict[str, Any]]:
    """Read-only bill preview builder for printable receipt modal."""
    bill = db.scalar(select(Bill).where(Bill.shop_id == shop_id, Bill.id == bill_id))
    if bill is None:
        return None
    customer_name = None
    if bill.customer_id is not None:
        cust = db.scalar(select(Customer).where(Customer.id == bill.customer_id))
        if cust is not None:
            customer_name = cust.name
    return {
        "bill_id": bill.id,
        "bill_number": bill.bill_number,
        "source": bill.source,
        "customer_id": bill.customer_id,
        "customer_name": customer_name,
        "payment_mode": bill.payment_mode,
        "cash_amount": bill.cash_amount,
        "upi_amount": bill.upi_amount,
        "credit_amount": bill.credit_amount,
        "subtotal": bill.subtotal,
        "discount_total": bill.discount_total,
        "grand_total": bill.grand_total,
        "printed": bill.printed,
        "items": [
            {
                "product_name": it.product_name,
                "quantity": it.quantity,
                "unit": it.unit,
                "unit_price": it.unit_price,
                "discount_amount": it.discount_amount,
                "line_total": it.line_total,
                "clearance_applied": it.clearance_applied,
                "clearance_note": it.clearance_note,
            }
            for it in bill.items
        ],
    }


def _build_tool_declarations():
    """Return strict Google GenAI FunctionDeclaration tool schemas mapped to Phase 1 services."""
    from google.genai import types

    declarations = [
        types.FunctionDeclaration(
            name="create_bill_and_record_sales",
            description=(
                "Create a bill and record one or more product sales using FEFO/FIFO stock deduction. "
                "Omit unit_price to use the shop's persistent saved selling price. "
                "Supports cash, upi, credit, or mixed payment splits."
            ),
            parameters={
                "type": "OBJECT",
                "properties": {
                    "items": {
                        "type": "ARRAY",
                        "description": "List of items sold.",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "product_name": {"type": "STRING"},
                                "quantity": {"type": "NUMBER"},
                                "unit_price": {"type": "NUMBER"},
                            },
                            "required": ["product_name", "quantity"],
                        },
                    },
                    "customer_name": {"type": "STRING"},
                    "payment_mode": {
                        "type": "STRING",
                        "enum": ["cash", "upi", "credit", "mixed"],
                    },
                    "cash_amount": {"type": "NUMBER"},
                    "upi_amount": {"type": "NUMBER"},
                    "credit_amount": {"type": "NUMBER"},
                    "notes": {"type": "STRING"},
                },
                "required": ["items"],
            },
        ),
        types.FunctionDeclaration(
            name="record_udhaar",
            description="Record customer credit given (udhaar) or udhaar repayment received.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "customer_name": {"type": "STRING"},
                    "amount": {"type": "NUMBER"},
                    "txn_type": {
                        "type": "STRING",
                        "enum": ["credit_given", "payment_received"],
                    },
                    "payment_mode": {
                        "type": "STRING",
                        "enum": ["cash", "upi", "credit"],
                    },
                    "note": {"type": "STRING"},
                },
                "required": ["customer_name", "amount", "txn_type"],
            },
        ),
        types.FunctionDeclaration(
            name="link_customer_relative",
            description="Link a family member/relative (e.g., Mohan as ladka of Mukesh) to a primary customer.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "parent_name": {"type": "STRING"},
                    "relative_name": {"type": "STRING"},
                    "relation_label": {"type": "STRING"},
                    "phone": {"type": "STRING"},
                },
                "required": ["parent_name", "relative_name", "relation_label"],
            },
        ),
        types.FunctionDeclaration(
            name="get_customer_household_view",
            description="Get exact individual and household udhaar/payment totals for a customer and their linked relatives.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "customer_name": {"type": "STRING"},
                },
                "required": ["customer_name"],
            },
        ),
        types.FunctionDeclaration(
            name="save_customer_contact",
            description="Save or update a customer's phone number.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "customer_name": {"type": "STRING"},
                    "phone": {"type": "STRING"},
                },
                "required": ["customer_name", "phone"],
            },
        ),
        types.FunctionDeclaration(
            name="get_udhaar_reminders",
            description="List all customers who owe pending udhaar and active reminders.",
            parameters={"type": "OBJECT", "properties": {}},
        ),
        types.FunctionDeclaration(
            name="record_wastage",
            description="Log spoiled, damaged, or expired stock wastage (deducts oldest batch first and lowers net profit).",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "product_name": {"type": "STRING"},
                    "quantity": {"type": "NUMBER"},
                    "reason": {"type": "STRING"},
                    "note": {"type": "STRING"},
                },
                "required": ["product_name", "quantity"],
            },
        ),
        types.FunctionDeclaration(
            name="get_pnl_summary",
            description="Fetch shop Profit & Loss, cash/UPI/credit breakdown, Galla Cash, and total udhaar.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "period": {
                        "type": "STRING",
                        "enum": ["day", "week", "month"],
                    }
                },
            },
        ),
        types.FunctionDeclaration(
            name="get_inventory_intelligence",
            description="Inspect current inventory quantities, batch splits (e.g., 5 old + 20 new), low-stock items, and expiring/expired batches.",
            parameters={"type": "OBJECT", "properties": {}},
        ),
        types.FunctionDeclaration(
            name="set_clearance_offer",
            description="Apply a clearance discount percentage to a near-expiry product batch (<= 30 days to expiry). Strictly blocked for expired batches.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "product_name": {"type": "STRING"},
                    "discount_pct": {"type": "NUMBER"},
                },
                "required": ["product_name", "discount_pct"],
            },
        ),
        types.FunctionDeclaration(
            name="create_reminder",
            description="Create a shop reminder for supplier delivery, udhaar follow-up, or general tasks.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "message": {"type": "STRING"},
                    "reminder_type": {
                        "type": "STRING",
                        "enum": ["udhaar", "reorder", "expiry", "general"],
                    },
                    "customer_name": {"type": "STRING"},
                    "due_date": {
                        "type": "STRING",
                        "description": "Optional YYYY-MM-DD date",
                    },
                },
                "required": ["message"],
            },
        ),
        types.FunctionDeclaration(
            name="navigate_ui",
            description="Navigate the DukaanAwaaz UI to a specific screen when the user asks to open a page (e.g., 'Khata kholo', 'Stock dikhao', 'Scanner kholo').",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "route": {
                        "type": "STRING",
                        "enum": [
                            "/dashboard",
                            "/khata",
                            "/stock",
                            "/translate",
                            "/scanner",
                            "/settings",
                        ],
                    },
                    "filter": {"type": "STRING"},
                    "highlight_id": {"type": "INTEGER"},
                },
                "required": ["route"],
            },
        ),
        types.FunctionDeclaration(
            name="ask_clarification",
            description=(
                "Ask a concise clarifying question when crucial info is missing (such as an unnamed relative like "
                "'Mukesh ka ladka' when no relative is linked yet). Save pending_intent_json so the next turn completes the action."
            ),
            parameters={
                "type": "OBJECT",
                "properties": {
                    "question": {"type": "STRING"},
                    "pending_intent_json": {"type": "STRING"},
                },
                "required": ["question", "pending_intent_json"],
            },
        ),
        types.FunctionDeclaration(
            name="prompt_print_bill",
            description="Attach a bill preview receipt and ask the shopkeeper if they want to print it.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "bill_id": {"type": "INTEGER"},
                },
                "required": ["bill_id"],
            },
        ),
    ]
    return types.Tool(function_declarations=declarations)


def _build_system_instruction(db: Session, shop_id: int, language: str) -> str:
    """Construct rich shop-aware system prompt for Gemini 2.5 Flash."""
    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    products = list(db.scalars(select(Product).where(Product.shop_id == shop.id)).all())
    customers = list(db.scalars(select(Customer).where(Customer.shop_id == shop.id)).all())

    prod_lines = ", ".join(
        f"{p.name} (₹{p.default_selling_price}/{p.unit}; aliases: {p.hindi_aliases})"
        for p in products[:40]
    )
    cust_lines = ", ".join(
        f"{c.name}" + (f" [{c.relation_label} of id={c.parent_customer_id}]" if c.parent_customer_id else "")
        for c in customers[:40]
    )
    lang_label = LANGUAGE_NAME_MAP.get(language, language)

    return (
        f"You are DukaanAwaaz AI, a concise, accurate voice ledger assistant for '{shop.name}' "
        f"(owner: {shop.owner_name}). Reply concisely in {lang_label} (1-2 short natural sentences suitable for TTS).\n"
        "STRICT RULES:\n"
        "1. NEVER invent numbers, balances, or SQL. Always call the provided tools for every lookup or mutation.\n"
        "2. When recording sales, call create_bill_and_record_sales using saved products. Omit unit_price unless user specifies a custom price. "
        "After creating a bill, call prompt_print_bill(bill_id) so the shopkeeper can print the receipt.\n"
        "3. Relative Khata rule: If the user mentions an unnamed relative (e.g. 'Mukesh ka ladka') and no matching linked relative exists, "
        "call ask_clarification(question='Mukesh ke ladke ka naam kya hai?', pending_intent_json=...) BEFORE recording the sale/udhaar. "
        "When the user answers with the name on the next turn, call link_customer_relative AND complete the pending sale/udhaar.\n"
        "4. UI Navigation rule: If the user says 'Khata kholo', 'Stock dikhao', 'Dashboard kholo', 'Scanner kholo', 'Translate kholo', or 'Settings kholo', "
        "call navigate_ui with the exact route.\n"
        f"Known products: {prod_lines or 'None'}.\n"
        f"Known customers: {cust_lines or 'None'}."
    )


def _check_confirmation_required(
    db: Session, shop_id: int, tool_name: str, args: dict[str, Any]
) -> Optional[str]:
    """Return a spoken confirmation question if the action requires explicit owner approval."""
    if tool_name == "record_udhaar":
        txn_type = args.get("txn_type", "credit_given")
        amount = float(args.get("amount") or 0)
        if txn_type == "credit_given" and amount > LARGE_CREDIT_THRESHOLD:
            cust = args.get("customer_name") or "customer"
            return (
                f"Kya aap {cust} ke khate mein ₹{round_money(amount):g} ka bada udhaar "
                f"darj karna chahte hain? Confirm karein."
            )

    if tool_name == "create_bill_and_record_sales":
        payment_mode = str(args.get("payment_mode") or "cash")
        credit_amount = float(args.get("credit_amount") or 0)
        if payment_mode == "credit" and credit_amount == 0:
            est_total = 0.0
            for item in args.get("items") or []:
                qty = float(item.get("quantity") or 0)
                price = item.get("unit_price")
                if price is None:
                    prod = resolve_product(db, shop_id, product_name=item.get("product_name"))
                    price = prod.default_selling_price if prod else 0.0
                est_total += qty * float(price)
            credit_amount = est_total
        if credit_amount > LARGE_CREDIT_THRESHOLD:
            cust = args.get("customer_name") or "customer"
            return (
                f"Is bill mein {cust} par ₹{round_money(credit_amount):g} ka bada udhaar hai. "
                f"Kya aap isse confirm karna chahte hain?"
            )

    if tool_name == "record_wastage":
        prod = resolve_product(db, shop_id, product_name=args.get("product_name"))
        qty = float(args.get("quantity") or 0)
        if prod is not None and prod.batches:
            est_cost = prod.batches[0].cost_price
            est_loss = round_money(qty * est_cost)
            if est_loss > LARGE_WASTAGE_THRESHOLD:
                return (
                    f"{prod.name} ka {qty:g} {prod.unit} nuksaan (~₹{est_loss:g}) darj karne se pehle confirm karein?"
                )

    return None


def _execute_service_tool(
    db: Session,
    shop_id: int,
    tool_name: str,
    args: dict[str, Any],
    *,
    actor: str = "voice_agent",
) -> dict[str, Any]:
    """Dispatch a validated Gemini function call to backend/services/* ONLY."""
    if tool_name == "create_bill_and_record_sales":
        res = ledger_service.create_bill_and_record_sales(
            db,
            shop_id,
            items=list(args.get("items") or []),
            source="voice",
            customer_name=args.get("customer_name"),
            payment_mode=str(args.get("payment_mode") or "cash"),
            cash_amount=args.get("cash_amount"),
            upi_amount=args.get("upi_amount"),
            credit_amount=args.get("credit_amount"),
            notes=args.get("notes"),
            actor=actor,
        )
        return _json_safe(res)

    if tool_name == "record_udhaar":
        res = khata_service.record_udhaar(
            db,
            shop_id,
            customer_name=args.get("customer_name"),
            amount=float(args["amount"]),
            txn_type=str(args.get("txn_type") or "credit_given"),
            payment_mode=args.get("payment_mode"),
            note=args.get("note"),
            actor=actor,
        )
        return _json_safe(res)

    if tool_name == "link_customer_relative":
        res = khata_service.link_customer_relative(
            db,
            shop_id,
            parent_name=args.get("parent_name"),
            relative_name=str(args["relative_name"]),
            relation_label=str(args.get("relation_label") or "ladka"),
            phone=args.get("phone"),
            actor=actor,
        )
        return _json_safe(res)

    if tool_name == "get_customer_household_view":
        cust = resolve_customer(db, shop_id, customer_name=args.get("customer_name"))
        if cust is None:
            raise ServiceError(
                f"Customer '{args.get('customer_name')}' not found.", status_code=404
            )
        return _json_safe(
            khata_service.get_customer_household_view(db, shop_id, cust.id)
        )

    if tool_name == "save_customer_contact":
        res = khata_service.save_customer_contact(
            db,
            shop_id,
            customer_name=args.get("customer_name"),
            phone=str(args["phone"]),
            actor=actor,
        )
        return _json_safe(res)

    if tool_name == "get_udhaar_reminders":
        return _json_safe(khata_service.get_udhaar_reminders(db, shop_id))

    if tool_name == "record_wastage":
        res = inventory_service.record_wastage(
            db,
            shop_id,
            product_name=args.get("product_name"),
            quantity=float(args["quantity"]),
            reason=str(args.get("reason") or "spoiled"),
            note=args.get("note"),
            actor=actor,
        )
        return _json_safe(res)

    if tool_name == "get_pnl_summary":
        period = str(args.get("period") or "day")
        if period not in ("day", "week", "month"):
            period = "day"
        return _json_safe(
            ledger_service.get_pnl_summary(db, shop_id, period=period)  # type: ignore[arg-type]
        )

    if tool_name == "get_inventory_intelligence":
        return _json_safe(inventory_service.get_inventory_intelligence(db, shop_id))

    if tool_name == "set_clearance_offer":
        prod = resolve_product(db, shop_id, product_name=args.get("product_name"))
        if prod is None:
            raise ServiceError(
                f"Product '{args.get('product_name')}' not found.", status_code=404
            )
        res = inventory_service.set_clearance_offer(
            db,
            shop_id,
            product_id=prod.id,
            discount_pct=float(args["discount_pct"]),
            actor=actor,
        )
        return _json_safe(res)

    if tool_name == "create_reminder":
        due_raw = args.get("due_date")
        parsed_due = date.fromisoformat(due_raw) if due_raw else None
        res = khata_service.create_reminder(
            db,
            shop_id,
            message=str(args["message"]),
            reminder_type=str(args.get("reminder_type") or "general"),
            customer_name=args.get("customer_name"),
            due_date=parsed_due,
            actor=actor,
        )
        return _json_safe(res)

    raise ServiceError(f"Unknown tool: {tool_name}", status_code=400)


def _extract_function_calls(response: Any) -> list[tuple[str, dict[str, Any]]]:
    """Extract (name, args_dict) pairs cleanly from a google-genai GenerateContentResponse."""
    fcs = getattr(response, "function_calls", None)
    if fcs:
        out: list[tuple[str, dict[str, Any]]] = []
        for fc in fcs:
            raw_args = getattr(fc, "args", None) or {}
            out.append((fc.name, dict(raw_args)))
        return out

    candidates = getattr(response, "candidates", None) or []
    out = []
    for cand in candidates:
        content = getattr(cand, "content", None)
        parts = getattr(content, "parts", None) or []
        for part in parts:
            fc = getattr(part, "function_call", None)
            if fc and getattr(fc, "name", None):
                raw_args = getattr(fc, "args", None) or {}
                out.append((fc.name, dict(raw_args)))
    return out


def _extract_text(response: Any) -> str:
    """Safely extract text reply from a google-genai response."""
    try:
        txt = getattr(response, "text", None)
        if txt:
            return str(txt).strip()
    except Exception:
        pass
    candidates = getattr(response, "candidates", None) or []
    for cand in candidates:
        content = getattr(cand, "content", None)
        parts = getattr(content, "parts", None) or []
        chunks = [str(p.text).strip() for p in parts if getattr(p, "text", None)]
        if chunks:
            return " ".join(chunks)
    return ""


def _action_label_from_tool(tool_name: str) -> str:
    mapping = {
        "create_bill_and_record_sales": "record_sale",
        "record_udhaar": "record_udhaar",
        "link_customer_relative": "link_relative",
        "get_customer_household_view": "household_khata",
        "save_customer_contact": "save_contact",
        "get_udhaar_reminders": "udhaar_reminders",
        "record_wastage": "record_wastage",
        "get_pnl_summary": "pnl_summary",
        "get_inventory_intelligence": "inventory_check",
        "set_clearance_offer": "set_clearance",
        "create_reminder": "create_reminder",
        "navigate_ui": "navigate_ui",
        "ask_clarification": "clarification",
        "prompt_print_bill": "prompt_print_bill",
    }
    return mapping.get(tool_name, tool_name)


def process_voice_command(
    db: Session,
    shop_id: int,
    *,
    transcript: str,
    session_id: Optional[str] = None,
    language: Optional[str] = None,
    stt_latency_ms: int = 0,
) -> dict[str, Any]:
    """Run Gemini 2.5 Flash tool-calling loop over a transcript with multi-turn & confirmation support."""
    resolved_session_id = (session_id or "").strip() or str(uuid.uuid4())
    clean_transcript = (transcript or "").strip()

    if not clean_transcript:
        raise ServiceError("Transcript cannot be empty.", status_code=400)

    api_key = get_gemini_api_key()
    if not api_key:
        return {
            "status": "key_not_set",
            "missing_key": "GEMINI_API_KEY",
            "message": "GEMINI_API_KEY is not set. Add it in .env to enable Gemini voice reasoning.",
            "session_id": resolved_session_id,
            "transcript": clean_transcript,
            "latency_ms": stt_latency_ms,
            "spoken_reply": "GEMINI_API_KEY set nahi hai. Kripya .env mein key add karein ya manual screen use karein.",
            "action_taken": "key_not_set",
            "needs_confirmation": False,
            "pending_action_id": None,
            "clarification_question": None,
            "ui_action": {"navigate": None, "filter": None, "highlight_id": None},
            "bill_preview": None,
            "tool_trace": [],
        }

    from google.genai import types

    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    target_lang = language or shop.language or "hi-IN"
    session = _SESSIONS.setdefault(
        resolved_session_id,
        {"turns": [], "pending_clarification": None},
    )

    t0 = time.perf_counter()
    tool_trace: list[dict[str, Any]] = []
    ui_action: dict[str, Any] = {"navigate": None, "filter": None, "highlight_id": None}
    bill_preview: Optional[dict[str, Any]] = None
    action_taken = "conversation"
    clarification_question: Optional[str] = None

    # Build conversation contents including previous turns & pending clarification context
    contents: list[Any] = []
    for past in session["turns"][-6:]:
        contents.append(
            types.Content(role=past["role"], parts=[types.Part.from_text(text=past["text"])])
        )

    user_prompt = clean_transcript
    if session.get("pending_clarification"):
        pc = session["pending_clarification"]
        user_prompt = (
            f"User reply to previous clarification question ('{pc['question']}'): {clean_transcript}\n"
            f"Pending intent context JSON: {pc['pending_intent_json']}\n"
            "Now execute all required tools to complete the pending intent."
        )
    contents.append(
        types.Content(role="user", parts=[types.Part.from_text(text=user_prompt)])
    )

    client = _create_gemini_client(api_key)
    tool_config = types.GenerateContentConfig(
        system_instruction=_build_system_instruction(db, shop.id, target_lang),
        tools=[_build_tool_declarations()],
        temperature=0.1,
    )

    spoken_reply = ""
    try:
        for _round in range(6):
            response = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=contents,
                config=tool_config,
            )
            calls = _extract_function_calls(response)
            if not calls:
                spoken_reply = _extract_text(response)
                break

            # Append model turn (function calls) to contents
            model_parts = [
                types.Part.from_function_call(name=name, args=args)
                for name, args in calls
            ]
            contents.append(types.Content(role="model", parts=model_parts))

            response_parts: list[Any] = []
            stop_and_return_payload: Optional[dict[str, Any]] = None

            for tool_name, args in calls:
                # 1. Handle clarification tool
                if tool_name == "ask_clarification":
                    question = str(args.get("question") or "Kripya naam batayein?").strip()
                    pending_intent_json = str(args.get("pending_intent_json") or "{}")
                    session["pending_clarification"] = {
                        "question": question,
                        "pending_intent_json": pending_intent_json,
                    }
                    tool_trace.append(
                        {
                            "tool": tool_name,
                            "args": args,
                            "result": {"status": "clarification_requested"},
                        }
                    )
                    clarification_question = question
                    action_taken = "clarification"
                    spoken_reply = question
                    stop_and_return_payload = {
                        "status": "ok",
                        "session_id": resolved_session_id,
                        "transcript": clean_transcript,
                        "latency_ms": stt_latency_ms + int((time.perf_counter() - t0) * 1000),
                        "spoken_reply": question,
                        "action_taken": "clarification",
                        "needs_confirmation": False,
                        "pending_action_id": None,
                        "clarification_question": question,
                        "ui_action": ui_action,
                        "bill_preview": bill_preview,
                        "tool_trace": tool_trace,
                    }
                    break

                # 2. Handle UI navigation tool
                if tool_name == "navigate_ui":
                    route = str(args.get("route") or "/dashboard").strip()
                    if route not in VALID_UI_ROUTES:
                        route = "/dashboard"
                    ui_action = {
                        "navigate": route,
                        "filter": args.get("filter"),
                        "highlight_id": args.get("highlight_id"),
                    }
                    action_taken = "navigate_ui"
                    res_payload = {"navigated_to": route, "filter": ui_action["filter"]}
                    tool_trace.append({"tool": tool_name, "args": args, "result": res_payload})
                    response_parts.append(
                        types.Part.from_function_response(name=tool_name, response=res_payload)
                    )
                    continue

                # 3. Handle printable bill prompt tool
                if tool_name == "prompt_print_bill":
                    bid = int(args["bill_id"])
                    preview = _build_bill_preview(db, shop.id, bid)
                    if preview is None:
                        res_payload = {"error": f"Bill {bid} not found"}
                    else:
                        bill_preview = preview
                        res_payload = {
                            "bill_id": bid,
                            "grand_total": preview["grand_total"],
                            "prompt": f"Kul ₹{preview['grand_total']:g} ka bill bana. Print karna hai ya nahi?",
                        }
                    tool_trace.append({"tool": tool_name, "args": args, "result": res_payload})
                    response_parts.append(
                        types.Part.from_function_response(name=tool_name, response=res_payload)
                    )
                    continue

                # 4. Enforce confirmation gate BEFORE mutating DB
                confirm_q = _check_confirmation_required(db, shop.id, tool_name, args)
                if confirm_q is not None:
                    pending_id = str(uuid.uuid4())
                    _PENDING_CONFIRMATIONS[pending_id] = {
                        "shop_id": shop.id,
                        "session_id": resolved_session_id,
                        "tool_name": tool_name,
                        "args": args,
                        "question": confirm_q,
                        "transcript": clean_transcript,
                    }
                    tool_trace.append(
                        {
                            "tool": tool_name,
                            "args": args,
                            "result": {
                                "status": "confirmation_required",
                                "pending_action_id": pending_id,
                            },
                        }
                    )
                    stop_and_return_payload = {
                        "status": "ok",
                        "session_id": resolved_session_id,
                        "transcript": clean_transcript,
                        "latency_ms": stt_latency_ms + int((time.perf_counter() - t0) * 1000),
                        "spoken_reply": confirm_q,
                        "action_taken": "confirmation_required",
                        "needs_confirmation": True,
                        "pending_action_id": pending_id,
                        "clarification_question": None,
                        "ui_action": ui_action,
                        "bill_preview": bill_preview,
                        "tool_trace": tool_trace,
                    }
                    break

                # 5. Execute validated service tool
                try:
                    result = _execute_service_tool(
                        db, shop.id, tool_name, args, actor="voice_agent"
                    )
                    action_taken = _action_label_from_tool(tool_name)
                    # Clear pending clarification once a mutating action succeeds
                    if session.get("pending_clarification") and tool_name in (
                        "create_bill_and_record_sales",
                        "record_udhaar",
                        "link_customer_relative",
                    ):
                        session["pending_clarification"] = None
                    if tool_name == "create_bill_and_record_sales" and result.get("id"):
                        bill_preview = _build_bill_preview(db, shop.id, int(result["id"]))
                    tool_trace.append({"tool": tool_name, "args": args, "result": result})
                    response_parts.append(
                        types.Part.from_function_response(
                            name=tool_name, response={"result": result}
                        )
                    )
                except ServiceError as exc:
                    err_payload = {"error": exc.detail, "code": exc.code}
                    tool_trace.append({"tool": tool_name, "args": args, "result": err_payload})
                    response_parts.append(
                        types.Part.from_function_response(name=tool_name, response=err_payload)
                    )

            if stop_and_return_payload is not None:
                session["turns"].append({"role": "user", "text": clean_transcript})
                session["turns"].append(
                    {"role": "model", "text": stop_and_return_payload["spoken_reply"]}
                )
                return stop_and_return_payload

            contents.append(types.Content(role="user", parts=response_parts))
    except Exception as exc:
        latency_ms = stt_latency_ms + int((time.perf_counter() - t0) * 1000)
        return {
            "status": "error",
            "message": f"Gemini agent error: {exc}",
            "session_id": resolved_session_id,
            "transcript": clean_transcript,
            "latency_ms": latency_ms,
            "spoken_reply": "Maaf kijiye, voice command process karne mein dikkat aayi. Kripya dubara koshish karein.",
            "action_taken": "error",
            "needs_confirmation": False,
            "pending_action_id": None,
            "clarification_question": None,
            "ui_action": ui_action,
            "bill_preview": bill_preview,
            "tool_trace": tool_trace,
        }

    if not spoken_reply:
        if bill_preview is not None:
            spoken_reply = (
                f"Kul ₹{bill_preview['grand_total']:g} ka bill bana. Print karna hai ya nahi?"
            )
        elif ui_action["navigate"]:
            spoken_reply = f"{ui_action['navigate'].lstrip('/').title()} screen khol di gayi hai."
        else:
            spoken_reply = "Ho gaya!"

    session["turns"].append({"role": "user", "text": clean_transcript})
    session["turns"].append({"role": "model", "text": spoken_reply})

    total_latency_ms = stt_latency_ms + int((time.perf_counter() - t0) * 1000)
    return {
        "status": "ok",
        "session_id": resolved_session_id,
        "transcript": clean_transcript,
        "latency_ms": total_latency_ms,
        "spoken_reply": spoken_reply,
        "action_taken": action_taken,
        "needs_confirmation": False,
        "pending_action_id": None,
        "clarification_question": clarification_question,
        "ui_action": ui_action,
        "bill_preview": bill_preview,
        "tool_trace": tool_trace,
    }


def confirm_pending_action(
    db: Session,
    shop_id: int,
    *,
    pending_action_id: str,
    approved: bool = True,
) -> dict[str, Any]:
    """Execute or cancel a previously gated high-value/destructive voice action."""
    pending = _PENDING_CONFIRMATIONS.pop(pending_action_id, None)
    if pending is None or pending["shop_id"] != shop_id:
        raise ServiceError(
            "Pending confirmation action not found or already processed.",
            status_code=404,
            code="pending_action_not_found",
        )

    if not approved:
        return {
            "status": "ok",
            "session_id": pending["session_id"],
            "transcript": pending["transcript"],
            "latency_ms": 0,
            "spoken_reply": "Action cancel kar diya gaya hai.",
            "action_taken": "cancelled",
            "needs_confirmation": False,
            "pending_action_id": None,
            "clarification_question": None,
            "ui_action": {"navigate": None, "filter": None, "highlight_id": None},
            "bill_preview": None,
            "tool_trace": [],
        }

    t0 = time.perf_counter()
    tool_name = pending["tool_name"]
    args = pending["args"]
    result = _execute_service_tool(db, shop_id, tool_name, args, actor="voice_agent")

    bill_preview = None
    if tool_name == "create_bill_and_record_sales" and result.get("id"):
        bill_preview = _build_bill_preview(db, shop_id, int(result["id"]))
        spoken_reply = (
            f"Confirm ho gaya. Kul ₹{bill_preview['grand_total']:g} ka bill darj ho gaya. "
            "Print karna hai ya nahi?"
        )
    elif tool_name == "record_udhaar":
        spoken_reply = (
            f"Confirm ho gaya. {result['customer_name']} ke khate mein ₹{result['amount']:g} "
            f"darj ho gaya. Kul baaki ₹{result['outstanding_udhaar']:g} hai."
        )
    else:
        spoken_reply = "Action confirm aur complete ho gaya hai."

    return {
        "status": "ok",
        "session_id": pending["session_id"],
        "transcript": pending["transcript"],
        "latency_ms": int((time.perf_counter() - t0) * 1000),
        "spoken_reply": spoken_reply,
        "action_taken": _action_label_from_tool(tool_name),
        "needs_confirmation": False,
        "pending_action_id": None,
        "clarification_question": None,
        "ui_action": {"navigate": None, "filter": None, "highlight_id": None},
        "bill_preview": bill_preview,
        "tool_trace": [{"tool": tool_name, "args": args, "result": result}],
    }


def translate_bol_chaal(
    *,
    text: str,
    target_language: str,
    source_language: str = "auto",
) -> dict[str, Any]:
    """Pan-India Bol-Chaal shopkeeper-customer translator with graceful keyless guard."""
    clean_text = (text or "").strip()
    if not clean_text:
        raise ServiceError("Text to translate cannot be empty.", status_code=400)

    api_key = get_gemini_api_key()
    if not api_key:
        return {
            "status": "key_not_set",
            "missing_key": "GEMINI_API_KEY",
            "message": "GEMINI_API_KEY is not set. Add it in .env to use Bol-Chaal Pan-India translation.",
            "original_text": clean_text,
            "translated_text": None,
            "transliteration": None,
            "source_language": source_language,
            "target_language": target_language,
            "tts_lang_code": target_language,
        }

    from google.genai import types

    target_name = LANGUAGE_NAME_MAP.get(target_language, target_language)
    source_name = (
        "auto-detect"
        if source_language == "auto"
        else LANGUAGE_NAME_MAP.get(source_language, source_language)
    )

    prompt = (
        f"Translate the following Indian retail shop conversation from {source_name} to {target_name}.\n"
        f"Text: {clean_text}\n"
        "Return strict JSON with keys: "
        '{"detected_source_language": "...", "translated_text": "...", "transliteration": "..."}'
    )

    t0 = time.perf_counter()
    try:
        client = _create_gemini_client(api_key)
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.1,
            ),
        )
        raw = _extract_text(response)
        parsed = json.loads(raw)
        return {
            "status": "ok",
            "original_text": clean_text,
            "source_language": parsed.get("detected_source_language") or source_language,
            "target_language": target_language,
            "translated_text": str(parsed.get("translated_text") or "").strip(),
            "transliteration": str(parsed.get("transliteration") or "").strip(),
            "tts_lang_code": target_language,
            "latency_ms": int((time.perf_counter() - t0) * 1000),
        }
    except Exception as exc:
        return {
            "status": "error",
            "message": f"Translation failed: {exc}",
            "original_text": clean_text,
            "source_language": source_language,
            "target_language": target_language,
            "translated_text": None,
            "transliteration": None,
            "tts_lang_code": target_language,
        }
