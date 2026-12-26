"""What every part of the HTTP API shares: who is asking, what they may touch, and the shapes of what they send."""

import asyncio
import json
import time
from typing import Annotated, Literal

from fastapi import Depends, Header, HTTPException, Request, Response, UploadFile
from pydantic import StringConstraints

from . import db

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Maybe = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
Phone = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^(\+[1-9]\d{7,14})?$")]
Clock = Annotated[str, StringConstraints(pattern=r"^(([01]\d|2[0-3]):[0-5]\d)?$")]
Language = Literal["en-IN", "hi-IN", "kn-IN", "ta-IN", "te-IN", "ml-IN", "mr-IN", "bn-IN", "gu-IN", "pa-IN", "od-IN"]
Topic = Literal["calls", "goals", "health", "memories", "urgent", "number"]

background: set[asyncio.Task] = set()


def later(coro) -> None:
    task = asyncio.create_task(coro)
    background.add(task)
    task.add_done_callback(background.discard)


def signed_in(authorization: Annotated[str, Header()] = "") -> dict:
    p = db.row("SELECT * FROM people WHERE token_hash=?", db.hash_token(authorization.removeprefix("Bearer ")))
    if not p:
        raise HTTPException(401, "Sign in again with your invite code.")
    return p


Me = Annotated[dict, Depends(signed_in)]


def relative(me: dict, person_id: str) -> dict:
    p = db.person(person_id)
    if not p or p["family_id"] != me["family_id"] or p["leaving"]:
        raise HTTPException(404, "That person isn't in your family.")
    return p


def ours(me: dict, table: str, item_id: str, owner: str) -> dict:
    """Fetch a row only if it belongs to my family (or, for owner='me', to me)."""
    sql = {
        "family": f"SELECT * FROM {table} WHERE id=? AND family_id=?",
        "person": f"SELECT t.* FROM {table} t JOIN people p ON p.id=t.person_id WHERE t.id=? AND p.family_id=?",
    }[owner]
    found = db.row(sql, item_id, me["family_id"])
    if not found:
        raise HTTPException(404, "That's no longer there.")
    return found


def card(p: dict) -> dict:
    return {k: p[k] for k in ("id", "name", "place", "language", "color", "role", "picture")} | {"joined": bool(p["joined_at"])}


def health_of(me: dict, person_id: str) -> dict:
    p = relative(me, person_id)
    if not db.can_see(me["id"], p["id"], "health"):
        raise HTTPException(403, f"{p['name']} hasn't shared health with you.")
    return p


def may_open(me: dict, d: dict) -> bool:
    """A paper can be kept to fewer people than the rest of someone's health."""
    only = json.loads(d["only_for"] or "[]")
    return not only or me["id"] in (*only, d["person_id"], d["uploaded_by"])


def my_document(me: dict, document_id: str) -> dict:
    d = ours(me, "documents", document_id, "person")
    health_of(me, d["person_id"])
    if not may_open(me, d):
        raise HTTPException(404, "That's no longer there.")
    return d


def may_manage(me: dict, p: dict) -> bool:
    return p["id"] == me["id"] or (not p["joined_at"] and p["invited_by"] == me["id"])


async def upload(file: UploadFile, limit_mb: int) -> bytes:
    data = await file.read(limit_mb * 1024 * 1024 + 1)
    if len(data) > limit_mb * 1024 * 1024:
        raise HTTPException(413, f"That file is over {limit_mb} MB. Try a smaller one.")
    if not data:
        raise HTTPException(400, "That file is empty.")
    return data


def wav(data: bytes) -> Response:
    return Response(data, media_type="audio/wav", headers={"Cache-Control": "private, no-store"})


attempts: dict[str, list[float]] = {}


def too_often(request: Request) -> None:
    """Slow down anyone guessing codes."""
    ip = request.client.host if request.client else "?"
    recent = [t for t in attempts.get(ip, []) if t > time.monotonic() - 60]
    if len(recent) >= 10:
        raise HTTPException(429, "Too many tries. Wait a minute, then try again.")
    attempts[ip] = [*recent, time.monotonic()]
