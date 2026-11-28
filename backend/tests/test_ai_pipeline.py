"""Phase 2 verification suite: Wispr Flow, Gemini Brain, 3-Mode Vision, Bol-Chaal & Keyless Guard."""

from __future__ import annotations

import base64
import io
import json
import struct
import wave
from datetime import timedelta
from types import SimpleNamespace

import pytest
from PIL import Image
from sqlalchemy import func, select

from backend.integrations import (
    gemini_agent,
    gemini_vision,
    market_price_service,
    tts_service,
    wispr_client,
)
from backend.models import AuditLog, Customer, Product, ProductBatch
from backend.services.common import today_date


def _make_pcm_wav(
    sample_rate: int = 16000,
    channels: int = 1,
    sampwidth: int = 2,
    duration_ms: int = 100,
) -> bytes:
    """Synthesize a valid PCM WAV in memory using stdlib wave & struct only."""
    nframes = int(sample_rate * duration_ms / 1000)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(sampwidth)
        wf.setframerate(sample_rate)
        if sampwidth == 2:
            samples = [0] * (nframes * channels)
            wf.writeframes(struct.pack(f"<{len(samples)}h", *samples))
        else:
            wf.writeframes(bytes([128] * (nframes * channels)))
    return buf.getvalue()


def _make_png_bytes() -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (32, 32), color=(250, 204, 21))
    img.save(buf, format="PNG")
    return buf.getvalue()


class _FakeGeminiClient:
    """Deterministic fake google-genai client returning scripted responses in sequence."""

    def __init__(self, responses: list[SimpleNamespace]):
        self._responses = list(responses)
        self.calls: list[dict] = []
        self.models = self

    def generate_content(self, *, model: str, contents, config=None):
        self.calls.append({"model": model, "contents": contents, "config": config})
        assert self._responses, "No more scripted Gemini responses left"
        return self._responses.pop(0)


@pytest.fixture(autouse=True)
def _reset_agent_memory():
    gemini_agent.clear_agent_state()
    yield
    gemini_agent.clear_agent_state()


# ---------------------------------------------------------------------------
# 2.1 Key Status & Zero-Key Sweep (Zero 500 errors)
# ---------------------------------------------------------------------------


def test_system_status_modes_and_secret_safety(api_client, monkeypatch):
    # 1. Both unset -> demo_keyless
    r0 = api_client.get("/api/system/status")
    assert r0.status_code == 200
    d0 = r0.json()
    assert d0["status"] == "ok"
    assert d0["mode"] == "demo_keyless"
    assert d0["wispr_configured"] is False
    assert d0["gemini_configured"] is False
    assert d0["demo_pin"] == "1234"

    # 2. Placeholder values must still report demo_keyless
    monkeypatch.setenv("WISPR_API_KEY", "your_wispr_flow_api_key_here")
    monkeypatch.setenv("GEMINI_API_KEY", "your_google_gemini_api_key_here")
    assert api_client.get("/api/system/status").json()["mode"] == "demo_keyless"

    # 3. Single key -> partial
    monkeypatch.setenv("WISPR_API_KEY", "wf_live_secret_12345")
    r_partial = api_client.get("/api/system/status")
    assert r_partial.json()["mode"] == "partial"
    assert r_partial.json()["wispr_configured"] is True
    assert r_partial.json()["gemini_configured"] is False
    assert "wf_live_secret_12345" not in r_partial.text

    # 4. Both keys -> live, and secrets never leaked
    monkeypatch.setenv("GEMINI_API_KEY", "gm_live_secret_67890")
    r_live = api_client.get("/api/system/status")
    assert r_live.json()["mode"] == "live"
    assert "gm_live_secret_67890" not in r_live.text
    assert "wf_live_secret_12345" not in r_live.text


def test_all_ai_endpoints_return_200_key_not_set_when_keyless(api_client):
    wav_bytes = _make_pcm_wav()
    png_bytes = _make_png_bytes()

    r_stt = api_client.post(
        "/api/voice/transcribe",
        files={"file": ("clip.wav", wav_bytes, "audio/wav")},
    )
    assert r_stt.status_code == 200
    assert r_stt.json()["status"] == "key_not_set"
    assert r_stt.json()["missing_key"] == "WISPR_API_KEY"

    r_cmd = api_client.post("/api/voice/command", json={"transcript": "Khata kholo"})
    assert r_cmd.status_code == 200
    assert r_cmd.json()["status"] == "key_not_set"
    assert r_cmd.json()["missing_key"] == "GEMINI_API_KEY"

    r_acmd = api_client.post(
        "/api/voice/audio-command",
        files={"file": ("clip.wav", wav_bytes, "audio/wav")},
    )
    assert r_acmd.status_code == 200
    assert r_acmd.json()["status"] == "key_not_set"
    assert r_acmd.json()["missing_key"] == "WISPR_API_KEY"

    for path in (
        "/api/vision/scan-packet",
        "/api/vision/scan-supplier-bill",
        "/api/vision/scan-parchi",
    ):
        r_vis = api_client.post(path, files={"file": ("img.png", png_bytes, "image/png")})
        assert r_vis.status_code == 200
        assert r_vis.json()["status"] == "key_not_set"
        assert r_vis.json()["missing_key"] == "GEMINI_API_KEY"

    r_tr = api_client.post(
        "/api/translate", json={"text": "Aapka kul bill 50 rupaye hua", "target_language": "ta-IN"}
    )
    assert r_tr.status_code == 200
    assert r_tr.json()["status"] == "key_not_set"
    assert r_tr.json()["missing_key"] == "GEMINI_API_KEY"

    r_mkt = api_client.post("/api/market/check-prices", json={})
    assert r_mkt.status_code == 200
    assert r_mkt.json()["status"] == "key_not_set"
    assert r_mkt.json()["missing_key"] == "GEMINI_API_KEY"


# ---------------------------------------------------------------------------
# 2.2 Wispr Flow WAV Validation & Mocked Live Transcription
# ---------------------------------------------------------------------------


def test_wispr_wav_validation_rejects_non_pcm_or_wrong_rate(api_client):
    # Fake webm bytes -> HTTP 400
    r_webm = api_client.post(
        "/api/voice/transcribe",
        files={"file": ("clip.webm", b"\x1a\x45\xdf\xa3" + b"\x00" * 100, "audio/webm")},
    )
    assert r_webm.status_code == 400
    assert r_webm.json()["code"] == "invalid_audio_format"

    # Stereo 44.1kHz WAV -> HTTP 400
    bad_wav = _make_pcm_wav(sample_rate=44100, channels=2, sampwidth=2)
    r_bad = api_client.post(
        "/api/voice/transcribe",
        files={"file": ("bad.wav", bad_wav, "audio/wav")},
    )
    assert r_bad.status_code == 400
    assert "16000Hz" in r_bad.json()["detail"]
    assert "mono" in r_bad.json()["detail"]


def test_wispr_live_mocked_request_sends_b64_and_dictionary(api_client, monkeypatch):
    monkeypatch.setenv("WISPR_API_KEY", "wf_test_token")
    captured: dict = {}

    class _FakeResp:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {"text": "7 Parle-G beche cash mein"}

    def _fake_post(url, *, json, headers, timeout):
        captured["url"] = url
        captured["json"] = json
        captured["headers"] = headers
        return _FakeResp()

    monkeypatch.setattr(wispr_client.httpx, "post", _fake_post)

    wav_bytes = _make_pcm_wav()
    r = api_client.post(
        "/api/voice/transcribe",
        files={"file": ("voice.wav", wav_bytes, "audio/wav")},
        data={"language": "ta-IN"},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["status"] == "ok"
    assert data["transcript"] == "7 Parle-G beche cash mein"
    assert data["engine"] == "wispr_flow"
    assert isinstance(data["latency_ms"], int)
    assert captured["url"] == wispr_client.WISPR_FLOW_API_URL
    assert captured["headers"]["Authorization"] == "Bearer wf_test_token"
    assert captured["json"]["audio"] == base64.b64encode(wav_bytes).decode("ascii")
    assert set(captured["json"]["language"]) >= {"hi", "en", "ta"}
    assert "Parle-G" in captured["json"]["context"]["dictionary_context"]
    assert "Mukesh" in captured["json"]["context"]["dictionary_context"]


# ---------------------------------------------------------------------------
# 2.3 Gemini Brain: FIFO Sale + Print Prompt, UI Nav, Multi-Turn & Confirm Gate
# ---------------------------------------------------------------------------


def test_gemini_voice_sale_executes_fifo_service_and_prompts_print(api_client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "gm_test_token")

    fake_client = _FakeGeminiClient(
        [
            # Round 1: Gemini calls create_bill_and_record_sales
            SimpleNamespace(
                function_calls=[
                    SimpleNamespace(
                        name="create_bill_and_record_sales",
                        args={
                            "items": [{"product_name": "Parle-G", "quantity": 7}],
                            "payment_mode": "cash",
                        },
                    )
                ],
                text="",
            ),
            # Round 2: Gemini calls prompt_print_bill for bill_id created (5th bill after 4 seeded)
            SimpleNamespace(
                function_calls=[
                    SimpleNamespace(
                        name="prompt_print_bill",
                        args={"bill_id": 5},
                    )
                ],
                text="",
            ),
            # Round 3: Final spoken reply
            SimpleNamespace(
                function_calls=[],
                text="7 Parle-G cash mein darj ho gaye. Kul ₹70 ka bill bana. Print karna hai ya nahi?",
            ),
        ]
    )
    monkeypatch.setattr(gemini_agent, "_create_gemini_client", lambda _k: fake_client)

    r = api_client.post(
        "/api/voice/command",
        json={"transcript": "7 Parle-G cash mein beche"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["action_taken"] == "record_sale"
    assert body["bill_preview"] is not None
    assert body["bill_preview"]["grand_total"] == 70.0
    assert "Print karna hai" in body["spoken_reply"]
    assert len(body["tool_trace"]) == 2

    # Confirm inventory FIFO depleted 5 old + 2 new -> 18 left
    inv = api_client.get("/api/inventory").json()
    parle = next(p for p in inv["products"] if p["name"] == "Parle-G")
    assert parle["sellable_qty"] == 18.0

    # Confirm audit log recorded by service layer
    audits = api_client.get("/api/shop/audit-logs").json()
    assert any(a["action"] == "create_bill" and a["actor"] == "voice_agent" for a in audits)


def test_gemini_navigate_ui_command(api_client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "gm_test_token")
    fake_client = _FakeGeminiClient(
        [
            SimpleNamespace(
                function_calls=[
                    SimpleNamespace(name="navigate_ui", args={"route": "/khata", "filter": "udhaar"})
                ],
                text="",
            ),
            SimpleNamespace(function_calls=[], text="Khata screen khol di gayi hai."),
        ]
    )
    monkeypatch.setattr(gemini_agent, "_create_gemini_client", lambda _k: fake_client)

    r = api_client.post("/api/voice/command", json={"transcript": "Khata kholo"})
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["action_taken"] == "navigate_ui"
    assert body["ui_action"]["navigate"] == "/khata"
    assert body["ui_action"]["filter"] == "udhaar"


def test_gemini_multi_turn_relative_clarification_flow(api_client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "gm_test_token")

    # Turn 1: Agent asks clarification for unnamed son of Ramesh
    turn1_client = _FakeGeminiClient(
        [
            SimpleNamespace(
                function_calls=[
                    SimpleNamespace(
                        name="ask_clarification",
                        args={
                            "question": "Ramesh ke ladke ka naam kya hai?",
                            "pending_intent_json": json.dumps(
                                {
                                    "parent_name": "Ramesh",
                                    "relation_label": "ladka",
                                    "product_name": "Parle-G",
                                    "quantity": 2,
                                    "payment_mode": "credit",
                                }
                            ),
                        },
                    )
                ],
                text="",
            )
        ]
    )
    monkeypatch.setattr(gemini_agent, "_create_gemini_client", lambda _k: turn1_client)

    r1 = api_client.post(
        "/api/voice/command",
        json={"transcript": "Ramesh ka ladka 2 Parle-G udhaar liya"},
    )
    assert r1.status_code == 200
    b1 = r1.json()
    assert b1["action_taken"] == "clarification"
    assert b1["clarification_question"] == "Ramesh ke ladke ka naam kya hai?"
    session_id = b1["session_id"]

    # Turn 2: User replies "Suresh" -> agent links Suresh to Ramesh and creates credit bill
    turn2_client = _FakeGeminiClient(
        [
            SimpleNamespace(
                function_calls=[
                    SimpleNamespace(
                        name="link_customer_relative",
                        args={
                            "parent_name": "Ramesh",
                            "relative_name": "Suresh",
                            "relation_label": "ladka",
                        },
                    ),
                    SimpleNamespace(
                        name="create_bill_and_record_sales",
                        args={
                            "items": [{"product_name": "Parle-G", "quantity": 2}],
                            "customer_name": "Suresh",
                            "payment_mode": "credit",
                        },
                    ),
                ],
                text="",
            ),
            SimpleNamespace(
                function_calls=[],
                text="Suresh ko Ramesh ke ladke ke roop mein jod kar ₹20 udhaar darj kar diya.",
            ),
        ]
    )
    monkeypatch.setattr(gemini_agent, "_create_gemini_client", lambda _k: turn2_client)

    r2 = api_client.post(
        "/api/voice/command",
        json={"transcript": "Suresh", "session_id": session_id},
    )
    assert r2.status_code == 200
    b2 = r2.json()
    assert b2["status"] == "ok"
    assert b2["session_id"] == session_id
    assert len(b2["tool_trace"]) == 2

    # Verify DB state: Ramesh household has Suresh [ladka] with ₹20 udhaar and zero double-counting
    khata = api_client.get("/api/khata/customers").json()
    ramesh_hh = next(
        h for h in khata["households"] if h["primary_customer"]["name"] == "Ramesh"
    )
    assert ramesh_hh["direct_udhaar"] == 0.0
    assert ramesh_hh["relatives_udhaar"] == 20.0
    assert ramesh_hh["household_total_udhaar"] == 20.0
    assert ramesh_hh["relatives"][0]["name"] == "Suresh"


def test_gemini_confirmation_gate_for_large_credit(api_client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "gm_test_token")
    fake_client = _FakeGeminiClient(
        [
            SimpleNamespace(
                function_calls=[
                    SimpleNamespace(
                        name="record_udhaar",
                        args={
                            "customer_name": "Sharma ji",
                            "amount": 2500,
                            "txn_type": "credit_given",
                            "note": "Bulk ration credit",
                        },
                    )
                ],
                text="",
            )
        ]
    )
    monkeypatch.setattr(gemini_agent, "_create_gemini_client", lambda _k: fake_client)

    r1 = api_client.post(
        "/api/voice/command",
        json={"transcript": "Sharma ji ko 2500 rupaye udhaar likh do"},
    )
    assert r1.status_code == 200
    b1 = r1.json()
    assert b1["needs_confirmation"] is True
    assert b1["pending_action_id"] is not None

    # DB must NOT have been mutated yet (Sharma ji still at seeded ₹300)
    khata_before = api_client.get("/api/khata/customers").json()
    sharma_before = next(
        h for h in khata_before["households"] if h["primary_customer"]["name"] == "Sharma ji"
    )
    assert sharma_before["direct_udhaar"] == 300.0

    # Confirm execution via /api/voice/confirm
    r2 = api_client.post(
        "/api/voice/confirm",
        json={"pending_action_id": b1["pending_action_id"], "approved": True},
    )
    assert r2.status_code == 200
    assert r2.json()["action_taken"] == "record_udhaar"

    khata_after = api_client.get("/api/khata/customers").json()
    sharma_after = next(
        h for h in khata_after["households"] if h["primary_customer"]["name"] == "Sharma ji"
    )
    assert sharma_after["direct_udhaar"] == 2800.0


# ---------------------------------------------------------------------------
# 2.4 3-Mode Vision: Packet, Supplier Bill & Customer Parchi
# ---------------------------------------------------------------------------


def test_vision_rejects_invalid_image_with_400(api_client):
    r = api_client.post(
        "/api/vision/scan-packet",
        files={"file": ("not_image.txt", b"hello world", "text/plain")},
    )
    assert r.status_code == 400
    assert r.json()["code"] == "invalid_image"


def test_vision_three_modes_mocked_live(api_client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "gm_test_token")
    png_bytes = _make_png_bytes()
    exp_date = (today_date() + timedelta(days=15)).isoformat()

    # Mode 1: Packet scan
    monkeypatch.setattr(
        gemini_vision,
        "_create_gemini_client",
        lambda _k: _FakeGeminiClient(
            [
                SimpleNamespace(
                    text=json.dumps(
                        {
                            "product_name": "Amul Taaza Milk",
                            "brand": "Amul",
                            "unit": "pack",
                            "mrp": 68.0,
                            "mfg_date": today_date().isoformat(),
                            "expiry_date": exp_date,
                            "raw_notes": "1L tetra pack",
                        }
                    )
                )
            ]
        ),
    )
    r_pkt = api_client.post(
        "/api/vision/scan-packet",
        files={"file": ("pkt.png", png_bytes, "image/png")},
    )
    assert r_pkt.status_code == 200
    pkt = r_pkt.json()
    assert pkt["status"] == "ok"
    assert pkt["product_name"] == "Amul Taaza Milk"
    assert pkt["days_to_expiry"] == 15
    assert pkt["is_near_expiry"] is True
    assert pkt["is_expired"] is False

    # Mode 2: Supplier bill scan
    monkeypatch.setattr(
        gemini_vision,
        "_create_gemini_client",
        lambda _k: _FakeGeminiClient(
            [
                SimpleNamespace(
                    text=json.dumps(
                        {
                            "supplier_name": "Mahavir Wholesale Distributors",
                            "bill_date": today_date().isoformat(),
                            "items": [
                                {
                                    "name": "Parle-G",
                                    "quantity": 20,
                                    "unit": "pack",
                                    "cost_price": 8.5,
                                    "mrp": 10.0,
                                    "expiry_date": exp_date,
                                }
                            ],
                        }
                    )
                )
            ]
        ),
    )
    r_bill = api_client.post(
        "/api/vision/scan-supplier-bill",
        files={"file": ("bill.png", png_bytes, "image/png")},
    )
    assert r_bill.status_code == 200
    sb = r_bill.json()
    assert sb["status"] == "ok"
    assert sb["supplier_name"] == "Mahavir Wholesale Distributors"
    assert sb["subtotal_estimate"] == 170.0
    assert len(sb["items"]) == 1

    # Mode 3: Mom's handwritten parchi -> matches DB product & flags ambiguous item
    monkeypatch.setattr(
        gemini_vision,
        "_create_gemini_client",
        lambda _k: _FakeGeminiClient(
            [
                SimpleNamespace(
                    text=json.dumps(
                        {
                            "customer_name": "Sunita Devi",
                            "items": [
                                {
                                    "raw_text": "2 kg cheeni",
                                    "name": "cheeni",
                                    "quantity": 2,
                                    "unit": "kg",
                                    "ambiguous": False,
                                    "note": None,
                                },
                                {
                                    "raw_text": "1 special elaichi",
                                    "name": "Kesar Elaichi Special",
                                    "quantity": 1,
                                    "unit": "pack",
                                    "ambiguous": False,
                                    "note": None,
                                },
                            ],
                        }
                    )
                )
            ]
        ),
    )
    r_parchi = api_client.post(
        "/api/vision/scan-parchi",
        files={"file": ("parchi.png", png_bytes, "image/png")},
    )
    assert r_parchi.status_code == 200
    pc = r_parchi.json()
    assert pc["status"] == "ok"
    assert pc["customer_name"] == "Sunita Devi"
    assert pc["draft_grand_total"] == 92.0  # 2 kg Sugar (Cheeni) @ ₹46/kg
    assert pc["items"][0]["matched"] is True
    assert pc["items"][0]["product_name"] == "Sugar (Cheeni)"
    assert len(pc["ambiguous_lines"]) == 1
    assert pc["ambiguous_lines"][0]["matched"] is False


# ---------------------------------------------------------------------------
# 2.5 Bol-Chaal Translator & On-Demand Market Price Check
# ---------------------------------------------------------------------------


def test_bol_chaal_translate_and_market_price_check_mocked_live(api_client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "gm_test_token")

    monkeypatch.setattr(
        gemini_agent,
        "_create_gemini_client",
        lambda _k: _FakeGeminiClient(
            [
                SimpleNamespace(
                    text=json.dumps(
                        {
                            "detected_source_language": "hi-IN",
                            "translated_text": "உங்கள் மொத்த பில் ₹50 ஆகும்",
                            "transliteration": "Ungal moththa bill ₹50 aagum",
                        }
                    )
                )
            ]
        ),
    )
    r_tr = api_client.post(
        "/api/translate",
        json={"text": "Aapka kul bill ₹50 hua", "target_language": "ta-IN"},
    )
    assert r_tr.status_code == 200
    tr = r_tr.json()
    assert tr["status"] == "ok"
    assert tr["tts_lang_code"] == "ta-IN"
    assert tr["translated_text"] != ""

    # Market price check stamps last_market_check_at via inventory_service + writes audit log
    inv = api_client.get("/api/inventory").json()
    aloo = next(p for p in inv["products"] if p["name"] == "Aloo")

    monkeypatch.setattr(
        market_price_service,
        "_create_gemini_client",
        lambda _k: _FakeGeminiClient(
            [
                SimpleNamespace(
                    text=json.dumps(
                        {
                            "items": [
                                {
                                    "product_id": aloo["id"],
                                    "product_name": "Aloo",
                                    "estimated_market_mrp": 40.0,
                                    "direction": "up",
                                    "recommendation": "Mandi rates rose; consider ₹38-40/kg.",
                                }
                            ]
                        }
                    )
                )
            ]
        ),
    )
    r_mkt = api_client.post(
        "/api/market/check-prices",
        json={"product_ids": [aloo["id"]]},
    )
    assert r_mkt.status_code == 200
    mkt = r_mkt.json()
    assert mkt["status"] == "ok"
    assert mkt["checked_count"] == 1
    assert mkt["alerts"][0]["direction"] == "up"
    assert mkt["alerts"][0]["estimated_market_mrp"] == 40.0

    audits = api_client.get("/api/shop/audit-logs").json()
    assert any(a["action"] == "market_price_check" for a in audits)


# ---------------------------------------------------------------------------
# Free Zero-Key Male & Female Neural TTS + Hinglish Routing + Offline 503
# ---------------------------------------------------------------------------


def test_tts_voices_catalog_and_male_female_selection(api_client, monkeypatch):
    r_catalog = api_client.get("/api/tts/voices")
    assert r_catalog.status_code == 200
    catalog = r_catalog.json()
    assert catalog["status"] == "ok"
    assert len(catalog["languages"]) == 13

    captured: list[tuple[str, str, str]] = []

    async def _fake_edge_tts(text: str, voice: str, rate_str: str, timeout_seconds: float = 12.0) -> bytes:
        captured.append((text, voice, rate_str))
        return b"ID3FAKE_MP3_BYTES"

    monkeypatch.setattr(tts_service, "_synthesize_edge_tts", _fake_edge_tts)

    # 1. Hindi Devanagari -> Male MadhurNeural (slow = -18%) & Female SwaraNeural (normal = +0%)
    r_hi_m = api_client.post(
        "/api/tts",
        json={"text": "नमस्ते दुकानदार जी", "language": "hi-IN", "gender": "male", "rate": "slow"},
    )
    assert r_hi_m.status_code == 200
    assert r_hi_m.headers["content-type"].startswith("audio/mpeg")
    assert r_hi_m.headers["x-tts-voice"] == "hi-IN-MadhurNeural"
    assert captured[-1] == ("नमस्ते दुकानदार जी", "hi-IN-MadhurNeural", "-18%")

    r_hi_f = api_client.post(
        "/api/tts",
        json={"text": "नमस्ते दुकानदार जी", "language": "hi-IN", "gender": "female", "rate": "normal"},
    )
    assert r_hi_f.status_code == 200
    assert r_hi_f.headers["x-tts-voice"] == "hi-IN-SwaraNeural"
    assert captured[-1] == ("नमस्ते दुकानदार जी", "hi-IN-SwaraNeural", "+0%")

    # 2. Tamil Male Valluvar vs Female Pallavi
    r_ta_m = api_client.post(
        "/api/tts",
        json={"text": "வணக்கம்", "language": "ta-IN", "gender": "male", "rate": "normal"},
    )
    assert r_ta_m.status_code == 200
    assert r_ta_m.headers["x-tts-voice"] == "ta-IN-ValluvarNeural"

    r_ta_f = api_client.post(
        "/api/tts",
        json={"text": "வணக்கம்", "language": "ta-IN", "gender": "female", "rate": "normal"},
    )
    assert r_ta_f.status_code == 200
    assert r_ta_f.headers["x-tts-voice"] == "ta-IN-PallaviNeural"

    # 3. Smart Hinglish Routing: Romanized Latin under hi-IN routes to en-IN Prabhat / Neerja
    r_hl_m = api_client.post(
        "/api/tts",
        json={"text": "7 Parle-G bik gaye", "language": "hi-IN", "gender": "male", "rate": "normal"},
    )
    assert r_hl_m.status_code == 200
    assert r_hl_m.headers["x-tts-voice"] == "en-IN-PrabhatNeural"

    r_hl_f = api_client.post(
        "/api/tts",
        json={"text": "7 Parle-G bik gaye", "language": "hi-Latn", "gender": "female", "rate": "normal"},
    )
    assert r_hl_f.status_code == 200
    assert r_hl_f.headers["x-tts-voice"] == "en-IN-NeerjaNeural"


def test_tts_gtts_fallback_offline_503_and_accessibility_persistence(api_client, monkeypatch):
    # 1. Punjabi routes directly to gTTS fallback
    monkeypatch.setattr(tts_service, "_synthesize_gtts", lambda text, lang_key, slow=False: b"GTTS_MP3")
    r_pa = api_client.post(
        "/api/tts",
        json={"text": "ਸਤ ਸ੍ਰੀ ਅਕਾਲ", "language": "pa-IN", "gender": "male", "rate": "normal"},
    )
    assert r_pa.status_code == 200
    assert r_pa.content == b"GTTS_MP3"
    assert r_pa.headers["x-tts-engine"] == "gtts"

    # 2. When both edge-tts and gTTS fail (offline) -> clean HTTP 503
    async def _fail_edge(*_args, **_kwargs):
        raise RuntimeError("network offline")

    def _fail_gtts(*_args, **_kwargs):
        raise RuntimeError("network offline")

    monkeypatch.setattr(tts_service, "_synthesize_edge_tts", _fail_edge)
    monkeypatch.setattr(tts_service, "_synthesize_gtts", _fail_gtts)

    r_offline = api_client.post(
        "/api/tts",
        json={"text": "Hello", "language": "en-IN", "gender": "female", "rate": "normal"},
    )
    assert r_offline.status_code == 503
    assert r_offline.json()["code"] == "tts_unavailable"

    # 3. Persisting voice_gender and language via PUT /api/shop/accessibility
    r_acc = api_client.put(
        "/api/shop/accessibility",
        json={"language": "mr-IN", "voice_gender": "male", "bolkar_batao_enabled": True},
    )
    assert r_acc.status_code == 200
    body = r_acc.json()
    assert body["language"] == "mr-IN"
    assert body["voice_gender"] == "male"
    assert body["bolkar_batao_enabled"] is True

    # Confirm persisted in GET /api/shop
    r_shop = api_client.get("/api/shop")
    assert r_shop.status_code == 200
    assert r_shop.json()["voice_gender"] == "male"
    assert r_shop.json()["language"] == "mr-IN"


def test_parchi_fuzzy_matching_for_all_sample_items(api_client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "gm_test_token")
    png_bytes = _make_png_bytes()

    monkeypatch.setattr(
        gemini_vision,
        "_create_gemini_client",
        lambda _k: _FakeGeminiClient(
            [
                SimpleNamespace(
                    text=json.dumps(
                        {
                            "customer_name": None,
                            "items": [
                                {"raw_text": "1. 2 kg Aloo", "name": "Aloo", "quantity": 2, "unit": "kg", "ambiguous": False},
                                {"raw_text": "2. 1 kg Pyaaz", "name": "Pyaaz", "quantity": 1, "unit": "kg", "ambiguous": False},
                                {"raw_text": "3. 2 Parle-G", "name": "Parle-G Biscuit 100g", "quantity": 2, "unit": "packs", "ambiguous": False},
                                {"raw_text": "4. 1 kg Cheeni", "name": "Cheeni (Sugar)", "quantity": 1, "unit": "kg", "ambiguous": False},
                                {"raw_text": "5. 1 Amul Milk", "name": "Amul Taaza Milk 1L", "quantity": 1, "unit": "packs", "ambiguous": False},
                            ],
                        }
                    )
                )
            ]
        ),
    )

    r = api_client.post(
        "/api/vision/scan-parchi",
        files={"file": ("sample-parchi.jpg", png_bytes, "image/png")},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["status"] == "ok"
    assert len(data["ambiguous_lines"]) == 0
    matched_names = [it["product_name"] for it in data["items"] if it["matched"]]
    assert matched_names == [
        "Aloo",
        "Pyaaz",
        "Parle-G",
        "Sugar (Cheeni)",
        "Amul Milk",
    ]
