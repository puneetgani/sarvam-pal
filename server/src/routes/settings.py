"""My settings, the family's settings, and everything Pal holds about me."""

import json
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from pal import config, db, health
from pal.web import Me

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
    }


class Change(BaseModel):
    keep_days: Literal[-1, 0, 7, 30] | None = None
    news: Literal["all", "needs"] | None = None
    quiet_nights: bool | None = None
    pal_helps: bool | None = None
    call_limit: Annotated[int, Field(ge=0, le=1000)] | None = None


@router.patch("/settings")
def change_settings(me: Me, body: Change):
    for k, v in body.model_dump(exclude_none=True).items():  # keys come from Change, not the request
        table, row_id = ("people", me["id"]) if k in ("keep_days", "news") else ("families", me["family_id"])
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
        "events": db.rows("SELECT title, starts_at, place, note, kind FROM events WHERE person_id=? ORDER BY starts_at", mine),
        "chat": db.rows("SELECT text, language, created_at FROM messages WHERE sender_id=? ORDER BY created_at", mine),
        "messages_sent": db.rows("SELECT p.name AS sent_to, r.text, r.created_at FROM relays r JOIN people p ON p.id=r.to_id WHERE r.from_id=?", mine),
        "messages_received": db.rows("SELECT p.name AS sent_by, r.text, r.created_at FROM relays r JOIN people p ON p.id=r.from_id WHERE r.to_id=?", mine),
    }


@router.delete("/me")
def delete_me(me: Me):
    """Pal forgets me. The family and its shared lists stay, unless nobody is left to open them."""
    remove_everything(me["id"])
    left = db.family(me["family_id"])
    if not any(p["joined_at"] for p in left):
        for p in left:
            remove_everything(p["id"])
        for t in ("needs", "events", "messages", "orders"):
            db.run(f"DELETE FROM {t} WHERE family_id=?", me["family_id"])
        db.run("DELETE FROM families WHERE id=?", me["family_id"])
    return {"ok": True}


def remove_everything(person_id: str) -> None:
    for d in db.rows("SELECT * FROM documents WHERE person_id=?", person_id):
        health.remove(d)
    for m in db.rows("SELECT photo FROM messages WHERE sender_id=? AND photo!=''", person_id):
        Path(m["photo"]).unlink(missing_ok=True)
    db.remove_person(person_id)
