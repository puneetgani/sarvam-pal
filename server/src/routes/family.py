"""One person at a time: what Pal will ask them, messages to them, planned calls, and questions for them."""

import json
import uuid
from datetime import datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from pal import brain, config, db, memory, sarvam, tools
from pal.web import Me, Text, card, may_manage, ours, relative, wav

router = APIRouter()


@router.delete("/family/{person_id}")
def take_back_invite(me: Me, person_id: str):
    p = relative(me, person_id)
    if p["id"] == me["id"] or not may_manage(me, p):
        raise HTTPException(403, f"Only {p['name']} can leave the family, from their own app.")
    db.remove_person(p["id"])
    return {"ok": True}


# Calls


def next_call(p: dict) -> str | None:
    """When Pal rings them next, or None if it won't by itself."""
    planned = db.row("SELECT MIN(at) at FROM planned_calls WHERE person_id=? AND status='waiting'", p["id"])["at"]
    regular = None
    rung = db.row("SELECT 1 FROM calls WHERE person_id=? AND channel='phone'", p["id"])
    if p["break_until"] > db.today():
        return planned
    if config.AUTO_CALLS and p["phone"] and p["call_time"] and rung and not brain.needs_consent(p) and p["consent"] != "no":
        at = db.now().replace(hour=int(p["call_time"][:2]), minute=int(p["call_time"][3:]), second=0, microsecond=0)
        if at <= db.now():
            at += timedelta(days=1)
        for _ in range(7):
            if is_call_day(p, at) and not brain.is_quiet(p, at):
                regular = at.isoformat(timespec="seconds")
                break
            at += timedelta(days=1)
    return min(filter(None, (planned, regular)), default=None)


def is_call_day(p: dict, at: datetime) -> bool:
    return {"daily": True, "sunday": at.weekday() == 6, "some": at.weekday() in (0, 2, 4)}[p["call_days"]]


@router.get("/family/{person_id}/plan")
def call_plan(me: Me, person_id: str):
    """What Pal will bring up with them, as far as I may know it."""
    p = relative(me, person_id)
    about = json.loads(p["ask_about"])
    first = brain.needs_consent(p)
    last = db.row("SELECT status, started_at, asked_by FROM calls WHERE person_id=? AND channel='phone' ORDER BY started_at DESC, rowid DESC", p["id"])
    asks = []
    if not first:
        if "goals" in about:
            asks += [{"kind": "goal", "text": g["title"]} for g in db.visible_goals(me) if g["person_id"] == p["id"]]
        if "medicines" in about and db.can_see(me["id"], p["id"], "health") and db.medicines_today(p["id"]):
            asks.append({"kind": "medicine", "text": "Medicines today"})
        if "needs" in about:
            asks.append({"kind": "need", "text": "What is needed at home"})
        asks += [{"kind": r["kind"], "text": r["text"]} for r in brain.undelivered(p) if r["from_id"] == me["id"]]
    return {
        "first": first,
        "consent": p["consent"],
        "greeting": brain.first_words(p, me),
        "asks": asks,
        "last_call": last and {"status": last["status"], "started_at": last["started_at"], "by_me": last["asked_by"] == me["id"]},
        "next_call": next_call(p),
        "auto_calls": config.AUTO_CALLS,
        "cannot_ring": brain.why_not_ring(p),
        "planned": db.rows("SELECT id, at, reason, asked_by FROM planned_calls WHERE person_id=? AND status='waiting' ORDER BY at", p["id"]),
        "last_spoke": db.row("SELECT MAX(started_at) at FROM calls WHERE person_id=? AND status='done'", p["id"])["at"],
    }


class Planned(BaseModel):
    person_id: str
    at: datetime
    reason: Annotated[str, Field(max_length=200)] = ""


@router.post("/planned-calls")
def plan_call(me: Me, body: Planned):
    """Someone in the family asked for this call, at this time. It costs money, so the app confirms it first."""
    p = relative(me, body.person_id)
    at = (body.at if body.at.tzinfo else body.at.replace(tzinfo=config.IST)).astimezone(config.IST)
    if not db.now() < at < db.now() + timedelta(days=30):
        raise HTTPException(422, "Pick a time in the next 30 days.")
    no = brain.why_not_ring(p)
    if no:
        raise HTTPException(409, no)
    if brain.is_quiet(p, at):
        raise HTTPException(409, "Pal makes no calls from 10 pm to 7 am. Pick another time.")
    db.run("UPDATE planned_calls SET status='dropped' WHERE person_id=? AND asked_by=? AND status='waiting'", p["id"], me["id"])
    db.insert("planned_calls", person_id=p["id"], asked_by=me["id"], at=at.isoformat(timespec="seconds"), reason=body.reason)
    return call_plan(me, p["id"])


@router.delete("/planned-calls/{call_id}")
def drop_planned(me: Me, call_id: str):
    c = ours(me, "planned_calls", call_id, "person")
    db.run("UPDATE planned_calls SET status='dropped' WHERE id=? AND status='waiting'", call_id)
    return call_plan(me, c["person_id"])


async def ring_planned() -> None:
    now = db.now()
    for c in db.rows("SELECT * FROM planned_calls WHERE status='waiting' AND at<=?", now.isoformat(timespec="seconds")):
        late = datetime.fromisoformat(c["at"]) < now - timedelta(minutes=30)  # the server was off: ringing now would be a surprise
        if db.run("UPDATE planned_calls SET status=? WHERE id=? AND status='waiting'", "missed" if late else "done", c["id"]) and not late:
            p, by = db.person(c["person_id"]), db.person(c["asked_by"])
            if p and not brain.is_quiet(p):
                try:
                    await brain.ring(p, c["reason"], by)
                except tools.ToolError:
                    db.run("UPDATE planned_calls SET status='dropped' WHERE id=?", c["id"])


@router.get("/past-calls")
def past_calls(me: Me):
    """My calls, those shared with me, and phone calls I asked for that nobody answered."""
    found = db.rows(
        """SELECT c.id, c.person_id, c.channel, c.status, c.summary, c.needed, c.started_at, c.asked_by FROM calls c JOIN people p ON p.id=c.person_id
           WHERE p.family_id=?1 AND c.status NOT IN ('live', 'ended', 'finishing') AND (c.channel='phone' OR c.summary!='')
             AND (p.id=?2 OR c.asked_by=?2 OR EXISTS(SELECT 1 FROM shares s WHERE s.owner_id=p.id AND s.topic='calls' AND s.viewer_id=?2))
           ORDER BY c.started_at DESC LIMIT 60""",
        me["family_id"],
        me["id"],
    )
    out = []
    for c in found:
        shared = db.can_see(me["id"], c["person_id"], "calls")
        out.append(
            {k: c[k] for k in ("id", "person_id", "channel", "status", "started_at")}
            | {"shared": shared, "summary": c["summary"] if shared else "", "needed": json.loads(c["needed"]) if shared else []}
        )
    return out


# Messages Pal passes on

drafts: dict[str, dict] = {}


class Draft(BaseModel):
    text: Text
    person_id: str


@router.post("/drafts")
async def try_message(me: Me, body: Draft):
    """How it will sound in their language, before it is sent."""
    p = relative(me, body.person_id)
    said_in = await sarvam.detect_language(body.text, me["language"])
    text = body.text if said_in == p["language"] else await sarvam.translate(body.text, said_in, p["language"])
    draft_id = uuid.uuid4().hex
    drafts[draft_id] = {"owner": me["id"], "text": text, "language": p["language"]}
    while len(drafts) > 200:
        drafts.pop(next(iter(drafts)))
    return {"id": draft_id, "text": text, "language": p["language"]}


@router.get("/drafts/{draft_id}/speech")
async def hear_draft(me: Me, draft_id: str):
    d = drafts.get(draft_id)
    if not d or d["owner"] != me["id"]:
        raise HTTPException(404, "That's no longer there.")
    return wav(await sarvam.speak(d["text"], d["language"], me))


class Message(BaseModel):
    to: Annotated[list[str], Field(min_length=1, max_length=20)]
    text: Text
    kind: Literal["message", "ask", "cheer"] = "message"
    goal_id: str | None = None


@router.post("/messages")
def send_message(me: Me, body: Message):
    people = [relative(me, i) for i in dict.fromkeys(body.to)]
    if any(p["id"] == me["id"] for p in people):
        raise HTTPException(422, "Pick someone other than yourself.")
    if body.goal_id and not any(g["id"] == body.goal_id and [g["person_id"]] == body.to for g in db.visible_goals(me)):
        raise HTTPException(404, "That goal is no longer there.")
    for p in people:
        db.insert("relays", from_id=me["id"], to_id=p["id"], text=body.text, kind=body.kind, goal_id=body.goal_id)
    return sent(me)


@router.get("/sent")
def sent(me: Me):
    """What I asked Pal to pass on, and whether it has been heard."""
    return db.rows(
        "SELECT id, to_id, text, kind, goal_id, created_at, delivered_at FROM relays WHERE from_id=? ORDER BY created_at DESC, rowid DESC LIMIT 20", me["id"]
    )


@router.delete("/sent/{message_id}")
def unsend(me: Me, message_id: str):
    if db.run("DELETE FROM relays WHERE id=? AND from_id=? AND delivered_at IS NULL", message_id, me["id"]) == 0:
        raise HTTPException(409, "Pal has already passed that on.")
    return sent(me)


# Questions someone has about me


def my_request(me: dict, request_id: str) -> dict:
    r = db.row("SELECT * FROM requests WHERE id=? AND owner_id=? AND status='waiting'", request_id, me["id"])
    if not r:
        raise HTTPException(404, "That question was already answered.")
    return r


@router.get("/requests/{request_id}")
async def get_request(me: Me, request_id: str):
    r = my_request(me, request_id)
    told = await memory.closest(me, r["question"])
    return {"id": r["id"], "question": r["question"], "created_at": r["created_at"], "from": card(db.person(r["asker_id"])), "told": told}


class Question(BaseModel):
    person_id: str
    question: Text


@router.post("/requests")
def ask_them(me: Me, body: Question):
    p = relative(me, body.person_id)
    if p["id"] == me["id"]:
        raise HTTPException(422, "Pick someone other than yourself.")
    tools.ask_owner(me, p, body.question)
    return {"ok": True}


class Answer(BaseModel):
    text: Annotated[str, Field(max_length=2000)] = ""  # empty is "I'll tell them myself"
    share: Literal["health", "goals", "calls", "memories"] | None = None


@router.post("/requests/{request_id}")
def answer_request(me: Me, request_id: str, body: Answer):
    """Only what I choose reaches the person who asked. If I keep it to myself, they are not told that either."""
    r = my_request(me, request_id)
    said = body.text.strip() or body.share
    if db.run("UPDATE requests SET status=? WHERE id=? AND status='waiting'", "answered" if said else "kept", r["id"]) == 0:
        raise HTTPException(404, "That question was already answered.")
    if body.share:
        db.set_share(me["id"], body.share, r["asker_id"], True)
    if body.text.strip():
        db.insert("relays", from_id=me["id"], to_id=r["asker_id"], text=body.text.strip())
    return {"ok": True}
