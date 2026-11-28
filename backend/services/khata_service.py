"""Customer Khata, Relative/Household graph (zero double-counting), Contacts & Reminders."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Optional

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from backend.models import Bill, CashTransaction, Customer, Reminder, Supplier, UdhaarTransaction, utc_now
from backend.services.common import (
    ServiceError,
    log_audit,
    resolve_customer,
    round_money,
)


def create_or_get_customer(
    db: Session,
    shop_id: int,
    *,
    name: str,
    phone: Optional[str] = None,
    parent_customer_id: Optional[int] = None,
    relation_label: Optional[str] = None,
    actor: str = "owner",
    commit: bool = True,
) -> Customer:
    """Return existing customer by name or create a new customer row."""
    clean_name = name.strip()
    if not clean_name:
        raise ServiceError("Customer name is required.", status_code=400)

    existing = resolve_customer(db, shop_id, customer_name=clean_name)
    if existing is not None:
        return existing

    customer = Customer(
        shop_id=shop_id,
        name=clean_name,
        phone=phone.strip() if phone else None,
        parent_customer_id=parent_customer_id,
        relation_label=relation_label.strip() if relation_label else None,
        outstanding_udhaar=0.0,
    )
    db.add(customer)
    db.flush()

    log_audit(
        db,
        shop_id=shop_id,
        action="create_customer",
        entity_type="customer",
        entity_id=customer.id,
        details={
            "name": customer.name,
            "phone": customer.phone,
            "parent_customer_id": customer.parent_customer_id,
            "relation_label": customer.relation_label,
        },
        actor=actor,
    )
    if commit:
        db.commit()
        db.refresh(customer)
    return customer


def record_udhaar(
    db: Session,
    shop_id: int,
    *,
    amount: float,
    txn_type: str = "credit_given",
    customer_id: Optional[int] = None,
    customer_name: Optional[str] = None,
    payment_mode: Optional[str] = None,
    bill_id: Optional[int] = None,
    note: Optional[str] = None,
    created_at: Optional[datetime] = None,
    actor: str = "owner",
    commit: bool = True,
) -> dict[str, Any]:
    """Record credit given or udhaar payment received on a single customer without double-counting."""
    if amount <= 0:
        raise ServiceError("Udhaar amount must be greater than zero.", status_code=400)
    if txn_type not in ("credit_given", "payment_received"):
        raise ServiceError(
            "txn_type must be 'credit_given' or 'payment_received'.", status_code=400
        )

    customer = resolve_customer(
        db, shop_id, customer_id=customer_id, customer_name=customer_name
    )
    if customer is None:
        if txn_type == "credit_given" and customer_name and customer_name.strip():
            customer = create_or_get_customer(
                db, shop_id, name=customer_name.strip(), actor=actor, commit=False
            )
        else:
            raise ServiceError("Customer not found for udhaar entry.", status_code=404)

    amt = round_money(amount)
    ts = created_at or utc_now()
    resolved_mode = payment_mode

    if txn_type == "credit_given":
        customer.outstanding_udhaar = round_money(customer.outstanding_udhaar + amt)
        resolved_mode = resolved_mode or "credit"
    else:
        customer.outstanding_udhaar = round_money(max(0.0, customer.outstanding_udhaar - amt))
        resolved_mode = resolved_mode or "cash"
        if resolved_mode == "cash":
            cash_txn = CashTransaction(
                shop_id=shop_id,
                txn_type="udhaar_cash_received",
                direction="in",
                amount=amt,
                reference_type="customer",
                reference_id=customer.id,
                note=note or f"Udhaar payment received from {customer.name}",
                created_at=ts,
            )
            db.add(cash_txn)

    udhaar_txn = UdhaarTransaction(
        shop_id=shop_id,
        customer_id=customer.id,
        bill_id=bill_id,
        txn_type=txn_type,
        amount=amt,
        payment_mode=resolved_mode,
        note=note,
        created_at=ts,
    )
    db.add(udhaar_txn)
    db.flush()

    log_audit(
        db,
        shop_id=shop_id,
        action="record_udhaar",
        entity_type="udhaar_transaction",
        entity_id=udhaar_txn.id,
        details={
            "customer_id": customer.id,
            "customer_name": customer.name,
            "txn_type": txn_type,
            "amount": amt,
            "payment_mode": resolved_mode,
            "new_outstanding_udhaar": customer.outstanding_udhaar,
            "bill_id": bill_id,
        },
        actor=actor,
    )

    if commit:
        db.commit()
        db.refresh(customer)
        db.refresh(udhaar_txn)

    return {
        "transaction_id": udhaar_txn.id,
        "customer_id": customer.id,
        "customer_name": customer.name,
        "txn_type": txn_type,
        "amount": amt,
        "payment_mode": resolved_mode,
        "outstanding_udhaar": customer.outstanding_udhaar,
        "created_at": udhaar_txn.created_at,
    }


def link_customer_relative(
    db: Session,
    shop_id: int,
    *,
    relative_name: str,
    relation_label: str = "ladka",
    parent_customer_id: Optional[int] = None,
    parent_name: Optional[str] = None,
    relative_customer_id: Optional[int] = None,
    phone: Optional[str] = None,
    actor: str = "owner",
) -> dict[str, Any]:
    """Link a relative (e.g. 'Mukesh ka ladka' -> 'Mohan') to a primary household customer."""
    parent = resolve_customer(
        db, shop_id, customer_id=parent_customer_id, customer_name=parent_name
    )
    if parent is None:
        if parent_name and parent_name.strip():
            parent = create_or_get_customer(
                db, shop_id, name=parent_name.strip(), actor=actor, commit=False
            )
        else:
            raise ServiceError("Primary (parent) customer not found.", status_code=404)

    # Always attach to the household head so trees stay 1-level flat
    if parent.parent_customer_id is not None:
        root = db.scalar(
            select(Customer).where(
                Customer.shop_id == shop_id, Customer.id == parent.parent_customer_id
            )
        )
        if root is not None:
            parent = root

    relative = resolve_customer(
        db, shop_id, customer_id=relative_customer_id, customer_name=relative_name
    )
    if relative is None:
        relative = create_or_get_customer(
            db,
            shop_id,
            name=relative_name.strip(),
            phone=phone,
            parent_customer_id=parent.id,
            relation_label=relation_label.strip() or "relative",
            actor=actor,
            commit=False,
        )
    else:
        if relative.id == parent.id:
            raise ServiceError(
                "A customer cannot be linked as their own relative.", status_code=400
            )
        relative.parent_customer_id = parent.id
        relative.relation_label = relation_label.strip() or "relative"
        if phone and phone.strip():
            relative.phone = phone.strip()

    db.flush()
    log_audit(
        db,
        shop_id=shop_id,
        action="link_customer_relative",
        entity_type="customer",
        entity_id=relative.id,
        details={
            "parent_customer_id": parent.id,
            "parent_name": parent.name,
            "relative_customer_id": relative.id,
            "relative_name": relative.name,
            "relation_label": relative.relation_label,
        },
        actor=actor,
    )
    db.commit()
    db.refresh(parent)
    db.refresh(relative)

    return {
        "parent_customer_id": parent.id,
        "parent_name": parent.name,
        "relative_customer_id": relative.id,
        "relative_name": relative.name,
        "relation_label": relative.relation_label,
        "household": get_customer_household_view(db, shop_id, parent.id),
    }


def _member_financial_summary(db: Session, shop_id: int, member: Customer) -> dict[str, Any]:
    """Compute exact individual financial totals for one customer row."""
    bills = list(
        db.scalars(
            select(Bill).where(
                Bill.shop_id == shop_id, Bill.customer_id == member.id
            )
        ).all()
    )
    udhaar_txns = list(
        db.scalars(
            select(UdhaarTransaction)
            .where(
                UdhaarTransaction.shop_id == shop_id,
                UdhaarTransaction.customer_id == member.id,
            )
            .order_by(desc(UdhaarTransaction.created_at), desc(UdhaarTransaction.id))
        ).all()
    )

    bill_cash = sum(b.cash_amount for b in bills)
    bill_upi = sum(b.upi_amount for b in bills)
    bill_total = sum(b.grand_total for b in bills)

    udhaar_cash_repaid = sum(
        t.amount
        for t in udhaar_txns
        if t.txn_type == "payment_received" and t.payment_mode == "cash"
    )
    udhaar_upi_repaid = sum(
        t.amount
        for t in udhaar_txns
        if t.txn_type == "payment_received" and t.payment_mode == "upi"
    )
    credit_taken = sum(t.amount for t in udhaar_txns if t.txn_type == "credit_given")
    payments_received = sum(
        t.amount for t in udhaar_txns if t.txn_type == "payment_received"
    )

    return {
        "customer_id": member.id,
        "name": member.name,
        "phone": member.phone,
        "parent_customer_id": member.parent_customer_id,
        "relation_label": member.relation_label,
        "direct_udhaar": round_money(member.outstanding_udhaar),
        "total_cash_paid": round_money(bill_cash + udhaar_cash_repaid),
        "total_upi_paid": round_money(bill_upi + udhaar_upi_repaid),
        "total_credit_taken": round_money(credit_taken),
        "total_payments_received": round_money(payments_received),
        "total_billed": round_money(bill_total),
        "bills_count": len(bills),
    }


def get_customer_household_view(
    db: Session, shop_id: int, customer_id: int
) -> dict[str, Any]:
    """Return direct vs. relative household breakdown with ZERO double-counting."""
    customer = db.scalar(
        select(Customer).where(
            Customer.shop_id == shop_id, Customer.id == customer_id
        )
    )
    if customer is None:
        raise ServiceError(f"Customer {customer_id} not found.", status_code=404)

    if customer.parent_customer_id is not None:
        root = db.scalar(
            select(Customer).where(
                Customer.shop_id == shop_id, Customer.id == customer.parent_customer_id
            )
        )
        if root is None:
            root = customer
    else:
        root = customer

    relatives = list(
        db.scalars(
            select(Customer)
            .where(
                Customer.shop_id == shop_id,
                Customer.parent_customer_id == root.id,
            )
            .order_by(Customer.name.asc())
        ).all()
    )

    primary_summary = _member_financial_summary(db, shop_id, root)
    relative_summaries = [_member_financial_summary(db, shop_id, r) for r in relatives]
    all_members = [primary_summary, *relative_summaries]

    direct_udhaar = primary_summary["direct_udhaar"]
    relatives_udhaar = round_money(sum(r["direct_udhaar"] for r in relative_summaries))
    household_total_udhaar = round_money(direct_udhaar + relatives_udhaar)
    household_total_cash_paid = round_money(sum(m["total_cash_paid"] for m in all_members))
    household_total_upi_paid = round_money(sum(m["total_upi_paid"] for m in all_members))
    household_total_credit_taken = round_money(
        sum(m["total_credit_taken"] for m in all_members)
    )

    member_ids = [m["customer_id"] for m in all_members]
    member_lookup = {m["customer_id"]: m for m in all_members}

    recent_txns = list(
        db.scalars(
            select(UdhaarTransaction)
            .where(
                UdhaarTransaction.shop_id == shop_id,
                UdhaarTransaction.customer_id.in_(member_ids),
            )
            .order_by(desc(UdhaarTransaction.created_at), desc(UdhaarTransaction.id))
            .limit(50)
        ).all()
    )

    return {
        "queried_customer_id": customer_id,
        "primary_customer": primary_summary,
        "relatives": relative_summaries,
        "direct_udhaar": direct_udhaar,
        "relatives_udhaar": relatives_udhaar,
        "household_total_udhaar": household_total_udhaar,
        "household_total_cash_paid": household_total_cash_paid,
        "household_total_upi_paid": household_total_upi_paid,
        "household_total_credit_taken": household_total_credit_taken,
        "recent_transactions": [
            {
                "id": t.id,
                "customer_id": t.customer_id,
                "customer_name": member_lookup[t.customer_id]["name"],
                "relation_label": member_lookup[t.customer_id]["relation_label"],
                "txn_type": t.txn_type,
                "amount": t.amount,
                "payment_mode": t.payment_mode,
                "bill_id": t.bill_id,
                "note": t.note,
                "created_at": t.created_at,
            }
            for t in recent_txns
        ],
    }


def save_customer_contact(
    db: Session,
    shop_id: int,
    *,
    phone: str,
    customer_id: Optional[int] = None,
    customer_name: Optional[str] = None,
    actor: str = "owner",
) -> dict[str, Any]:
    """Save or update a customer's phone number."""
    clean_phone = phone.strip()
    if len(clean_phone) < 5:
        raise ServiceError("Please enter a valid phone number.", status_code=400)

    customer = resolve_customer(
        db, shop_id, customer_id=customer_id, customer_name=customer_name
    )
    if customer is None:
        if customer_name and customer_name.strip():
            customer = create_or_get_customer(
                db,
                shop_id,
                name=customer_name.strip(),
                phone=clean_phone,
                actor=actor,
                commit=False,
            )
        else:
            raise ServiceError("Customer not found.", status_code=404)
    else:
        customer.phone = clean_phone

    db.flush()
    log_audit(
        db,
        shop_id=shop_id,
        action="save_customer_contact",
        entity_type="customer",
        entity_id=customer.id,
        details={"customer_name": customer.name, "phone": customer.phone},
        actor=actor,
    )
    db.commit()
    db.refresh(customer)

    return {
        "customer_id": customer.id,
        "name": customer.name,
        "phone": customer.phone,
        "outstanding_udhaar": customer.outstanding_udhaar,
    }


def get_udhaar_reminders(db: Session, shop_id: int) -> dict[str, Any]:
    """Return customers with pending udhaar plus active scheduled reminders."""
    due_customers = list(
        db.scalars(
            select(Customer)
            .where(
                Customer.shop_id == shop_id,
                Customer.outstanding_udhaar > 0,
            )
            .order_by(desc(Customer.outstanding_udhaar))
        ).all()
    )

    active_reminders = list(
        db.scalars(
            select(Reminder)
            .where(
                Reminder.shop_id == shop_id,
                Reminder.is_resolved.is_(False),
            )
            .order_by(Reminder.due_date.asc(), desc(Reminder.created_at))
        ).all()
    )

    total_receivable = round_money(sum(c.outstanding_udhaar for c in due_customers))

    return {
        "total_receivable": total_receivable,
        "due_customers_count": len(due_customers),
        "due_customers": [
            {
                "customer_id": c.id,
                "name": c.name,
                "phone": c.phone,
                "parent_customer_id": c.parent_customer_id,
                "relation_label": c.relation_label,
                "outstanding_udhaar": round_money(c.outstanding_udhaar),
            }
            for c in due_customers
        ],
        "reminders": [
            {
                "id": r.id,
                "customer_id": r.customer_id,
                "reminder_type": r.reminder_type,
                "message": r.message,
                "due_date": r.due_date,
                "is_resolved": r.is_resolved,
            }
            for r in active_reminders
        ],
    }


def list_customers_with_households(db: Session, shop_id: int) -> dict[str, Any]:
    """List household heads with nested relatives and exact shop-wide udhaar total."""
    all_customers = list(
        db.scalars(
            select(Customer)
            .where(Customer.shop_id == shop_id)
            .order_by(Customer.name.asc())
        ).all()
    )
    roots = [c for c in all_customers if c.parent_customer_id is None]
    households = [get_customer_household_view(db, shop_id, r.id) for r in roots]
    total_outstanding_udhaar = round_money(sum(c.outstanding_udhaar for c in all_customers))

    return {
        "total_customers": len(all_customers),
        "total_households": len(households),
        "total_outstanding_udhaar": total_outstanding_udhaar,
        "households": households,
    }


def create_reminder(
    db: Session,
    shop_id: int,
    *,
    message: str,
    reminder_type: str = "general",
    customer_id: Optional[int] = None,
    customer_name: Optional[str] = None,
    due_date: Optional[date] = None,
    actor: str = "owner",
) -> dict[str, Any]:
    """Create a reminder (supplier delivery, udhaar follow-up, expiry, or general) with audit log."""
    clean_msg = message.strip()
    if not clean_msg:
        raise ServiceError("Reminder message cannot be empty.", status_code=400)

    resolved_customer_id = customer_id
    if resolved_customer_id is None and customer_name and customer_name.strip():
        cust = resolve_customer(db, shop_id, customer_name=customer_name)
        if cust is not None:
            resolved_customer_id = cust.id

    rem = Reminder(
        shop_id=shop_id,
        customer_id=resolved_customer_id,
        reminder_type=reminder_type.strip() or "general",
        message=clean_msg,
        due_date=due_date,
        is_resolved=False,
    )
    db.add(rem)
    db.flush()

    log_audit(
        db,
        shop_id=shop_id,
        action="create_reminder",
        entity_type="reminder",
        entity_id=rem.id,
        details={
            "reminder_type": rem.reminder_type,
            "customer_id": rem.customer_id,
            "due_date": str(rem.due_date) if rem.due_date else None,
            "message": rem.message,
        },
        actor=actor,
    )
    db.commit()
    db.refresh(rem)

    return {
        "id": rem.id,
        "customer_id": rem.customer_id,
        "reminder_type": rem.reminder_type,
        "message": rem.message,
        "due_date": rem.due_date,
        "is_resolved": rem.is_resolved,
        "created_at": rem.created_at,
    }


def resolve_reminder(
    db: Session,
    shop_id: int,
    *,
    reminder_id: int,
    resolved: bool = True,
    actor: str = "owner",
) -> dict[str, Any]:
    """Mark a reminder resolved/unresolved with audit logging."""
    rem = db.scalar(
        select(Reminder).where(
            Reminder.shop_id == shop_id, Reminder.id == reminder_id
        )
    )
    if rem is None:
        raise ServiceError(f"Reminder {reminder_id} not found.", status_code=404)

    rem.is_resolved = resolved
    log_audit(
        db,
        shop_id=shop_id,
        action="resolve_reminder",
        entity_type="reminder",
        entity_id=rem.id,
        details={"is_resolved": resolved, "message": rem.message},
        actor=actor,
    )
    db.commit()
    db.refresh(rem)
    return {
        "id": rem.id,
        "customer_id": rem.customer_id,
        "reminder_type": rem.reminder_type,
        "message": rem.message,
        "due_date": rem.due_date,
        "is_resolved": rem.is_resolved,
    }


def list_suppliers(db: Session, shop_id: int) -> list[dict[str, Any]]:
    """Return shop suppliers for Reorder & Suppliers tab."""
    suppliers = list(
        db.scalars(
            select(Supplier)
            .where(Supplier.shop_id == shop_id)
            .order_by(Supplier.name.asc())
        ).all()
    )
    return [
        {
            "id": s.id,
            "name": s.name,
            "phone": s.phone,
            "category": s.category,
            "notes": s.notes,
        }
        for s in suppliers
    ]
