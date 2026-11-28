"""Unified billing (voice/parchi/manual), FIFO profit, Galla cash, P&L & CSV/Excel exports."""

from __future__ import annotations

import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Any, Literal, Optional

from openpyxl import Workbook
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from backend.models import (
    Bill,
    BillItem,
    CashTransaction,
    Customer,
    Sale,
    WastageLog,
    utc_now,
)
from backend.services.common import (
    ServiceError,
    log_audit,
    resolve_customer,
    resolve_product,
    round_money,
)
from backend.services.inventory_service import deduct_stock_fefo
from backend.services.khata_service import create_or_get_customer, record_udhaar
from backend.services.shop_service import get_active_shop


def _generate_bill_number(db: Session, shop_id: int, ts: datetime) -> str:
    count = db.scalar(select(func.count(Bill.id)).where(Bill.shop_id == shop_id)) or 0
    return f"DA-{ts.strftime('%Y%m%d')}-{count + 1:04d}"


def create_bill_and_record_sales(
    db: Session,
    shop_id: int,
    *,
    items: list[dict[str, Any]],
    source: str = "manual",
    customer_id: Optional[int] = None,
    customer_name: Optional[str] = None,
    payment_mode: str = "cash",
    cash_amount: Optional[float] = None,
    upi_amount: Optional[float] = None,
    credit_amount: Optional[float] = None,
    notes: Optional[str] = None,
    created_at: Optional[datetime] = None,
    actor: str = "owner",
) -> dict[str, Any]:
    """Create an itemized bill, deplete FEFO/FIFO stock batches, record sales, cash & udhaar."""
    if not items:
        raise ServiceError("Bill must contain at least one item.", status_code=400)
    if source not in ("voice", "parchi", "manual"):
        raise ServiceError("Invalid bill source.", status_code=400)
    if payment_mode not in ("cash", "upi", "credit", "mixed"):
        raise ServiceError("Invalid payment mode.", status_code=400)

    ts = created_at or utc_now()
    as_of_date = ts.date()

    # Resolve customer if provided
    customer: Optional[Customer] = None
    if customer_id is not None or (customer_name and customer_name.strip()):
        customer = resolve_customer(
            db, shop_id, customer_id=customer_id, customer_name=customer_name
        )
        if customer is None:
            if customer_name and customer_name.strip():
                customer = create_or_get_customer(
                    db, shop_id, name=customer_name.strip(), actor=actor, commit=False
                )
            else:
                raise ServiceError(f"Customer {customer_id} not found.", status_code=404)

    bill = Bill(
        shop_id=shop_id,
        bill_number=_generate_bill_number(db, shop_id, ts),
        source=source,
        customer_id=customer.id if customer else None,
        payment_mode=payment_mode,
        notes=notes,
        created_at=ts,
    )
    db.add(bill)
    db.flush()

    subtotal = 0.0
    discount_total = 0.0
    grand_total = 0.0
    total_profit = 0.0

    created_bill_items: list[BillItem] = []
    created_sales: list[Sale] = []

    for item in items:
        qty = float(item["quantity"])
        if qty <= 0:
            raise ServiceError("Item quantity must be greater than zero.", status_code=400)

        product = resolve_product(
            db,
            shop_id,
            product_id=item.get("product_id"),
            product_name=item.get("product_name"),
        )
        if product is None:
            raise ServiceError(
                f"Product '{item.get('product_name') or item.get('product_id')}' not found in inventory.",
                status_code=404,
            )

        override_price = item.get("unit_price")
        base_price = round_money(
            float(override_price)
            if override_price is not None and float(override_price) > 0
            else product.default_selling_price
        )

        # Strict FEFO/FIFO batch deduction
        allocations = deduct_stock_fefo(
            db,
            shop_id,
            product.id,
            qty,
            as_of=as_of_date,
            actor=actor,
            commit=False,
        )

        line_subtotal = 0.0
        line_discount = 0.0
        line_total = 0.0
        any_clearance = False
        clearance_note: Optional[str] = None

        for alloc in allocations:
            alloc_qty = float(alloc["quantity"])
            alloc_base_total = round_money(base_price * alloc_qty)
            discount_pct = (
                0.0
                if override_price is not None
                else float(alloc.get("clearance_discount_pct") or 0.0)
            )
            eff_unit_price = round_money(base_price * (1.0 - discount_pct / 100.0))
            alloc_total = round_money(eff_unit_price * alloc_qty)
            alloc_discount = round_money(max(0.0, alloc_base_total - alloc_total))
            alloc_cost_total = round_money(float(alloc["unit_cost"]) * alloc_qty)
            alloc_profit = round_money(alloc_total - alloc_cost_total)

            if discount_pct > 0:
                any_clearance = True
                clearance_note = alloc.get("clearance_note") or clearance_note

            sale = Sale(
                shop_id=shop_id,
                bill_id=bill.id,
                product_id=product.id,
                batch_id=alloc["batch_id"],
                product_name=product.name,
                quantity=alloc_qty,
                unit=product.unit,
                unit_price=eff_unit_price,
                unit_cost=round_money(alloc["unit_cost"]),
                total_amount=alloc_total,
                profit_amount=alloc_profit,
                payment_mode=payment_mode,
                customer_id=customer.id if customer else None,
                clearance_applied=discount_pct > 0,
                created_at=ts,
            )
            db.add(sale)
            created_sales.append(sale)

            line_subtotal = round_money(line_subtotal + alloc_base_total)
            line_discount = round_money(line_discount + alloc_discount)
            line_total = round_money(line_total + alloc_total)
            total_profit = round_money(total_profit + alloc_profit)

        avg_unit_price = round_money(line_total / qty) if qty else base_price
        bill_item = BillItem(
            bill_id=bill.id,
            product_id=product.id,
            product_name=product.name,
            quantity=qty,
            unit=product.unit,
            unit_price=avg_unit_price,
            discount_amount=line_discount,
            line_total=line_total,
            clearance_applied=any_clearance,
            clearance_note=clearance_note,
        )
        db.add(bill_item)
        created_bill_items.append(bill_item)

        subtotal = round_money(subtotal + line_subtotal)
        discount_total = round_money(discount_total + line_discount)
        grand_total = round_money(grand_total + line_total)

    # Resolve payment split
    if payment_mode == "cash":
        c_amt, u_amt, cr_amt = grand_total, 0.0, 0.0
    elif payment_mode == "upi":
        c_amt, u_amt, cr_amt = 0.0, grand_total, 0.0
    elif payment_mode == "credit":
        c_amt, u_amt, cr_amt = 0.0, 0.0, grand_total
    else:
        c_amt = round_money(cash_amount or 0.0)
        u_amt = round_money(upi_amount or 0.0)
        cr_amt = round_money(credit_amount or 0.0)
        split_sum = round_money(c_amt + u_amt + cr_amt)
        if abs(split_sum - grand_total) > 0.05:
            raise ServiceError(
                f"Mixed payment split (cash ₹{c_amt} + UPI ₹{u_amt} + credit ₹{cr_amt} = ₹{split_sum}) "
                f"must equal bill grand total ₹{grand_total}.",
                status_code=400,
            )

    if cr_amt > 0 and customer is None:
        raise ServiceError(
            "A customer must be specified when recording credit (udhaar) sales.",
            status_code=400,
        )

    bill.subtotal = subtotal
    bill.discount_total = discount_total
    bill.grand_total = grand_total
    bill.cash_amount = c_amt
    bill.upi_amount = u_amt
    bill.credit_amount = cr_amt
    db.flush()

    if c_amt > 0:
        db.add(
            CashTransaction(
                shop_id=shop_id,
                txn_type="sale_cash",
                direction="in",
                amount=c_amt,
                reference_type="bill",
                reference_id=bill.id,
                note=f"Bill {bill.bill_number} cash received",
                created_at=ts,
            )
        )

    if cr_amt > 0 and customer is not None:
        record_udhaar(
            db,
            shop_id,
            customer_id=customer.id,
            amount=cr_amt,
            txn_type="credit_given",
            payment_mode="credit",
            bill_id=bill.id,
            note=f"Bill {bill.bill_number} credit",
            created_at=ts,
            actor=actor,
            commit=False,
        )

    log_audit(
        db,
        shop_id=shop_id,
        action="create_bill",
        entity_type="bill",
        entity_id=bill.id,
        details={
            "bill_number": bill.bill_number,
            "source": source,
            "customer_id": customer.id if customer else None,
            "customer_name": customer.name if customer else None,
            "payment_mode": payment_mode,
            "cash_amount": c_amt,
            "upi_amount": u_amt,
            "credit_amount": cr_amt,
            "grand_total": grand_total,
            "total_profit": total_profit,
            "items_count": len(created_bill_items),
        },
        actor=actor,
    )
    db.commit()

    return {
        "id": bill.id,
        "bill_number": bill.bill_number,
        "source": bill.source,
        "customer_id": bill.customer_id,
        "customer_name": customer.name if customer else None,
        "payment_mode": bill.payment_mode,
        "cash_amount": bill.cash_amount,
        "upi_amount": bill.upi_amount,
        "credit_amount": bill.credit_amount,
        "subtotal": bill.subtotal,
        "discount_total": bill.discount_total,
        "grand_total": bill.grand_total,
        "total_profit": total_profit,
        "printed": bill.printed,
        "notes": bill.notes,
        "created_at": bill.created_at,
        "items": created_bill_items,
        "sales": created_sales,
    }


def mark_bill_printed(
    db: Session, shop_id: int, bill_id: int, actor: str = "owner"
) -> dict[str, Any]:
    """Mark a bill receipt as printed and record audit log."""
    bill = db.scalar(
        select(Bill).where(Bill.shop_id == shop_id, Bill.id == bill_id)
    )
    if bill is None:
        raise ServiceError(f"Bill {bill_id} not found.", status_code=404)

    bill.printed = True
    log_audit(
        db,
        shop_id=shop_id,
        action="mark_bill_printed",
        entity_type="bill",
        entity_id=bill.id,
        details={"bill_number": bill.bill_number},
        actor=actor,
    )
    db.commit()
    return {"bill_id": bill.id, "bill_number": bill.bill_number, "printed": bill.printed}


def _period_window(
    period: Literal["day", "week", "month"], as_of: Optional[datetime] = None
) -> tuple[datetime, datetime]:
    end_at = as_of or utc_now()
    if end_at.tzinfo is None:
        end_at = end_at.replace(tzinfo=timezone.utc)

    if period == "day":
        start_at = end_at.replace(hour=0, minute=0, second=0, microsecond=0)
    elif period == "week":
        start_at = (end_at - timedelta(days=6)).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
    elif period == "month":
        start_at = (end_at - timedelta(days=29)).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
    else:
        raise ServiceError("period must be one of: day, week, month.", status_code=400)
    return start_at, end_at


def _normalize_dt(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_pnl_summary(
    db: Session,
    shop_id: int,
    period: Literal["day", "week", "month"] = "day",
    as_of: Optional[datetime] = None,
) -> dict[str, Any]:
    """Compute exact P&L, cash/UPI/credit split, Galla cash, and outstanding udhaar."""
    shop = get_active_shop(db, shop_id=shop_id)
    start_at, end_at = _period_window(period, as_of=as_of)

    all_sales = db.scalars(select(Sale).where(Sale.shop_id == shop_id)).all()
    period_sales = [
        s for s in all_sales if start_at <= _normalize_dt(s.created_at) <= end_at
    ]

    all_bills = db.scalars(select(Bill).where(Bill.shop_id == shop_id)).all()
    period_bills = [
        b for b in all_bills if start_at <= _normalize_dt(b.created_at) <= end_at
    ]

    all_wastage = db.scalars(
        select(WastageLog).where(WastageLog.shop_id == shop_id)
    ).all()
    period_wastage = [
        w for w in all_wastage if start_at <= _normalize_dt(w.created_at) <= end_at
    ]

    gross_sales = round_money(sum(s.total_amount for s in period_sales))
    cogs = round_money(sum(s.unit_cost * s.quantity for s in period_sales))
    gross_profit = round_money(sum(s.profit_amount for s in period_sales))
    wastage_loss = round_money(sum(w.loss_amount for w in period_wastage))
    net_profit = round_money(gross_profit - wastage_loss)

    cash_sales = round_money(sum(b.cash_amount for b in period_bills))
    upi_sales = round_money(sum(b.upi_amount for b in period_bills))
    credit_sales = round_money(sum(b.credit_amount for b in period_bills))

    cash_txns = db.scalars(
        select(CashTransaction).where(CashTransaction.shop_id == shop_id)
    ).all()
    cash_in = sum(t.amount for t in cash_txns if t.direction == "in")
    cash_out = sum(t.amount for t in cash_txns if t.direction == "out")
    galla_cash = round_money(shop.opening_cash + cash_in - cash_out)

    customers = db.scalars(
        select(Customer).where(Customer.shop_id == shop_id)
    ).all()
    total_outstanding_udhaar = round_money(sum(c.outstanding_udhaar for c in customers))

    return {
        "period": period,
        "start_at": start_at,
        "end_at": end_at,
        "gross_sales": gross_sales,
        "cogs": cogs,
        "gross_profit": gross_profit,
        "wastage_loss": wastage_loss,
        "net_profit": net_profit,
        "cash_sales": cash_sales,
        "upi_sales": upi_sales,
        "credit_sales": credit_sales,
        "galla_cash": galla_cash,
        "opening_cash": round_money(shop.opening_cash),
        "total_outstanding_udhaar": total_outstanding_udhaar,
        "bills_count": len(period_bills),
        "sales_count": len(period_sales),
        "wastage_count": len(period_wastage),
    }


def list_ledger_entries(
    db: Session,
    shop_id: int,
    period: Optional[Literal["day", "week", "month"]] = None,
) -> dict[str, Any]:
    """Return chronological sales and wastage ledger entries."""
    sales = list(
        db.scalars(
            select(Sale)
            .where(Sale.shop_id == shop_id)
            .order_by(desc(Sale.created_at), desc(Sale.id))
        ).all()
    )
    wastage = list(
        db.scalars(
            select(WastageLog)
            .where(WastageLog.shop_id == shop_id)
            .order_by(desc(WastageLog.created_at), desc(WastageLog.id))
        ).all()
    )

    if period is not None:
        start_at, end_at = _period_window(period)
        sales = [s for s in sales if start_at <= _normalize_dt(s.created_at) <= end_at]
        wastage = [
            w for w in wastage if start_at <= _normalize_dt(w.created_at) <= end_at
        ]

    return {"sales": sales, "wastage": wastage}


def export_ledger_csv(
    db: Session,
    shop_id: int,
    period: Optional[Literal["day", "week", "month"]] = None,
) -> bytes:
    """Export unified sales and wastage ledger as UTF-8 CSV bytes."""
    entries = list_ledger_entries(db, shop_id, period=period)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Type",
            "Date (UTC)",
            "Product",
            "Batch ID",
            "Quantity",
            "Unit",
            "Unit Price (INR)",
            "Unit Cost (INR)",
            "Total Amount (INR)",
            "Profit / Loss (INR)",
            "Payment Mode / Reason",
        ]
    )

    for s in entries["sales"]:
        writer.writerow(
            [
                "SALE",
                _normalize_dt(s.created_at).isoformat(),
                s.product_name,
                s.batch_id or "",
                s.quantity,
                s.unit,
                f"{s.unit_price:.2f}",
                f"{s.unit_cost:.2f}",
                f"{s.total_amount:.2f}",
                f"{s.profit_amount:.2f}",
                s.payment_mode,
            ]
        )

    for w in entries["wastage"]:
        writer.writerow(
            [
                "WASTAGE",
                _normalize_dt(w.created_at).isoformat(),
                w.product_name,
                w.batch_id or "",
                w.quantity,
                w.unit,
                "0.00",
                f"{w.unit_cost:.2f}",
                "0.00",
                f"{-w.loss_amount:.2f}",
                w.reason,
            ]
        )

    return buf.getvalue().encode("utf-8")


def export_ledger_excel(
    db: Session,
    shop_id: int,
    period: Optional[Literal["day", "week", "month"]] = None,
) -> bytes:
    """Export multi-sheet Excel workbook (.xlsx) with P&L, Sales, Wastage, and Khata."""
    entries = list_ledger_entries(db, shop_id, period=period)
    pnl = get_pnl_summary(db, shop_id, period=period or "month")
    customers = list(
        db.scalars(
            select(Customer)
            .where(Customer.shop_id == shop_id)
            .order_by(Customer.name.asc())
        ).all()
    )

    wb = Workbook()

    # Sheet 1: P&L Summary
    ws_pnl = wb.active
    ws_pnl.title = "PnL Summary"
    ws_pnl.append(["Metric", "Value (INR)"])
    ws_pnl.append(["Period", pnl["period"]])
    ws_pnl.append(["Gross Sales", pnl["gross_sales"]])
    ws_pnl.append(["COGS", pnl["cogs"]])
    ws_pnl.append(["Gross Profit", pnl["gross_profit"]])
    ws_pnl.append(["Wastage Loss", -pnl["wastage_loss"]])
    ws_pnl.append(["Net Profit", pnl["net_profit"]])
    ws_pnl.append(["Cash Sales", pnl["cash_sales"]])
    ws_pnl.append(["UPI Sales", pnl["upi_sales"]])
    ws_pnl.append(["Credit Sales", pnl["credit_sales"]])
    ws_pnl.append(["Galla Cash", pnl["galla_cash"]])
    ws_pnl.append(["Total Outstanding Udhaar", pnl["total_outstanding_udhaar"]])

    # Sheet 2: Sales Ledger
    ws_sales = wb.create_sheet("Sales Ledger")
    ws_sales.append(
        [
            "Date (UTC)",
            "Product",
            "Batch ID",
            "Quantity",
            "Unit",
            "Unit Price",
            "Unit Cost",
            "Total Amount",
            "Profit",
            "Payment Mode",
            "Clearance",
        ]
    )
    for s in entries["sales"]:
        ws_sales.append(
            [
                _normalize_dt(s.created_at).isoformat(),
                s.product_name,
                s.batch_id,
                s.quantity,
                s.unit,
                s.unit_price,
                s.unit_cost,
                s.total_amount,
                s.profit_amount,
                s.payment_mode,
                "Yes" if s.clearance_applied else "No",
            ]
        )

    # Sheet 3: Wastage Logs
    ws_waste = wb.create_sheet("Wastage Losses")
    ws_waste.append(
        ["Date (UTC)", "Product", "Batch ID", "Quantity", "Unit", "Unit Cost", "Loss (INR)", "Reason"]
    )
    for w in entries["wastage"]:
        ws_waste.append(
            [
                _normalize_dt(w.created_at).isoformat(),
                w.product_name,
                w.batch_id,
                w.quantity,
                w.unit,
                w.unit_cost,
                -w.loss_amount,
                w.reason,
            ]
        )

    # Sheet 4: Customer Khata
    ws_khata = wb.create_sheet("Customer Khata")
    ws_khata.append(["Customer ID", "Name", "Phone", "Parent ID", "Relation", "Outstanding Udhaar (INR)"])
    for c in customers:
        ws_khata.append(
            [
                c.id,
                c.name,
                c.phone or "",
                c.parent_customer_id or "",
                c.relation_label or "",
                c.outstanding_udhaar,
            ]
        )

    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()
