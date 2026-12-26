"""Settings. Everything secret comes from the .env at the project root."""

import os
from pathlib import Path
from zoneinfo import ZoneInfo

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[3]
load_dotenv(ROOT / ".env")

DATA = Path(os.getenv("PAL_DATA", ROOT / "data"))
IST = ZoneInfo("Asia/Kolkata")

SARVAM_KEY = os.getenv("SARVAM_API_KEY", "")

# Phone calls go through the Samvaad agent.
SAMVAAD = {
    "org": os.getenv("SARVAM_ORG_ID", ""),
    "workspace": os.getenv("SARVAM_WORKSPACE_ID", ""),
    "agent": os.getenv("SARVAM_AGENT_ID", ""),
    "key": os.getenv("SARVAM_AGENTS_KEY", ""),
    "version": os.getenv("SARVAM_AGENT_VERSION", ""),
    "connection": os.getenv("SARVAM_CONNECTION_ID", ""),
    "phone": os.getenv("SARVAM_AGENT_PHONE", ""),
}
PUBLIC_URL = os.getenv("PAL_PUBLIC_URL", "").rstrip("/")  # where Samvaad can reach our webhook
AUTO_CALLS = os.getenv("PAL_AUTO_CALLS", "0") == "1"  # scheduled phone calls cost money: opt in
# Sign-in codes by text message. Without these the app joins with invite codes, and a demo server prints the code.
TWILIO = {"sid": os.getenv("TWILIO_ACCOUNT_SID", ""), "token": os.getenv("TWILIO_AUTH_TOKEN", ""), "from": os.getenv("TWILIO_FROM", "")}
DEMO = os.getenv("PAL_DEMO", "0") == "1"  # invite codes can be reused

# With no LiveKit settings we use a local `livekit-server --dev`.
LIVEKIT_URL = os.getenv("LIVEKIT_URL", "")
LIVEKIT_KEY = os.getenv("LIVEKIT_API_KEY", "devkey")
LIVEKIT_SECRET = os.getenv("LIVEKIT_API_SECRET", "secret")
AGENT_NAME = "pal"
VOICE_PACE = min(1.5, max(0.6, float(os.getenv("PAL_VOICE_PACE") or 1.2)))  # 1 is Sarvam's normal speed, lower is slower
INDIA_STACK_URL = os.getenv("INDIA_STACK_URL", "http://127.0.0.1:8101/sse")
ZEPTO_RETURN = os.getenv("ZEPTO_RETURN", "http://localhost:8000/callback")  # Zepto only allows this computer

LANGUAGES = {
    "en-IN": "English",
    "hi-IN": "Hindi",
    "kn-IN": "Kannada",
    "ta-IN": "Tamil",
    "te-IN": "Telugu",
    "ml-IN": "Malayalam",
    "mr-IN": "Marathi",
    "bn-IN": "Bengali",
    "gu-IN": "Gujarati",
    "pa-IN": "Punjabi",
    "od-IN": "Odia",
}

# (model, speaker). The LiveKit plugin has no v4 persona for Malayalam or Odia yet.
VOICES = {
    "en-IN": ("bulbul:v4-flash", "simran_en_conversation"),
    "hi-IN": ("bulbul:v4-flash", "simran_hi_conversation"),
    "kn-IN": ("bulbul:v4-flash", "chaitra_kn_conversation"),
    "te-IN": ("bulbul:v4-flash", "kavitha_te_conversation"),
    "mr-IN": ("bulbul:v4-flash", "ishita_mr_conversational"),
    "bn-IN": ("bulbul:v4-flash", "roopa_bn_conversational"),
    "gu-IN": ("bulbul:v4-flash", "pooja_gu_conversational"),
    "pa-IN": ("bulbul:v4-flash", "anand_pa_conversation"),
    "ta-IN": ("bulbul:v3", "priya"),
    "ml-IN": ("bulbul:v3", "priya"),
    "od-IN": ("bulbul:v3", "priya"),
}

MAN = ("bulbul:v3", "shubh")  # one voice that speaks every language
WOMAN = {**VOICES, "pa-IN": ("bulbul:v3", "priya")}
PACES = {"slow": 0.9, "fast": 1.45}


def voice(language: str, person: dict | None = None) -> tuple[str, str, float]:
    """(model, speaker, pace) the way this listener likes it."""
    p = person or {}
    model, speaker = {"man": MAN, "woman": WOMAN[language]}.get(p.get("voice") or "", VOICES[language])
    pace = PACES.get(p.get("pace") or "", VOICE_PACE)
    return model, speaker, round(pace * (0.85 if p.get("speaks") == "slower" and not p.get("pace") else 1), 2)
