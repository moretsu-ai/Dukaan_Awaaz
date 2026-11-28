<p align="center">
  <img src="frontend/public/icons/logo.png" width="110" alt="DukaanAwaaz Logo" />
</p>

<h1 align="center">DukaanAwaaz — Your Business, Your Voice</h1>

<p align="center">
  <strong>Voice-first Indian retail ledger, FEFO/FIFO batch inventory, Relative Khata &amp; 3-Mode AI Vision PWA built for India's 60M+ kirana and micro-retailers.</strong>
</p>

---

## 30-Second Quick Start (Zero Keys Needed)

```bash
docker compose up --build
```

1. Open **[http://localhost:3000](http://localhost:3000)**
2. Tap **`Fill Demo PIN (1234)`** on the Privacy-First Owner PIN screen to unlock **Gupta Kirana Store** (auto-seeded with ₹5,000 Galla cash, FIFO batches, Relative Khata, and Day/Week/Month P&L).
3. *(Optional)* Copy `.env.example` to `.env` and add `WISPR_API_KEY` and `GEMINI_API_KEY` to enable live cloud speech-to-text, Gemini 2.5 Flash tool calling, and live OCR — everything else (manual ledger, FIFO billing, exports, sample Vision previews, and free Male/Female Pan-India Neural TTS) works out of the box with zero keys.

---

## Mobile App Preview

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/mobile-pin.png" width="185" alt="Owner PIN Unlock Screen" /><br/><sub><strong>Owner PIN Lock (1234)</strong></sub></td>
    <td align="center"><img src="docs/screenshots/mobile-dashboard.png" width="185" alt="Aaj Dashboard & P&L" /><br/><sub><strong>Aaj P&amp;L &amp; Galla Cash</strong></sub></td>
    <td align="center"><img src="docs/screenshots/mobile-khata.png" width="185" alt="Khata & Relative Udhaar" /><br/><sub><strong>Relative Khata Ledger</strong></sub></td>
    <td align="center"><img src="docs/screenshots/mobile-scanner.png" width="185" alt="3-Mode AI Vision Scanner" /><br/><sub><strong>3-Mode Vision Scanner</strong></sub></td>
  </tr>
</table>

---

## What DukaanAwaaz Can Do

- **Wispr Flow Voice Billing &amp; Navigation:** Captures genuine 16kHz 16-bit mono PCM WAV with a dynamic Hinglish/product shop dictionary, routes commands through validated service functions (zero raw SQL by AI), and auto-navigates screens.
- **FEFO/FIFO Batch Inventory &amp; ≤30d Clearance Guard:** Always depletes earliest-expiry/oldest batches first (`5 old` before `20 new`), strictly blocks expired batches (`HTTP 400`), and stamps `"Use before <date>"` on clearance offers.
- **Household / Relative Khata (Zero Double-Counting):** Links family members (`Mukesh` → `Mohan [ladka]`) so direct, relative, and shop-wide receivables stay 100% accurate with repayments, phone Contact Picker, and CSV/Excel exports.
- **Instant Spoilage P&amp;L:** Logging rotted or expired goods deducts oldest stock first and lowers Net Profit live across Today / Week / Month views.
- **3-Mode AI Vision + Thermal Receipt Print:** Scans product packets (MRP/Expiry + margin), supplier bills (bulk FIFO restock), and handwritten customer *parchis* into itemized 58mm/80mm printable thermal receipts.
- **Dignified Accessibility, Quiet Mode &amp; Pan-India Voices:** `Bolkar Batao` (Tap-1 Speak / Tap-2 Open), 3-step `Step-Learn` coach, 28 hybrid Indian business presets, free zero-key Male &amp; Female neural voices across 13 Indian languages, and independent Settings toggles for **Master App Voice (Quiet Mode)** and **Scanner Voice Readout** (without disabling mic input).
- **Tactile Ledger Dark Mode ("Night Counter Mode"):** High-contrast dark theme with zero-flash persistence and instant Sun/Moon toggles on the PIN lock screen, Desktop/Mobile top bars, and Settings (`☀️ Light Ledger` | `🌙 Dark Mode`) — while thermal receipts always print strictly black-on-white.

---

## Pre-Loaded Demo Data &amp; Quick Test Guide

| Pre-Loaded Item / Account | Seeded State in Gupta Kirana Store | Quick 1-Click or Voice Test |
| :--- | :--- | :--- |
| **Parle-G** | 2 FIFO batches: **`5 old`** (₹8 cost) + **`20 new`** (₹8.5 cost) | Sell `7 Parle-G` via Quick Bill or voice → depletes all 5 old + 2 new (exact ₹13 profit). |
| **Mukesh + Mohan** | `Mukesh` (₹10 udhaar) + linked `Mohan [ladka]` (₹0) | Open **Khata** → verify Household Total breakdown &amp; record repayment or credit with zero double-counting. |
| **Britannia Marie Gold** | **`18d expiry`** (near-expiry ≤ 30d) + `Amul Butter` (expired blocked) | Open **Stock → Expiring &amp; Offers** → tap `20% OFF` (`Use before` badge) vs. expired batch hard block. |
| **Aloo** | 25 kg (`₹25/kg` cost, `₹35/kg` sell) | Tap **Log Spoilage / Loss** for `3 kg Aloo` → logs `-₹75` loss and drops Net Profit by ₹75 live. |
| **Sharma ji** | **`₹300 udhaar`** + active payment reminder | Open **Khata** → tap **Record Repayment** or check off the active Udhaar reminder. |

---

## Computer Vision Test Samples

Evaluators can click **`Use Sample Image`** directly inside any tab of the in-app **3-Mode Scanner** (pre-loaded with photo-matched demo data even with zero API keys) or upload these 3 files from `frontend/public/samples/`:

<table>
  <tr>
    <td align="center"><img src="frontend/public/samples/sample-packet.jpg" width="220" alt="Packet Expiry & MRP Scan" /><br/><strong>Packet Expiry &amp; MRP Scan</strong><br/><sub>Britannia Marie Gold 200g • ₹40 • EXP 16/12/2026<br/><code>sample-packet.jpg</code></sub></td>
    <td align="center"><img src="frontend/public/samples/sample-supplier-bill.jpg" width="220" alt="Wholesale Supplier Bill Bulk Restock" /><br/><strong>Wholesale Supplier Bill Bulk Restock</strong><br/><sub>Shree Balaji Wholesale • 4 items • ₹2,300<br/><code>sample-supplier-bill.jpg</code></sub></td>
    <td align="center"><img src="frontend/public/samples/sample-parchi.jpg" width="220" alt="Mom's Handwritten Parchi to Instant Bill" /><br/><strong>Mom's Handwritten Parchi → Instant Bill</strong><br/><sub>5 matched items • ₹234 instant bill<br/><code>sample-parchi.jpg</code></sub></td>
  </tr>
</table>

---

## Local Tests &amp; Dev Commands

```bash
# Backend unit & AI pipeline tests (22 tests)
cd backend && ../.venv/bin/pytest -v

# Frontend strict TypeScript & production build
cd frontend && npm run typecheck && npm run build
```
