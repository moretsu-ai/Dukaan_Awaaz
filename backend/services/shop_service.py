"""Shop management, 25+ Indian business presets, PIN auth, dictionary terms & audit logs."""

from __future__ import annotations

import json
from typing import Any, Optional

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from backend.models import AuditLog, Customer, Product, Shop
from backend.services.common import (
    ServiceError,
    hash_pin,
    log_audit,
    verify_pin_hash,
)

# 28 authentic Indian retail & micro-business presets
BUSINESS_PRESETS: list[dict[str, Any]] = [
    {
        "key": "kirana",
        "label": "Kirana / General Store",
        "hindi_label": "किराना स्टोर",
        "category": "Grocery & Daily Needs",
        "sample_items": ["Parle-G", "Aashirvaad Atta", "Basmati Chawal", "Cheeni", "Mustard Oil"],
        "dictionary_terms": ["Parle-G", "Aashirvaad", "Atta", "Chawal", "Cheeni", "Dal", "Tel", "Namak", "Kirana"],
    },
    {
        "key": "sabzi_mandi",
        "label": "Sabzi & Fruit Shop",
        "hindi_label": "सब्ज़ी और फल की दुकान",
        "category": "Fresh Produce",
        "sample_items": ["Aloo", "Pyaaz", "Tamatar", "Dhaniya", "Kela"],
        "dictionary_terms": ["Aloo", "Pyaaz", "Tamatar", "Mirchi", "Adrak", "Lahsun", "Sabzi", "Kilo", "Pao"],
    },
    {
        "key": "dairy",
        "label": "Dairy & Milk Booth",
        "hindi_label": "डेयरी / दूध बूथ",
        "category": "Dairy & Fresh",
        "sample_items": ["Amul Milk", "Dahi", "Paneer", "Amul Butter", "Chaach"],
        "dictionary_terms": ["Amul", "Doodh", "Dahi", "Paneer", "Ghee", "Makkhan", "Chaach", "Lassi"],
    },
    {
        "key": "bakery",
        "label": "Bakery & Confectionery",
        "hindi_label": "बेकरी और बिस्कुट",
        "category": "Food & Bakery",
        "sample_items": ["Harvest Bread", "Rusk", "Britannia Marie Gold", "Cream Roll", "Cake"],
        "dictionary_terms": ["Bread", "Pav", "Rusk", "Britannia", "Marie Gold", "Biscuit", "Patties", "Cake"],
    },
    {
        "key": "medical",
        "label": "Medical / Chemist Store",
        "hindi_label": "मेडिकल स्टोर",
        "category": "Health & Pharma",
        "sample_items": ["Paracetamol", "ORS", "Band-Aid", "Cough Syrup", "Digene"],
        "dictionary_terms": ["Dolo", "Crocin", "Paracetamol", "ORS", "Strip", "Tablet", "Syrup", "Patta"],
    },
    {
        "key": "tea_snacks",
        "label": "Chai & Nashta Stall",
        "hindi_label": "चाय-नाश्ता स्टॉल",
        "category": "Food & Beverage",
        "sample_items": ["Cutting Chai", "Samosa", "Kachori", "Bun Maska", "Poha"],
        "dictionary_terms": ["Chai", "Samosa", "Kachori", "Jalebi", "Poha", "Bun Maska", "Kulhad"],
    },
    {
        "key": "sweet_shop",
        "label": "Mithai / Sweet Shop",
        "hindi_label": "मिठाई की दुकान",
        "category": "Food & Bakery",
        "sample_items": ["Kaju Katli", "Gulab Jamun", "Besan Laddu", "Barfi", "Rasgulla"],
        "dictionary_terms": ["Mithai", "Laddu", "Barfi", "Kaju Katli", "Gulab Jamun", "Rasgulla", "Dabba"],
    },
    {
        "key": "stationery",
        "label": "Stationery & Books",
        "hindi_label": "स्टेशनरी और किताबें",
        "category": "Education & Office",
        "sample_items": ["Classmate Notebook", "Ball Pen", "Pencil Box", "A4 Paper", "Chart Paper"],
        "dictionary_terms": ["Copy", "Register", "Pen", "Pencil", "Rubber", "Scale", "File", "Chart"],
    },
    {
        "key": "mobile_accessories",
        "label": "Mobile & Recharge Shop",
        "hindi_label": "मोबाइल और रिचार्ज शॉप",
        "category": "Electronics",
        "sample_items": ["Tempered Glass", "Type-C Cable", "Charger", "Earphones", "Mobile Cover"],
        "dictionary_terms": ["Tempered Glass", "Charger", "Data Cable", "Earphone", "Cover", "Recharge", "SIM"],
    },
    {
        "key": "hardware",
        "label": "Hardware & Paint Store",
        "hindi_label": "हार्डवेयर और पेंट",
        "category": "Construction & Tools",
        "sample_items": ["Nails", "Asian Paints", "PVC Pipe", "Fevicol", "Padlock"],
        "dictionary_terms": ["Keel", "Paint", "Brush", "Pipe", "Fevicol", "Tala", "Nut Bolt", "Cement"],
    },
    {
        "key": "electrical",
        "label": "Electrical & Lights",
        "hindi_label": "इलेक्ट्रिकल शॉप",
        "category": "Electronics",
        "sample_items": ["LED Bulb 9W", "Switch Board", "Extension Cord", "Wire Roll", "MCB"],
        "dictionary_terms": ["LED Bulb", "Tubelight", "Switch", "Socket", "Wire", "Holder", "Regulator"],
    },
    {
        "key": "garments",
        "label": "Readymade Garments",
        "hindi_label": "रेडीमेड कपड़े",
        "category": "Apparel & Fashion",
        "sample_items": ["Cotton Kurti", "T-Shirt", "Jeans", "Saree", "Kids Set"],
        "dictionary_terms": ["Kurti", "Saree", "Suit", "Jeans", "Shirt", "Dupatta", "Kapda"],
    },
    {
        "key": "footwear",
        "label": "Footwear / Chappal Shop",
        "hindi_label": "जूते-चप्पल की दुकान",
        "category": "Apparel & Fashion",
        "sample_items": ["Hawai Chappal", "School Shoes", "Sandals", "Sports Shoes", "Socks"],
        "dictionary_terms": ["Chappal", "Joota", "Sandal", "Moja", "Jodi", "Size"],
    },
    {
        "key": "cosmetics",
        "label": "Cosmetics & Shringar",
        "hindi_label": "कॉस्मेटिक्स और शृंगार",
        "category": "Personal Care",
        "sample_items": ["Bindi", "Bangles", "Kajal", "Hair Oil", "Face Cream"],
        "dictionary_terms": ["Bindi", "Choodi", "Kajal", "Lipstick", "Mehndi", "Shampoo", "Cream"],
    },
    {
        "key": "paan_shop",
        "label": "Paan & Mouth Freshener",
        "hindi_label": "पान की दुकान",
        "category": "Grocery & Daily Needs",
        "sample_items": ["Meetha Paan", "Saunf", "Elaichi", "Supari", "Water Bottle"],
        "dictionary_terms": ["Paan", "Meetha Paan", "Saunf", "Elaichi", "Supari", "Bisleri"],
    },
    {
        "key": "flour_mill",
        "label": "Atta Chakki / Flour Mill",
        "hindi_label": "आटा चक्की",
        "category": "Grocery & Daily Needs",
        "sample_items": ["Gehu Pisai", "Besan", "Makki Atta", "Daliya", "Chokar"],
        "dictionary_terms": ["Chakki", "Pisai", "Gehu", "Besan", "Daliya", "Bajra", "Jowar"],
    },
    {
        "key": "poultry_meat",
        "label": "Eggs, Chicken & Fish",
        "hindi_label": "अंडे और मीट शॉप",
        "category": "Fresh Produce",
        "sample_items": ["Eggs Tray", "Chicken Curry Cut", "Rohu Fish", "Mutton"],
        "dictionary_terms": ["Anda", "Crate", "Tray", "Chicken", "Machli", "Mutton", "Kilo"],
    },
    {
        "key": "auto_parts",
        "label": "Auto Parts & Puncture",
        "hindi_label": "ऑटो पार्ट्स और पंचर",
        "category": "Automotive",
        "sample_items": ["Engine Oil", "Tyre Tube", "Brake Shoe", "Spark Plug", "Puncture Repair"],
        "dictionary_terms": ["Mobil Oil", "Tube", "Tyre", "Puncture", "Clutch Wire", "Brake", "Service"],
    },
    {
        "key": "tailor",
        "label": "Tailor & Boutique",
        "hindi_label": "दर्ज़ी / बुटीक",
        "category": "Services",
        "sample_items": ["Blouse Stitching", "Suit Stitching", "Pant Alteration", "Fall Pico"],
        "dictionary_terms": ["Silai", "Blouse", "Suit", "Alteration", "Pico", "Astar", "Naap"],
    },
    {
        "key": "salon",
        "label": "Salon & Beauty Parlour",
        "hindi_label": "सैलून / ब्यूटी पार्लर",
        "category": "Services",
        "sample_items": ["Haircut", "Shave", "Facial", "Threading", "Head Massage"],
        "dictionary_terms": ["Cutting", "Shaving", "Facial", "Threading", "Waxing", "Massage"],
    },
    {
        "key": "flowers_puja",
        "label": "Phool & Puja Samagri",
        "hindi_label": "फूल और पूजा सामग्री",
        "category": "Religious & Seasonal",
        "sample_items": ["Genda Mala", "Agarbatti", "Kapoor", "Diya", "Nariyal"],
        "dictionary_terms": ["Mala", "Phool", "Agarbatti", "Dhoop", "Kapoor", "Nariyal", "Chunri"],
    },
    {
        "key": "utensils",
        "label": "Bartan / Utensils Store",
        "hindi_label": "बर्तन भंडार",
        "category": "Home & Kitchen",
        "sample_items": ["Steel Thali", "Pressure Cooker", "Tawa", "Kadhai", "Lunch Box"],
        "dictionary_terms": ["Thali", "Katori", "Cooker", "Tawa", "Kadhai", "Steel", "Bartan"],
    },
    {
        "key": "agri_seeds",
        "label": "Beej & Khad Bhandar",
        "hindi_label": "बीज और खाद भंडार",
        "category": "Agriculture",
        "sample_items": ["Urea Bag", "DAP Fertilizer", "Wheat Seeds", "Pesticide Spray"],
        "dictionary_terms": ["Khad", "Urea", "DAP", "Beej", "Dawai", "Bori", "Spray"],
    },
    {
        "key": "electronics_repair",
        "label": "Appliance & TV Repair",
        "hindi_label": "इलेक्ट्रॉनिक्स रिपेयर",
        "category": "Services",
        "sample_items": ["Fan Capacitor", "Mixer Jar Repair", "Iron Coil", "TV Remote"],
        "dictionary_terms": ["Capacitor", "Pankha", "Mixer", "Press", "Remote", "Repair", "Service"],
    },
    {
        "key": "photocopy_cyber",
        "label": "Xerox & Online Seva Kendra",
        "hindi_label": "ज़ेरॉक्स और ऑनलाइन सेवा",
        "category": "Education & Office",
        "sample_items": ["Photocopy", "Color Print", "Lamination", "Passport Photo", "Form Filling"],
        "dictionary_terms": ["Xerox", "Photocopy", "Printout", "Lamination", "Scan", "Aadhaar", "Form"],
    },
    {
        "key": "cold_drinks_icecream",
        "label": "Cold Drinks & Ice Cream",
        "hindi_label": "कोल्ड ड्रिंक और आइसक्रीम",
        "category": "Food & Beverage",
        "sample_items": ["Thums Up", "Maaza", "Amul Ice Cream", "Soda", "Water Bottle"],
        "dictionary_terms": ["Cold Drink", "Thums Up", "Sprite", "Maaza", "Ice Cream", "Kulfi", "Bottle"],
    },
    {
        "key": "plastic_home",
        "label": "Plastic & Home Utility",
        "hindi_label": "प्लास्टिक और घरेलू सामान",
        "category": "Home & Kitchen",
        "sample_items": ["Bucket", "Mug", "Storage Box", "Broom", "Mop"],
        "dictionary_terms": ["Balti", "Mugga", "Dabba", "Jhadu", "Pocha", "Tokri", "Plastic"],
    },
    {
        "key": "dry_fruits_spices",
        "label": "Masala & Dry Fruits Store",
        "hindi_label": "मसाले और ड्राई फ्रूट्स",
        "category": "Grocery & Daily Needs",
        "sample_items": ["Badam", "Kaju", "Kishmish", "Haldi Powder", "Garam Masala"],
        "dictionary_terms": ["Badam", "Kaju", "Kishmish", "Haldi", "Jeera", "Mirch", "Masala", "MDH"],
    },
]

_PRESET_BY_KEY: dict[str, dict[str, Any]] = {p["key"]: p for p in BUSINESS_PRESETS}


def list_business_presets() -> list[dict[str, Any]]:
    """Return all 25+ Indian business presets."""
    return list(BUSINESS_PRESETS)


def merge_business_presets(business_keys: list[str]) -> dict[str, Any]:
    """Merge multiple business presets for hybrid Indian shops (e.g. Kirana + Dairy + Sabzi)."""
    cleaned_keys: list[str] = []
    matched_presets: list[dict[str, Any]] = []
    unknown_keys: list[str] = []

    for raw_key in business_keys:
        key = raw_key.strip().lower()
        if not key:
            continue
        if key in _PRESET_BY_KEY:
            if key not in cleaned_keys:
                cleaned_keys.append(key)
                matched_presets.append(_PRESET_BY_KEY[key])
        else:
            # Support custom business types seamlessly
            if key not in cleaned_keys:
                cleaned_keys.append(key)
                unknown_keys.append(raw_key.strip())

    if not cleaned_keys:
        raise ServiceError("At least one business type must be selected.", status_code=400)

    sample_items: list[str] = []
    dictionary_terms: list[str] = []
    labels: list[str] = []

    for preset in matched_presets:
        labels.append(preset["label"])
        for item in preset["sample_items"]:
            if item not in sample_items:
                sample_items.append(item)
        for term in preset["dictionary_terms"]:
            if term not in dictionary_terms:
                dictionary_terms.append(term)

    for custom in unknown_keys:
        labels.append(custom)
        if custom not in dictionary_terms:
            dictionary_terms.append(custom)

    return {
        "business_keys": cleaned_keys,
        "labels": labels,
        "sample_items": sample_items,
        "dictionary_terms": dictionary_terms,
    }


def serialize_shop(shop: Shop) -> dict[str, Any]:
    """Serialize Shop ORM object with parsed business_types list."""
    try:
        business_types = json.loads(shop.business_types_json or "[]")
        if not isinstance(business_types, list):
            business_types = ["kirana"]
    except json.JSONDecodeError:
        business_types = ["kirana"]

    return {
        "id": shop.id,
        "name": shop.name,
        "owner_name": shop.owner_name,
        "business_types": business_types,
        "language": shop.language,
        "voice_gender": getattr(shop, "voice_gender", "female") or "female",
        "bolkar_batao_enabled": shop.bolkar_batao_enabled,
        "step_learn_enabled": shop.step_learn_enabled,
        "opening_cash": shop.opening_cash,
        "created_at": shop.created_at,
    }


def get_active_shop(db: Session, shop_id: Optional[int] = None) -> Shop:
    """Return the requested shop or the default primary shop."""
    if shop_id is not None:
        shop = db.scalar(select(Shop).where(Shop.id == shop_id))
    else:
        shop = db.scalar(select(Shop).order_by(Shop.id.asc()))
    if shop is None:
        raise ServiceError("Shop not found. Seed database first.", status_code=404)
    return shop


def verify_pin(db: Session, pin: str, shop_id: Optional[int] = None) -> dict[str, Any]:
    """Verify owner PIN for privacy-first unlock screen."""
    shop = get_active_shop(db, shop_id=shop_id)
    if not verify_pin_hash(pin, shop.pin_hash):
        raise ServiceError("Incorrect Owner PIN. Try Demo PIN: 1234.", status_code=401)
    return {
        "verified": True,
        "shop_id": shop.id,
        "shop_name": shop.name,
        "owner_name": shop.owner_name,
        "language": shop.language,
        "voice_gender": getattr(shop, "voice_gender", "female") or "female",
        "bolkar_batao_enabled": shop.bolkar_batao_enabled,
        "step_learn_enabled": shop.step_learn_enabled,
    }


def update_shop_settings(
    db: Session,
    shop_id: int,
    *,
    name: Optional[str] = None,
    owner_name: Optional[str] = None,
    business_types: Optional[list[str]] = None,
    language: Optional[str] = None,
    voice_gender: Optional[str] = None,
    bolkar_batao_enabled: Optional[bool] = None,
    step_learn_enabled: Optional[bool] = None,
    opening_cash: Optional[float] = None,
    new_pin: Optional[str] = None,
    actor: str = "owner",
) -> dict[str, Any]:
    """Update shop profile, accessibility flags, voice gender, business combo, or PIN."""
    shop = get_active_shop(db, shop_id=shop_id)
    changes: dict[str, Any] = {}

    if name is not None and name.strip():
        shop.name = name.strip()
        changes["name"] = shop.name
    if owner_name is not None and owner_name.strip():
        shop.owner_name = owner_name.strip()
        changes["owner_name"] = shop.owner_name
    if business_types is not None:
        merged = merge_business_presets(business_types)
        shop.business_types_json = json.dumps(merged["business_keys"])
        changes["business_types"] = merged["business_keys"]
    if language is not None and language.strip():
        shop.language = language.strip()
        changes["language"] = shop.language
    if voice_gender is not None:
        cleaned_gender = voice_gender.strip().lower()
        if cleaned_gender not in ("male", "female"):
            raise ServiceError("voice_gender must be 'male' or 'female'.", status_code=400)
        shop.voice_gender = cleaned_gender
        changes["voice_gender"] = shop.voice_gender
    if bolkar_batao_enabled is not None:
        shop.bolkar_batao_enabled = bolkar_batao_enabled
        changes["bolkar_batao_enabled"] = bolkar_batao_enabled
    if step_learn_enabled is not None:
        shop.step_learn_enabled = step_learn_enabled
        changes["step_learn_enabled"] = step_learn_enabled
    if opening_cash is not None:
        if opening_cash < 0:
            raise ServiceError("Opening cash cannot be negative.", status_code=400)
        shop.opening_cash = round(float(opening_cash), 2)
        changes["opening_cash"] = shop.opening_cash
    if new_pin is not None:
        if len(new_pin.strip()) < 4:
            raise ServiceError("PIN must be at least 4 characters.", status_code=400)
        shop.pin_hash = hash_pin(new_pin.strip())
        changes["pin_updated"] = True

    log_audit(
        db,
        shop_id=shop.id,
        action="update_shop_settings",
        entity_type="shop",
        entity_id=shop.id,
        details=changes,
        actor=actor,
    )
    db.commit()
    db.refresh(shop)
    return serialize_shop(shop)


def get_dictionary_terms(db: Session, shop_id: int) -> list[str]:
    """Compile dynamic Wispr Flow dictionary_context terms for a shop."""
    shop = get_active_shop(db, shop_id=shop_id)
    terms: list[str] = [
        "DukaanAwaaz",
        shop.name,
        "Khata",
        "Udhaar",
        "Galla",
        "Parchi",
        "Nagad",
        "UPI",
        "Rupaye",
        "Kilo",
        "Packet",
        "Clearance",
    ]

    try:
        keys = json.loads(shop.business_types_json or '["kirana"]')
    except json.JSONDecodeError:
        keys = ["kirana"]

    if keys:
        merged = merge_business_presets(keys)
        terms.extend(merged["dictionary_terms"])

    products = db.scalars(select(Product).where(Product.shop_id == shop.id)).all()
    for p in products:
        terms.append(p.name)
        for alias in (p.hindi_aliases or "").split(","):
            if alias.strip():
                terms.append(alias.strip())

    customers = db.scalars(select(Customer).where(Customer.shop_id == shop.id)).all()
    for c in customers:
        terms.append(c.name)
        if c.relation_label:
            terms.append(c.relation_label)

    # Deduplicate preserving order
    seen: set[str] = set()
    unique: list[str] = []
    for t in terms:
        norm = t.strip()
        if norm and norm.lower() not in seen:
            seen.add(norm.lower())
            unique.append(norm)
    return unique


def get_audit_logs(
    db: Session, shop_id: int, limit: int = 100
) -> list[AuditLog]:
    """Return latest audit log records for the shop."""
    stmt = (
        select(AuditLog)
        .where(AuditLog.shop_id == shop_id)
        .order_by(desc(AuditLog.created_at), desc(AuditLog.id))
        .limit(max(1, min(limit, 500)))
    )
    return list(db.scalars(stmt).all())


def reset_demo_shop(
    db: Session, pin: str, shop_id: Optional[int] = None, actor: str = "owner"
) -> dict[str, Any]:
    """Verify PIN, wipe all shop data, re-seed Gupta Kirana Store, and audit the reset."""
    shop = get_active_shop(db, shop_id=shop_id)
    if not verify_pin_hash(pin, shop.pin_hash):
        raise ServiceError("Incorrect Owner PIN. Demo reset rejected.", status_code=401)

    from backend.seed import seed_demo_shop

    new_shop = seed_demo_shop(db, force_reset=True)
    log_audit(
        db,
        shop_id=new_shop.id,
        action="reset_demo_shop",
        entity_type="shop",
        entity_id=new_shop.id,
        details={"reset_to": new_shop.name},
        actor=actor,
    )
    db.commit()
    return {
        "status": "reset_complete",
        "shop": serialize_shop(new_shop),
    }
