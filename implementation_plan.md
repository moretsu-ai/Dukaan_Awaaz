# DukaanAwaaz — Phased Implementation Plan (`implementation_plan.md`)

> **Agent Instruction:** Execute phases sequentially. Do NOT advance until all **Verification Checkpoints** for the current phase pass. Mark completed milestones `[x]` before handing off to another model.

---

## Phase 1: Backend Spine, FIFO Batch Schema & Validated Business Tools
**Goal:** Build the FastAPI + SQLite (PostgreSQL-compatible) backend with validated service functions, FIFO/FEFO batch inventory, Relative Khata, billing, and auto-seeded demo data.

### Milestones
- [x] **1.1** Scaffold `backend/` (`main.py`, `database.py`, `models.py`, `schemas.py`, `seed.py`, `requirements.txt`, `services/`, `integrations/`, `tests/`).
- [x] **1.2** Implement `backend/models.py`:
  - `shops` (`name`, `owner_name`, `business_types_json`, `pin_hash`, `language`, `bolkar_batao_enabled`, `step_learn_enabled`, `opening_cash`)
  - `products` (`name`, `hindi_aliases`, `unit`, `default_selling_price`, `mrp`, `low_stock_threshold`, `clearance_discount_pct`, `last_market_check_at`)
  - `product_batches` (`product_id`, `batch_label`, `qty_initial`, `qty_remaining`, `cost_price`, `mrp`, `expiry_date`, `is_blocked_expired`, `received_at`)
  - `customers` (`name`, `phone`, `parent_customer_id` nullable self-FK, `relation_label`, `outstanding_udhaar`)
  - `bills` & `bill_items` (`bill_number`, `source [voice|parchi|manual]`, `customer_id`, `payment_mode`, `subtotal`, `discount_total`, `grand_total`, `printed`, `created_at`)
  - `sales` (`bill_id`, `product_id`, `batch_id`, `product_name`, `quantity`, `unit`, `unit_price`, `unit_cost`, `total_amount`, `profit_amount`, `payment_mode`, `customer_id`, `clearance_applied`, `created_at`)
  - `udhaar_transactions`, `cash_transactions`, `wastage_logs`, `suppliers`, `reminders`, `audit_logs`
- [x] **1.3** Implement validated service layer (`backend/services/`):
  - `inventory_service.py`: FEFO/FIFO batch deduction (`5 old` sold before `20 new`), `add_product_batch`, `bulk_restock_from_bill`, `record_wastage` (oldest batch first), `get_inventory_intelligence` (total qty, batch split preview, low-stock reorder, expiring ≤ 30d, expired blocked), `set_clearance_offer` (strict HTTP 400 on expired batches; attaches `"Use before <date>"`).
  - `ledger_service.py`: `create_bill_and_record_sales` (unified voice + parchi + manual billing using persistent prices, FIFO profit calculation, cash/UPI/credit split), `get_pnl_summary(period="day"|"week"|"month")`, `export_ledger_csv()`, `export_ledger_excel()`.
  - `khata_service.py`: `record_udhaar`, `link_customer_relative` (`Mukesh ka ladka` -> `Mohan`), `get_customer_household_view` (direct vs. relative breakdown without double-counting), `save_customer_contact`, `get_udhaar_reminders`.
  - `shop_service.py`: 25+ Indian business presets + multi-business merger, `verify_pin`, `get_dictionary_terms(shop_id)`, `get_audit_logs`, `reset_demo_shop`.
- [x] **1.4** Implement `backend/seed.py` & auto-seed hook on FastAPI startup (if `shops` table is empty) with **"Gupta Kirana Store"** (PIN `1234`, Opening Cash `₹5,000`, Parle-G with **2 batches: 5 old + 20 new**, Aloo, Pyaaz, Basmati Chawal, Sugar/Cheeni, Bread, Amul Milk [expires in 22d], Britannia Marie Gold [expires in 18d], Aashirvaad Atta [low stock], Mukesh + Mohan [son], Sharma ji [₹300 udhaar], sample Day/Week/Month sales).

### Verification Checkpoints
- `cd backend && pytest tests/test_services.py -v` passes 100%, verifying:
  1. FIFO batch deduction: selling 7 Parle-G packs depletes all `5` old packs first and `2` from the `20` new packs, recording exact per-batch cost & profit.
  2. Spoilage of 3 kg Aloo logs `-₹75` loss and reduces Net Profit by ₹75.
  3. Relative Khata math: Mukesh (`₹10`) + Mohan (`₹10` cash, `₹20` credit) renders exact individual and household totals with zero double-counting.
  4. Clearance offer succeeds for ≤30d batch with `"Use before"` warning; rejected (`400`) for already-expired batch.
  5. Every mutation creates an `audit_logs` record.

---

## Phase 2: Wispr Flow Voice Engine + Gemini Brain, 3-Mode Vision & Keyless Guard
**Goal:** Integrate Wispr Flow STT and Google Gemini API with clean zero-key degradation so the app never crashes when API keys are absent.

### Milestones
- [x] **2.1** Build `backend/integrations/key_status.py` + `GET /api/system/status`: Reports `{ wispr_configured: bool, gemini_configured: bool, mode: "live" | "demo_keyless" }` without ever exposing secret values.
- [x] **2.2** Build `backend/integrations/wispr_client.py`:
  - Calls `POST https://platform-api.wisprflow.ai/api/v1/dash/api` with base64 16kHz 16-bit mono PCM WAV + dynamic `context.dictionary_context` + `language` hints.
  - If `WISPR_API_KEY` is missing, returns HTTP 200 structured status `{ status: "key_not_set", message: "WISPR_API_KEY is not set. Add it in .env or use manual text input below." }`.
- [x] **2.3** Build `backend/integrations/gemini_agent.py` (`google-genai`, `gemini-2.5-flash`):
  - Strict Function Calling mapped to Phase 1 services + `navigate_ui(route, filter)` + `ask_clarification(question, pending_intent)` + `prompt_print_bill(bill_id)`.
  - Handles multi-turn relative clarification (*"Mukesh ke ladke ka naam kya hai?"* -> *"Mohan"*).
  - If `GEMINI_API_KEY` is missing, returns clear `"GEMINI_API_KEY not set"` notice cleanly without throwing 500 errors.
- [x] **2.4** Build `backend/integrations/gemini_vision.py` (3 Vision endpoints, each with clean `"GEMINI_API_KEY not set"` response when unconfigured):
  - `POST /api/vision/scan-packet` -> `{ product_name, mrp, mfg_date, expiry_date, days_to_expiry }`
  - `POST /api/vision/scan-supplier-bill` -> `{ supplier_name, bill_date, items: [{ name, quantity, unit, cost_price, mrp, expiry_date }] }`
  - `POST /api/vision/scan-parchi` -> parses handwritten customer slip -> matches `products` table -> returns draft itemized bill with matched prices & flagged ambiguous lines.
- [x] **2.5** Build `POST /api/translate` (Pan-India Bol-Chaal) and `POST /api/market/check-prices` (on-demand market MRP check with graceful keyless guard).

### Verification Checkpoints
- `cd backend && pytest tests/test_ai_pipeline.py -v` passes both mocked live-key flows AND keyless boot flows (zero 500 errors when `WISPR_API_KEY=""` and `GEMINI_API_KEY=""`).

---

## Phase 3: Frontend Foundation ("Tactile Ledger" UI, Accessibility & Onboarding)
**Goal:** Build the responsive React + TypeScript + Tailwind PWA shell with `Bolkar Batao`, `Step-Learn`, multi-business onboarding, and print-ready receipt styles.

### Milestones
- [x] **3.1** Initialize `frontend/` (Vite, React 18, TypeScript strict, Tailwind CSS, `lucide-react`, `react-router-dom`, PWA `manifest.json`, and uploaded brand logo assets in `public/icons/`).
- [x] **3.2** Configure Tactile Ledger CSS tokens (`#FFFDF7` canvas, `2px solid #111111`, `4px 4px 0 #111111` shadow, Turmeric `#FACC15`, Vermilion `#DC2626`, Forest Green `#16A34A`, Cobalt Blue `#2563EB`, Amber `#F59E0B`, Deep Indigo `#1E3A8A`, Plus Jakarta Sans + Space Mono tabular numerals + Noto Sans Devanagari) + `@media print` 58mm/80mm thermal receipt CSS.
- [x] **3.3** Build `AudioAssistContext` + `useTapToSpeak` hook (Tap-1 Indigo outline + spoken description + Tap-2 open; Mic FAB exempt).
- [x] **3.4** Build Privacy-First Owner PIN Unlock Screen (`Demo Shop: Gupta Kirana Store • Demo PIN: 1234` + 1-tap Fill Demo PIN), Screen 0 (`Bolkar Batao` choice, Pan-India language selector, `Step-Learn` toggle), Screen 1 (25+ Business Selector + `+ Add Business` hybrid builder), and non-intrusive `"Key not set"` status pill when keys are absent.
- [x] **3.5** Build Responsive Shell: Mobile PWA (`<1024px`: 4-tab bottom nav + 68px Mic FAB + Voice Bottom Sheet) and Desktop Live-Demo Cockpit (`>=1024px`: Left Rail + Fluid Center + Pinned 380px Wispr Flow Voice Console with Judge Tool-Trace accordion).

### Verification Checkpoints
- `cd frontend && npm run typecheck && npm run build` exits 0 with zero errors.
- Verified at `390×844` and `1440×900` with zero horizontal overflow.

---

## Phase 4: Core Feature Screens, 3-Mode Vision UI & Printable Billing
**Goal:** Wire all screens to live FastAPI endpoints with real-time refresh, 16kHz WAV recording, Vision modals, and voice-triggered bill printing.

### Milestones
- [x] **4.1** Implement `frontend/src/lib/audioRecorder.ts` (Web Audio API `16000 Hz`, `16-bit`, `mono` PCM WAV encoder) and wire Voice Console (`Space` hotkey, waveform, Wispr latency badge, tool chips, confirmation gate, TTS reply, automatic `ui_action` screen navigation).
- [x] **4.2** Wire **`Aaj` (Dashboard & P&L):** `[ Today | Week | Month ]` switcher, Turmeric Net Profit + Galla Cash hero, Cash/UPI/Udhaar KPIs, Low-Stock / Expiring / Udhaar Due / Market Price-Check banners, and quick **"Scan Parchi / New Bill"** CTA.
- [x] **4.3** Wire **`Khata` (Ledger, Relative Udhaar & Contacts):** Sales/Loss Ledger + CSV/Excel export; Customer Udhaar with expandable Household/Relative cards (`Mukesh + Mohan [ladka]`), Contact Picker API + voice phone save.
- [x] **4.4** Wire **`Stock` (FIFO Batches, 3-Mode Scanner & Clearance Offers):**
  - Sub-tabs: `All Stock` (showing batch split e.g. `5 old + 20 new`), `Expiring & Offers` (30-day clearance toggle + `"Use before [date]"` badge + Rotted/Expired write-off), `Reorder & Suppliers`.
  - **Unified Scanner Modal** with 3 tabs: `[ Scan Packet ]` | `[ Scan Supplier Bill (Bulk Restock) ]` | `[ Scan Customer Parchi (Instant Bill) ]`.
- [x] **4.5** Build **Instant Bill & Print Modal** (`BillReceiptModal.tsx`): Displays itemized receipt from Parchi scan or Voice dictation, asks *"Print karna hai ya nahi?"*, triggers `window.print()` cleanly, and records the sale in FIFO order.
- [x] **4.6** Wire **`Bol-Chaal` (Pan-India Translator)** and **Settings / Audit Log Drawer** (`Bolkar Batao`, `Step-Learn` restart, Business Combo manager, Audit Log, PIN-protected Demo Reset).

### Verification Checkpoints
- All 12 core flows pass end-to-end (with API keys enabled) AND manual UI/keyless fallback flows pass cleanly (with API keys unset).

---

## Phase 5: Dockerization, GitHub Readiness & Zero-Key Verification (CRITICAL GATE)
**Goal:** Ensure any evaluator can clone the public GitHub repo and launch the full working app with **one command and zero secrets**.

### Milestones
- [x] **5.1** Add `backend/Dockerfile`, `frontend/Dockerfile` (multi-stage Node build -> Nginx serving built SPA on port `3000` and reverse-proxying `/api/` -> `http://backend:8000/api/`), and `frontend/nginx.conf`.
- [x] **5.2** Add root `docker-compose.yml` exposing `ports: - "3000:3000"` on `frontend`, using optional env defaults (`WISPR_API_KEY=${WISPR_API_KEY:-}`, `GEMINI_API_KEY=${GEMINI_API_KEY:-}`), with **NO mandatory `env_file:` directive**.
- [x] **5.3** Add root `.env.example` with clear placeholders (`WISPR_API_KEY=your_wispr_flow_api_key_here`, `GEMINI_API_KEY=your_google_gemini_api_key_here`) and ensure `.env` is in `.gitignore`.
- [x] **5.4** Write clear root `README.md` with 1-command Docker launch instructions, Demo PIN (`1234`), feature showcase, and optional Vercel/Render deployment guide.
- [ ] **5.5** Verify public GitHub repository visibility and clean git history with substantial original code.

### Mandatory Final Acceptance Test (Run Exactly as Evaluators Will)
```bash
# Test from a clean state with NO .env file and NO API keys exported:
rm -f .env
docker compose up --build -d

# 1. Port 3000 must return the React app HTML (NOT Nginx welcome page):
curl -s http://localhost:3000 | grep -i "DukaanAwaaz"

# 2. Proxied backend health & seeded shop data must succeed:
curl -s http://localhost:3000/api/system/status
curl -s http://localhost:3000/api/dashboard?period=day

# 3. Clean teardown:
docker compose down
```
