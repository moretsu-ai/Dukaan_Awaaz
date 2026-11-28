# DukaanAwaaz — Your Business, Your Voice

**DukaanAwaaz** is a voice-first Indian retail ledger, FEFO/FIFO batch inventory manager, Relative Khata tracker, and Pan-India translator built as an installable **Tactile Ledger PWA**.

Designed for India's 60M+ kirana, dairy, sabzi, bakery, medical, and hybrid micro-retailers, DukaanAwaaz replaces complex billing menus with natural speech (**Wispr Flow STT** + **Gemini 2.5 Flash Tool Calling** + **Free Pan-India Male & Female Neural TTS**), 3-Mode AI Vision scanning, thermal receipt printing, and dignified accessibility (**Bolkar Batao** Tap-1 Speak / Tap-2 Open).

---

## One-Command Quick Start (Zero API Keys Required)

No `.env` file and no API keys are required to boot and evaluate the complete application.

```bash
docker compose up --build
```

Then open **[http://localhost:3000](http://localhost:3000)** in your browser.

### Demo Shop Credentials
- **Demo Shop:** `Gupta Kirana Store` *(auto-seeded on first boot with ₹5,000 opening Galla cash, FIFO batches, Relative Khata, and Day/Week/Month sales)*
- **Demo Owner PIN:** `1234` *(a 1-tap **`Fill Demo PIN (1234)`** button is displayed directly on the Privacy-First Owner PIN screen)*

To stop and clean up containers:
```bash
docker compose down
```

---

## Optional: Enable Live Cloud Voice & Vision AI

Without keys, DukaanAwaaz boots cleanly in **`demo_keyless`** mode: PIN unlock, Day/Week/Month P&L, FIFO batch sales, wastage write-offs, clearance offers, Relative Khata, CSV/Excel exports, thermal receipt printing, sample Vision demos, and free Pan-India Male & Female Neural TTS (`POST /api/tts`) all work immediately.

To enable live Wispr Flow speech-to-text, Gemini 2.5 Flash tool calling, 3-Mode Vision scanning, Bol-Chaal translation, and Market Price checks:

1. Copy the placeholder template:
   ```bash
   cp .env.example .env
   ```
2. Add your keys in `.env` (never commit `.env`):
   ```env
   WISPR_API_KEY=your_wispr_flow_api_key_here
   GEMINI_API_KEY=your_google_gemini_api_key_here
   DATABASE_URL=sqlite:///./data/dukaanawaaz.db
   ```
3. Restart with keys exported or via `docker compose up --build`.

---

## Key Features & Architecture

| Capability | Details |
| :--- | :--- |
| **Privacy-First Owner PIN** | Launches locked on Owner PIN screen (`1234` for Gupta Kirana Store) with keyboard & tactile keypad support. |
| **Wispr Flow Voice Engine** | Browser Web Audio API encodes genuine **16kHz, 16-bit, mono PCM WAV** (never `.webm`) with dynamic per-shop `dictionary_context`. |
| **Gemini 2.5 Flash Brain** | Strict Function Calling routed exclusively through validated `backend/services/` functions, with multi-turn relative clarification, Confirmation Gate (`> ₹2,000` credit), automatic UI navigation, and collapsible **Judge Tool-Trace JSON**. |
| **Free Male & Female Neural TTS** | Zero-key `POST /api/tts` using `edge-tts` neural voices across 13 Indian languages (with smart Hinglish ASCII routing & `gTTS` fallback). Switch Language, Male/Female voice, and Slow/Normal speed anytime in Settings. |
| **FEFO/FIFO Batch Inventory** | Earliest-expiry & oldest-received batches deplete first (e.g., Parle-G `5 old + 20 new`). Expired batches are strictly blocked from sale and clearance (`HTTP 400`); near-expiry (`≤ 30d`) clearance offers attach mandatory `"Use before <date>"` notices. |
| **Relative / Household Khata** | Links family members (`Mukesh` → `Mohan [ladka]`) via self-FK without double-counting shop receivables. Includes repayment logging, phone Contact Picker API, reminders, and CSV / multi-sheet Excel (`.xlsx`) exports. |
| **3-Mode AI Vision Scanner** | **Scan Packet** (MRP/Expiry + live margin calculator), **Scan Supplier Bill** (editable bulk FIFO restock), and **Scan Customer Parchi** (handwritten list → matched itemized bill + ambiguous line flags) with built-in sample demos. |
| **Instant Thermal Receipt Print** | Itemized 58mm/80mm `@media print` thermal receipt modal with spoken *"Print karna hai ya nahi?"* prompt. |
| **Bolkar Batao & Step-Learn** | Dignified Tap-1 Speak / Tap-2 Open accessibility mode (Mic FAB always 1-tap), 3-step guided coach, 28 Indian business presets + hybrid multi-business builder, and immutable `audit_logs`. |

---

## Local Development (Without Docker)

```bash
# Terminal 1 — Backend (Python 3.11+, FastAPI + SQLAlchemy 2.0 + SQLite)
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000

# Terminal 2 — Frontend (React 18 + TypeScript strict + Vite + Tailwind PWA)
cd frontend
npm install
npm run dev
```

Vite proxies `/api` to `http://127.0.0.1:8000` automatically.

### Running Tests & Typechecks
```bash
# Backend unit & AI pipeline tests (21 tests)
cd backend && ../.venv/bin/pytest -v

# Frontend strict TypeScript & production build
cd frontend && npm run typecheck && npm run build
```

---

## Optional Cloud Deployment (Vercel + Render / Cloud Run)

- **Backend (Render / Cloud Run):** Deploy `backend/Dockerfile` on port `8000`, set `DATABASE_URL` (PostgreSQL or persistent SQLite volume) and optional `WISPR_API_KEY` / `GEMINI_API_KEY`.
- **Frontend (Vercel / Netlify):** Build `frontend/` (`npm run build`, output `dist/`) and add a rewrite rule forwarding `/api/:path*` to your deployed backend URL (zero code changes required since `frontend/src/lib/api.ts` uses relative `/api` paths).
