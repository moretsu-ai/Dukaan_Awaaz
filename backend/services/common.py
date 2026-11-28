"""Shared utilities, exceptions, PIN hashing, resolvers, and audit logging."""

from __future__ import annotations

import hashlib
import hmac
import json
import re
import secrets
from datetime import date, datetime, timezone
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models import AuditLog, Customer, Product, utc_now


class ServiceError(Exception):
    """Domain validation error mapped cleanly to HTTP responses."""

    def __init__(
        self,
        detail: str,
        status_code: int = 400,
        code: str = "validation_error",
    ) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code
        self.code = code


def round_money(value: float) -> float:
    return round(float(value), 2)


def today_date() -> date:
    return datetime.now(timezone.utc).date()


def hash_pin(pin: str) -> str:
    """Hash a shop PIN using PBKDF2-HMAC-SHA256 with a random salt."""
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", pin.strip().encode("utf-8"), salt.encode("utf-8"), 120_000
    ).hex()
    return f"pbkdf2_sha256${salt}${digest}"


def verify_pin_hash(pin: str, stored_hash: str) -> bool:
    """Verify a plaintext PIN against a stored PBKDF2 hash."""
    parts = stored_hash.split("$")
    if len(parts) != 3 or parts[0] != "pbkdf2_sha256":
        return False
    _, salt, expected_digest = parts
    actual_digest = hashlib.pbkdf2_hmac(
        "sha256", pin.strip().encode("utf-8"), salt.encode("utf-8"), 120_000
    ).hex()
    return hmac.compare_digest(actual_digest, expected_digest)


def log_audit(
    db: Session,
    shop_id: Optional[int],
    action: str,
    entity_type: str,
    entity_id: Optional[int] = None,
    details: Optional[dict[str, Any]] = None,
    actor: str = "owner",
) -> AuditLog:
    """Record a structured audit log entry within the active transaction."""
    entry = AuditLog(
        shop_id=shop_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        actor=actor,
        details_json=json.dumps(details or {}, default=str, ensure_ascii=False),
        created_at=utc_now(),
    )
    db.add(entry)
    db.flush()
    return entry


_UNIT_TOKENS = {
    "g",
    "gm",
    "gms",
    "kg",
    "kgs",
    "l",
    "ltr",
    "ml",
    "pack",
    "packs",
    "pkt",
    "pcs",
    "pc",
    "piece",
    "pieces",
    "loaf",
    "bag",
}


def _tokenize_name(text: str) -> set[str]:
    tokens = {
        tok
        for tok in re.findall(r"[a-z0-9]+", text.lower())
        if len(tok) > 1 and tok not in _UNIT_TOKENS and not tok.isdigit()
    }
    return tokens


def resolve_product(
    db: Session,
    shop_id: int,
    product_id: Optional[int] = None,
    product_name: Optional[str] = None,
) -> Optional[Product]:
    """Find a product by ID, exact name, Hindi alias, or ranked fuzzy/token match."""
    if product_id is not None:
        product = db.scalar(
            select(Product).where(Product.shop_id == shop_id, Product.id == product_id)
        )
        return product

    if not product_name or not product_name.strip():
        return None

    needle = product_name.strip().lower()
    needle_tokens = _tokenize_name(needle)
    products = list(
        db.scalars(select(Product).where(Product.shop_id == shop_id)).all()
    )

    # 1. Exact name match
    for p in products:
        if p.name.strip().lower() == needle:
            return p

    # 2. Exact alias match
    for p in products:
        aliases = [a.strip().lower() for a in (p.hindi_aliases or "").split(",") if a.strip()]
        if needle in aliases:
            return p

    # 3. Ranked fuzzy substring + token overlap match
    best_product: Optional[Product] = None
    best_score = 0

    for p in products:
        pname = p.name.strip().lower()
        aliases = [a.strip().lower() for a in (p.hindi_aliases or "").split(",") if a.strip()]
        score = 0

        if pname in needle or needle in pname:
            score = max(score, 100 + len(pname))

        for alias in aliases:
            if alias in needle or needle in alias:
                score = max(score, 70 + len(alias))

        if needle_tokens:
            prod_tokens = _tokenize_name(pname)
            for alias in aliases:
                prod_tokens |= _tokenize_name(alias)
            overlap = needle_tokens & prod_tokens
            if overlap:
                score = max(score, 40 + len(overlap) * 20)

        if score > best_score:
            best_score = score
            best_product = p

    return best_product if best_score >= 60 else None


def resolve_customer(
    db: Session,
    shop_id: int,
    customer_id: Optional[int] = None,
    customer_name: Optional[str] = None,
) -> Optional[Customer]:
    """Find a customer by ID, exact name, or unambiguous case-insensitive match."""
    if customer_id is not None:
        return db.scalar(
            select(Customer).where(
                Customer.shop_id == shop_id, Customer.id == customer_id
            )
        )

    if not customer_name or not customer_name.strip():
        return None

    needle = customer_name.strip().lower()
    customers = list(
        db.scalars(select(Customer).where(Customer.shop_id == shop_id)).all()
    )

    for c in customers:
        if c.name.strip().lower() == needle:
            return c

    partial = [c for c in customers if needle in c.name.strip().lower()]
    if len(partial) == 1:
        return partial[0]

    return None
