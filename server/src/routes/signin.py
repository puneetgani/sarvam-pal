"""Getting in: looking at an invitation, and signing in with a phone number."""

import hmac
import logging
import re
import secrets
from datetime import timedelta
from typing import Annotated

import httpx
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, StringConstraints

from pal import config, db
from pal.web import Phone, Short, card, too_often

router = APIRouter()
log = logging.getLogger("pal.signin")
Digits = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{6}$")]


def invited(code: str) -> dict:
    p = db.row("SELECT * FROM people WHERE code=?", re.sub(r"[^A-Z0-9]", "", code.upper()))
    if not p:
        raise HTTPException(404, "That code doesn't match an invite. Check it with whoever sent it.")
    return p


class Code(BaseModel):
    code: Short


@router.post("/join/look")
def look_at_invite(body: Code, request: Request):
    """Who is inviting me, before I say yes."""
    too_often(request)
    p = invited(body.code)
    by = db.person(p["invited_by"] or "")
    return {
        "name": p["name"],
        "family": db.family_row(p["family_id"])["name"],
        "from": card(by) if by else None,
        "people": [card(x) for x in db.family(p["family_id"]) if x["id"] != p["id"]],
    }


@router.post("/join/decline")
def decline_invite(body: Code, request: Request):
    too_often(request)
    p = invited(body.code)
    if p["joined_at"]:
        raise HTTPException(409, "You already joined. You can leave from Settings, Help.")
    db.remove_person(p["id"])
    return {"ok": True}


# Phone numbers


def how_codes_go() -> str:
    """'sms', 'server' (a demo prints the code where the server runs) or 'off'."""
    return "sms" if all(config.TWILIO.values()) else "server" if config.DEMO else "off"


@router.get("/signin")
def ways_in():
    return {"codes": how_codes_go()}


async def text_message(to: str, words: str) -> None:
    t = config.TWILIO
    try:
        async with httpx.AsyncClient(timeout=20) as c:
            r = await c.post(
                f"https://api.twilio.com/2010-04-01/Accounts/{t['sid']}/Messages.json",
                auth=(t["sid"], t["token"]),
                data={"To": to, "From": t["from"], "Body": words},
            )
    except httpx.HTTPError as e:
        log.error("text message failed: %s", type(e).__name__)
        raise HTTPException(502, "The text message didn't go. Try again in a minute.") from e
    if not r.is_success:
        log.error("text message refused: %s", r.status_code)
        raise HTTPException(502, "The text message didn't go. Check the number, then try again.")


class Number(BaseModel):
    phone: Phone


@router.post("/signin/start")
async def send_code(body: Number, request: Request):
    too_often(request)
    how = how_codes_go()
    if not body.phone:
        raise HTTPException(422, "Type your mobile number first.")
    if how == "off":
        raise HTTPException(503, "Pal can't send text messages yet. Use an invite code instead.")
    now = db.now()
    recent = db.rows("SELECT created_at FROM phone_codes WHERE phone=? AND created_at>?", body.phone, (now - timedelta(hours=1)).isoformat(timespec="seconds"))
    if len(recent) >= 5 or any(r["created_at"] > (now - timedelta(seconds=30)).isoformat(timespec="seconds") for r in recent):
        raise HTTPException(429, "A code was just sent. Wait a little before asking for another.")
    code = f"{secrets.randbelow(10**6):06}"
    row = db.insert("phone_codes", phone=body.phone, code_hash=db.hash_token(body.phone + code))
    try:
        if how == "sms":
            await text_message(body.phone, f"{code} is your Pal code. It works for 10 minutes.")
        else:
            log.warning("DEMO sign-in code: %s", code)
    except HTTPException:
        db.run("DELETE FROM phone_codes WHERE id=?", row["id"])
        raise
    return {"codes": how}


class Check(BaseModel):
    phone: Phone
    code: Digits


@router.post("/signin/check")
def check_code(body: Check, request: Request):
    """Proof that this phone is theirs, and who the family already calls by that number."""
    too_often(request)
    c = db.row(
        "SELECT rowid, * FROM phone_codes WHERE phone=? AND proof_hash IS NULL AND created_at>? ORDER BY created_at DESC, rowid DESC",
        body.phone,
        (db.now() - timedelta(minutes=10)).isoformat(timespec="seconds"),
    )
    # Counting the try first means many guesses at once can't get more than five.
    if not c or db.run("UPDATE phone_codes SET tries=tries+1 WHERE id=? AND tries<5", c["id"]) == 0:
        raise HTTPException(410, "That code has run out. Ask for a new one.")
    if not hmac.compare_digest(c["code_hash"], db.hash_token(body.phone + body.code)):
        raise HTTPException(422, "That's not the code. Check it, then try again.")
    proof = secrets.token_urlsafe(32)
    if db.run("UPDATE phone_codes SET proof_hash=? WHERE id=? AND proof_hash IS NULL", db.hash_token(proof), c["id"]) == 0:
        raise HTTPException(410, "That code was already used. Ask for a new one.")
    return {"proof": proof, "people": [known(p) for p in db.rows("SELECT * FROM people WHERE phone=? ORDER BY rowid", body.phone)]}


def known(p: dict) -> dict:
    by = db.person(p["invited_by"] or "")
    return card(p) | {"family": db.family_row(p["family_id"])["name"], "from": by["name"] if by else None}


def proven_phone(proof: str) -> str:
    c = db.row(
        "SELECT phone FROM phone_codes WHERE proof_hash=? AND created_at>?",
        db.hash_token(proof),
        (db.now() - timedelta(minutes=40)).isoformat(timespec="seconds"),
    )
    if not c:
        raise HTTPException(410, "That took a while. Check your number again.")
    return c["phone"]


class Be(BaseModel):
    proof: Short
    person_id: str


@router.post("/signin/as")
def sign_in_as(body: Be):
    phone = proven_phone(body.proof)
    p = db.person(body.person_id)
    if not p or p["phone"] != phone:
        raise HTTPException(404, "That person isn't on this number.")
    db.run("DELETE FROM phone_codes WHERE phone=?", phone)
    return {"token": db.issue_token(p["id"]), "me": card(p)}
