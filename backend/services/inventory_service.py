"""FEFO/FIFO batch inventory, restocking, wastage write-offs, clearance offers & intelligence."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Optional

from sqlalchemy import case, select
from sqlalchemy.orm import Session

from backend.models import Product, ProductBatch, Supplier, WastageLog, utc_now
from backend.services.common import (
    ServiceError,
    log_audit,
    resolve_product,
    round_money,
    today_date,
)

CLEARANCE_WINDOW_DAYS = 30


def _refresh_expired_flags(
    db: Session, shop_id: int, as_of: Optional[date] = None
) -> None:
    """Block any batches whose expiry_date is strictly before today."""
    ref_date = as_of or today_date()
    batches = db.scalars(
        select(ProductBatch).where(
            ProductBatch.shop_id == shop_id,
            ProductBatch.expiry_date.is_not(None),
        )
    ).all()
    changed = False
    for batch in batches:
        if batch.expiry_date and batch.expiry_date < ref_date:
            if not batch.is_blocked_expired:
                batch.is_blocked_expired = True
                changed = True
            if batch.clearance_discount_pct > 0:
                batch.clearance_discount_pct = 0.0
                batch.clearance_note = None
                changed = True
    if changed:
        db.flush()


def _format_qty(val: float) -> str:
    return str(int(val)) if float(val).is_integer() else f"{val:.2f}".rstrip("0").rstrip(".")


def add_product_batch(
    db: Session,
    shop_id: int,
    *,
    quantity: float,
    cost_price: float,
    product_id: Optional[int] = None,
    product_name: Optional[str] = None,
    hindi_aliases: str = "",
    unit: str = "pcs",
    default_selling_price: Optional[float] = None,
    mrp: Optional[float] = None,
    low_stock_threshold: float = 5.0,
    batch_label: Optional[str] = None,
    expiry_date: Optional[date] = None,
    received_at: Optional[datetime] = None,
    actor: str = "owner",
    commit: bool = True,
) -> dict[str, Any]:
    """Add a new stock batch (creating the product first if it does not exist)."""
    if quantity <= 0:
        raise ServiceError("Batch quantity must be greater than zero.", status_code=400)
    if cost_price < 0:
        raise ServiceError("Cost price cannot be negative.", status_code=400)

    product = resolve_product(
        db, shop_id, product_id=product_id, product_name=product_name
    )
    created_product = False
    if product is None:
        if not product_name or not product_name.strip():
            raise ServiceError(
                "Either an existing product_id or a product_name is required.",
                status_code=400,
            )
        selling_price = default_selling_price or mrp or round_money(cost_price * 1.2)
        if selling_price <= 0:
            selling_price = max(1.0, cost_price)
        product = Product(
            shop_id=shop_id,
            name=product_name.strip(),
            hindi_aliases=hindi_aliases.strip(),
            unit=unit.strip() or "pcs",
            default_selling_price=round_money(selling_price),
            mrp=round_money(mrp) if mrp is not None else round_money(selling_price),
            low_stock_threshold=float(low_stock_threshold),
        )
        db.add(product)
        db.flush()
        created_product = True
    else:
        if default_selling_price is not None and default_selling_price > 0:
            product.default_selling_price = round_money(default_selling_price)
        if mrp is not None and mrp > 0:
            product.mrp = round_money(mrp)
        if hindi_aliases.strip():
            existing = {
                a.strip().lower()
                for a in (product.hindi_aliases or "").split(",")
                if a.strip()
            }
            additions = [
                a.strip()
                for a in hindi_aliases.split(",")
                if a.strip() and a.strip().lower() not in existing
            ]
            if additions:
                product.hindi_aliases = (
                    f"{product.hindi_aliases}, {', '.join(additions)}".strip(", ")
                )

    existing_count = len(
        db.scalars(
            select(ProductBatch).where(ProductBatch.product_id == product.id)
        ).all()
    )
    resolved_label = (batch_label or "").strip() or f"Batch-{existing_count + 1}"
    ref_date = today_date()
    is_expired = bool(expiry_date is not None and expiry_date < ref_date)

    batch = ProductBatch(
        shop_id=shop_id,
        product_id=product.id,
        batch_label=resolved_label,
        qty_initial=float(quantity),
        qty_remaining=float(quantity),
        cost_price=round_money(cost_price),
        mrp=round_money(mrp) if mrp is not None else product.mrp,
        expiry_date=expiry_date,
        is_blocked_expired=is_expired,
        received_at=received_at or utc_now(),
    )
    db.add(batch)
    db.flush()

    log_audit(
        db,
        shop_id=shop_id,
        action="add_product_batch",
        entity_type="product_batch",
        entity_id=batch.id,
        details={
            "product_id": product.id,
            "product_name": product.name,
            "created_product": created_product,
            "batch_label": batch.batch_label,
            "quantity": batch.qty_initial,
            "cost_price": batch.cost_price,
            "expiry_date": str(batch.expiry_date) if batch.expiry_date else None,
        },
        actor=actor,
    )

    if commit:
        db.commit()
        db.refresh(product)
        db.refresh(batch)

    return {
        "product_id": product.id,
        "product_name": product.name,
        "created_product": created_product,
        "batch_id": batch.id,
        "batch_label": batch.batch_label,
        "qty_remaining": batch.qty_remaining,
        "cost_price": batch.cost_price,
        "mrp": batch.mrp,
        "expiry_date": batch.expiry_date,
        "is_blocked_expired": batch.is_blocked_expired,
    }


def bulk_restock_from_bill(
    db: Session,
    shop_id: int,
    *,
    items: list[dict[str, Any]],
    supplier_name: Optional[str] = None,
    bill_date: Optional[date] = None,
    actor: str = "owner",
) -> dict[str, Any]:
    """Bulk-add FIFO stock batches from a supplier bill without overwriting existing batches."""
    if not items:
        raise ServiceError("Supplier bill must include at least one item.", status_code=400)

    supplier_id: Optional[int] = None
    if supplier_name and supplier_name.strip():
        clean_supplier = supplier_name.strip()
        supplier = db.scalar(
            select(Supplier).where(
                Supplier.shop_id == shop_id, Supplier.name.ilike(clean_supplier)
            )
        )
        if supplier is None:
            supplier = Supplier(shop_id=shop_id, name=clean_supplier)
            db.add(supplier)
            db.flush()
        supplier_id = supplier.id

    added_batches: list[dict[str, Any]] = []
    date_tag = (bill_date or today_date()).isoformat()

    for idx, item in enumerate(items, start=1):
        label = item.get("batch_label") or f"New ({date_tag})"
        res = add_product_batch(
            db,
            shop_id,
            product_name=item["name"],
            quantity=float(item["quantity"]),
            unit=item.get("unit", "pcs"),
            cost_price=float(item["cost_price"]),
            mrp=item.get("mrp"),
            default_selling_price=item.get("selling_price") or item.get("mrp"),
            expiry_date=item.get("expiry_date"),
            batch_label=label,
            actor=actor,
            commit=False,
        )
        added_batches.append(res)

    log_audit(
        db,
        shop_id=shop_id,
        action="bulk_restock_from_bill",
        entity_type="supplier",
        entity_id=supplier_id,
        details={
            "supplier_name": supplier_name,
            "bill_date": date_tag,
            "items_count": len(added_batches),
            "batches": [
                {
                    "product_name": b["product_name"],
                    "batch_id": b["batch_id"],
                    "quantity": b["qty_remaining"],
                }
                for b in added_batches
            ],
        },
        actor=actor,
    )
    db.commit()

    return {
        "supplier_id": supplier_id,
        "supplier_name": supplier_name,
        "bill_date": date_tag,
        "batches_added": len(added_batches),
        "items": added_batches,
    }


def deduct_stock_fefo(
    db: Session,
    shop_id: int,
    product_id: int,
    quantity: float,
    *,
    as_of: Optional[date] = None,
    actor: str = "owner",
    commit: bool = True,
) -> list[dict[str, Any]]:
    """Deduct stock in strict FEFO/FIFO order, blocking expired batches.

    Ordering:
    1. Non-expired batches with earliest expiry_date first (NULL expiry last)
    2. Oldest received_at first (FIFO)
    3. Lowest batch id tie-breaker
    """
    if quantity <= 0:
        raise ServiceError("Deduction quantity must be greater than zero.", status_code=400)

    ref_date = as_of or today_date()
    _refresh_expired_flags(db, shop_id, as_of=ref_date)

    product = db.scalar(
        select(Product).where(Product.shop_id == shop_id, Product.id == product_id)
    )
    if product is None:
        raise ServiceError(f"Product {product_id} not found.", status_code=404)

    all_batches = db.scalars(
        select(ProductBatch)
        .where(
            ProductBatch.shop_id == shop_id,
            ProductBatch.product_id == product.id,
            ProductBatch.qty_remaining > 0,
        )
        .order_by(
            case((ProductBatch.expiry_date.is_(None), 1), else_=0),
            ProductBatch.expiry_date.asc(),
            ProductBatch.received_at.asc(),
            ProductBatch.id.asc(),
        )
    ).all()

    sellable_batches = [
        b
        for b in all_batches
        if not b.is_blocked_expired
        and (b.expiry_date is None or b.expiry_date >= ref_date)
    ]
    expired_qty = sum(
        b.qty_remaining
        for b in all_batches
        if b.is_blocked_expired or (b.expiry_date is not None and b.expiry_date < ref_date)
    )
    sellable_qty = sum(b.qty_remaining for b in sellable_batches)

    if sellable_qty + 1e-9 < quantity:
        msg = (
            f"Insufficient sellable stock for {product.name}. "
            f"Requested: {_format_qty(quantity)} {product.unit}, "
            f"Available: {_format_qty(sellable_qty)} {product.unit}."
        )
        if expired_qty > 0:
            msg += f" ({_format_qty(expired_qty)} {product.unit} blocked as expired.)"
        raise ServiceError(msg, status_code=400, code="insufficient_stock")

    remaining_to_deduct = float(quantity)
    allocations: list[dict[str, Any]] = []

    for batch in sellable_batches:
        if remaining_to_deduct <= 1e-9:
            break
        take = min(batch.qty_remaining, remaining_to_deduct)
        take = round(take, 4)
        batch.qty_remaining = round(max(0.0, batch.qty_remaining - take), 4)
        remaining_to_deduct = round(max(0.0, remaining_to_deduct - take), 4)
        allocations.append(
            {
                "batch_id": batch.id,
                "batch_label": batch.batch_label,
                "quantity": take,
                "unit_cost": batch.cost_price,
                "clearance_discount_pct": batch.clearance_discount_pct,
                "clearance_note": batch.clearance_note,
                "expiry_date": batch.expiry_date,
            }
        )

    db.flush()
    log_audit(
        db,
        shop_id=shop_id,
        action="deduct_stock_fefo",
        entity_type="product",
        entity_id=product.id,
        details={
            "product_name": product.name,
            "requested_qty": quantity,
            "allocations": [
                {
                    "batch_id": a["batch_id"],
                    "batch_label": a["batch_label"],
                    "quantity": a["quantity"],
                    "unit_cost": a["unit_cost"],
                }
                for a in allocations
            ],
        },
        actor=actor,
    )

    if commit:
        db.commit()

    return allocations


def record_wastage(
    db: Session,
    shop_id: int,
    *,
    quantity: float,
    product_id: Optional[int] = None,
    product_name: Optional[str] = None,
    reason: str = "spoiled",
    note: Optional[str] = None,
    batch_id: Optional[int] = None,
    created_at: Optional[datetime] = None,
    actor: str = "owner",
) -> dict[str, Any]:
    """Write off spoiled, damaged, or expired stock (oldest batch first) and log exact loss."""
    if quantity <= 0:
        raise ServiceError("Wastage quantity must be greater than zero.", status_code=400)

    product = resolve_product(
        db, shop_id, product_id=product_id, product_name=product_name
    )
    if product is None:
        raise ServiceError("Product not found for wastage write-off.", status_code=404)

    stmt = select(ProductBatch).where(
        ProductBatch.shop_id == shop_id,
        ProductBatch.product_id == product.id,
        ProductBatch.qty_remaining > 0,
    )
    if batch_id is not None:
        stmt = stmt.where(ProductBatch.id == batch_id)
    stmt = stmt.order_by(ProductBatch.received_at.asc(), ProductBatch.id.asc())

    batches = list(db.scalars(stmt).all())
    total_available = sum(b.qty_remaining for b in batches)
    if total_available + 1e-9 < quantity:
        raise ServiceError(
            f"Cannot write off {_format_qty(quantity)} {product.unit} of {product.name}; "
            f"only {_format_qty(total_available)} {product.unit} remaining in stock.",
            status_code=400,
        )

    remaining = float(quantity)
    created_logs: list[WastageLog] = []
    total_loss = 0.0
    ts = created_at or utc_now()

    for batch in batches:
        if remaining <= 1e-9:
            break
        take = round(min(batch.qty_remaining, remaining), 4)
        batch.qty_remaining = round(max(0.0, batch.qty_remaining - take), 4)
        remaining = round(max(0.0, remaining - take), 4)
        loss = round_money(take * batch.cost_price)
        total_loss = round_money(total_loss + loss)

        wlog = WastageLog(
            shop_id=shop_id,
            product_id=product.id,
            batch_id=batch.id,
            product_name=product.name,
            quantity=take,
            unit=product.unit,
            unit_cost=batch.cost_price,
            loss_amount=loss,
            reason=reason.strip() or "spoiled",
            note=note,
            created_at=ts,
        )
        db.add(wlog)
        db.flush()
        created_logs.append(wlog)

    log_audit(
        db,
        shop_id=shop_id,
        action="record_wastage",
        entity_type="wastage_log",
        entity_id=created_logs[0].id if created_logs else None,
        details={
            "product_id": product.id,
            "product_name": product.name,
            "quantity": quantity,
            "unit": product.unit,
            "total_loss_amount": total_loss,
            "reason": reason,
            "batches": [w.batch_id for w in created_logs],
        },
        actor=actor,
    )
    db.commit()

    return {
        "product_id": product.id,
        "product_name": product.name,
        "unit": product.unit,
        "total_quantity": quantity,
        "total_loss_amount": total_loss,
        "reason": reason,
        "wastage_logs": created_logs,
    }


def set_clearance_offer(
    db: Session,
    shop_id: int,
    *,
    product_id: int,
    discount_pct: float,
    batch_id: Optional[int] = None,
    as_of: Optional[date] = None,
    actor: str = "owner",
) -> dict[str, Any]:
    """Apply a clearance discount to a near-expiry batch; strictly reject expired batches (400)."""
    if discount_pct <= 0 or discount_pct > 90:
        raise ServiceError("Clearance discount must be between 1% and 90%.", status_code=400)

    ref_date = as_of or today_date()
    _refresh_expired_flags(db, shop_id, as_of=ref_date)

    product = db.scalar(
        select(Product).where(Product.shop_id == shop_id, Product.id == product_id)
    )
    if product is None:
        raise ServiceError(f"Product {product_id} not found.", status_code=404)

    if batch_id is not None:
        batch = db.scalar(
            select(ProductBatch).where(
                ProductBatch.shop_id == shop_id,
                ProductBatch.product_id == product.id,
                ProductBatch.id == batch_id,
            )
        )
        if batch is None:
            raise ServiceError(f"Batch {batch_id} not found for {product.name}.", status_code=404)
    else:
        batch = db.scalar(
            select(ProductBatch)
            .where(
                ProductBatch.shop_id == shop_id,
                ProductBatch.product_id == product.id,
                ProductBatch.qty_remaining > 0,
            )
            .order_by(
                case((ProductBatch.expiry_date.is_(None), 1), else_=0),
                ProductBatch.expiry_date.asc(),
                ProductBatch.received_at.asc(),
                ProductBatch.id.asc(),
            )
        )
        if batch is None:
            raise ServiceError(f"No remaining stock batch found for {product.name}.", status_code=400)

    # STRICT SAFETY GUARD: Expired batches can NEVER be placed on clearance
    if batch.is_blocked_expired or (
        batch.expiry_date is not None and batch.expiry_date < ref_date
    ):
        batch.is_blocked_expired = True
        db.commit()
        raise ServiceError(
            f"Batch '{batch.batch_label}' of {product.name} expired on {batch.expiry_date}. "
            "Clearance offers are blocked for expired goods — please write off as wastage.",
            status_code=400,
            code="expired_batch_blocked",
        )

    if batch.expiry_date is not None:
        days_left = (batch.expiry_date - ref_date).days
        if days_left > CLEARANCE_WINDOW_DAYS:
            raise ServiceError(
                f"Batch '{batch.batch_label}' expires in {days_left} days. "
                f"Clearance offers apply to batches expiring within {CLEARANCE_WINDOW_DAYS} days.",
                status_code=400,
                code="outside_clearance_window",
            )
        warning_label = f"Use before {batch.expiry_date.isoformat()}"
    else:
        warning_label = "Clearance offer active"

    batch.clearance_discount_pct = round_money(discount_pct)
    batch.clearance_note = warning_label
    product.clearance_discount_pct = round_money(discount_pct)
    product.clearance_note = warning_label

    discounted_price = round_money(
        product.default_selling_price * (1.0 - discount_pct / 100.0)
    )

    log_audit(
        db,
        shop_id=shop_id,
        action="set_clearance_offer",
        entity_type="product_batch",
        entity_id=batch.id,
        details={
            "product_id": product.id,
            "product_name": product.name,
            "batch_id": batch.id,
            "discount_pct": batch.clearance_discount_pct,
            "discounted_price": discounted_price,
            "warning_label": warning_label,
        },
        actor=actor,
    )
    db.commit()

    return {
        "product_id": product.id,
        "product_name": product.name,
        "batch_id": batch.id,
        "batch_label": batch.batch_label,
        "discount_pct": batch.clearance_discount_pct,
        "original_price": product.default_selling_price,
        "discounted_price": discounted_price,
        "expiry_date": batch.expiry_date,
        "warning_label": warning_label,
    }


def get_inventory_intelligence(
    db: Session, shop_id: int, as_of: Optional[date] = None
) -> dict[str, Any]:
    """Return full stock picture: total qty, batch split preview, low-stock, expiring <=30d & expired."""
    ref_date = as_of or today_date()
    _refresh_expired_flags(db, shop_id, as_of=ref_date)

    products = db.scalars(
        select(Product)
        .where(Product.shop_id == shop_id)
        .order_by(Product.name.asc())
    ).all()

    product_summaries: list[dict[str, Any]] = []
    low_stock_items: list[dict[str, Any]] = []
    expiring_soon_batches: list[dict[str, Any]] = []
    expired_blocked_batches: list[dict[str, Any]] = []

    for product in products:
        batches = list(
            db.scalars(
                select(ProductBatch)
                .where(
                    ProductBatch.shop_id == shop_id,
                    ProductBatch.product_id == product.id,
                )
                .order_by(
                    case((ProductBatch.expiry_date.is_(None), 1), else_=0),
                    ProductBatch.expiry_date.asc(),
                    ProductBatch.received_at.asc(),
                    ProductBatch.id.asc(),
                )
            ).all()
        )

        total_qty = 0.0
        sellable_qty = 0.0
        expired_qty = 0.0
        split_parts: list[str] = []
        serialized_batches: list[dict[str, Any]] = []
        earliest_expiry: Optional[date] = None

        for b in batches:
            days_to_expiry = (
                (b.expiry_date - ref_date).days if b.expiry_date is not None else None
            )
            is_expired = b.is_blocked_expired or (
                days_to_expiry is not None and days_to_expiry < 0
            )
            total_qty = round(total_qty + b.qty_remaining, 4)
            if is_expired:
                expired_qty = round(expired_qty + b.qty_remaining, 4)
            else:
                sellable_qty = round(sellable_qty + b.qty_remaining, 4)

            if b.qty_remaining > 0:
                short_label = b.batch_label.lower()
                if "old" in short_label:
                    tag = "old"
                elif "new" in short_label:
                    tag = "new"
                elif is_expired:
                    tag = "expired"
                else:
                    tag = b.batch_label
                split_parts.append(f"{_format_qty(b.qty_remaining)} {tag}")

                if b.expiry_date is not None and (
                    earliest_expiry is None or b.expiry_date < earliest_expiry
                ):
                    earliest_expiry = b.expiry_date

                if is_expired:
                    expired_blocked_batches.append(
                        {
                            "product_id": product.id,
                            "product_name": product.name,
                            "unit": product.unit,
                            "batch_id": b.id,
                            "batch_label": b.batch_label,
                            "qty_remaining": b.qty_remaining,
                            "cost_price": b.cost_price,
                            "expiry_date": b.expiry_date,
                            "days_to_expiry": days_to_expiry,
                            "estimated_loss": round_money(b.qty_remaining * b.cost_price),
                        }
                    )
                elif days_to_expiry is not None and days_to_expiry <= CLEARANCE_WINDOW_DAYS:
                    expiring_soon_batches.append(
                        {
                            "product_id": product.id,
                            "product_name": product.name,
                            "unit": product.unit,
                            "batch_id": b.id,
                            "batch_label": b.batch_label,
                            "qty_remaining": b.qty_remaining,
                            "cost_price": b.cost_price,
                            "selling_price": product.default_selling_price,
                            "expiry_date": b.expiry_date,
                            "days_to_expiry": days_to_expiry,
                            "clearance_discount_pct": b.clearance_discount_pct,
                            "clearance_note": b.clearance_note,
                        }
                    )

            serialized_batches.append(
                {
                    "id": b.id,
                    "product_id": b.product_id,
                    "batch_label": b.batch_label,
                    "qty_initial": b.qty_initial,
                    "qty_remaining": b.qty_remaining,
                    "cost_price": b.cost_price,
                    "mrp": b.mrp,
                    "expiry_date": b.expiry_date,
                    "days_to_expiry": days_to_expiry,
                    "is_blocked_expired": is_expired,
                    "clearance_discount_pct": b.clearance_discount_pct,
                    "clearance_note": b.clearance_note,
                    "received_at": b.received_at,
                }
            )

        is_low_stock = sellable_qty <= product.low_stock_threshold
        days_to_earliest = (
            (earliest_expiry - ref_date).days if earliest_expiry is not None else None
        )
        summary = {
            "id": product.id,
            "name": product.name,
            "hindi_aliases": product.hindi_aliases,
            "unit": product.unit,
            "default_selling_price": product.default_selling_price,
            "mrp": product.mrp,
            "low_stock_threshold": product.low_stock_threshold,
            "total_qty": total_qty,
            "sellable_qty": sellable_qty,
            "expired_qty": expired_qty,
            "is_low_stock": is_low_stock,
            "batch_split_preview": " + ".join(split_parts) if split_parts else "Out of stock",
            "clearance_discount_pct": product.clearance_discount_pct,
            "clearance_note": product.clearance_note,
            "earliest_expiry_date": earliest_expiry,
            "days_to_earliest_expiry": days_to_earliest,
            "batches": serialized_batches,
        }
        product_summaries.append(summary)
        if is_low_stock:
            low_stock_items.append(summary)

    expiring_soon_batches.sort(key=lambda item: item["days_to_expiry"])

    return {
        "total_products": len(product_summaries),
        "low_stock_count": len(low_stock_items),
        "expiring_soon_count": len(expiring_soon_batches),
        "expired_blocked_count": len(expired_blocked_batches),
        "products": product_summaries,
        "low_stock_items": low_stock_items,
        "expiring_soon_batches": expiring_soon_batches,
        "expired_blocked_batches": expired_blocked_batches,
    }


def mark_market_price_checked(
    db: Session,
    shop_id: int,
    product_ids: list[int],
    actor: str = "voice_agent",
) -> int:
    """Stamp last_market_check_at on checked products inside the service layer with audit log."""
    if not product_ids:
        return 0
    now = utc_now()
    products = list(
        db.scalars(
            select(Product).where(
                Product.shop_id == shop_id, Product.id.in_(product_ids)
            )
        ).all()
    )
    for prod in products:
        prod.last_market_check_at = now
    db.flush()
    log_audit(
        db,
        shop_id=shop_id,
        action="market_price_check",
        entity_type="product",
        entity_id=products[0].id if products else None,
        details={"product_ids": [p.id for p in products], "checked_count": len(products)},
        actor=actor,
    )
    db.commit()
    return len(products)
