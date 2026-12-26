"""Every Sarvam API Pal uses outside the live voice pipeline."""

import asyncio
import base64
import io
import json
import logging
import random
import wave
import weakref
import zipfile

import httpx
import jsonschema

from . import config

log = logging.getLogger("pal.sarvam")
BASE = "https://api.sarvam.ai"
_client: httpx.AsyncClient | None = None


_limits: weakref.WeakKeyDictionary = weakref.WeakKeyDictionary()


class SarvamError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(f"Sarvam {status}: {detail}")
        self.status = status


def client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(base_url=BASE, timeout=60, headers={"api-subscription-key": config.SARVAM_KEY})
    return _client


def _judging() -> asyncio.Semaphore:
    loop = asyncio.get_running_loop()
    return _limits.setdefault(loop, asyncio.Semaphore(6))


async def call(method: str, path: str, tries: int = 3, **kw) -> dict:
    for attempt in range(tries):
        try:
            r = await client().request(method, path, **kw)
        except httpx.TransportError as e:
            if attempt == tries - 1:
                raise SarvamError(0, str(e)) from e
        else:
            if r.is_success:
                return r.json()
            if r.status_code not in (429, 500, 502, 503, 504) or attempt == tries - 1:
                raise SarvamError(r.status_code, r.text[:300])
        await asyncio.sleep(0.6 * 2**attempt + random.random() * 0.4)
    raise AssertionError("unreachable")


# Speech


async def transcribe(audio: bytes, filename: str, mime: str) -> tuple[str, str]:
    """Speech to text with Saaras v4. Returns (text, language)."""
    r = await call(
        "POST", "/speech-to-text", files={"file": (filename, audio, mime)}, data={"model": "saaras:v4", "mode": "transcribe", "language_code": "unknown"}
    )
    return r["transcript"].strip(), known_language(r.get("language_code"))


async def speak(text: str, language: str, listener: dict | None = None) -> bytes:
    """Text to speech with Bulbul. Returns one WAV, however long the text."""
    model, speaker, pace = config.voice(language, listener)
    parts = await asyncio.gather(
        *[
            call("POST", "/text-to-speech", json={"text": p, "language_code": language, "model": model, "speaker": speaker, "pace": pace})
            for p in split_text(text, 1200)
        ]
    )
    return join_wavs([base64.b64decode(a) for p in parts for a in p["audios"]])


def join_wavs(clips: list[bytes]) -> bytes:
    if len(clips) == 1:
        return clips[0]
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        for i, clip in enumerate(clips):
            with wave.open(io.BytesIO(clip)) as r:
                if i == 0:
                    w.setparams(r.getparams())
                w.writeframes(r.readframes(r.getnframes()))
    return out.getvalue()


# Text


def known_language(code: str | None, fallback: str = "en-IN") -> str:
    code = "od-IN" if code == "or-IN" else code
    return code if code in config.LANGUAGES else fallback


def split_text(text: str, limit: int) -> list[str]:
    """Split on sentence ends where possible so each piece fits the API limit."""
    parts, rest = [], text.strip()
    while len(rest) > limit:
        cut = max(rest.rfind(mark, 0, limit) for mark in (". ", "। ", "? ", "! ", "\n"))
        cut = cut + 1 if cut > limit // 3 else (rest.rfind(" ", 0, limit) + 1 or limit)
        parts.append(rest[:cut].strip())
        rest = rest[cut:].strip()
    return [*parts, rest] if rest else parts


async def detect_language(text: str, fallback: str) -> str:
    try:
        r = await call("POST", "/text-lid", json={"input": text[:900]})
        return known_language(r.get("language_code"), fallback)
    except SarvamError as e:
        log.warning("language detection failed: %s", e)
        return fallback


async def translate(text: str, source: str, target: str) -> str:
    """sarvam-translate, not mayura: mayura turned "the rice is over" (Kannada) into "how are you"."""
    if source == target:
        return text
    parts = await asyncio.gather(
        *[
            call(
                "POST",
                "/translate",
                json={"input": p, "source_language_code": source, "target_language_code": target, "model": "sarvam-translate:v1", "mode": "formal"},
            )
            for p in split_text(text, 1800)
        ]
    )
    return " ".join(p["translated_text"] for p in parts)


async def hindi_in_english_letters(text: str) -> str:
    """Only for Hindi: the same API garbles Kannada."""
    r = await call("POST", "/transliterate", json={"input": text[:900], "source_language_code": "hi-IN", "target_language_code": "en-IN"})
    return r["transliterated_text"]


# Thinking


async def chat(messages: list[dict], tools: list[dict] | None = None, **extra) -> dict:
    body = {"model": "sarvam-105b", "messages": messages, "temperature": 0.2, "max_tokens": 4000, **extra}
    if tools:
        body["tools"] = tools
    r = await call("POST", "/v2/chat/completions", json=body)
    return r["choices"][0]["message"]


async def chat_json(system: str, user: str, schema: dict, tries: int = 3) -> dict:
    """Structured output. In testing, gemma4's strict schema mode often ran on into blank lines until it was cut off.
    Plain JSON mode with the schema in the prompt did not, so the shape is checked here instead."""
    system += "\n- Reply with compact JSON on a single line. It must match this JSON schema:\n" + json.dumps(schema, ensure_ascii=False)
    for attempt in range(tries):
        m = await chat(
            [{"role": "system", "content": system}, {"role": "user", "content": user}],
            model="gemma4",
            max_tokens=3000,
            response_format={"type": "json_object"},
        )
        try:
            result = json.loads(m["content"] or "")
            jsonschema.validate(result, schema)
            return result
        except (json.JSONDecodeError, jsonschema.ValidationError):
            log.warning("structured output was broken (try %d)", attempt + 1)
    raise SarvamError(0, "the model kept returning broken output")


async def is_true(state: str, question: str) -> float:
    """Sarvam Prism: how likely the answer is yes, 0 to 1. A long call asks this for every sentence, so go a few at a time."""
    async with _judging():
        r = await call(
            "POST", "/v2/systemone", json={"model": "sarvam-prism", "state": state, "questions": {"q": {"type": "noul", "instructions": question}}}, tries=6
        )
    return r["answers"]["q"]["noul"]


async def embed(texts: list[str], query: bool = False) -> list[list[float]]:
    prefix = "task: search result | query: " if query else "title: none | text: "
    r = await call("POST", "/v2/embeddings", json={"model": "embeddinggemma-2", "input": [prefix + t for t in texts]})
    return [d["embedding"] for d in r["data"]]


# Documents


async def read_document(data: bytes, filename: str, mime: str, language: str) -> str:
    """Document AI: a photo or PDF to Markdown."""
    job = await call("POST", "/doc-ai/v1/job/parse", files={"file": (filename, data, mime)}, data={"language": language, "output_format": "md"})
    for _ in range(90):
        st = await call("GET", f"/doc-ai/v1/job/{job['job_id']}/status")
        if st["status"] in ("completed", "partially_completed"):
            break
        if st["status"] in ("failed", "rejected"):
            raise SarvamError(0, f"document {st['status']}")
        await asyncio.sleep(2)
    else:
        raise SarvamError(0, "document took too long to read")
    link = await call("GET", f"/doc-ai/v1/job/{job['job_id']}/download-url")
    async with httpx.AsyncClient(timeout=60) as plain:  # signed link: never send our key there
        z = await plain.get(link["url"])
        z.raise_for_status()
    with zipfile.ZipFile(io.BytesIO(z.content)) as f:
        return "\n\n".join(f.read(n).decode() for n in f.namelist() if n.endswith(".md"))


# Phone


async def phone_call(to: str, language: str, greeting: str, variables: dict, webhook: dict | None) -> str:
    """Ring a real phone through the Samvaad agent. Returns the attempt id. Never retried: it might ring twice."""
    s = config.SAMVAAD
    if not all(s.values()):
        raise SarvamError(0, "Samvaad settings are missing from .env")
    body = {
        "app_config": {
            "app_id": s["agent"],
            "app_version": int(s["version"]),
            "connection_config": {"connection_id": s["connection"], "agent_phone_number": s["phone"]},
            "agent_variables": variables,
            "app_overrides": {"initial_bot_message": greeting, "initial_language_name": config.LANGUAGES[language]},
        },
        "user_config": {"user_phone_number": to},
    }
    if webhook:
        body["webhook_config"] = webhook
    url = f"https://apps.sarvam.ai/api/outbounds/v1/orgs/{s['org']}/workspaces/{s['workspace']}/outbounds"
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.post(url, json=body, headers={"X-API-Key": s["key"]})
    if not r.is_success:
        raise SarvamError(r.status_code, r.text[:300])
    return r.json()["attempt_id"]
