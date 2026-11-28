/**
 * Strictly typed API client matching backend/main.py & backend/schemas.py.
 * Always uses relative "/api" base URL so Vite dev proxy & Docker Nginx work identically.
 */

const API_BASE_URL = "";

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, init);
  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    let code: string | undefined;
    try {
      const errBody = (await response.json()) as { detail?: string; code?: string };
      if (errBody.detail) detail = errBody.detail;
      if (errBody.code) code = errBody.code;
    } catch {
      // keep default error message
    }
    throw new ApiError(detail, response.status, code);
  }
  return (await response.json()) as T;
}

// ---------------------------------------------------------------------------
// System, Shop & Auth Types
// ---------------------------------------------------------------------------

export interface SystemStatus {
  status: string;
  wispr_configured: boolean;
  gemini_configured: boolean;
  mode: "live" | "partial" | "demo_keyless";
  database_ready: boolean;
  demo_shop_name: string;
  demo_pin: string;
}

export type VoiceGender = "male" | "female";
export type SpeechRate = "slow" | "normal";

export interface ShopProfile {
  id: number;
  name: string;
  owner_name: string;
  business_types: string[];
  language: string;
  voice_gender: VoiceGender;
  bolkar_batao_enabled: boolean;
  step_learn_enabled: boolean;
  opening_cash: number;
  created_at: string;
}

export interface VerifyPinResponse {
  verified: boolean;
  shop_id: number;
  shop_name: string;
  owner_name: string;
  language: string;
  voice_gender: VoiceGender;
  bolkar_batao_enabled: boolean;
  step_learn_enabled: boolean;
}

export interface ShopSettingsUpdate {
  name?: string;
  owner_name?: string;
  business_types?: string[];
  language?: string;
  voice_gender?: VoiceGender;
  bolkar_batao_enabled?: boolean;
  step_learn_enabled?: boolean;
  opening_cash?: number;
  new_pin?: string;
}

export interface ShopAccessibilityUpdate {
  language?: string;
  voice_gender?: VoiceGender;
  bolkar_batao_enabled?: boolean;
  step_learn_enabled?: boolean;
}

export interface TtsRequestPayload {
  text: string;
  language: string;
  gender: VoiceGender;
  rate: SpeechRate;
}

export interface TtsVoiceLanguageInfo {
  code: string;
  key: string;
  label: string;
  native_label: string;
  male_voice: string | null;
  male_label: string;
  female_voice: string | null;
  female_label: string;
  engine: string;
}

export interface TtsVoicesResponse {
  status: string;
  default_gender: VoiceGender;
  rates: SpeechRate[];
  languages: TtsVoiceLanguageInfo[];
}

export interface BusinessPreset {
  key: string;
  label: string;
  hindi_label: string;
  category: string;
  sample_items: string[];
  dictionary_terms: string[];
}

export interface MergedBusinessPresets {
  business_keys: string[];
  labels: string[];
  sample_items: string[];
  dictionary_terms: string[];
}

export interface AuditLogEntry {
  id: number;
  shop_id: number | null;
  action: string;
  entity_type: string;
  entity_id: number | null;
  actor: string;
  details_json: string;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Inventory & Batch Types
// ---------------------------------------------------------------------------

export interface ProductBatch {
  id: number;
  product_id: number;
  batch_label: string;
  qty_initial: number;
  qty_remaining: number;
  cost_price: number;
  mrp: number | null;
  expiry_date: string | null;
  days_to_expiry: number | null;
  is_blocked_expired: boolean;
  clearance_discount_pct: number;
  clearance_note: string | null;
  received_at: string;
}

export interface ProductIntelligence {
  id: number;
  name: string;
  hindi_aliases: string;
  unit: string;
  default_selling_price: number;
  mrp: number | null;
  low_stock_threshold: number;
  total_qty: number;
  sellable_qty: number;
  expired_qty: number;
  is_low_stock: boolean;
  batch_split_preview: string;
  clearance_discount_pct: number;
  clearance_note: string | null;
  earliest_expiry_date: string | null;
  days_to_earliest_expiry: number | null;
  batches: ProductBatch[];
}

export interface ExpiringSoonBatch {
  product_id: number;
  product_name: string;
  unit: string;
  batch_id: number;
  batch_label: string;
  qty_remaining: number;
  cost_price: number;
  selling_price: number;
  expiry_date: string;
  days_to_expiry: number;
  clearance_discount_pct: number;
  clearance_note: string | null;
}

export interface ExpiredBlockedBatch {
  product_id: number;
  product_name: string;
  unit: string;
  batch_id: number;
  batch_label: string;
  qty_remaining: number;
  cost_price: number;
  expiry_date: string;
  days_to_expiry: number;
  estimated_loss: number;
}

export interface InventoryIntelligence {
  total_products: number;
  low_stock_count: number;
  expiring_soon_count: number;
  expired_blocked_count: number;
  products: ProductIntelligence[];
  low_stock_items: ProductIntelligence[];
  expiring_soon_batches: ExpiringSoonBatch[];
  expired_blocked_batches: ExpiredBlockedBatch[];
}

export interface ClearanceOfferResponse {
  product_id: number;
  product_name: string;
  batch_id: number;
  batch_label: string;
  discount_pct: number;
  original_price: number;
  discounted_price: number;
  expiry_date: string | null;
  warning_label: string;
}

// ---------------------------------------------------------------------------
// Dashboard, Billing & Ledger Types
// ---------------------------------------------------------------------------

export type PnLPeriod = "day" | "week" | "month";

export interface PnLSummary {
  period: PnLPeriod;
  start_at: string;
  end_at: string;
  gross_sales: number;
  cogs: number;
  gross_profit: number;
  wastage_loss: number;
  net_profit: number;
  cash_sales: number;
  upi_sales: number;
  credit_sales: number;
  galla_cash: number;
  opening_cash: number;
  total_outstanding_udhaar: number;
  bills_count: number;
  sales_count: number;
  wastage_count: number;
}

export interface DueCustomerSummary {
  customer_id: number;
  name: string;
  phone: string | null;
  parent_customer_id: number | null;
  relation_label: string | null;
  outstanding_udhaar: number;
}

export interface DashboardResponse {
  shop: ShopProfile;
  pnl: PnLSummary;
  alerts: {
    low_stock_count: number;
    low_stock_items: ProductIntelligence[];
    expiring_soon_count: number;
    expiring_soon_batches: ExpiringSoonBatch[];
    expired_blocked_count: number;
    expired_blocked_batches: ExpiredBlockedBatch[];
    udhaar_due_count: number;
    total_receivable: number;
    due_customers: DueCustomerSummary[];
  };
}

export interface SaleRecord {
  id: number;
  bill_id: number | null;
  product_id: number | null;
  batch_id: number | null;
  product_name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  unit_cost: number;
  total_amount: number;
  profit_amount: number;
  payment_mode: string;
  customer_id: number | null;
  clearance_applied: boolean;
  created_at: string;
}

export interface WastageRecord {
  id: number;
  product_id: number | null;
  batch_id: number | null;
  product_name: string;
  quantity: number;
  unit: string;
  unit_cost: number;
  loss_amount: number;
  reason: string;
  note: string | null;
  created_at: string;
}

export interface LedgerResponse {
  sales: SaleRecord[];
  wastage: WastageRecord[];
}

export interface BillItemPayload {
  product_id?: number;
  product_name?: string;
  quantity: number;
  unit_price?: number;
}

export interface CreateBillPayload {
  items: BillItemPayload[];
  source?: "voice" | "parchi" | "manual";
  customer_id?: number;
  customer_name?: string;
  payment_mode?: "cash" | "upi" | "credit" | "mixed";
  cash_amount?: number;
  upi_amount?: number;
  credit_amount?: number;
  notes?: string;
}

export interface BillItemOut {
  id: number;
  product_id: number | null;
  product_name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  discount_amount: number;
  line_total: number;
  clearance_applied: boolean;
  clearance_note: string | null;
}

export interface BillOut {
  id: number;
  bill_number: string;
  source: string;
  customer_id: number | null;
  customer_name: string | null;
  payment_mode: string;
  cash_amount: number;
  upi_amount: number;
  credit_amount: number;
  subtotal: number;
  discount_total: number;
  grand_total: number;
  total_profit: number;
  printed: boolean;
  notes: string | null;
  created_at: string;
  items: BillItemOut[];
  sales: SaleRecord[];
}

// ---------------------------------------------------------------------------
// Khata & Relative Household Types
// ---------------------------------------------------------------------------

export interface MemberFinancialSummary {
  customer_id: number;
  name: string;
  phone: string | null;
  parent_customer_id: number | null;
  relation_label: string | null;
  direct_udhaar: number;
  total_cash_paid: number;
  total_upi_paid: number;
  total_credit_taken: number;
  total_payments_received: number;
  total_billed: number;
  bills_count: number;
}

export interface HouseholdTransaction {
  id: number;
  customer_id: number;
  customer_name: string;
  relation_label: string | null;
  txn_type: string;
  amount: number;
  payment_mode: string | null;
  bill_id: number | null;
  note: string | null;
  created_at: string;
}

export interface HouseholdView {
  queried_customer_id: number;
  primary_customer: MemberFinancialSummary;
  relatives: MemberFinancialSummary[];
  direct_udhaar: number;
  relatives_udhaar: number;
  household_total_udhaar: number;
  household_total_cash_paid: number;
  household_total_upi_paid: number;
  household_total_credit_taken: number;
  recent_transactions: HouseholdTransaction[];
}

export interface KhataCustomersResponse {
  total_customers: number;
  total_households: number;
  total_outstanding_udhaar: number;
  households: HouseholdView[];
}

export interface ReminderItem {
  id: number;
  customer_id: number | null;
  reminder_type: string;
  message: string;
  due_date: string | null;
  is_resolved: boolean;
}

export interface UdhaarRemindersResponse {
  total_receivable: number;
  due_customers_count: number;
  due_customers: DueCustomerSummary[];
  reminders: ReminderItem[];
}

export interface SupplierItem {
  id: number;
  name: string;
  phone: string | null;
  category: string | null;
  notes: string | null;
}

export interface AddBatchPayload {
  product_id?: number;
  product_name?: string;
  hindi_aliases?: string;
  unit?: string;
  default_selling_price?: number;
  low_stock_threshold?: number;
  batch_label?: string;
  quantity: number;
  cost_price: number;
  mrp?: number;
  expiry_date?: string | null;
}

export interface BulkRestockItemPayload {
  name: string;
  quantity: number;
  unit: string;
  cost_price: number;
  mrp?: number | null;
  selling_price?: number | null;
  expiry_date?: string | null;
  batch_label?: string | null;
}

export interface BulkRestockPayload {
  supplier_name?: string | null;
  bill_date?: string | null;
  items: BulkRestockItemPayload[];
}

export interface WastagePayload {
  product_id?: number;
  product_name?: string;
  quantity: number;
  reason?: string;
  note?: string;
  batch_id?: number;
}

export interface RecordUdhaarPayload {
  customer_id?: number;
  customer_name?: string;
  amount: number;
  txn_type: "credit_given" | "payment_received";
  payment_mode?: "cash" | "upi" | "credit";
  note?: string;
}

export interface LinkRelativePayload {
  parent_customer_id?: number;
  parent_name?: string;
  relative_name: string;
  relation_label: string;
  phone?: string;
}

export interface SaveContactPayload {
  customer_id?: number;
  customer_name?: string;
  phone: string;
}

// ---------------------------------------------------------------------------
// Phase 2 Voice, Vision, Translate & Market Types
// ---------------------------------------------------------------------------

export interface VoiceTranscribeResponse {
  status: "ok" | "key_not_set" | "error";
  missing_key?: string;
  message?: string;
  transcript: string | null;
  latency_ms: number;
  dictionary_used: string[];
  engine: string;
}

export interface VoiceToolTraceItem {
  tool: string;
  args: Record<string, unknown>;
  result: unknown;
}

export interface VoiceUiAction {
  navigate: string | null;
  filter: string | null;
  highlight_id: number | null;
}

export interface BillPreviewItem {
  product_name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  discount_amount: number;
  line_total: number;
  clearance_applied: boolean;
  clearance_note: string | null;
}

export interface BillPreview {
  bill_id: number;
  bill_number: string;
  source: string;
  customer_id: number | null;
  customer_name: string | null;
  payment_mode: string;
  cash_amount: number;
  upi_amount: number;
  credit_amount: number;
  subtotal: number;
  discount_total: number;
  grand_total: number;
  printed: boolean;
  items: BillPreviewItem[];
}

export interface VoiceCommandResponse {
  status: "ok" | "key_not_set" | "error";
  missing_key?: string;
  message?: string;
  session_id: string;
  transcript: string | null;
  latency_ms: number;
  spoken_reply: string;
  action_taken: string;
  needs_confirmation: boolean;
  pending_action_id: string | null;
  clarification_question: string | null;
  ui_action: VoiceUiAction;
  bill_preview: BillPreview | null;
  tool_trace: VoiceToolTraceItem[];
}

export interface VisionPacketResponse {
  status: "ok" | "key_not_set" | "error";
  missing_key?: string;
  message?: string;
  mode: string;
  latency_ms?: number;
  product_name?: string;
  brand?: string | null;
  unit?: string;
  mrp?: number | null;
  mfg_date?: string | null;
  expiry_date?: string | null;
  days_to_expiry?: number | null;
  is_expired?: boolean;
  is_near_expiry?: boolean;
  raw_notes?: string | null;
}

export interface VisionSupplierBillItem {
  name: string;
  quantity: number;
  unit: string;
  cost_price: number;
  mrp: number | null;
  expiry_date: string | null;
}

export interface VisionSupplierBillResponse {
  status: "ok" | "key_not_set" | "error";
  missing_key?: string;
  message?: string;
  mode: string;
  latency_ms?: number;
  supplier_name?: string | null;
  bill_date?: string | null;
  items?: VisionSupplierBillItem[];
  subtotal_estimate?: number;
}

export interface VisionParchiItem {
  raw_text: string;
  matched: boolean;
  product_id: number | null;
  product_name: string;
  quantity: number;
  unit: string;
  unit_price: number | null;
  line_total: number;
  ambiguous: boolean;
  note: string | null;
}

export interface VisionParchiResponse {
  status: "ok" | "key_not_set" | "error";
  missing_key?: string;
  message?: string;
  mode: string;
  latency_ms?: number;
  customer_name?: string | null;
  items?: VisionParchiItem[];
  ambiguous_lines?: VisionParchiItem[];
  draft_grand_total?: number;
}

export interface TranslateResponse {
  status: "ok" | "key_not_set" | "error";
  missing_key?: string;
  message?: string;
  original_text: string;
  source_language: string;
  target_language: string;
  translated_text: string | null;
  transliteration: string | null;
  tts_lang_code: string;
  latency_ms?: number;
}

export interface MarketPriceAlert {
  product_id: number;
  product_name: string;
  unit: string;
  current_price: number;
  estimated_market_mrp: number;
  price_diff: number;
  price_diff_pct: number;
  direction: "up" | "down" | "stable";
  recommendation: string;
}

export interface MarketPriceCheckResponse {
  status: "ok" | "key_not_set" | "error";
  missing_key?: string;
  message?: string;
  checked_count: number;
  latency_ms?: number;
  alerts: MarketPriceAlert[];
}

// ---------------------------------------------------------------------------
// API Methods
// ---------------------------------------------------------------------------

export const api = {
  // System & Shop
  getSystemStatus: (): Promise<SystemStatus> =>
    requestJson<SystemStatus>("/api/system/status"),

  getShop: (): Promise<ShopProfile> =>
    requestJson<ShopProfile>("/api/shop"),

  verifyPin: (pin: string, shopId?: number): Promise<VerifyPinResponse> =>
    requestJson<VerifyPinResponse>("/api/auth/verify-pin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin, shop_id: shopId }),
    }),

  updateShopSettings: (payload: ShopSettingsUpdate): Promise<ShopProfile> =>
    requestJson<ShopProfile>("/api/shop/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  updateAccessibility: (payload: ShopAccessibilityUpdate): Promise<ShopProfile> =>
    requestJson<ShopProfile>("/api/shop/accessibility", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  getTtsVoices: (): Promise<TtsVoicesResponse> =>
    requestJson<TtsVoicesResponse>("/api/tts/voices"),

  synthesizeTts: async (
    payload: TtsRequestPayload,
    signal?: AbortSignal
  ): Promise<Blob> => {
    const response = await fetch(`${API_BASE_URL}/api/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });
    if (!response.ok) {
      throw new ApiError(`TTS failed with status ${response.status}`, response.status);
    }
    return await response.blob();
  },

  listBusinessPresets: (): Promise<BusinessPreset[]> =>
    requestJson<BusinessPreset[]>("/api/shop/presets"),

  mergeBusinessPresets: (businessKeys: string[]): Promise<MergedBusinessPresets> =>
    requestJson<MergedBusinessPresets>("/api/shop/presets/merge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ business_keys: businessKeys }),
    }),

  getAuditLogs: (limit = 50): Promise<AuditLogEntry[]> =>
    requestJson<AuditLogEntry[]>(`/api/shop/audit-logs?limit=${limit}`),

  resetDemoShop: (pin: string): Promise<{ status: string; shop: ShopProfile }> =>
    requestJson<{ status: string; shop: ShopProfile }>("/api/shop/reset-demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin }),
    }),

  // Dashboard, Billing & Ledger
  getDashboard: (period: PnLPeriod = "day"): Promise<DashboardResponse> =>
    requestJson<DashboardResponse>(`/api/dashboard?period=${period}`),

  getPnL: (period: PnLPeriod = "day"): Promise<PnLSummary> =>
    requestJson<PnLSummary>(`/api/pnl?period=${period}`),

  createBill: (payload: CreateBillPayload): Promise<BillOut> =>
    requestJson<BillOut>("/api/bills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  markBillPrinted: (billId: number): Promise<{ bill_id: number; bill_number: string; printed: boolean }> =>
    requestJson<{ bill_id: number; bill_number: string; printed: boolean }>(
      `/api/bills/${billId}/print`,
      { method: "POST" }
    ),

  getLedger: (period?: PnLPeriod): Promise<LedgerResponse> =>
    requestJson<LedgerResponse>(period ? `/api/ledger?period=${period}` : "/api/ledger"),

  getExportCsvUrl: (period?: PnLPeriod): string =>
    period ? `/api/ledger/export/csv?period=${period}` : "/api/ledger/export/csv",

  getExportExcelUrl: (period?: PnLPeriod): string =>
    period ? `/api/ledger/export/excel?period=${period}` : "/api/ledger/export/excel",

  // Inventory
  getInventory: (): Promise<InventoryIntelligence> =>
    requestJson<InventoryIntelligence>("/api/inventory"),

  addProductBatch: (payload: AddBatchPayload): Promise<Record<string, unknown>> =>
    requestJson<Record<string, unknown>>("/api/inventory/batches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  bulkRestock: (payload: BulkRestockPayload): Promise<Record<string, unknown>> =>
    requestJson<Record<string, unknown>>("/api/inventory/bulk-restock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  recordWastage: (payload: WastagePayload): Promise<{
    product_id: number;
    product_name: string;
    unit: string;
    total_quantity: number;
    total_loss_amount: number;
    reason: string;
    wastage_logs: WastageRecord[];
  }> =>
    requestJson("/api/inventory/wastage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  setClearanceOffer: (
    productId: number,
    discountPct: number,
    batchId?: number
  ): Promise<ClearanceOfferResponse> =>
    requestJson<ClearanceOfferResponse>("/api/inventory/clearance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_id: productId,
        discount_pct: discountPct,
        batch_id: batchId,
      }),
    }),

  // Khata
  listKhataCustomers: (): Promise<KhataCustomersResponse> =>
    requestJson<KhataCustomersResponse>("/api/khata/customers"),

  getHouseholdView: (customerId: number): Promise<HouseholdView> =>
    requestJson<HouseholdView>(`/api/khata/customers/${customerId}/household`),

  recordUdhaar: (payload: RecordUdhaarPayload): Promise<Record<string, unknown>> =>
    requestJson<Record<string, unknown>>("/api/khata/udhaar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  linkRelative: (payload: LinkRelativePayload): Promise<Record<string, unknown>> =>
    requestJson<Record<string, unknown>>("/api/khata/relatives", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  saveContact: (payload: SaveContactPayload): Promise<Record<string, unknown>> =>
    requestJson<Record<string, unknown>>("/api/khata/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  getReminders: (): Promise<UdhaarRemindersResponse> =>
    requestJson<UdhaarRemindersResponse>("/api/khata/reminders"),

  resolveReminder: (reminderId: number): Promise<ReminderItem> =>
    requestJson<ReminderItem>(`/api/khata/reminders/${reminderId}/resolve`, {
      method: "POST",
    }),

  listSuppliers: (): Promise<SupplierItem[]> =>
    requestJson<SupplierItem[]>("/api/suppliers"),

  // Phase 2 Voice, Vision, Translate & Market
  transcribeAudio: (wavBlob: Blob, language?: string): Promise<VoiceTranscribeResponse> => {
    const form = new FormData();
    form.append("file", wavBlob, "recording.wav");
    if (language) form.append("language", language);
    return requestJson<VoiceTranscribeResponse>("/api/voice/transcribe", {
      method: "POST",
      body: form,
    });
  },

  sendVoiceCommand: (
    transcript: string,
    sessionId?: string,
    language?: string
  ): Promise<VoiceCommandResponse> =>
    requestJson<VoiceCommandResponse>("/api/voice/command", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        transcript,
        session_id: sessionId,
        language,
      }),
    }),

  sendAudioCommand: (
    wavBlob: Blob,
    sessionId?: string,
    language?: string
  ): Promise<VoiceCommandResponse> => {
    const form = new FormData();
    form.append("file", wavBlob, "command.wav");
    if (sessionId) form.append("session_id", sessionId);
    if (language) form.append("language", language);
    return requestJson<VoiceCommandResponse>("/api/voice/audio-command", {
      method: "POST",
      body: form,
    });
  },

  confirmVoiceAction: (
    pendingActionId: string,
    approved: boolean
  ): Promise<VoiceCommandResponse> =>
    requestJson<VoiceCommandResponse>("/api/voice/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pending_action_id: pendingActionId, approved }),
    }),

  scanPacket: (imageFile: File | Blob): Promise<VisionPacketResponse> => {
    const form = new FormData();
    form.append("file", imageFile, "packet.jpg");
    return requestJson<VisionPacketResponse>("/api/vision/scan-packet", {
      method: "POST",
      body: form,
    });
  },

  scanSupplierBill: (imageFile: File | Blob): Promise<VisionSupplierBillResponse> => {
    const form = new FormData();
    form.append("file", imageFile, "supplier_bill.jpg");
    return requestJson<VisionSupplierBillResponse>("/api/vision/scan-supplier-bill", {
      method: "POST",
      body: form,
    });
  },

  scanParchi: (imageFile: File | Blob): Promise<VisionParchiResponse> => {
    const form = new FormData();
    form.append("file", imageFile, "parchi.jpg");
    return requestJson<VisionParchiResponse>("/api/vision/scan-parchi", {
      method: "POST",
      body: form,
    });
  },

  translateText: (
    text: string,
    targetLanguage: string,
    sourceLanguage = "auto"
  ): Promise<TranslateResponse> =>
    requestJson<TranslateResponse>("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        target_language: targetLanguage,
        source_language: sourceLanguage,
      }),
    }),

  checkMarketPrices: (
    productIds?: number[],
    productNames?: string[]
  ): Promise<MarketPriceCheckResponse> =>
    requestJson<MarketPriceCheckResponse>("/api/market/check-prices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_ids: productIds,
        product_names: productNames,
      }),
    }),
};

export function formatInr(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-₹${formatted}` : `₹${formatted}`;
}
