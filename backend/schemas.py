"""Pydantic v2 request and response schemas for DukaanAwaaz."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# System & Shop / Auth Schemas
# ---------------------------------------------------------------------------


class SystemStatusOut(BaseModel):
    status: str = "ok"
    wispr_configured: bool
    gemini_configured: bool
    mode: Literal["live", "partial", "demo_keyless"]
    database_ready: bool = True
    demo_shop_name: str = "Gupta Kirana Store"
    demo_pin: str = "1234"


class ShopOut(ORMModel):
    id: int
    name: str
    owner_name: str
    business_types: list[str]
    language: str
    voice_gender: Literal["male", "female"] = "female"
    bolkar_batao_enabled: bool
    step_learn_enabled: bool
    opening_cash: float
    created_at: datetime


class VerifyPinIn(BaseModel):
    pin: str = Field(..., min_length=4, max_length=12)
    shop_id: Optional[int] = None


class VerifyPinOut(BaseModel):
    verified: bool
    shop_id: int
    shop_name: str
    owner_name: str
    language: str
    voice_gender: Literal["male", "female"] = "female"
    bolkar_batao_enabled: bool
    step_learn_enabled: bool


class ShopSettingsUpdateIn(BaseModel):
    name: Optional[str] = None
    owner_name: Optional[str] = None
    business_types: Optional[list[str]] = None
    language: Optional[str] = None
    voice_gender: Optional[Literal["male", "female"]] = None
    bolkar_batao_enabled: Optional[bool] = None
    step_learn_enabled: Optional[bool] = None
    opening_cash: Optional[float] = Field(default=None, ge=0)
    new_pin: Optional[str] = Field(default=None, min_length=4, max_length=12)


class ShopAccessibilityUpdateIn(BaseModel):
    language: Optional[str] = None
    voice_gender: Optional[Literal["male", "female"]] = None
    bolkar_batao_enabled: Optional[bool] = None
    step_learn_enabled: Optional[bool] = None


class TtsRequestIn(BaseModel):
    text: str = Field(..., min_length=1, max_length=1500)
    language: str = "hi-IN"
    gender: Literal["male", "female"] = "female"
    rate: Literal["slow", "normal"] = "normal"


class ResetDemoIn(BaseModel):
    pin: str = Field(..., min_length=4, max_length=12)


class BusinessPresetOut(BaseModel):
    key: str
    label: str
    hindi_label: str
    category: str
    sample_items: list[str]
    dictionary_terms: list[str]


class MergeBusinessesIn(BaseModel):
    business_keys: list[str] = Field(..., min_length=1)


# ---------------------------------------------------------------------------
# Inventory & Batch Schemas
# ---------------------------------------------------------------------------


class ProductBatchOut(ORMModel):
    id: int
    product_id: int
    batch_label: str
    qty_initial: float
    qty_remaining: float
    cost_price: float
    mrp: Optional[float] = None
    expiry_date: Optional[date] = None
    days_to_expiry: Optional[int] = None
    is_blocked_expired: bool
    clearance_discount_pct: float
    clearance_note: Optional[str] = None
    received_at: datetime


class AddProductBatchIn(BaseModel):
    product_id: Optional[int] = None
    product_name: Optional[str] = None
    hindi_aliases: str = ""
    unit: str = "pcs"
    default_selling_price: Optional[float] = Field(default=None, gt=0)
    low_stock_threshold: float = Field(default=5.0, ge=0)
    batch_label: Optional[str] = None
    quantity: float = Field(..., gt=0)
    cost_price: float = Field(..., ge=0)
    mrp: Optional[float] = Field(default=None, gt=0)
    expiry_date: Optional[date] = None
    received_at: Optional[datetime] = None


class BulkRestockItemIn(BaseModel):
    name: str = Field(..., min_length=1)
    quantity: float = Field(..., gt=0)
    unit: str = "pcs"
    cost_price: float = Field(..., ge=0)
    mrp: Optional[float] = Field(default=None, gt=0)
    selling_price: Optional[float] = Field(default=None, gt=0)
    expiry_date: Optional[date] = None
    batch_label: Optional[str] = None


class BulkRestockIn(BaseModel):
    supplier_name: Optional[str] = None
    bill_date: Optional[date] = None
    items: list[BulkRestockItemIn] = Field(..., min_length=1)


class WastageIn(BaseModel):
    product_id: Optional[int] = None
    product_name: Optional[str] = None
    quantity: float = Field(..., gt=0)
    reason: str = "spoiled"
    note: Optional[str] = None
    batch_id: Optional[int] = None


class WastageOut(ORMModel):
    id: int
    product_id: Optional[int] = None
    batch_id: Optional[int] = None
    product_name: str
    quantity: float
    unit: str
    unit_cost: float
    loss_amount: float
    reason: str
    note: Optional[str] = None
    created_at: datetime


class ClearanceOfferIn(BaseModel):
    product_id: int
    batch_id: Optional[int] = None
    discount_pct: float = Field(..., gt=0, le=90)


class ClearanceOfferOut(BaseModel):
    product_id: int
    product_name: str
    batch_id: int
    batch_label: str
    discount_pct: float
    original_price: float
    discounted_price: float
    expiry_date: Optional[date] = None
    warning_label: str


class ProductIntelligenceOut(BaseModel):
    id: int
    name: str
    hindi_aliases: str
    unit: str
    default_selling_price: float
    mrp: Optional[float] = None
    low_stock_threshold: float
    total_qty: float
    sellable_qty: float
    expired_qty: float
    is_low_stock: bool
    batch_split_preview: str
    clearance_discount_pct: float
    clearance_note: Optional[str] = None
    earliest_expiry_date: Optional[date] = None
    days_to_earliest_expiry: Optional[int] = None
    batches: list[ProductBatchOut]


class InventoryIntelligenceOut(BaseModel):
    total_products: int
    low_stock_count: int
    expiring_soon_count: int
    expired_blocked_count: int
    products: list[ProductIntelligenceOut]
    low_stock_items: list[ProductIntelligenceOut]
    expiring_soon_batches: list[dict[str, Any]]
    expired_blocked_batches: list[dict[str, Any]]


# ---------------------------------------------------------------------------
# Billing, Sales & P&L Schemas
# ---------------------------------------------------------------------------


class BillItemIn(BaseModel):
    product_id: Optional[int] = None
    product_name: Optional[str] = None
    quantity: float = Field(..., gt=0)
    unit_price: Optional[float] = Field(default=None, gt=0)


class CreateBillIn(BaseModel):
    items: list[BillItemIn] = Field(..., min_length=1)
    source: Literal["voice", "parchi", "manual"] = "manual"
    customer_id: Optional[int] = None
    customer_name: Optional[str] = None
    payment_mode: Literal["cash", "upi", "credit", "mixed"] = "cash"
    cash_amount: Optional[float] = Field(default=None, ge=0)
    upi_amount: Optional[float] = Field(default=None, ge=0)
    credit_amount: Optional[float] = Field(default=None, ge=0)
    notes: Optional[str] = None


class BillItemOut(ORMModel):
    id: int
    product_id: Optional[int] = None
    product_name: str
    quantity: float
    unit: str
    unit_price: float
    discount_amount: float
    line_total: float
    clearance_applied: bool
    clearance_note: Optional[str] = None


class SaleOut(ORMModel):
    id: int
    bill_id: Optional[int] = None
    product_id: Optional[int] = None
    batch_id: Optional[int] = None
    product_name: str
    quantity: float
    unit: str
    unit_price: float
    unit_cost: float
    total_amount: float
    profit_amount: float
    payment_mode: str
    customer_id: Optional[int] = None
    clearance_applied: bool
    created_at: datetime


class BillOut(ORMModel):
    id: int
    bill_number: str
    source: str
    customer_id: Optional[int] = None
    customer_name: Optional[str] = None
    payment_mode: str
    cash_amount: float
    upi_amount: float
    credit_amount: float
    subtotal: float
    discount_total: float
    grand_total: float
    total_profit: float = 0.0
    printed: bool
    notes: Optional[str] = None
    created_at: datetime
    items: list[BillItemOut] = Field(default_factory=list)
    sales: list[SaleOut] = Field(default_factory=list)


class PnLSummaryOut(BaseModel):
    period: Literal["day", "week", "month"]
    start_at: datetime
    end_at: datetime
    gross_sales: float
    cogs: float
    gross_profit: float
    wastage_loss: float
    net_profit: float
    cash_sales: float
    upi_sales: float
    credit_sales: float
    galla_cash: float
    opening_cash: float
    total_outstanding_udhaar: float
    bills_count: int
    sales_count: int
    wastage_count: int


# ---------------------------------------------------------------------------
# Khata, Customer & Relative Schemas
# ---------------------------------------------------------------------------


class CustomerOut(ORMModel):
    id: int
    name: str
    phone: Optional[str] = None
    parent_customer_id: Optional[int] = None
    relation_label: Optional[str] = None
    outstanding_udhaar: float
    created_at: datetime


class RecordUdhaarIn(BaseModel):
    customer_id: Optional[int] = None
    customer_name: Optional[str] = None
    amount: float = Field(..., gt=0)
    txn_type: Literal["credit_given", "payment_received"] = "credit_given"
    payment_mode: Optional[Literal["cash", "upi", "credit"]] = None
    note: Optional[str] = None


class LinkRelativeIn(BaseModel):
    parent_customer_id: Optional[int] = None
    parent_name: Optional[str] = None
    relative_customer_id: Optional[int] = None
    relative_name: str = Field(..., min_length=1)
    relation_label: str = Field(default="ladka", min_length=1)
    phone: Optional[str] = None


class SaveContactIn(BaseModel):
    customer_id: Optional[int] = None
    customer_name: Optional[str] = None
    phone: str = Field(..., min_length=5, max_length=32)


class AuditLogOut(ORMModel):
    id: int
    shop_id: Optional[int] = None
    action: str
    entity_type: str
    entity_id: Optional[int] = None
    actor: str
    details_json: str
    created_at: datetime


# ---------------------------------------------------------------------------
# Phase 2: Voice, AI Agent, Translation & Market Price Schemas
# ---------------------------------------------------------------------------


class VoiceCommandIn(BaseModel):
    transcript: str = Field(..., min_length=1)
    session_id: Optional[str] = None
    language: Optional[str] = None


class VoiceConfirmIn(BaseModel):
    pending_action_id: str = Field(..., min_length=1)
    approved: bool = True


class TranslateIn(BaseModel):
    text: str = Field(..., min_length=1)
    target_language: str = Field(default="ta-IN", min_length=2)
    source_language: str = "auto"


class MarketPriceCheckIn(BaseModel):
    product_ids: Optional[list[int]] = None
    product_names: Optional[list[str]] = None
