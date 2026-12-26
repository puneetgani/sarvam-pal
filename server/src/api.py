"""The app's HTTP API.  Run with:  uv run uvicorn api:app --app-dir src --host 0.0.0.0 --port 8000"""

import asyncio
import hmac
import json
import logging
import re
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse
from livekit import api as lk
from pydantic import BaseModel, Field, StringConstraints

from pal import brain, config, db, health, memory, outside, plan, sarvam, tools
from pal.web import (
    Clock,
    Language,
    Maybe,
    Me,
    Phone,
    Short,
    Text,
    Topic,
    background,
    card,
    health_of,
    later,
    may_manage,
    may_open,
    my_document,
    ours,
    relative,
    too_often,
    upload,
    wav,
)
from routes import calendar, care, chat, goals, home, money, needs, people, settings, signin, together, zepto
from routes import family as family_routes
from routes import health as health_routes

logging.basicConfig(level=logging.INFO)
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("pal.api")


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.init()
    db.run("UPDATE documents SET status='failed', error='Reading was interrupted. Scan it again.' WHERE status='reading'")
    later(rounds())
    yield
    for t in list(background):
        t.cancel()


app = FastAPI(title="Pal", lifespan=lifespan)
for part in (signin, zepto, settings, family_routes, people, home, together, chat, needs, money, goals, calendar, care, health_routes):
    app.include_router(part.router)


@app.exception_handler(sarvam.SarvamError)
async def sarvam_failed(_: Request, e: sarvam.SarvamError):
    log.error("%s", e)
    out_of_credit = e.status == 402
    detail = "Pal's language service is out of credit." if out_of_credit else "Pal couldn't reach its language service. Try again in a minute."
    return Response(json.dumps({"detail": detail}), 502, media_type="application/json")


# Joining

Role = Literal["", "son", "daughter", "parent", "other"]
Drawn = Literal["", "mummie", "papa", "rahul", "anu", "chachu"]


class NewFamily(BaseModel):
    family: Short
    name: Short
    place: Maybe = ""
    language: Language = "en-IN"
    role: Role = ""
    picture: Drawn = ""
    proof: Maybe = ""  # from /signin/check, if they gave their number


@app.post("/families")
def start_family(body: NewFamily):
    phone = signin.proven_phone(body.proof) if body.proof else ""
    f = db.insert("families", name=body.family)
    p = db.insert_person(f["id"], body.name, body.place, body.language, phone)
    db.run("UPDATE people SET role=?, picture=? WHERE id=?", body.role, body.picture, p["id"])
    p = db.person(p["id"])
    return {"token": db.issue_token(p["id"]), "me": card(p)}


class Join(BaseModel):
    code: Short


@app.post("/join")
def join(body: Join, request: Request):
    too_often(request)
    p = signin.invited(body.code)
    token = db.issue_token(p["id"])
    if not config.DEMO:
        db.run("UPDATE people SET code=NULL WHERE id=?", p["id"])
    return {"token": token, "me": card(p)}


# Me and my family


class Profile(BaseModel):
    name: Short | None = None
    place: Maybe | None = None
    language: Language | None = None
    phone: Phone | None = None
    call_time: Clock | None = None
    call_days: Literal["daily", "some", "sunday"] | None = None
    ask_about: list[Literal["medicines", "goals", "needs"]] | None = None
    role: Role | None = None
    picture: Drawn | None = None
    pal_calls: Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)] | None = None
    phone2: Phone | None = None
    speaks: Literal["", "slower", "louder"] | None = None
    med_rings: bool | None = None  # ring them when a medicine is due
    upi: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^([\w.\-]{2,64}@[A-Za-z][A-Za-z0-9.]{1,63})?$")] | None = None


@app.get("/me")
def get_me(me: Me):
    return card(me) | {k: me[k] for k in ("phone", "call_time", "call_days", "upi")} | {"captions": bool(me["captions"]), "break_until": me["break_until"]}


def edit_person(person_id: str, body: Profile) -> None:
    old = db.person(person_id)
    if body.phone is not None and body.phone != old["phone"]:
        db.run("UPDATE people SET consent='' WHERE id=?", person_id)  # a different phone may be a different person's
    for k, v in body.model_dump(exclude_none=True).items():
        v = json.dumps(list(dict.fromkeys(v))) if isinstance(v, list) else int(v) if isinstance(v, bool) else v
        db.run(f"UPDATE people SET {k}=? WHERE id=?", v, person_id)  # keys come from Profile, not the request


@app.patch("/me")
def edit_me(me: Me, body: Profile):
    edit_person(me["id"], body)
    return get_me(db.person(me["id"]))


@app.get("/family")
def get_family(me: Me):
    f = db.row("SELECT name FROM families WHERE id=?", me["family_id"])
    return {
        "name": f["name"],
        "people": [
            card(p) | {"me": p["id"] == me["id"], "call_time": p["call_time"], "call_days": p["call_days"], "has_phone": bool(p["phone"])}
            for p in db.family(me["family_id"])
        ],
    }


class Invite(BaseModel):
    name: Short
    place: Maybe = ""
    language: Language = "en-IN"
    phone: Phone = ""


@app.post("/family")
def invite(me: Me, body: Invite):
    if any(p["name"].lower() == body.name.lower() for p in db.family(me["family_id"])):
        raise HTTPException(409, f"There's already a {body.name} in your family. Use a different name.")
    p = db.insert_person(me["family_id"], body.name, body.place, body.language, body.phone, invited_by=me["id"], with_code=True)
    return card(p) | {"code": p["code"]}


@app.get("/family/{person_id}")
def get_person(me: Me, person_id: str):
    p = relative(me, person_id)
    manage = may_manage(me, p)
    calls_shared = db.can_see(me["id"], p["id"], "calls")
    calls = (
        db.rows(
            "SELECT id, channel, status, summary, needed, started_at FROM calls WHERE person_id=? AND summary!='' ORDER BY started_at DESC LIMIT 5", p["id"]
        )
        if calls_shared
        else []
    )
    last_try = db.row("SELECT status FROM calls WHERE person_id=? AND channel='phone' ORDER BY started_at DESC", p["id"])
    return card(p) | {
        "me": p["id"] == me["id"],
        "can_manage": manage,
        "code": p["code"] if manage and not p["joined_at"] else None,
        "phone": p["phone"] if manage or db.can_see(me["id"], p["id"], "number") else "",
        "consent": p["consent"],
        "said_yes": p["said_yes"] if manage else "",
        "med_rings": bool(p["med_rings"]),
        **{k: p[k] if manage else "" for k in ("pal_calls", "phone2", "speaks")},
        "ask_about": json.loads(p["ask_about"]),
        "has_phone": bool(p["phone"]),
        "call_time": p["call_time"],
        "call_days": p["call_days"],
        "calls_shared": calls_shared,
        "calls": [c | {"needed": json.loads(c["needed"])} for c in calls],
        "last_phone_call": last_try["status"] if last_try else None,
        "shares_with_me": [t for t in db.TOPICS if db.can_see(me["id"], p["id"], t)],
    }


@app.patch("/family/{person_id}")
def edit_relative(me: Me, person_id: str, body: Profile):
    p = relative(me, person_id)
    if not may_manage(me, p):
        raise HTTPException(403, f"Only {p['name']} can change this.")
    edit_person(p["id"], body)
    return get_person(me, person_id)


@app.get("/shares")
def get_shares(me: Me):
    mine = db.rows("SELECT topic, viewer_id FROM shares WHERE owner_id=?1 UNION SELECT topic, viewer_id FROM held_shares WHERE owner_id=?1", me["id"])
    return {t: [s["viewer_id"] for s in mine if s["topic"] == t] for t in db.TOPICS}


class Share(BaseModel):
    topic: Topic
    viewer_id: str
    on: bool


@app.put("/shares")
def put_share(me: Me, body: Share):
    db.set_share(me["id"], body.topic, relative(me, body.viewer_id)["id"], body.on)
    return get_shares(me)


@app.get("/updates")
def updates(me: Me):
    """Messages Pal is holding for me, newest first."""
    return db.rows(
        """SELECT r.id, r.from_id, r.text, r.created_at, r.delivered_at, p.name AS from_name, p.color AS from_color
                      FROM relays r JOIN people p ON p.id=r.from_id WHERE r.to_id=? AND r.kind!='ask' ORDER BY r.created_at DESC LIMIT 10""",
        me["id"],
    )


@app.get("/updates/{update_id}/speech")
async def hear_update(me: Me, update_id: str):
    r = db.row("SELECT text FROM relays WHERE id=? AND to_id=?", update_id, me["id"])
    if not r:
        raise HTTPException(404, "That's no longer there.")
    return wav(await sarvam.speak(r["text"], await sarvam.detect_language(r["text"], me["language"]), me))


@app.get("/notes")
def get_notes(me: Me):
    """What Pal noted from the family's calls, for the people who share theirs with me."""
    found = db.rows(
        """SELECT c.id, c.person_id, c.channel, c.summary, c.needed, c.started_at FROM calls c
           JOIN people p ON p.id=c.person_id JOIN shares s ON s.owner_id=p.id AND s.topic='calls' AND s.viewer_id=?1
           WHERE p.family_id=?2 AND p.id!=?1 AND c.status='done' AND c.summary!='' ORDER BY c.started_at DESC LIMIT 20""",
        me["id"],
        me["family_id"],
    )
    return [c | {"needed": json.loads(c["needed"])} for c in found]


# Family chat


def message_view(m: dict, me: dict) -> dict:
    t = db.row("SELECT text FROM translations WHERE message_id=? AND language=?", m["id"], me["language"])
    roman = db.row("SELECT text FROM translations WHERE message_id=? AND language='hi-Latn'", m["id"])
    return {
        "id": m["id"],
        "sender_id": m["sender_id"],
        "text": m["text"],
        "language": m["language"],
        "spoken": bool(m["spoken"]),
        "created_at": m["created_at"],
        "translation": t["text"] if t else None,
        "photo": bool(m["photo"]),
        "roman": roman["text"] if roman and me["language"] != "hi-IN" else None,
    }


@app.get("/chat")
def get_chat(me: Me):
    found = db.rows("SELECT * FROM messages WHERE family_id=? ORDER BY created_at DESC, rowid DESC LIMIT 60", me["family_id"])
    return [message_view(m, me) for m in reversed(found)]


async def translate_for_family(m: dict) -> str:
    """Store a translation for each language the family reads. Returns the English."""
    wanted = {p["language"] for p in db.family(m["family_id"])} | {"en-IN"}
    english = m["text"]

    async def one(target: str) -> None:
        nonlocal english
        try:
            text = await (sarvam.hindi_in_english_letters(m["text"]) if target == "hi-Latn" else sarvam.translate(m["text"], m["language"], target))
        except sarvam.SarvamError as e:
            log.error("translation to %s failed: %s", target, e)
            return
        db.run("INSERT OR REPLACE INTO translations VALUES(?,?,?)", m["id"], target, text)
        if target == "en-IN":
            english = text

    targets = wanted - {m["language"]}
    if m["language"] == "hi-IN" and re.search(r"[\u0900-\u097F]", m["text"]):
        targets.add("hi-Latn")
    await asyncio.gather(*[one(t) for t in targets])
    return english


async def after_message(m: dict, sender: dict) -> None:
    english = await translate_for_family(m)
    try:
        reply = await brain.help_in_chat(sender, m["text"], english)
    except sarvam.SarvamError as e:
        log.error("Pal could not help in chat: %s", e)
        return
    if reply:
        mine = db.insert("messages", family_id=m["family_id"], sender_id=None, text=reply, language=await sarvam.detect_language(reply, sender["language"]))
        await translate_for_family(mine)


class Say(BaseModel):
    text: Text
    spoken: bool = False  # said aloud and checked, then sent


@app.post("/chat")
async def say(me: Me, body: Say):
    m = db.insert(
        "messages",
        family_id=me["family_id"],
        sender_id=me["id"],
        text=body.text,
        language=await sarvam.detect_language(body.text, me["language"]),
        spoken=int(body.spoken),
    )
    later(after_message(m, me))
    return message_view(m, me)


@app.post("/chat/voice")
async def say_aloud(me: Me, file: Annotated[UploadFile, File()]):
    text, language = await sarvam.transcribe(await upload(file, 10), file.filename or "note.m4a", file.content_type or "audio/mp4")
    if not text:
        raise HTTPException(422, "Pal didn't hear any words. Hold the phone closer and try again.")
    m = db.insert("messages", family_id=me["family_id"], sender_id=me["id"], text=text, language=language, spoken=1)
    later(after_message(m, me))
    return message_view(m, me)


@app.get("/chat/{message_id}/speech")
async def hear_message(me: Me, message_id: str):
    m = ours(me, "messages", message_id, "family")
    v = message_view(m, me)
    if not v["text"]:
        raise HTTPException(404, "There are no words with this photo.")
    return wav(await sarvam.speak(v["translation"] or v["text"], me["language"] if v["translation"] else v["language"], me))


# Shop


@app.get("/needs")
def get_needs(me: Me):
    return db.rows(
        """SELECT * FROM needs WHERE family_id=? AND (status!='done' OR done_at>?)
                      ORDER BY status='done', created_at DESC""",
        me["family_id"],
        (db.now() - timedelta(days=3)).isoformat(),
    )


class Need(BaseModel):
    item: Short
    quantity: Maybe = ""
    for_id: str | None = None


@app.post("/needs")
def add_need(me: Me, body: Need):
    who = relative(me, body.for_id or me["id"])
    db.insert("needs", family_id=me["family_id"], item=body.item, quantity=body.quantity, for_id=who["id"], added_by=me["id"])
    return get_needs(me)


class NeedStatus(BaseModel):
    status: Literal["open", "claimed", "done"] | None = None
    item: Short | None = None
    quantity: Maybe | None = None
    price: Annotated[int, Field(ge=0, le=1_000_000)] | None = None


@app.patch("/needs/{need_id}")
def change_need(me: Me, need_id: str, body: NeedStatus):
    n = ours(me, "needs", need_id, "family")
    if body.status == "claimed" and n["status"] == "claimed" and n["claimed_by"] != me["id"]:
        raise HTTPException(409, f"{db.person(n['claimed_by'])['name']} is already getting this.")
    for k in ("item", "quantity", "price"):
        if getattr(body, k) is not None:
            db.run(f"UPDATE needs SET {k}=? WHERE id=?", getattr(body, k), need_id)
    if body.status:
        tools.set_need(need_id, body.status, me["id"])
    return get_needs(me)


@app.delete("/needs/{need_id}")
def remove_need(me: Me, need_id: str):
    ours(me, "needs", need_id, "family")
    db.run("DELETE FROM needs WHERE id=?", need_id)
    return get_needs(me)


# Goals


@app.get("/goals")
def get_goals(me: Me):
    return db.visible_goals(me)


class Goal(BaseModel):
    person_id: str
    title: Short
    ask_time: Clock = ""
    often: goals.Often = "daily"
    note: Maybe = ""


@app.post("/goals")
def add_goal(me: Me, body: Goal):
    who = relative(me, body.person_id)
    db.insert(
        "goals",
        person_id=who["id"],
        from_id=me["id"],
        title=body.title,
        ask_time=body.ask_time,
        often=body.often,
        note=body.note,
        status="active" if who["id"] == me["id"] else "waiting",
    )
    return get_goals(me)


class GoalChange(BaseModel):
    accept: bool | None = None
    often: goals.Often | None = None  # "yes, but less often"
    done_today: bool | None = None


@app.patch("/goals/{goal_id}")
def change_goal(me: Me, goal_id: str, body: GoalChange):
    g = ours(me, "goals", goal_id, "person")
    if g["person_id"] != me["id"]:
        raise HTTPException(403, "Only the person whose goal it is can do that.")
    if body.accept is not None and g["status"] == "waiting":
        db.run("UPDATE goals SET status=? WHERE id=?", "active" if body.accept else "declined", goal_id)
        if body.accept and body.often:
            db.run("UPDATE goals SET often=? WHERE id=?", body.often, goal_id)
    if body.done_today is not None and g["status"] == "active":
        db.run("INSERT OR REPLACE INTO checkins VALUES(?,?,?)", goal_id, db.today(), int(body.done_today))
    return get_goals(me)


@app.delete("/goals/{goal_id}")
def remove_goal(me: Me, goal_id: str):
    g = ours(me, "goals", goal_id, "person")
    if me["id"] not in (g["person_id"], g["from_id"]):
        raise HTTPException(403, "Only the person whose goal it is, or who set it, can remove it.")
    db.run("DELETE FROM checkins WHERE goal_id=?", goal_id)
    db.run("UPDATE relays SET goal_id=NULL WHERE goal_id=?", goal_id)
    db.run("DELETE FROM goals WHERE id=?", goal_id)
    return get_goals(me)


# Calendar


@app.get("/events")
def get_events(me: Me, start: str, end: str):
    events = db.events_between(me["family_id"], start, end)
    return {"events": [calendar.event_view(me, e) for e in events], "clashes": [{"a": a["id"], "b": b["id"]} for a, b in db.settled_clashes(events)]}


class Event(BaseModel):
    title: Short
    starts_at: datetime
    person_id: str | None = None
    place: Maybe = ""
    kind: Literal["event", "visit"] = "event"
    note: Maybe = ""
    remind: Literal["", "day", "morning", "both"] = ""


@app.post("/events")
def add_event(me: Me, body: Event):
    who = relative(me, body.person_id)["id"] if body.person_id else None
    e = db.insert(
        "events",
        family_id=me["family_id"],
        person_id=who,
        title=body.title,
        place=body.place,
        kind=body.kind,
        note=body.note,
        remind=body.remind,
        starts_at=calendar.in_india(body.starts_at),
        created_by=me["id"],
    )
    return calendar.event_view(me, e)


@app.delete("/events/{event_id}")
def remove_event(me: Me, event_id: str):
    ours(me, "events", event_id, "family")
    db.run("DELETE FROM events WHERE id=?", event_id)
    db.run("DELETE FROM clash_ok WHERE a=?1 OR b=?1", event_id)
    return {"ok": True}


# Memory


@app.get("/memories")
def get_memories(me: Me):
    return [
        {k: m[k] for k in ("id", "owner_id", "owner_name", "text", "source", "category", "created_at", "about_id")}
        | {"private": bool(m["private"]), "mine": m["owner_id"] == me["id"]}
        for m in db.visible_memories(me)
    ]


class Remember(BaseModel):
    text: Text
    about_id: str | None = None
    who: Annotated[list[str], Field(max_length=20)] = []  # who else may know. Empty is only me, "*" is everyone


@app.post("/memories")
async def remember_this(me: Me, body: Remember):
    if db.looks_secret(body.text):
        raise HTTPException(422, "Pal never keeps PINs, passwords or codes. Keep that somewhere safe, and share it with nobody.")
    about = relative(me, body.about_id)["id"] if body.about_id else None
    who = "*" if "*" in body.who else ",".join(relative(me, i)["id"] for i in body.who)
    m = await memory.remember(me, outside.hide_numbers(body.text), "Told Pal", not who)
    db.run("UPDATE memories SET about_id=?, only_for=?, private=? WHERE id=?", about, who, int(not who), m["id"])
    return get_memories(me)


def my_memory(me: dict, memory_id: str) -> None:
    if not db.row("SELECT 1 FROM memories WHERE id=? AND owner_id=?", memory_id, me["id"]):
        raise HTTPException(404, "That's not one of your memories.")


class MemoryChange(BaseModel):
    text: Text | None = None
    private: bool | None = None


@app.patch("/memories/{memory_id}")
async def correct_memory(me: Me, memory_id: str, body: MemoryChange):
    my_memory(me, memory_id)
    if body.text and db.looks_secret(body.text):
        raise HTTPException(422, "Pal never keeps PINs, passwords or codes.")
    if body.text:
        await memory.correct(memory_id, body.text)
    if body.private is not None:
        db.run("UPDATE memories SET private=? WHERE id=?", int(body.private), memory_id)
    return get_memories(me)


@app.delete("/memories/{memory_id}")
def forget(me: Me, memory_id: str):
    my_memory(me, memory_id)
    db.run("DELETE FROM memories WHERE id=?", memory_id)
    return get_memories(me)


# Health


@app.get("/health")
def health_overview(me: Me):
    """Whose health I can see, and how today's medicines are going."""
    out = []
    for p in db.family(me["family_id"]):
        if db.can_see(me["id"], p["id"], "health"):
            due = [s for m in db.medicines_today(p["id"]) for s in m["slots"]]
            out.append({"person_id": p["id"], "due": len(due), "taken": sum(s["taken"] is True for s in due)})
    return out


@app.get("/health/{person_id}")
def get_health(me: Me, person_id: str):
    p = health_of(me, person_id)
    visit = db.row("SELECT * FROM events WHERE person_id=? AND kind='visit' AND starts_at>=? ORDER BY starts_at", p["id"], db.now().isoformat())
    viewers = [v["name"] for v in db.family(me["family_id"]) if v["id"] != p["id"] and db.can_see(v["id"], p["id"], "health")]
    return {
        "person": card(p),
        "medicines": db.medicines_today(p["id"]),
        "later": db.medicines_later(p["id"]),
        "care": plan.care_now(p["id"]),
        "next_visit": visit and calendar.event_view(me, visit),
        "shared_with": viewers,
        "documents": [health.view(d) for d in db.rows("SELECT * FROM documents WHERE person_id=? ORDER BY created_at DESC", p["id"]) if may_open(me, d)],
    }


class Medicine(BaseModel):
    name: Short
    dose: Maybe = ""
    slots: Annotated[list[Literal["morning", "afternoon", "evening", "night"]], Field(min_length=1)]
    food: Literal["", "before", "after", "with"] = ""
    until: Annotated[str, StringConstraints(pattern=r"^(\d{4}-\d{2}-\d{2})?$")] = ""  # the day the tablets run out


@app.post("/health/{person_id}/medicines")
def add_medicine(me: Me, person_id: str, body: Medicine):
    p = health_of(me, person_id)
    db.insert(
        "medicines", person_id=p["id"], name=body.name, dose=body.dose, slots=json.dumps(list(dict.fromkeys(body.slots))), food=body.food, until=body.until
    )
    return get_health(me, person_id)


class Taken(BaseModel):
    slot: Short
    taken: bool | None


@app.put("/medicines/{medicine_id}/today")
def mark_medicine(me: Me, medicine_id: str, body: Taken):
    m = ours(me, "medicines", medicine_id, "person")
    health_of(me, m["person_id"])
    if body.slot not in json.loads(m["slots"]):
        raise HTTPException(422, "This medicine isn't due then.")
    if body.taken is None:
        db.run("DELETE FROM med_log WHERE medicine_id=? AND day=? AND slot=?", medicine_id, db.today(), body.slot)
    else:
        db.run("INSERT OR REPLACE INTO med_log VALUES(?,?,?,?)", medicine_id, db.today(), body.slot, int(body.taken))
    return get_health(me, m["person_id"])


@app.delete("/medicines/{medicine_id}")
def remove_medicine(me: Me, medicine_id: str):
    m = ours(me, "medicines", medicine_id, "person")
    health_of(me, m["person_id"])
    db.run("DELETE FROM med_log WHERE medicine_id=?", medicine_id)
    db.run("DELETE FROM medicines WHERE id=?", medicine_id)
    return get_health(me, m["person_id"])


@app.post("/health/{person_id}/documents")
async def scan(me: Me, person_id: str, file: Annotated[UploadFile, File()], kind: Annotated[Literal["report", "prescription", "discharge"], Form()]):
    p = health_of(me, person_id)
    ext = health.TYPES.get(file.content_type or "")
    if not ext:
        raise HTTPException(415, "Pal can read photos (JPEG or PNG) and PDFs.")
    d = health.save(p, me, kind, await upload(file, 20), ext)
    later(health.read(d["id"], file.content_type))
    return health.view(d)


@app.get("/documents/{document_id}")
async def get_document(me: Me, document_id: str):
    return await health.view_in(my_document(me, document_id), me["language"])


@app.get("/documents/{document_id}/scan")
def original_scan(me: Me, document_id: str):
    d = my_document(me, document_id)
    if not Path(d["file_path"]).is_file():
        raise HTTPException(404, "The original is no longer there.")
    return FileResponse(d["file_path"], headers={"Cache-Control": "private, no-store"})


@app.get("/documents/{document_id}/speech")
async def hear_document(me: Me, document_id: str):
    d = my_document(me, document_id)
    if d["status"] != "ready":
        raise HTTPException(409, "Pal is still reading this.")
    shown = await health.view_in(d, me["language"])
    return wav(await sarvam.speak(shown["result"]["explanation"], shown.get("language", d["language"]), me))


@app.delete("/documents/{document_id}")
def remove_document(me: Me, document_id: str):
    d = my_document(me, document_id)
    health.remove(d)
    return {"ok": True}


# Talking to Pal


def livekit_url(request: Request) -> str:
    return config.LIVEKIT_URL or f"ws://{request.url.hostname}:7880"  # a local server sits next to this API


@app.post("/calls/app")
def start_call(me: Me, request: Request):
    call = db.insert("calls", person_id=me["id"], channel="app", status="live")
    token = (
        lk.AccessToken(config.LIVEKIT_KEY, config.LIVEKIT_SECRET)
        .with_identity(me["id"])
        .with_name(me["name"])
        .with_ttl(timedelta(hours=1))
        .with_grants(lk.VideoGrants(room_join=True, room=f"pal-{call['id']}"))
        .with_room_config(
            lk.RoomConfiguration(
                empty_timeout=30,
                departure_timeout=10,
                agents=[lk.RoomAgentDispatch(agent_name=config.AGENT_NAME, metadata=json.dumps({"call_id": call["id"]}))],
            )
        )
        .to_jwt()
    )
    return {"call_id": call["id"], "url": livekit_url(request), "token": token}


@app.get("/calls/{call_id}")
def get_call(me: Me, call_id: str):
    c = db.row("SELECT * FROM calls WHERE id=? AND person_id=?", call_id, me["id"])
    if not c:
        raise HTTPException(404, "That call isn't yours.")
    return {"id": c["id"], "status": c["status"], "summary": c["summary"], "needed": json.loads(c["needed"])}


@app.post("/calls/{call_id}/end")
def hang_up(me: Me, call_id: str):
    """The app hung up. The agent normally ends the call itself; if it never joined, the call is closed a few seconds from now."""
    soon = (db.now() - QUIET + timedelta(seconds=8)).isoformat(timespec="seconds")
    db.run("UPDATE calls SET touched_at=MIN(touched_at, ?) WHERE id=? AND person_id=? AND channel='app' AND status='live'", soon, call_id, me["id"])
    return {"ok": True}


class Ring(BaseModel):
    person_id: str
    reason: Maybe = ""


@app.post("/calls/phone")
async def ring_phone(me: Me, body: Ring):
    p = relative(me, body.person_id)
    recent = db.row(
        "SELECT 1 FROM calls WHERE person_id=? AND channel='phone' AND started_at>?", p["id"], (db.now() - timedelta(minutes=2)).isoformat(timespec="seconds")
    )
    if recent:
        raise HTTPException(409, f"Pal rang {p['name']} a moment ago. Wait two minutes before ringing again.")
    try:
        call = await brain.ring(p, body.reason, asked_by=me)
    except tools.ToolError as e:
        raise HTTPException(409, str(e)) from e
    if call["status"] == "failed":
        raise HTTPException(502, "The call didn't go through. Check the number and the phone settings, then try again.")
    return {"status": call["status"]}


@app.post("/webhooks/samvaad/{call_id}")
async def phone_call_ended(call_id: str, request: Request):
    body = await request.json()
    c = db.row("SELECT * FROM calls WHERE id=? AND channel='phone'", call_id)
    given = ((body.get("webhook_config") or {}).get("metadata") or {}).get("secret") or ""
    if not c or not hmac.compare_digest(str(given), c["secret"]):
        raise HTTPException(404)
    if c["status"] != "ringing":  # the same result can arrive twice
        return {"ok": True}
    if body.get("status") != "connected":
        db.run("UPDATE calls SET status=?, error=? WHERE id=?", body.get("status", "failed"), str(body.get("failure_reason") or "")[:300], call_id)
        if body.get("status") in ("no_answer", "busy"):
            later(brain.try_other_number(c))
        return {"ok": True}
    turns = [{"who": "them" if t.get("role") == "user" else "pal", "text": t.get("en_text", "")} for t in body.get("interaction_transcript") or []]
    db.run("UPDATE calls SET status='ended', transcript=?, touched_at=? WHERE id=?", json.dumps(turns, ensure_ascii=False), db.now_iso(), call_id)
    return {"ok": True}


# Background: finish conversations, and ring people at their time


QUIET = timedelta(minutes=15)


async def finish_calls() -> None:
    quiet = (db.now() - QUIET).isoformat(timespec="seconds")
    db.run("UPDATE calls SET status='ended' WHERE status='live' AND touched_at<?", quiet)  # the agent went away without saying so
    for c in db.rows("SELECT * FROM calls WHERE status='ended'"):
        db.run("UPDATE calls SET status='finishing' WHERE id=?", c["id"])
        try:
            await brain.finish(c)
        except Exception:
            log.exception("could not finish call %s", c["id"])
            db.run("UPDATE calls SET status='unfinished' WHERE id=?", c["id"])


async def scheduled_calls() -> None:
    now = db.now()
    for p in db.rows("SELECT * FROM people WHERE phone!='' AND leaving='' AND call_time=?", now.strftime("%H:%M")):
        if not family_routes.is_call_day(p, now) or brain.is_quiet(p) or brain.needs_consent(p) or brain.why_not_ring(p):
            continue
        # Someone in the family makes the first call. Pal never starts ringing a new number by itself.
        last = db.row("SELECT MAX(started_at) at FROM calls WHERE person_id=? AND channel='phone'", p["id"])["at"]
        if last and last < db.today():
            await brain.ring(p, "The regular check-in")


async def rounds() -> None:
    while True:
        try:
            await finish_calls()
            await family_routes.ring_planned()  # a person asked for each of these
            db.forget_old_words()
            await brain.ring_trusted()  # only where the family turned it on
            money.ask_repeats()
            people.people_rounds()
            if config.AUTO_CALLS:
                await scheduled_calls()
                await brain.medicine_calls()
        except Exception:
            log.exception("background round failed")
        await asyncio.sleep(2)
