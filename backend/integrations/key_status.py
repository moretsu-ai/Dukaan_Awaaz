"""Safe API key detection without ever exposing or logging secret values."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Literal, Optional

from dotenv import load_dotenv

# Zero-key safe: load optional repository-root .env once if present, never overriding process env.
_ROOT_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
if _ROOT_ENV_PATH.is_file():
    load_dotenv(dotenv_path=_ROOT_ENV_PATH, override=False)

_PLACEHOLDER_PREFIXES = ("your_", "replace_", "example_", "changeme")
_PLACEHOLDER_SUFFIXES = ("_here", "_placeholder", "_key_here")


def _clean_env_key(env_name: str) -> Optional[str]:
    """Return stripped API key if validly configured, else None."""
    raw = os.getenv(env_name, "").strip()
    if not raw:
        return None
    lower = raw.lower()
    if lower in ("none", "null", "unset", "false"):
        return None
    if lower.startswith(_PLACEHOLDER_PREFIXES) or lower.endswith(_PLACEHOLDER_SUFFIXES):
        return None
    return raw


def get_wispr_api_key() -> Optional[str]:
    return _clean_env_key("WISPR_API_KEY")


def get_gemini_api_key() -> Optional[str]:
    return _clean_env_key("GEMINI_API_KEY")


def is_wispr_configured() -> bool:
    return get_wispr_api_key() is not None


def is_gemini_configured() -> bool:
    return get_gemini_api_key() is not None


def get_system_status(demo_shop_name: str = "Gupta Kirana Store") -> dict[str, object]:
    """Report configuration status safely without ever returning secret values."""
    wispr_ok = is_wispr_configured()
    gemini_ok = is_gemini_configured()

    mode: Literal["live", "partial", "demo_keyless"]
    if wispr_ok and gemini_ok:
        mode = "live"
    elif wispr_ok or gemini_ok:
        mode = "partial"
    else:
        mode = "demo_keyless"

    return {
        "status": "ok",
        "wispr_configured": wispr_ok,
        "gemini_configured": gemini_ok,
        "mode": mode,
        "database_ready": True,
        "demo_shop_name": demo_shop_name,
        "demo_pin": "1234",
    }
