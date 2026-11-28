"""Free zero-key Male & Female Pan-India Neural TTS via edge-tts with automatic gTTS fallback."""

from __future__ import annotations

import asyncio
import io
import re
from typing import Any, Literal, Optional

from backend.services.common import ServiceError

VoiceGender = Literal["male", "female"]
SpeechRate = Literal["slow", "normal"]

DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")

# 100% Free, Zero-Key Microsoft Edge Neural Indian Voices (Male & Female)
NEURAL_VOICE_MAP: dict[str, dict[str, str]] = {
    "en": {"male": "en-IN-PrabhatNeural", "female": "en-IN-NeerjaNeural"},
    "hinglish": {"male": "en-IN-PrabhatNeural", "female": "en-IN-NeerjaNeural"},
    "hi": {"male": "hi-IN-MadhurNeural", "female": "hi-IN-SwaraNeural"},
    "ta": {"male": "ta-IN-ValluvarNeural", "female": "ta-IN-PallaviNeural"},
    "te": {"male": "te-IN-MohanNeural", "female": "te-IN-ShrutiNeural"},
    "kn": {"male": "kn-IN-GaganNeural", "female": "kn-IN-SapnaNeural"},
    "bn": {"male": "bn-IN-BashkarNeural", "female": "bn-IN-TanishaaNeural"},
    "gu": {"male": "gu-IN-NiranjanNeural", "female": "gu-IN-DhwaniNeural"},
    "mr": {"male": "mr-IN-ManoharNeural", "female": "mr-IN-AarohiNeural"},
    "ml": {"male": "ml-IN-MidhunNeural", "female": "ml-IN-SobhanaNeural"},
    "ur": {"male": "ur-IN-SalmanNeural", "female": "ur-IN-GulNeural"},
}

SUPPORTED_VOICE_CATALOG: list[dict[str, Any]] = [
    {
        "code": "hi-IN",
        "key": "hi",
        "label": "Hindi",
        "native_label": "हिन्दी",
        "male_voice": "hi-IN-MadhurNeural",
        "male_label": "Madhur / Prabhat",
        "female_voice": "hi-IN-SwaraNeural",
        "female_label": "Swara / Neerja",
        "engine": "edge-tts",
    },
    {
        "code": "hi-Latn",
        "key": "hinglish",
        "label": "Hinglish",
        "native_label": "Hinglish",
        "male_voice": "en-IN-PrabhatNeural",
        "male_label": "Prabhat",
        "female_voice": "en-IN-NeerjaNeural",
        "female_label": "Neerja",
        "engine": "edge-tts",
    },
    {
        "code": "en-IN",
        "key": "en",
        "label": "English (India)",
        "native_label": "English",
        "male_voice": "en-IN-PrabhatNeural",
        "male_label": "Prabhat",
        "female_voice": "en-IN-NeerjaNeural",
        "female_label": "Neerja",
        "engine": "edge-tts",
    },
    {
        "code": "ta-IN",
        "key": "ta",
        "label": "Tamil",
        "native_label": "தமிழ்",
        "male_voice": "ta-IN-ValluvarNeural",
        "male_label": "Valluvar",
        "female_voice": "ta-IN-PallaviNeural",
        "female_label": "Pallavi",
        "engine": "edge-tts",
    },
    {
        "code": "te-IN",
        "key": "te",
        "label": "Telugu",
        "native_label": "తెలుగు",
        "male_voice": "te-IN-MohanNeural",
        "male_label": "Mohan",
        "female_voice": "te-IN-ShrutiNeural",
        "female_label": "Shruti",
        "engine": "edge-tts",
    },
    {
        "code": "kn-IN",
        "key": "kn",
        "label": "Kannada",
        "native_label": "ಕನ್ನಡ",
        "male_voice": "kn-IN-GaganNeural",
        "male_label": "Gagan",
        "female_voice": "kn-IN-SapnaNeural",
        "female_label": "Sapna",
        "engine": "edge-tts",
    },
    {
        "code": "bn-IN",
        "key": "bn",
        "label": "Bengali",
        "native_label": "বাংলা",
        "male_voice": "bn-IN-BashkarNeural",
        "male_label": "Bashkar",
        "female_voice": "bn-IN-TanishaaNeural",
        "female_label": "Tanishaa",
        "engine": "edge-tts",
    },
    {
        "code": "gu-IN",
        "key": "gu",
        "label": "Gujarati",
        "native_label": "ગુજરાતી",
        "male_voice": "gu-IN-NiranjanNeural",
        "male_label": "Niranjan",
        "female_voice": "gu-IN-DhwaniNeural",
        "female_label": "Dhwani",
        "engine": "edge-tts",
    },
    {
        "code": "mr-IN",
        "key": "mr",
        "label": "Marathi",
        "native_label": "मराठी",
        "male_voice": "mr-IN-ManoharNeural",
        "male_label": "Manohar",
        "female_voice": "mr-IN-AarohiNeural",
        "female_label": "Aarohi",
        "engine": "edge-tts",
    },
    {
        "code": "ml-IN",
        "key": "ml",
        "label": "Malayalam",
        "native_label": "മലയാളം",
        "male_voice": "ml-IN-MidhunNeural",
        "male_label": "Midhun",
        "female_voice": "ml-IN-SobhanaNeural",
        "female_label": "Sobhana",
        "engine": "edge-tts",
    },
    {
        "code": "pa-IN",
        "key": "pa",
        "label": "Punjabi",
        "native_label": "ਪੰਜਾਬੀ",
        "male_voice": None,
        "male_label": "Punjabi Voice (gTTS)",
        "female_voice": None,
        "female_label": "Punjabi Voice (gTTS)",
        "engine": "gtts",
    },
    {
        "code": "or-IN",
        "key": "or",
        "label": "Odia",
        "native_label": "ଓଡ଼ିଆ",
        "male_voice": None,
        "male_label": "Odia Voice (gTTS)",
        "female_voice": None,
        "female_label": "Odia Voice (gTTS)",
        "engine": "gtts",
    },
    {
        "code": "ur-IN",
        "key": "ur",
        "label": "Urdu",
        "native_label": "اردو",
        "male_voice": "ur-IN-SalmanNeural",
        "male_label": "Salman",
        "female_voice": "ur-IN-GulNeural",
        "female_label": "Gul",
        "engine": "edge-tts",
    },
]

_GTTS_LANG_MAP: dict[str, str] = {
    "en": "en",
    "hinglish": "en",
    "hi": "hi",
    "ta": "ta",
    "te": "te",
    "kn": "kn",
    "bn": "bn",
    "gu": "gu",
    "mr": "mr",
    "ml": "ml",
    "pa": "pa",
    "or": "or",
    "ur": "ur",
}


def normalize_language_key(language: str) -> str:
    """Normalize BCP-47 or short codes (e.g. hi-IN, hi-Latn, hinglish, ta-IN) to map keys."""
    clean = (language or "hi-IN").strip().lower()
    if clean in ("hi-latn", "hinglish", "hi-en"):
        return "hinglish"
    prefix = clean.split("-")[0].split("_")[0]
    if prefix in _GTTS_LANG_MAP:
        return prefix
    return "hi"


def normalize_gender(gender: str) -> VoiceGender:
    return "male" if (gender or "").strip().lower() == "male" else "female"


def normalize_rate_str(rate: str) -> str:
    return "-18%" if (rate or "").strip().lower() == "slow" else "+0%"


def is_pure_latin_text(text: str) -> bool:
    """Return True when text contains no Devanagari characters (Romanized Hinglish / English)."""
    return DEVANAGARI_RE.search(text) is None


def resolve_neural_voice(text: str, language: str, gender: str = "female") -> Optional[str]:
    """Select the exact edge-tts Neural Voice ID, applying smart Hinglish ASCII routing.

    Returns None for languages handled directly via gTTS (pa, or).
    """
    lang_key = normalize_language_key(language)
    resolved_gender = normalize_gender(gender)

    # Smart Hinglish Routing: Romanized Latin text under hi/hinglish sounds clearest
    # with Indian English Neural voices (Prabhat / Neerja) instead of letter-by-letter Hindi TTS.
    if lang_key in ("hi", "hinglish") and is_pure_latin_text(text):
        return NEURAL_VOICE_MAP["hinglish"][resolved_gender]

    pair = NEURAL_VOICE_MAP.get(lang_key)
    if pair is None:
        return None
    return pair[resolved_gender]


async def _synthesize_edge_tts(
    text: str, voice: str, rate_str: str, timeout_seconds: float = 12.0
) -> bytes:
    """Synthesize MP3 audio bytes via free edge-tts Communicate stream."""
    import edge_tts

    async def _collect() -> bytes:
        communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate_str)
        buf = io.BytesIO()
        async for chunk in communicate.stream():
            if chunk.get("type") == "audio":
                data = chunk.get("data")
                if data:
                    buf.write(data)
        return buf.getvalue()

    return await asyncio.wait_for(_collect(), timeout=timeout_seconds)


def _synthesize_gtts(text: str, lang_key: str, slow: bool = False) -> bytes:
    """Synthesize MP3 audio bytes via free gTTS fallback."""
    from gtts import gTTS

    gtts_lang = _GTTS_LANG_MAP.get(lang_key, "en")
    if lang_key == "hi" and is_pure_latin_text(text):
        gtts_lang = "en"
    kwargs: dict[str, Any] = {"text": text, "lang": gtts_lang, "slow": slow}
    if gtts_lang == "en":
        kwargs["tld"] = "co.in"
    tts = gTTS(**kwargs)
    buf = io.BytesIO()
    tts.write_to_fp(buf)
    return buf.getvalue()


async def synthesize_speech_with_meta(
    text: str,
    language: str = "hi-IN",
    gender: str = "female",
    rate: str = "normal",
) -> tuple[bytes, str, str]:
    """Synthesize MP3 bytes and return (audio_bytes, selected_voice_or_engine, engine_name).

    Raises ServiceError(status_code=503) if both edge-tts and gTTS fail (e.g. offline).
    """
    clean_text = (text or "").strip()
    if not clean_text:
        raise ServiceError("Text for speech synthesis cannot be empty.", status_code=400)
    if len(clean_text) > 1500:
        clean_text = clean_text[:1500]

    lang_key = normalize_language_key(language)
    rate_str = normalize_rate_str(rate)
    is_slow = (rate or "").strip().lower() == "slow"
    neural_voice = resolve_neural_voice(clean_text, language, gender)

    # 1. Primary: Free Microsoft Edge Neural TTS
    if neural_voice is not None:
        try:
            audio = await _synthesize_edge_tts(clean_text, neural_voice, rate_str)
            if audio:
                return audio, neural_voice, "edge-tts"
        except Exception:
            # Seamlessly fall through to free gTTS fallback
            pass

    # 2. Automatic Free Fallback: gTTS (also primary for pa / or)
    try:
        audio = await asyncio.to_thread(_synthesize_gtts, clean_text, lang_key, is_slow)
        if audio:
            return audio, f"gtts:{lang_key}", "gtts"
    except Exception as exc:
        raise ServiceError(
            f"Voice requires internet connection (TTS service unavailable: {exc})",
            status_code=503,
            code="tts_unavailable",
        ) from exc

    raise ServiceError(
        "TTS service returned empty audio.",
        status_code=503,
        code="tts_unavailable",
    )


async def synthesize_speech_async(
    text: str,
    language: str = "hi-IN",
    gender: str = "female",
    rate: str = "normal",
) -> bytes:
    """Async entrypoint returning raw MP3 bytes."""
    audio, _voice, _engine = await synthesize_speech_with_meta(
        text=text, language=language, gender=gender, rate=rate
    )
    return audio


def synthesize_speech(
    text: str,
    language: str = "hi-IN",
    gender: str = "female",
    rate: str = "normal",
) -> bytes:
    """Synchronous entrypoint matching `synthesize_speech(text, language, gender, rate) -> bytes`."""
    return asyncio.run(
        synthesize_speech_async(
            text=text, language=language, gender=gender, rate=rate
        )
    )


def list_supported_voices() -> dict[str, Any]:
    """Return supported Indian languages with Male & Female neural voice metadata."""
    return {
        "status": "ok",
        "default_gender": "female",
        "rates": ["slow", "normal"],
        "languages": list(SUPPORTED_VOICE_CATALOG),
    }
