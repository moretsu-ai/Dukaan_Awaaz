"""On-demand Indian retail market price / MRP check with graceful keyless guard."""

from __future__ import annotations

import json
import time
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.integrations.key_status import get_gemini_api_key
from backend.models import Product
from backend.services import inventory_service
from backend.services.common import round_money

GEMINI_MODEL = "gemini-2.5-flash"


def _create_gemini_client(api_key: str):
    """Instantiate Google GenAI client (isolated helper for clean unit-test mocking)."""
    from google import genai

    return genai.Client(api_key=api_key)


def check_market_prices(
    db: Session,
    shop_id: int,
    *,
    product_ids: Optional[list[int]] = None,
    product_names: Optional[list[str]] = None,
) -> dict[str, Any]:
    """Compare current shop prices against estimated Indian retail MRPs on demand."""
    if not get_gemini_api_key():
        return {
            "status": "key_not_set",
            "missing_key": "GEMINI_API_KEY",
            "message": "GEMINI_API_KEY is not set. Add it in .env to run on-demand market price checks.",
            "checked_count": 0,
            "alerts": [],
        }

    stmt = select(Product).where(Product.shop_id == shop_id).order_by(Product.name.asc())
    products = list(db.scalars(stmt).all())

    if product_ids:
        id_set = set(product_ids)
        products = [p for p in products if p.id in id_set]
    elif product_names:
        name_set = {n.strip().lower() for n in product_names if n.strip()}
        products = [p for p in products if p.name.strip().lower() in name_set]

    if not products:
        return {
            "status": "ok",
            "checked_count": 0,
            "alerts": [],
            "message": "No matching products found to check.",
        }

    sample = products[:20]
    catalog_payload = [
        {
            "product_id": p.id,
            "name": p.name,
            "unit": p.unit,
            "current_selling_price": p.default_selling_price,
            "mrp": p.mrp,
        }
        for p in sample
    ]

    prompt = (
        "You are an Indian retail grocery market analyst. Compare each product's current selling price "
        "against typical current Indian local kirana/mandi retail prices.\n"
        f"Products JSON: {json.dumps(catalog_payload, ensure_ascii=False)}\n"
        "Return strict JSON:\n"
        '{"items": [{"product_id": int, "product_name": string, '
        '"estimated_market_mrp": number, "direction": "up"|"down"|"stable", '
        '"recommendation": string}]}'
    )

    from google.genai import types

    t0 = time.perf_counter()
    try:
        api_key = get_gemini_api_key()
        assert api_key is not None
        client = _create_gemini_client(api_key)
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.1,
            ),
        )
        raw_text = (getattr(response, "text", None) or "").strip()
        parsed = json.loads(raw_text)
    except Exception as exc:
        return {
            "status": "error",
            "message": f"Market price check failed: {exc}",
            "checked_count": 0,
            "alerts": [],
        }

    product_by_id = {p.id: p for p in sample}
    alerts: list[dict[str, Any]] = []
    checked_ids: list[int] = []

    for row in parsed.get("items") or []:
        pid = row.get("product_id")
        prod = product_by_id.get(pid)
        if prod is None:
            continue
        checked_ids.append(prod.id)
        market_mrp = round_money(float(row.get("estimated_market_mrp") or prod.default_selling_price))
        current = round_money(prod.default_selling_price)
        diff = round_money(market_mrp - current)
        diff_pct = round((diff / current) * 100.0, 1) if current > 0 else 0.0
        direction = row.get("direction")
        if direction not in ("up", "down", "stable"):
            direction = "up" if diff > 0.5 else ("down" if diff < -0.5 else "stable")

        alerts.append(
            {
                "product_id": prod.id,
                "product_name": prod.name,
                "unit": prod.unit,
                "current_price": current,
                "estimated_market_mrp": market_mrp,
                "price_diff": diff,
                "price_diff_pct": diff_pct,
                "direction": direction,
                "recommendation": str(row.get("recommendation") or "Price is aligned with market."),
            }
        )

    # Stamp last_market_check_at strictly through backend/services/
    if checked_ids:
        inventory_service.mark_market_price_checked(db, shop_id, checked_ids, actor="voice_agent")

    return {
        "status": "ok",
        "checked_count": len(checked_ids),
        "latency_ms": int((time.perf_counter() - t0) * 1000),
        "alerts": alerts,
    }
