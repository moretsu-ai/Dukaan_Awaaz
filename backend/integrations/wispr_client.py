"""Wispr Flow REST STT client with strict 16kHz 16-bit mono PCM WAV validation.

Python 3.14 compatible: uses stdlib `wave` and `struct` only (never `audioop`).
"""

from __future__ import annotations

import base64
import io
import struct
import time
import wave
from typing import Any, Optional

import httpx
from sqlalchemy.orm import Session

from backend.integrations.key_status import get_wispr_api_key
from backend.services import shop_service
from backend.services.common import ServiceError

WISPR_FLOW_API_URL = "https://platform-api.wisprflow.ai/api/v1/dash/api"
MAX_AUDIO_BYTES = 25 * 1024 * 1024  # 25 MB
REQUIRED_SAMPLE_RATE = 16000
REQUIRED_CHANNELS = 1
REQUIRED_SAMPLE_WIDTH = 2  # 16-bit PCM

_LANG_PREFIX_MAP: dict[str, str] = {
    "hi": "hi",
    "en": "en",
    "ta": "ta",
    "te": "te",
    "bn": "bn",
    "mr": "mr",
    "gu": "gu",
    "kn": "kn",
    "ml": "ml",
    "pa": "pa",
    "or": "or",
    "ur": "ur",
    "as": "as",
}


def map_language_hints(shop_language: Optional[str] = None) -> list[str]:
    """Build Wispr Flow language hint list (always includes hi + en + shop language)."""
    hints: list[str] = ["hi", "en"]
    if shop_language:
        prefix = shop_language.strip().lower().split("-")[0].split("_")[0]
        mapped = _LANG_PREFIX_MAP.get(prefix)
        if mapped and mapped not in hints:
            hints.append(mapped)
    return hints


def validate_pcm_wav(audio_bytes: bytes) -> dict[str, Any]:
    """Validate that uploaded bytes are 16kHz, 16-bit, mono PCM WAV under 25 MB.

    Uses stdlib `wave` and `struct` only (no deprecated `audioop`).
    """
    if not audio_bytes:
        raise ServiceError(
            "Audio payload is empty. Please record 16kHz 16-bit mono PCM WAV audio.",
            status_code=400,
            code="invalid_audio_format",
        )

    if len(audio_bytes) >= MAX_AUDIO_BYTES:
        raise ServiceError(
            "Audio file exceeds the 25 MB limit.",
            status_code=400,
            code="audio_too_large",
        )

    # Quick RIFF/WAVE header check using struct
    if len(audio_bytes) < 44:
        raise ServiceError(
            "Invalid WAV audio: file too short to contain a valid PCM WAV header.",
            status_code=400,
            code="invalid_audio_format",
        )

    riff_tag, _chunk_size, wave_tag = struct.unpack("<4sI4s", audio_bytes[:12])
    if riff_tag != b"RIFF" or wave_tag != b"WAVE":
        raise ServiceError(
            "Invalid audio format: Wispr Flow requires 16kHz 16-bit mono PCM WAV (not .webm or .mp3).",
            status_code=400,
            code="invalid_audio_format",
        )

    try:
        with wave.open(io.BytesIO(audio_bytes), "rb") as wf:
            nchannels = wf.getnchannels()
            sampwidth = wf.getsampwidth()
            framerate = wf.getframerate()
            nframes = wf.getnframes()
            comptype = wf.getcomptype()
            raw_frames = wf.readframes(min(nframes, 16))
    except (wave.Error, EOFError, OSError) as exc:
        raise ServiceError(
            f"Corrupt or unsupported WAV audio: {exc}",
            status_code=400,
            code="invalid_audio_format",
        ) from exc

    errors: list[str] = []
    if comptype != "NONE":
        errors.append(f"compression={comptype} (must be uncompressed PCM)")
    if nchannels != REQUIRED_CHANNELS:
        errors.append(f"channels={nchannels} (must be 1 / mono)")
    if sampwidth != REQUIRED_SAMPLE_WIDTH:
        errors.append(f"bit_depth={sampwidth * 8}-bit (must be 16-bit)")
    if framerate != REQUIRED_SAMPLE_RATE:
        errors.append(f"sample_rate={framerate}Hz (must be 16000Hz)")
    if nframes <= 0:
        errors.append("no audio frames present")

    if errors:
        raise ServiceError(
            "Invalid WAV format for Wispr Flow: " + "; ".join(errors) + ".",
            status_code=400,
            code="invalid_audio_format",
        )

    # Verify sample unpacking works cleanly for 16-bit little-endian signed PCM
    if raw_frames and len(raw_frames) % 2 == 0:
        struct.unpack(f"<{len(raw_frames) // 2}h", raw_frames)

    duration_ms = int((nframes / framerate) * 1000)
    return {
        "channels": nchannels,
        "sample_width_bytes": sampwidth,
        "sample_rate": framerate,
        "frames": nframes,
        "duration_ms": duration_ms,
        "size_bytes": len(audio_bytes),
    }


def transcribe_audio_wav(
    db: Session,
    shop_id: int,
    audio_bytes: bytes,
    *,
    language: Optional[str] = None,
    timeout_seconds: float = 30.0,
) -> dict[str, Any]:
    """Validate PCM WAV and transcribe via Wispr Flow REST API with dynamic shop dictionary."""
    # Always validate audio format strictly (returns HTTP 400 on invalid WAV)
    wav_meta = validate_pcm_wav(audio_bytes)

    api_key = get_wispr_api_key()
    if not api_key:
        return {
            "status": "key_not_set",
            "missing_key": "WISPR_API_KEY",
            "message": "WISPR_API_KEY is not set. Add it in .env or type your command below.",
            "transcript": None,
            "latency_ms": 0,
            "dictionary_used": [],
            "engine": "wispr_flow",
        }

    shop = shop_service.get_active_shop(db, shop_id=shop_id)
    dictionary_terms = shop_service.get_dictionary_terms(db, shop.id)[:100]
    language_hints = map_language_hints(language or shop.language)

    audio_b64 = base64.b64encode(audio_bytes).decode("ascii")
    payload = {
        "audio": audio_b64,
        "language": language_hints,
        "context": {
            "app": {"type": "ai"},
            "dictionary_context": dictionary_terms,
        },
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    t0 = time.perf_counter()
    try:
        response = httpx.post(
            WISPR_FLOW_API_URL,
            json=payload,
            headers=headers,
            timeout=timeout_seconds,
        )
        latency_ms = int((time.perf_counter() - t0) * 1000)
        response.raise_for_status()
        data = response.json()
    except httpx.HTTPStatusError as exc:
        latency_ms = int((time.perf_counter() - t0) * 1000)
        return {
            "status": "error",
            "message": f"Wispr Flow API returned HTTP {exc.response.status_code}.",
            "transcript": None,
            "latency_ms": latency_ms,
            "dictionary_used": dictionary_terms,
            "engine": "wispr_flow",
        }
    except Exception as exc:
        latency_ms = int((time.perf_counter() - t0) * 1000)
        return {
            "status": "error",
            "message": f"Wispr Flow request failed: {exc}",
            "transcript": None,
            "latency_ms": latency_ms,
            "dictionary_used": dictionary_terms,
            "engine": "wispr_flow",
        }

    transcript = (
        data.get("text")
        or data.get("transcript")
        or data.get("asr_text")
        or ""
    ).strip()

    return {
        "status": "ok",
        "transcript": transcript,
        "latency_ms": latency_ms,
        "dictionary_used": dictionary_terms,
        "language_hints": language_hints,
        "audio_duration_ms": wav_meta["duration_ms"],
        "engine": "wispr_flow",
    }
