"""Phase 1 verification test suite covering all milestones & checkpoints."""

from __future__ import annotations

import io
from datetime import timedelta

import pytest
from openpyxl import load_workbook
from sqlalchemy import func, select

from backend.models import AuditLog, Customer, Product, ProductBatch
from backend.services import (
    inventory_service,
    khata_service,
    ledger_service,
    shop_service,
)
from backend.services.common import ServiceError, today_date


def _audit_count(db, shop_id: int, action: str | None = None) -> int:
    stmt = select(func.count(AuditLog.id)).where(AuditLog.shop_id == shop_id)
    if action is not None:
        stmt = stmt.where(AuditLog.action == action)
    return int(db.scalar(stmt) or 0)


# ---------------------------------------------------------------------------
# Checkpoint 1: FIFO/FEFO Batch Deduction (5 old before 20 new)
# ---------------------------------------------------------------------------


def test_fifo_parle_g_deduction_exact_cost_and_profit(db_session):
    shop = shop_service.get_active_shop(db_session)
    parle = db_session.scalar(
        select(Product).where(Product.shop_id == shop.id, Product.name == "Parle-G")
    )
    assert parle is not None

    # Verify seeded batch split preview before sale
    intel_before = inventory_service.get_inventory_intelligence(db_session, shop.id)
    parle_intel = next(p for p in intel_before["products"] if p["id"] == parle.id)
    assert parle_intel["batch_split_preview"] == "5 old + 20 new"
    assert parle_intel["total_qty"] == 25.0

    # Sell 7 Parle-G packs at persistent default price ₹10
    bill = ledger_service.create_bill_and_record_sales(
        db_session,
        shop.id,
        items=[{"product_name": "Parle-G", "quantity": 7}],
        source="voice",
        payment_mode="cash",
    )

    assert bill["grand_total"] == 70.0
    # 5 old packs @ cost ₹8 -> profit ₹2*5 = ₹10
    # 2 new packs @ cost ₹8.5 -> profit ₹1.5*2 = ₹3
    # Exact total profit = ₹13.0
    assert bill["total_profit"] == 13.0
    assert len(bill["sales"]) == 2

    sale_old, sale_new = bill["sales"]
    assert sale_old.quantity == 5.0
    assert sale_old.unit_cost == 8.0
    assert sale_old.profit_amount == 10.0

    assert sale_new.quantity == 2.0
    assert sale_new.unit_cost == 8.5
    assert sale_new.profit_amount == 3.0

    # Verify batch balances in DB
    batches = list(
        db_session.scalars(
            select(ProductBatch)
            .where(ProductBatch.product_id == parle.id)
            .order_by(ProductBatch.received_at.asc())
        ).all()
    )
    assert batches[0].batch_label == "Old Batch"
    assert batches[0].qty_remaining == 0.0
    assert batches[1].batch_label == "New Batch"
    assert batches[1].qty_remaining == 18.0


# ---------------------------------------------------------------------------
# Checkpoint 2: Spoilage of 3 kg Aloo logs -₹75 loss & reduces Net Profit by ₹75
# ---------------------------------------------------------------------------


def test_spoilage_aloo_logs_75_loss_and_reduces_net_profit(db_session):
    shop = shop_service.get_active_shop(db_session)
    pnl_before = ledger_service.get_pnl_summary(db_session, shop.id, period="day")

    waste = inventory_service.record_wastage(
        db_session,
        shop.id,
        product_name="Aloo",
        quantity=3.0,
        reason="spoiled",
        note="3 kg aloo kharab ho gaya",
    )

    assert waste["total_quantity"] == 3.0
    assert waste["total_loss_amount"] == 75.0
    assert len(waste["wastage_logs"]) == 1
    assert waste["wastage_logs"][0].unit_cost == 25.0
    assert waste["wastage_logs"][0].loss_amount == 75.0

    pnl_after = ledger_service.get_pnl_summary(db_session, shop.id, period="day")
    assert pnl_after["wastage_loss"] == round(pnl_before["wastage_loss"] + 75.0, 2)
    assert pnl_after["net_profit"] == round(pnl_before["net_profit"] - 75.0, 2)

    # Stock dropped from 25 kg to 22 kg
    intel = inventory_service.get_inventory_intelligence(db_session, shop.id)
    aloo = next(p for p in intel["products"] if p["name"] == "Aloo")
    assert aloo["sellable_qty"] == 22.0


# ---------------------------------------------------------------------------
# Checkpoint 3: Relative Khata math (zero double-counting)
# ---------------------------------------------------------------------------


def test_relative_khata_mukesh_and_mohan_zero_double_counting(db_session):
    shop = shop_service.get_active_shop(db_session)
    mukesh = db_session.scalar(
        select(Customer).where(Customer.shop_id == shop.id, Customer.name == "Mukesh")
    )
    mohan = db_session.scalar(
        select(Customer).where(Customer.shop_id == shop.id, Customer.name == "Mohan")
    )
    assert mukesh is not None and mohan is not None
    assert mukesh.outstanding_udhaar == 10.0
    assert mohan.parent_customer_id == mukesh.id
    assert mohan.relation_label == "ladka"

    # Mohan buys 3 Parle-G packs (₹30): pays ₹10 cash + ₹20 credit
    bill = ledger_service.create_bill_and_record_sales(
        db_session,
        shop.id,
        items=[{"product_name": "Parle-G", "quantity": 3}],
        source="voice",
        customer_id=mohan.id,
        payment_mode="mixed",
        cash_amount=10.0,
        upi_amount=0.0,
        credit_amount=20.0,
    )
    assert bill["grand_total"] == 30.0
    assert bill["cash_amount"] == 10.0
    assert bill["credit_amount"] == 20.0

    # Query household view from Mukesh AND from Mohan — both must match identically
    hh_mukesh = khata_service.get_customer_household_view(db_session, shop.id, mukesh.id)
    hh_mohan = khata_service.get_customer_household_view(db_session, shop.id, mohan.id)

    for hh in (hh_mukesh, hh_mohan):
        assert hh["primary_customer"]["name"] == "Mukesh"
        assert hh["primary_customer"]["direct_udhaar"] == 10.0
        assert len(hh["relatives"]) == 1
        rel = hh["relatives"][0]
        assert rel["name"] == "Mohan"
        assert rel["relation_label"] == "ladka"
        assert rel["direct_udhaar"] == 20.0
        assert rel["total_cash_paid"] == 10.0
        assert rel["total_credit_taken"] == 20.0

        assert hh["direct_udhaar"] == 10.0
        assert hh["relatives_udhaar"] == 20.0
        assert hh["household_total_udhaar"] == 30.0
        assert hh["household_total_cash_paid"] == 10.0

    # Verify shop-wide receivable has zero double counting (Mukesh 10 + Mohan 20 + Sharma ji 300 = 330)
    all_khata = khata_service.list_customers_with_households(db_session, shop.id)
    assert all_khata["total_outstanding_udhaar"] == 330.0


# ---------------------------------------------------------------------------
# Checkpoint 4: Clearance offer succeeds for <=30d with "Use before", 400 on expired
# ---------------------------------------------------------------------------


def test_clearance_offer_near_expiry_allowed_and_expired_rejected_400(db_session):
    shop = shop_service.get_active_shop(db_session)

    # Britannia Marie Gold expires in 18 days -> must succeed with "Use before <date>"
    marie = db_session.scalar(
        select(Product).where(
            Product.shop_id == shop.id, Product.name == "Britannia Marie Gold"
        )
    )
    assert marie is not None
    expected_date = (today_date() + timedelta(days=18)).isoformat()

    offer = inventory_service.set_clearance_offer(
        db_session, shop.id, product_id=marie.id, discount_pct=20.0
    )
    assert offer["discount_pct"] == 20.0
    assert offer["discounted_price"] == 28.0
    assert offer["warning_label"] == f"Use before {expected_date}"

    # Selling 1 pack applies the 20% clearance discount automatically
    sale_bill = ledger_service.create_bill_and_record_sales(
        db_session,
        shop.id,
        items=[{"product_id": marie.id, "quantity": 1}],
        payment_mode="cash",
    )
    assert sale_bill["grand_total"] == 28.0
    assert sale_bill["discount_total"] == 7.0
    assert sale_bill["items"][0].clearance_applied is True
    assert sale_bill["items"][0].clearance_note == f"Use before {expected_date}"

    # Amul Butter has an already-expired batch -> MUST raise ServiceError(400)
    butter = db_session.scalar(
        select(Product).where(Product.shop_id == shop.id, Product.name == "Amul Butter")
    )
    assert butter is not None
    expired_batch = db_session.scalar(
        select(ProductBatch).where(
            ProductBatch.product_id == butter.id,
            ProductBatch.is_blocked_expired.is_(True),
        )
    )
    assert expired_batch is not None

    with pytest.raises(ServiceError) as exc_info:
        inventory_service.set_clearance_offer(
            db_session,
            shop.id,
            product_id=butter.id,
            batch_id=expired_batch.id,
            discount_pct=50.0,
        )
    assert exc_info.value.status_code == 400
    assert exc_info.value.code == "expired_batch_blocked"


# ---------------------------------------------------------------------------
# Checkpoint 5: Every mutation writes an audit_logs record
# ---------------------------------------------------------------------------


def test_every_mutation_creates_audit_log_record(db_session):
    shop = shop_service.get_active_shop(db_session)
    initial_audits = _audit_count(db_session, shop.id)
    assert initial_audits >= 1  # seed_demo_shop

    # 1. Add product batch
    batch_res = inventory_service.add_product_batch(
        db_session,
        shop.id,
        product_name="Maggi Noodles",
        hindi_aliases="maggi, noodles",
        unit="pack",
        default_selling_price=14.0,
        quantity=12,
        cost_price=11.0,
        mrp=14.0,
        expiry_date=today_date() + timedelta(days=15),
    )
    assert _audit_count(db_session, shop.id, "add_product_batch") == 1

    # 2. Bulk restock from supplier bill
    inventory_service.bulk_restock_from_bill(
        db_session,
        shop.id,
        supplier_name="Mahavir Wholesale Distributors",
        items=[{"name": "Parle-G", "quantity": 10, "unit": "pack", "cost_price": 8.5, "mrp": 10.0}],
    )
    assert _audit_count(db_session, shop.id, "bulk_restock_from_bill") == 1

    # 3. Clearance offer
    inventory_service.set_clearance_offer(
        db_session, shop.id, product_id=batch_res["product_id"], discount_pct=15.0
    )
    assert _audit_count(db_session, shop.id, "set_clearance_offer") == 1

    # 4. Create bill (creates both deduct_stock_fefo and create_bill audits)
    bill = ledger_service.create_bill_and_record_sales(
        db_session,
        shop.id,
        items=[{"product_id": batch_res["product_id"], "quantity": 2}],
        payment_mode="cash",
    )
    assert _audit_count(db_session, shop.id, "deduct_stock_fefo") >= 1
    assert _audit_count(db_session, shop.id, "create_bill") == 1

    # 5. Mark bill printed
    ledger_service.mark_bill_printed(db_session, shop.id, bill["id"])
    assert _audit_count(db_session, shop.id, "mark_bill_printed") == 1

    # 6. Wastage
    inventory_service.record_wastage(
        db_session, shop.id, product_name="Aloo", quantity=1.0, reason="spoiled"
    )
    assert _audit_count(db_session, shop.id, "record_wastage") == 1

    # 7. Link relative & save contact & record udhaar
    khata_service.link_customer_relative(
        db_session,
        shop.id,
        parent_name="Sharma ji",
        relative_name="Rohan",
        relation_label="beta",
    )
    assert _audit_count(db_session, shop.id, "link_customer_relative") == 1

    khata_service.save_customer_contact(
        db_session, shop.id, customer_name="Rohan", phone="9988776655"
    )
    assert _audit_count(db_session, shop.id, "save_customer_contact") == 1

    khata_service.record_udhaar(
        db_session,
        shop.id,
        customer_name="Sharma ji",
        amount=100.0,
        txn_type="payment_received",
        payment_mode="cash",
    )
    assert _audit_count(db_session, shop.id, "record_udhaar") == 1

    # 8. Shop settings update
    shop_service.update_shop_settings(
        db_session, shop.id, bolkar_batao_enabled=True
    )
    assert _audit_count(db_session, shop.id, "update_shop_settings") == 1

    final_audits = _audit_count(db_session, shop.id)
    assert final_audits >= initial_audits + 11


# ---------------------------------------------------------------------------
# Presets, Dictionary Terms, Day/Week/Month P&L & CSV/Excel Exports
# ---------------------------------------------------------------------------


def test_business_presets_merger_and_dictionary_terms(db_session):
    shop = shop_service.get_active_shop(db_session)
    presets = shop_service.list_business_presets()
    assert len(presets) >= 25

    merged = shop_service.merge_business_presets(["kirana", "medical", "dairy"])
    assert merged["business_keys"] == ["kirana", "medical", "dairy"]
    assert "Parle-G" in merged["sample_items"]
    assert "Paracetamol" in merged["sample_items"]
    assert "Amul Milk" in merged["sample_items"]

    terms = shop_service.get_dictionary_terms(db_session, shop.id)
    assert "Parle-G" in terms
    assert "Udhaar" in terms
    assert "Mukesh" in terms
    assert "Sharma ji" in terms


def test_pnl_periods_and_csv_excel_exports(db_session):
    shop = shop_service.get_active_shop(db_session)
    day_pnl = ledger_service.get_pnl_summary(db_session, shop.id, period="day")
    week_pnl = ledger_service.get_pnl_summary(db_session, shop.id, period="week")
    month_pnl = ledger_service.get_pnl_summary(db_session, shop.id, period="month")

    assert day_pnl["gross_sales"] > 0
    assert week_pnl["gross_sales"] > day_pnl["gross_sales"]
    assert month_pnl["gross_sales"] > week_pnl["gross_sales"]
    assert day_pnl["galla_cash"] > shop.opening_cash  # ₹5,000 + seeded cash sales

    csv_bytes = ledger_service.export_ledger_csv(db_session, shop.id)
    csv_text = csv_bytes.decode("utf-8")
    assert "SALE" in csv_text
    assert "Basmati Chawal" in csv_text

    xlsx_bytes = ledger_service.export_ledger_excel(db_session, shop.id)
    wb = load_workbook(io.BytesIO(xlsx_bytes))
    assert set(wb.sheetnames) == {
        "PnL Summary",
        "Sales Ledger",
        "Wastage Losses",
        "Customer Khata",
    }


# ---------------------------------------------------------------------------
# End-to-End FastAPI Zero-Key Boot & HTTP Contract Tests
# ---------------------------------------------------------------------------


def test_zero_key_api_boot_pin_auth_and_http_contracts(api_client):
    # 1. Health & keyless status
    r_health = api_client.get("/api/health")
    assert r_health.status_code == 200
    assert r_health.json() == {"status": "ok"}

    r_status = api_client.get("/api/system/status")
    assert r_status.status_code == 200
    status_data = r_status.json()
    assert status_data["wispr_configured"] is False
    assert status_data["gemini_configured"] is False
    assert status_data["mode"] == "demo_keyless"
    assert status_data["demo_shop_name"] == "Gupta Kirana Store"

    # 2. Owner PIN unlock (1234 succeeds, wrong PIN -> 401)
    assert api_client.post("/api/auth/verify-pin", json={"pin": "9999"}).status_code == 401
    r_pin = api_client.post("/api/auth/verify-pin", json={"pin": "1234"})
    assert r_pin.status_code == 200
    assert r_pin.json()["verified"] is True
    assert r_pin.json()["shop_name"] == "Gupta Kirana Store"

    # 3. Dashboard loads with seeded alerts (low stock Atta, expiring Milk & Marie Gold, expired Butter)
    r_dash = api_client.get("/api/dashboard?period=day")
    assert r_dash.status_code == 200
    dash = r_dash.json()
    assert dash["alerts"]["low_stock_count"] >= 1
    assert dash["alerts"]["expiring_soon_count"] >= 2
    assert dash["alerts"]["expired_blocked_count"] >= 1

    # 4. Expired batch clearance via HTTP returns strict HTTP 400
    expired_item = dash["alerts"]["expired_blocked_batches"][0]
    r_clear_bad = api_client.post(
        "/api/inventory/clearance",
        json={
            "product_id": expired_item["product_id"],
            "batch_id": expired_item["batch_id"],
            "discount_pct": 25.0,
        },
    )
    assert r_clear_bad.status_code == 400

    # 5. CSV & Excel endpoints return valid downloads
    assert api_client.get("/api/ledger/export/csv").status_code == 200
    assert api_client.get("/api/ledger/export/excel").status_code == 200

    # 6. Demo reset requires valid PIN
    assert api_client.post("/api/shop/reset-demo", json={"pin": "0000"}).status_code == 401
    r_reset = api_client.post("/api/shop/reset-demo", json={"pin": "1234"})
    assert r_reset.status_code == 200
    assert r_reset.json()["status"] == "reset_complete"
