"""My settings, the family's settings, and everything Pal holds about me."""

import json
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, StringConstraints

from pal import config, db, health
from pal.web import Me
from routes import money, people

router = APIRouter()


@router.get("/settings")
def get_settings(me: Me):
    f = db.family_row(me["family_id"])
    used = db.row(
        "SELECT COUNT(*) n FROM calls c JOIN people p ON p.id=c.person_id WHERE p.family_id=? AND c.channel='phone' AND c.status!='failed' AND c.started_at>=?",
        f["id"],
        db.today()[:7],
    )["n"]
    return {
        "keep_days": me["keep_days"],
        "news": me["news"],
        "family": f["name"],
        "quiet_nights": bool(f["quiet_nights"]),
        "pal_helps": bool(f["pal_helps"]),
        "call_limit": f["call_limit"],
        "calls_this_month": used,
        "auto_calls": config.AUTO_CALLS,
        "spend_limit": f["spend_limit"],
        "spent_this_month": money.spent(f["id"], db.today()[:7]),
        "tell": people.told_about(me),
        "rings_if_hurt": db.row(
            "SELECT 1 FROM trust t JOIN people p ON p.id=t.person_id WHERE t.ring=1 AND p.family_id=? AND instr(t.people, ?)>0", f["id"], me["id"]
        )
        is not None,
        "captions": bool(me["captions"]),
        **{k: me[k] for k in ("quiet", "at_work", "voice", "pace", "break_until")},
    }


class Tell(BaseModel):
    yes: bool = True
    calls: bool = True
    medicine: bool = True
    chat: bool = False


Span = Annotated[str, StringConstraints(pattern=r"^(([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d)?$")]


class Change(BaseModel):
    keep_days: Literal[-1, 0, 7, 30] | None = None
    news: Literal["all", "needs"] | None = None
    quiet_nights: bool | None = None
    pal_helps: bool | None = None
    call_limit: Annotated[int, Field(ge=0, le=1000)] | None = None
    spend_limit: Annotated[int, Field(ge=0, le=10_000_000)] | None = None
    tell: Tell | None = None
    quiet: Span | None = None
    at_work: Span | None = None
    voice: Literal["", "woman", "man"] | None = None
    pace: Literal["", "slow", "normal", "fast"] | None = None
    captions: bool | None = None


FAMILY = ("quiet_nights", "pal_helps", "call_limit", "spend_limit")


@router.patch("/settings")
def change_settings(me: Me, body: Change):
    for k, v in body.model_dump(exclude_none=True).items():  # keys come from Change, not the request
        table, row_id = ("people", me["id"]) if k not in FAMILY else ("families", me["family_id"])
        v = json.dumps(v) if k == "tell" else v
        db.run(f"UPDATE {table} SET {k}=? WHERE id=?", int(v) if isinstance(v, bool) else v, row_id)
    if body.keep_days is not None:
        db.forget_old_words()
    return get_settings(db.person(me["id"]))


@router.get("/me/export")
def my_data(me: Me):
    """Everything Pal holds about me, to keep a copy. No codes or sign-in details."""
    mine = me["id"]
    return {
        "me": {k: me[k] for k in ("name", "place", "language", "phone", "role", "call_time", "call_days", "joined_at")},
        "shared_with": db.rows("SELECT s.topic, p.name FROM shares s JOIN people p ON p.id=s.viewer_id WHERE s.owner_id=?", mine),
        "memories": db.rows("SELECT text, source, category, private, created_at FROM memories WHERE owner_id=? ORDER BY created_at", mine),
        "calls": [
            c | {"needed": json.loads(c["needed"]), "transcript": json.loads(c["transcript"])}
            for c in db.rows("SELECT channel, status, summary, needed, transcript, started_at FROM calls WHERE person_id=? ORDER BY started_at", mine)
        ],
        "goals": [
            {k: g[k] for k in ("title", "often", "note", "status", "created_at")}
            | {"days": [c["day"] for c in db.rows("SELECT day FROM checkins WHERE goal_id=? AND done=1 ORDER BY day", g["id"])]}
            for g in db.rows("SELECT * FROM goals WHERE person_id=?", mine)
        ],
        "medicines": [
            {k: m[k] for k in ("name", "dose", "food", "until", "starts", "ends", "note")} | {"slots": json.loads(m["slots"])}
            for m in db.rows("SELECT * FROM medicines WHERE person_id=?", mine)
        ],
        "health_papers": [
            {"kind": d["kind"], "title": d["title"], "created_at": d["created_at"], "result": json.loads(d["result"]) if d["result"] else None}
            for d in db.rows("SELECT * FROM documents WHERE person_id=?", mine)
        ],
        "care_at_home": db.rows("SELECT text, ends, created_at FROM care WHERE person_id=?", mine),
        "questions_about_papers": db.rows("SELECT question, answer, created_at FROM paper_chat WHERE person_id=? ORDER BY created_at", mine),
        "blood_pressure": db.rows("SELECT upper, lower, at FROM readings WHERE person_id=? ORDER BY at", mine),
        "emergency_card": db.row("SELECT blood, born, allergies, conditions, doctor, doctor_phone FROM health_cards WHERE person_id=?", mine),
        "stories_and_voice": db.rows("SELECT kind, title, text, english, created_at FROM clips WHERE person_id=? ORDER BY created_at", mine),
        "trips": db.rows("SELECT place, goes, comes, take FROM trips WHERE person_id=?", mine),
        "paid": db.rows("SELECT title, amount, day FROM bills WHERE paid_by=? ORDER BY day", mine),
        "events": db.rows("SELECT title, starts_at, place, note, kind FROM events WHERE person_id=? ORDER BY starts_at", mine),
        "chat": db.rows("SELECT text, language, created_at FROM messages WHERE sender_id=? ORDER BY created_at", mine),
        "messages_sent": db.rows("SELECT p.name AS sent_to, r.text, r.created_at FROM relays r JOIN people p ON p.id=r.to_id WHERE r.from_id=?", mine),
        "messages_received": db.rows("SELECT p.name AS sent_by, r.text, r.created_at FROM relays r JOIN people p ON p.id=r.from_id WHERE r.to_id=?", mine),
    }


@router.delete("/me")
def delete_me(me: Me):
    """Pal forgets me. The family and its shared lists stay, unless nobody is left to open them."""
    remove_everything(me["id"])
    left = db.rows("SELECT * FROM people WHERE family_id=?", me["family_id"])  # someone who left can still come back for a month
    if not any(p["joined_at"] for p in left):
        for p in left:
            remove_everything(p["id"])
        db.run("DELETE FROM problems WHERE order_id IN (SELECT id FROM orders WHERE family_id=?)", me["family_id"])
        for t in ("needs", "events", "messages", "orders", "bills", "splits", "repeats", "addresses", "big_days", "family_calls"):
            db.run(f"DELETE FROM {t} WHERE family_id=?", me["family_id"])
        db.run("DELETE FROM families WHERE id=?", me["family_id"])
    return {"ok": True}


def remove_everything(person_id: str) -> None:
    for d in db.rows("SELECT * FROM documents WHERE person_id=?", person_id):
        health.remove(d)
    for m in db.rows("SELECT photo FROM messages WHERE sender_id=? AND photo!=''", person_id):
        Path(m["photo"]).unlink(missing_ok=True)
    for c in db.rows("SELECT file FROM clips WHERE person_id=? AND file!=''", person_id):
        Path(c["file"]).unlink(missing_ok=True)
    db.remove_person(person_id)
