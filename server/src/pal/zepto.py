"""Signing in to a person's own Zepto account (OAuth with PKCE). https://github.com/zeptonow/mcp

Zepto only sends people back to an address on the same computer, so signing in works where Pal's server runs.
The keys it gives belong to that one person: only they can use them, and they never reach the app or the model.
"""

import base64
import hashlib
import logging
import secrets
import time
from urllib.parse import urlencode

import httpx

from . import config, db

log = logging.getLogger("pal.zepto")
URL = "https://mcp.zepto.co.in/mcp"
RESOURCE = "https://mcp.zepto.co.in"
AUTH = "https://auth.zepto.co.in"
SCOPE = "tools:read tools:write"
_waiting: dict[str, dict] = {}  # sign-ins under way, by their one-time state


class ZeptoError(Exception):
    pass


def linked(person_id: str) -> bool:
    return db.row("SELECT 1 FROM zepto WHERE person_id=?", person_id) is not None


async def _post(path: str, **kw) -> dict:
    try:
        async with httpx.AsyncClient(timeout=20) as web:
            r = await web.post(AUTH + path, **kw)
    except httpx.HTTPError as e:
        raise ZeptoError("Zepto can't be reached just now. Try again in a minute.") from e
    if r.status_code >= 400:
        log.warning("zepto %s said %s", path, r.status_code)  # never the body: it can hold keys
        raise ZeptoError("Zepto said no to that. Try signing in again.")
    return r.json() if r.content else {}


async def start(person_id: str) -> str:
    """The page to open. Pal introduces itself to Zepto once per sign-in, with nothing about the person."""
    client = await _post(
        "/register",
        json={
            "client_name": "Pal",
            "redirect_uris": [config.ZEPTO_RETURN],
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
            "token_endpoint_auth_method": "none",
            "scope": SCOPE,
        },
    )
    for old in [k for k, v in _waiting.items() if v["until"] < time.time() or v["person_id"] == person_id]:
        del _waiting[old]
    state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(64)
    _waiting[state] = {"person_id": person_id, "verifier": verifier, "client_id": client["client_id"], "until": time.time() + 600}
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return f"{AUTH}/authorize?" + urlencode(
        {
            "response_type": "code",
            "client_id": client["client_id"],
            "redirect_uri": config.ZEPTO_RETURN,
            "scope": SCOPE,
            "state": state,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "resource": RESOURCE,
        }
    )


def _keep(person_id: str, client_id: str, keys: dict, old_refresh: str = "") -> None:
    db.run(
        "INSERT OR REPLACE INTO zepto(person_id, client_id, access, refresh, until) VALUES(?,?,?,?,?)",
        person_id,
        client_id,
        keys["access_token"],
        keys.get("refresh_token") or old_refresh,
        int(time.time() + int(keys.get("expires_in", 3600))),
    )


async def finish(state: str, code: str, issuer: str = "") -> None:
    w = _waiting.pop(state, None)
    if not w or w["until"] < time.time() or (issuer and issuer.rstrip("/") != AUTH):
        raise ZeptoError("This sign-in has run out. Start again from Settings in Pal.")
    keys = await _post(
        "/token",
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": config.ZEPTO_RETURN,
            "client_id": w["client_id"],
            "code_verifier": w["verifier"],
            "resource": RESOURCE,
        },
    )
    _keep(w["person_id"], w["client_id"], keys)


async def token(person_id: str) -> str | None:
    k = db.row("SELECT * FROM zepto WHERE person_id=?", person_id)
    if not k:
        return None
    if k["until"] - 60 > time.time():
        return k["access"]
    if not k["refresh"]:
        return None
    try:
        keys = await _post("/token", data={"grant_type": "refresh_token", "refresh_token": k["refresh"], "client_id": k["client_id"], "resource": RESOURCE})
    except ZeptoError:
        # The voice agent is another program and may have just renewed it.
        now = db.row("SELECT * FROM zepto WHERE person_id=?", person_id)
        return now["access"] if now and now["access"] != k["access"] else None
    _keep(person_id, k["client_id"], keys, k["refresh"])
    return keys["access_token"]


async def forget(person_id: str) -> None:
    k = db.row("SELECT * FROM zepto WHERE person_id=?", person_id)
    db.run("DELETE FROM zepto WHERE person_id=?", person_id)
    if k:
        try:
            await _post("/revoke", data={"token": k["refresh"] or k["access"], "client_id": k["client_id"]})
        except ZeptoError:
            log.warning("Zepto was not told about the sign-out")
