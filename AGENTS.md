# DukaanAwaaz — Engineering Rules & Agent Handbook (`CLAUDE.md`)

> **READ THIS FIRST** whenever switching models/agents (Hydrogen, Neon, Carbon, Argon, Claude, etc.). Do NOT scan every file in the repository blindly—use this map and `implementation_plan.md` to read only the files relevant to your current milestone.

## 1. Tech Stack & Exact Versions
- **Frontend (Unified Mobile PWA + Desktop Web App):**
  - React `18.3+`, TypeScript `5.6+` (`strict: true`), Vite `6+`
  - Tailwind CSS `3.4+`, `lucide-react`, `react-router-dom` `6+`
  - Production container server: `nginx:alpine` serving static `dist/` on port `3000` and proxying `/api/` -> `http://backend:8000/api/`.
- **Backend (REST API + Validated Tool Layer):**
  - Python `3.11+`, FastAPI `0.115+`, Uvicorn, SQLAlchemy `2.0+`, Pydantic `2.9+`
  - Database: SQLite (`/app/data/dukaanawaaz.db` in Docker, `./data/dukaanawaaz.db` locally) via SQLAlchemy ORM (strictly PostgreSQL-compatible).
  - Exports: `openpyxl` (`.xlsx`), Python stdlib `csv`.
- **AI & Voice Integrations (Backend-Proxied, Optional at Boot):**
  - **Speech-to-Text (Primary):** Wispr Flow REST API (`POST https://platform-api.wisprflow.ai/api/v1/dash/api`). Requires base64 **16kHz, 16-bit, mono PCM WAV** (never `.webm`).
  - **Reasoning, Tool Calling, 3-Mode Vision & Translation:** Google Gemini API via `google-genai` Python SDK (`gemini-2.5-flash`).
  - **Voice Output (TTS):** Browser `window.speechSynthesis` (`hi-IN`, `en-IN`, Indian regional voices).

## 2. Project Structure Map
```text
dukaanawaaz/
├── prd.md                          # Scope, features & Out-of-Scope boundaries
├── implementation_plan.md          # Phased roadmap & verification checkpoints
├── CLAUDE.md                       # This handbook (mirrored identically in AGENTS.md)
├── AGENTS.md                       # Identical mirror of CLAUDE.md for Antigravity
├── logo.png                        # Original uploaded DukaanAwaaz brand logo
├── docker-compose.yml              # 1-command evaluator launch (port 3000:3000, zero-key safe)
├── .env.example                    # Placeholder env vars (app MUST boot without .env)
├── README.md                       # Setup, Demo PIN (1234), architecture overview
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── main.py                     # FastAPI entry, auto-seed on empty DB, routers
│   ├── database.py                 # SQLAlchemy engine & session dependency
│   ├── models.py                   # ORM models (incl. product_batches, bills, relative FK)
│   ├── schemas.py                  # Pydantic v2 schemas
│   ├── seed.py                     # Gupta Kirana Store + 25+ Indian business presets
│   ├── services/                   # ONLY layer permitted to mutate DB
│   │   ├── inventory_service.py    # FEFO/FIFO batches, wastage, clearance offers, reorder
│   │   ├── ledger_service.py       # Unified billing, sales, Galla cash, Day/Week/Month P&L
│   │   ├── khata_service.py        # Customers, Relative/Household graph, Udhaar, Contacts
│   │   └── shop_service.py         # Business presets, PIN auth, dictionary terms, audit logs
│   ├── integrations/
│   │   ├── key_status.py           # Safe key detection (never leaks secrets)
│   │   ├── wispr_client.py         # Wispr Flow REST client + dynamic dictionary_context
│   │   ├── gemini_agent.py         # Structured tool router + UI navigation + print prompt
│   │   ├── gemini_vision.py        # 3-Mode Vision: Packet, Supplier Bill, Mom's Parchi
│   │   └── market_price_service.py # On-demand external price-change alerts
│   └── tests/
│       ├── test_services.py
│       └── test_ai_pipeline.py
└── frontend/
    ├── Dockerfile                  # Multi-stage build -> nginx serving port 3000
    ├── nginx.conf                  # SPA fallback + /api/ reverse proxy to backend:8000
    ├── public/
    │   ├── manifest.json           # PWA manifest
    │   └── icons/                  # Uploaded brand logo assets (icon-192.png, icon-512.png, favicon.png, logo.png)
    └── src/
        ├── styles/tokens.css       # Tactile Ledger variables + @media print thermal receipt CSS
        ├── context/
        │   ├── AudioAssistContext.tsx  # Bolkar Batao (Tap-1 Speak, Tap-2 Open) + TTS + Step-Learn
        │   └── ShopContext.tsx         # Auth PIN, key status, live refresh events
        ├── hooks/useTapToSpeak.ts
        ├── lib/
        │   ├── api.ts                  # Uses relative "/api" by default (works in Docker & Vercel)
        │   └── audioRecorder.ts        # Web Audio API 16kHz 16-bit mono PCM WAV encoder
        ├── components/
        │   ├── VoiceConsole.tsx        # Desktop pinned console / Mobile bottom sheet
        │   ├── ScannerModal.tsx        # 3-Mode Vision: Packet | Supplier Bill | Customer Parchi
        │   ├── BillReceiptModal.tsx    # Itemized receipt + "Print karein?" + window.print()
        │   └── StepLearnBar.tsx
        └── pages/
            ├── OnboardingPage.tsx      # Screen 0 (Accessibility) + Screen 1 (Businesses + PIN)
            ├── DashboardPage.tsx       # Aaj + Day/Week/Month P&L + Alerts
            ├── KhataPage.tsx           # Ledger + Household/Relative Udhaar + Contacts
            ├── StockPage.tsx           # FIFO Batches + Expiring/Offers + Reorder
            └── TranslatePage.tsx       # Bol-Chaal Pan-India Translator
```

## 3. Locked Project Rules & Guardrails

### Rule 1 — Privacy-First Owner PIN Screen on Launch
- The app **MUST** open on the **Owner PIN / Password Unlock Page** first so users and evaluators clearly see shop privacy protection.
- Display a clean, obvious helper card right on the PIN page showing **`Demo Shop: Gupta Kirana Store • Demo PIN: 1234`** (plus a 1-tap **`"Fill Demo PIN (1234)"`** convenience button) so evaluators can unlock instantly into the pre-populated demo shop.

### Rule 2 — Uploaded Brand Logo Asset
- Use the existing uploaded brand logo file (`logo.png` in repository root) — **DO NOT regenerate or replace it**.
- The prepared resized assets live in `frontend/public/icons/` (`icon-192.png`, `icon-512.png`, `favicon.png`, `logo.png`) and MUST be used across the PWA `manifest.json` (`192x192` & `512x512`), browser favicon, PIN screen emblem, and app header.

### Rule 3 — Zero-Key Boot & Safe Secret Handling
- The backend and full Docker stack **MUST** boot cleanly with **ZERO `.env` file and ZERO API keys**.
- Never commit `.env` or real secrets; `.env.example` contains placeholders only.
- Expose configuration state via `GET /api/system/status` (`{ wispr_configured, gemini_configured, mode }`) without ever returning key values.

### Rule 4 — Strict Service-Layer Mutations & Audit Trail
- `backend/services/` is the **ONLY** layer permitted to mutate the database. FastAPI route handlers and AI tool callers must always delegate mutations through services.
- **Every database mutation** MUST write a structured record to `audit_logs`.

### Rule 5 — FEFO/FIFO Inventory, Wastage & Clearance Safety
- Stock deductions follow FEFO/FIFO (earliest non-expired `expiry_date` first, then oldest `received_at` first — e.g., `5 old` packs before `20 new`).
- Expired batches (`expiry_date < today`) are automatically blocked (`is_blocked_expired = True`), cannot be sold, and **MUST** reject clearance offers with HTTP `400`.
- Clearance offers on near-expiry (`<= 30 days`) batches MUST attach `"Use before <YYYY-MM-DD>"`.
- Spoilage/wastage deducts oldest stock first, records exact `loss_amount`, and reduces Net Profit directly.

### Rule 6 — Relative Khata Zero Double-Counting
- Household relatives are linked via `customers.parent_customer_id` and `customers.relation_label` (e.g., `Mukesh` -> `Mohan [ladka]`).
- Each customer row holds only their own direct `outstanding_udhaar`. Household totals aggregate distinct members dynamically so shop receivables and household views never double-count.
