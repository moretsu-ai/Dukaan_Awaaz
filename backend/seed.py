"""Auto-seed demo data for 'Gupta Kirana Store' (PIN: 1234, Opening Cash: ₹5,000)."""

from __future__ import annotations

import json
from datetime import timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from backend.models import (
    AuditLog,
    Bill,
    BillItem,
    CashTransaction,
    Customer,
    Product,
    ProductBatch,
    Reminder,
    Sale,
    Shop,
    Supplier,
    UdhaarTransaction,
    WastageLog,
    utc_now,
)
from backend.services.common import hash_pin, log_audit, round_money, today_date


def _wipe_all_tables(db: Session) -> None:
    """Clear all rows in FK-safe order for clean demo resets."""
    for model in (
        AuditLog,
        Reminder,
        WastageLog,
        CashTransaction,
        UdhaarTransaction,
        Sale,
        BillItem,
        Bill,
        ProductBatch,
        Product,
        Customer,
        Supplier,
        Shop,
    ):
        db.execute(delete(model))
    db.flush()


def seed_demo_shop(db: Session, force_reset: bool = False) -> Shop:
    """Seed 'Gupta Kirana Store' if empty (or wipe and re-seed when force_reset=True)."""
    if force_reset:
        _wipe_all_tables(db)
    else:
        existing = db.scalar(select(Shop).order_by(Shop.id.asc()))
        if existing is not None:
            return existing

    now = utc_now()
    today = today_date()

    # 1. Shop profile
    shop = Shop(
        name="Gupta Kirana Store",
        owner_name="Ramesh Gupta",
        business_types_json=json.dumps(["kirana", "dairy", "sabzi_mandi"]),
        pin_hash=hash_pin("1234"),
        language="hi-IN",
        bolkar_batao_enabled=False,
        step_learn_enabled=True,
        opening_cash=5000.0,
        created_at=now - timedelta(days=45),
    )
    db.add(shop)
    db.flush()

    # 2. Suppliers
    suppliers = [
        Supplier(
            shop_id=shop.id,
            name="Mahavir Wholesale Distributors",
            phone="9810011223",
            category="Kirana & FMCG",
            notes="Weekly Wednesday delivery",
        ),
        Supplier(
            shop_id=shop.id,
            name="Azadpur Sabzi Mandi Traders",
            phone="9810044556",
            category="Fresh Vegetables",
            notes="Morning 6 AM fresh lot",
        ),
        Supplier(
            shop_id=shop.id,
            name="Amul Dairy Depot",
            phone="9810077889",
            category="Milk & Dairy",
            notes="Daily chilled supply",
        ),
    ]
    db.add_all(suppliers)
    db.flush()

    # 3. Products & FIFO/FEFO batches
    products_map: dict[str, Product] = {}
    batches_map: dict[str, ProductBatch] = {}

    def add_item(
        key: str,
        name: str,
        aliases: str,
        unit: str,
        sell_price: float,
        mrp: float,
        low_threshold: float,
        batch_specs: list[dict],
    ) -> Product:
        p = Product(
            shop_id=shop.id,
            name=name,
            hindi_aliases=aliases,
            unit=unit,
            default_selling_price=sell_price,
            mrp=mrp,
            low_stock_threshold=low_threshold,
            created_at=now - timedelta(days=30),
        )
        db.add(p)
        db.flush()
        products_map[key] = p
        for spec in batch_specs:
            b = ProductBatch(
                shop_id=shop.id,
                product_id=p.id,
                batch_label=spec["label"],
                qty_initial=spec["qty_initial"],
                qty_remaining=spec["qty_remaining"],
                cost_price=spec["cost_price"],
                mrp=spec.get("mrp", mrp),
                expiry_date=spec.get("expiry_date"),
                is_blocked_expired=spec.get("is_blocked_expired", False),
                received_at=spec["received_at"],
            )
            db.add(b)
            db.flush()
            if spec.get("ref"):
                batches_map[spec["ref"]] = b
        return p

    # Parle-G: exact 2 batches -> 5 old + 20 new
    add_item(
        "parle_g",
        "Parle-G",
        "parle g, parle-g, parle biscuit, biscuit",
        "pack",
        10.0,
        10.0,
        6.0,
        [
            {
                "ref": "parle_old",
                "label": "Old Batch",
                "qty_initial": 5.0,
                "qty_remaining": 5.0,
                "cost_price": 8.0,
                "expiry_date": today + timedelta(days=90),
                "received_at": now - timedelta(days=25),
            },
            {
                "ref": "parle_new",
                "label": "New Batch",
                "qty_initial": 20.0,
                "qty_remaining": 20.0,
                "cost_price": 8.5,
                "expiry_date": today + timedelta(days=180),
                "received_at": now - timedelta(days=2),
            },
        ],
    )

    # Aloo: cost ₹25/kg so 3 kg spoilage = exact -₹75 loss
    add_item(
        "aloo",
        "Aloo",
        "potato, aaloo, alu, batata",
        "kg",
        35.0,
        35.0,
        5.0,
        [
            {
                "ref": "aloo_main",
                "label": "Mandi Lot-1",
                "qty_initial": 30.0,
                "qty_remaining": 25.0,
                "cost_price": 25.0,
                "expiry_date": None,
                "received_at": now - timedelta(days=4),
            }
        ],
    )

    # Pyaaz
    add_item(
        "pyaaz",
        "Pyaaz",
        "onion, pyaz, kanda",
        "kg",
        45.0,
        45.0,
        5.0,
        [
            {
                "ref": "pyaaz_main",
                "label": "Mandi Lot-1",
                "qty_initial": 25.0,
                "qty_remaining": 19.0,
                "cost_price": 32.0,
                "expiry_date": None,
                "received_at": now - timedelta(days=3),
            }
        ],
    )

    # Basmati Chawal
    add_item(
        "chawal",
        "Basmati Chawal",
        "chawal, rice, basmati, basmati rice",
        "kg",
        110.0,
        120.0,
        5.0,
        [
            {
                "ref": "chawal_main",
                "label": "Lot-2026-A",
                "qty_initial": 30.0,
                "qty_remaining": 21.0,
                "cost_price": 85.0,
                "expiry_date": today + timedelta(days=240),
                "received_at": now - timedelta(days=18),
            }
        ],
    )

    # Sugar / Cheeni
    add_item(
        "sugar",
        "Sugar (Cheeni)",
        "cheeni, sugar, chini, shakkar",
        "kg",
        46.0,
        48.0,
        5.0,
        [
            {
                "ref": "sugar_main",
                "label": "Lot-2026-B",
                "qty_initial": 25.0,
                "qty_remaining": 17.0,
                "cost_price": 38.0,
                "expiry_date": today + timedelta(days=210),
                "received_at": now - timedelta(days=14),
            }
        ],
    )

    # Bread
    add_item(
        "bread",
        "Bread",
        "harvest bread, double roti, pav",
        "loaf",
        45.0,
        45.0,
        3.0,
        [
            {
                "ref": "bread_main",
                "label": "Fresh Morning",
                "qty_initial": 12.0,
                "qty_remaining": 8.0,
                "cost_price": 36.0,
                "expiry_date": today + timedelta(days=4),
                "received_at": now - timedelta(days=1),
            }
        ],
    )

    # Amul Milk (expires in 22d -> eligible for clearance)
    add_item(
        "amul_milk",
        "Amul Milk",
        "amul doodh, doodh, milk, amul taaza",
        "pack",
        68.0,
        68.0,
        4.0,
        [
            {
                "ref": "amul_milk_22d",
                "label": "Tetra-22d",
                "qty_initial": 15.0,
                "qty_remaining": 12.0,
                "cost_price": 60.0,
                "expiry_date": today + timedelta(days=22),
                "received_at": now - timedelta(days=5),
            }
        ],
    )

    # Britannia Marie Gold (expires in 18d -> eligible for clearance)
    add_item(
        "marie_gold",
        "Britannia Marie Gold",
        "marie gold, marie, britannia, marie biscuit",
        "pack",
        35.0,
        35.0,
        4.0,
        [
            {
                "ref": "marie_18d",
                "label": "Batch-18d",
                "qty_initial": 14.0,
                "qty_remaining": 10.0,
                "cost_price": 28.0,
                "expiry_date": today + timedelta(days=18),
                "received_at": now - timedelta(days=20),
            }
        ],
    )

    # Aashirvaad Atta (low stock: 2 <= threshold 5)
    add_item(
        "atta",
        "Aashirvaad Atta",
        "atta, aata, aashirvaad, wheat flour, gehu atta",
        "pack",
        245.0,
        255.0,
        5.0,
        [
            {
                "ref": "atta_low",
                "label": "5kg-Bag-Lot",
                "qty_initial": 10.0,
                "qty_remaining": 2.0,
                "cost_price": 215.0,
                "expiry_date": today + timedelta(days=120),
                "received_at": now - timedelta(days=16),
            }
        ],
    )

    # Amul Butter (1 already-expired blocked batch + 1 fresh batch for demo clarity)
    add_item(
        "amul_butter",
        "Amul Butter",
        "butter, makkhan, amul makkhan",
        "pack",
        60.0,
        60.0,
        3.0,
        [
            {
                "ref": "butter_expired",
                "label": "Expired Lot",
                "qty_initial": 2.0,
                "qty_remaining": 2.0,
                "cost_price": 52.0,
                "expiry_date": today - timedelta(days=4),
                "is_blocked_expired": True,
                "received_at": now - timedelta(days=40),
            },
            {
                "ref": "butter_fresh",
                "label": "New Lot",
                "qty_initial": 8.0,
                "qty_remaining": 8.0,
                "cost_price": 53.0,
                "expiry_date": today + timedelta(days=75),
                "received_at": now - timedelta(days=3),
            },
        ],
    )

    # 4. Customers & Relative Khata (Mukesh + Mohan [son], Sharma ji [₹300 udhaar])
    mukesh = Customer(
        shop_id=shop.id,
        name="Mukesh",
        phone="9876543210",
        outstanding_udhaar=10.0,
        created_at=now - timedelta(days=25),
    )
    db.add(mukesh)
    db.flush()

    mohan = Customer(
        shop_id=shop.id,
        name="Mohan",
        phone="9876543211",
        parent_customer_id=mukesh.id,
        relation_label="ladka",
        outstanding_udhaar=0.0,
        created_at=now - timedelta(days=20),
    )
    sharma = Customer(
        shop_id=shop.id,
        name="Sharma ji",
        phone="9811223344",
        outstanding_udhaar=300.0,
        created_at=now - timedelta(days=22),
    )
    sunita = Customer(
        shop_id=shop.id,
        name="Sunita Devi",
        phone="9899001122",
        outstanding_udhaar=0.0,
        created_at=now - timedelta(days=15),
    )
    db.add_all([mohan, sharma, sunita])
    db.flush()

    # Matching udhaar transactions for seeded balances
    db.add_all(
        [
            UdhaarTransaction(
                shop_id=shop.id,
                customer_id=mukesh.id,
                txn_type="credit_given",
                amount=10.0,
                payment_mode="credit",
                note="Previous balance on Mukesh khata",
                created_at=now - timedelta(days=2),
            ),
            UdhaarTransaction(
                shop_id=shop.id,
                customer_id=sharma.id,
                txn_type="credit_given",
                amount=300.0,
                payment_mode="credit",
                note="Monthly ration udhaar",
                created_at=now - timedelta(days=5),
            ),
        ]
    )

    # Reminders
    db.add(
        Reminder(
            shop_id=shop.id,
            customer_id=sharma.id,
            reminder_type="udhaar",
            message="Sharma ji se ₹300 udhaar lena hai",
            due_date=today + timedelta(days=2),
            is_resolved=False,
        )
    )

    # 5. Historical sample bills/sales across Day / Week / Month
    def seed_sale_bill(
        bill_no: str,
        source: str,
        payment_mode: str,
        customer_obj: Customer | None,
        created_ts,
        line_specs: list[tuple[str, str, float]],
    ) -> None:
        bill = Bill(
            shop_id=shop.id,
            bill_number=bill_no,
            source=source,
            customer_id=customer_obj.id if customer_obj else None,
            payment_mode=payment_mode,
            created_at=created_ts,
        )
        db.add(bill)
        db.flush()

        total = 0.0
        for prod_key, batch_ref, qty in line_specs:
            prod = products_map[prod_key]
            batch = batches_map[batch_ref]
            line_total = round_money(prod.default_selling_price * qty)
            profit = round_money((prod.default_selling_price - batch.cost_price) * qty)
            total = round_money(total + line_total)

            db.add(
                BillItem(
                    bill_id=bill.id,
                    product_id=prod.id,
                    product_name=prod.name,
                    quantity=qty,
                    unit=prod.unit,
                    unit_price=prod.default_selling_price,
                    discount_amount=0.0,
                    line_total=line_total,
                    clearance_applied=False,
                )
            )
            db.add(
                Sale(
                    shop_id=shop.id,
                    bill_id=bill.id,
                    product_id=prod.id,
                    batch_id=batch.id,
                    product_name=prod.name,
                    quantity=qty,
                    unit=prod.unit,
                    unit_price=prod.default_selling_price,
                    unit_cost=batch.cost_price,
                    total_amount=line_total,
                    profit_amount=profit,
                    payment_mode=payment_mode,
                    customer_id=customer_obj.id if customer_obj else None,
                    clearance_applied=False,
                    created_at=created_ts,
                )
            )

        bill.subtotal = total
        bill.discount_total = 0.0
        bill.grand_total = total
        if payment_mode == "cash":
            bill.cash_amount = total
            db.add(
                CashTransaction(
                    shop_id=shop.id,
                    txn_type="sale_cash",
                    direction="in",
                    amount=total,
                    reference_type="bill",
                    reference_id=bill.id,
                    note=f"Seeded bill {bill_no}",
                    created_at=created_ts,
                )
            )
        elif payment_mode == "upi":
            bill.upi_amount = total
        elif payment_mode == "credit":
            bill.credit_amount = total

    # Today's sales (Day / Week / Month)
    seed_sale_bill(
        "DA-SEED-DAY-01",
        "voice",
        "cash",
        sunita,
        now - timedelta(minutes=45),
        [("chawal", "chawal_main", 2.0), ("sugar", "sugar_main", 2.0)],
    )
    seed_sale_bill(
        "DA-SEED-DAY-02",
        "manual",
        "upi",
        None,
        now - timedelta(minutes=20),
        [("bread", "bread_main", 2.0), ("pyaaz", "pyaaz_main", 2.0)],
    )

    # This week's sales (3 days ago -> Week / Month)
    seed_sale_bill(
        "DA-SEED-WK-01",
        "parchi",
        "cash",
        sunita,
        now - timedelta(days=3),
        [("atta", "atta_low", 2.0), ("sugar", "sugar_main", 3.0)],
    )

    # This month's sales (15 days ago -> Month)
    seed_sale_bill(
        "DA-SEED-MO-01",
        "manual",
        "upi",
        None,
        now - timedelta(days=15),
        [("chawal", "chawal_main", 5.0), ("atta", "atta_low", 3.0)],
    )

    log_audit(
        db,
        shop_id=shop.id,
        action="seed_demo_shop",
        entity_type="shop",
        entity_id=shop.id,
        details={"shop_name": shop.name, "opening_cash": shop.opening_cash},
        actor="system",
    )
    db.commit()
    db.refresh(shop)
    return shop


def ensure_seeded(db: Session) -> Shop:
    """Auto-seed Gupta Kirana Store when the shops table is empty."""
    shop_count = db.scalar(select(func.count(Shop.id))) or 0
    if shop_count == 0:
        return seed_demo_shop(db, force_reset=False)
    return db.scalar(select(Shop).order_by(Shop.id.asc()))  # type: ignore[return-value]
