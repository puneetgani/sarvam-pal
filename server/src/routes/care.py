"""Health, beyond medicines and papers: blood pressure, the emergency card, what the doctor said, and running low."""

import json
import math
from datetime import date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, StringConstraints

from pal import db, sarvam
from pal.web import Maybe, Me, Phone, health_of, ours, relative
from routes.calendar import about_health, event_view, in_india

router = APIRouter()


# Blood pressure


def bp_note(readings: list[dict]) -> str:
    """Only which way the upper number has gone. Never whether it is good."""
    last = readings[0] if readings else None
    if last and (last["upper"] >= 180 or last["lower"] >= 120):
        return (
            "The last one is very high. Rest five minutes and measure again. If it is still this high, or there is chest pain, trouble breathing, "
            "weakness or trouble speaking, call 112 now."
        )
    if len(readings) < 4:
        return "A few more readings, and Pal can say which way it is going."
    half = len(readings) // 2
    new, old = (sum(r["upper"] for r in part) / len(part) for part in (readings[:half], readings[half:]))
    way = "has come down" if old - new >= 4 else "has gone up" if new - old >= 4 else "has stayed about the same"
    return f"The upper number {way} since {datetime.fromisoformat(readings[-1]['at']).strftime('%A')}. Show this to the doctor."


@router.get("/health/{person_id}/bp")
def get_bp(me: Me, person_id: str):
    p = health_of(me, person_id)
    readings = db.rows("SELECT * FROM readings WHERE person_id=? ORDER BY at DESC, rowid DESC LIMIT 60", p["id"])
    since = (db.now() - timedelta(days=7)).isoformat(timespec="seconds")
    return {"readings": readings, "note": bp_note([r for r in readings if r["at"] > since])}


class Bp(BaseModel):
    upper: Annotated[int, Field(ge=60, le=260)]
    lower: Annotated[int, Field(ge=30, le=160)]
    at: datetime | None = None


@router.post("/health/{person_id}/bp")
def add_bp(me: Me, person_id: str, body: Bp):
    p = health_of(me, person_id)
    if body.lower >= body.upper:
        raise HTTPException(422, "The upper number has to be the bigger one.")
    at = in_india(body.at) if body.at else db.now_iso()
    if at > (db.now() + timedelta(minutes=5)).isoformat():
        raise HTTPException(422, "That time hasn't come yet.")
    db.insert("readings", person_id=p["id"], upper=body.upper, lower=body.lower, at=at, by_id=me["id"])
    return get_bp(me, person_id)


@router.delete("/bp/{reading_id}")
def remove_bp(me: Me, reading_id: str):
    r = ours(me, "readings", reading_id, "person")
    health_of(me, r["person_id"])
    db.run("DELETE FROM readings WHERE id=?", reading_id)
    return get_bp(me, r["person_id"])


# The emergency card


Line = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]


class Card(BaseModel):
    blood: Annotated[str, StringConstraints(pattern=r"^((A|B|AB|O)[+-])?$")] = ""
    born: Annotated[str, StringConstraints(pattern=r"^(\d{4}-\d{2}-\d{2})?$")] = ""
    allergies: Line = ""
    conditions: Line = ""
    doctor: Maybe = ""
    doctor_phone: Phone = ""
    first: Annotated[list[str], Field(max_length=5)] = []


@router.get("/health/{person_id}/card")
def get_card(me: Me, person_id: str):
    p = health_of(me, person_id)
    c = db.row("SELECT * FROM health_cards WHERE person_id=?", p["id"])
    first = [db.person(i) for i in json.loads(c["first"])] if c else []
    blank = {"person_id": p["id"], "blood": "", "born": "", "allergies": "", "conditions": "", "doctor": "", "doctor_phone": "", "updated_at": ""}
    call = [
        {"id": x["id"], "name": x["name"], "phone": x["phone"] if x["id"] == me["id"] or db.can_see(me["id"], x["id"], "number") or not x["joined_at"] else ""}
        for x in first
        if x and not x["leaving"]
    ]
    return (c or blank) | {"first": call, "name": p["name"]}


@router.put("/health/{person_id}/card")
def set_card(me: Me, person_id: str, body: Card):
    p = health_of(me, person_id)
    if body.born:
        try:
            ok = date(1900, 1, 1) <= date.fromisoformat(body.born) <= db.now().date()
        except ValueError:
            ok = False
        if not ok:
            raise HTTPException(422, "Check the date of birth.")
    first = [relative(me, i)["id"] for i in dict.fromkeys(body.first)]
    db.run(
        "INSERT OR REPLACE INTO health_cards VALUES(?,?,?,?,?,?,?,?,?)",
        p["id"], body.blood, body.born, body.allergies, body.conditions, body.doctor, body.doctor_phone, json.dumps(first), db.now_iso(),
    )  # fmt: skip
    return get_card(me, person_id)


# Tablets running out


@router.get("/health/{person_id}/refill")
def refill(me: Me, person_id: str, days: Annotated[int, Field(ge=1, le=180)] = 30):
    """What to buy for that many days. Counts one tablet for each time of day, which the paper may say differently."""
    p = health_of(me, person_id)
    today = date.fromisoformat(db.today())
    bought = {n["item"].lower(): n["price"] for n in db.rows("SELECT item, price FROM needs WHERE family_id=? AND price>0 ORDER BY done_at", p["family_id"])}
    out = []
    for m in db.medicines_today(p["id"]):
        left = (date.fromisoformat(m["until"]) - today).days if m["until"] else None
        until_end = (date.fromisoformat(m["ends"]) - today).days + 1 if m["ends"] else days
        name = " ".join(filter(None, (m["name"], m["dose"])))
        out.append(
            {
                "id": m["id"],
                "name": name,
                "left": max(left, 0) if left is not None else None,
                "tablets": math.ceil(len(m["slots"]) * min(days, max(until_end, 0))),
                "price": bought.get(name.lower()),
            }
        )
    return sorted(out, key=lambda m: (m["left"] is None, m["left"] or 0))


class Bought(BaseModel):
    until: Annotated[str, StringConstraints(pattern=r"^(\d{4}-\d{2}-\d{2})?$")]


@router.patch("/medicines/{medicine_id}")
def lasts_until(me: Me, medicine_id: str, body: Bought):
    m = ours(me, "medicines", medicine_id, "person")
    health_of(me, m["person_id"])
    db.run("UPDATE medicines SET until=? WHERE id=?", body.until, medicine_id)
    return refill(me, m["person_id"])


# What the doctor said


SAID = {
    "type": "object",
    "additionalProperties": False,
    "required": ["notes", "next_title", "next_date", "buy"],
    "properties": {
        "notes": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["title", "detail"],
                "properties": {
                    "title": {"type": "string", "description": "Under 8 words"},
                    "detail": {"type": "string", "description": "Under 10 words. Empty if nothing more was said."},
                },
            },
            "description": "Each thing the doctor said or asked for. At most 6.",
        },
        "next_title": {"type": "string", "description": "What to go back for. Empty if no return visit was mentioned."},
        "next_date": {"type": "string", "description": "YYYY-MM-DD of the return visit, worked out from the visit's date. Empty if not said."},
        "buy": {
            "type": "array",
            "items": {"type": "string"},
            "description": "Things to buy, a few words each. Never medicines the doctor did not name. Empty if none.",
        },
    },
}


class Told(BaseModel):
    said: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


def visit_of(me: dict, event_id: str) -> dict:
    e = ours(me, "events", event_id, "family")
    if e["kind"] != "visit" or not about_health(me, e):
        raise HTTPException(403, "They haven't shared health with you.")
    return e


@router.post("/events/{event_id}/notes")
async def what_doctor_said(me: Me, event_id: str, body: Told):
    """Their words, and a short list made from them. Nothing goes on the calendar or in Shop from here."""
    e = visit_of(me, event_id)
    found = await sarvam.chat_json(
        "Someone tells you what a doctor said at a visit. Write it down in simple English, using only what they said. "
        "Do not explain, add advice or guess. Do not guess anyone's gender.",
        f"Visit: {e['title']}, on {e['starts_at'][:10]}\nThey said: {body.said}",
        SAID,
    )
    nxt = None
    if found["next_title"].strip():
        try:
            day = date.fromisoformat(found["next_date"])
            nxt = {"title": found["next_title"].strip()[:120], "date": day.isoformat() if day > db.now().date() else "", "added": False}
        except ValueError:
            nxt = {"title": found["next_title"].strip()[:120], "date": "", "added": False}
    notes = [{"title": n["title"].strip()[:120], "detail": n["detail"].strip()[:160]} for n in found["notes"][:6] if n["title"].strip()]
    outcome = {
        "said": body.said,
        "by": me["id"],
        "notes": notes,
        "next": nxt,
        "buy": [{"item": b.strip()[:120], "added": False} for b in found["buy"][:4] if b.strip()],
    }
    db.run("UPDATE events SET outcome=? WHERE id=?", json.dumps(outcome, ensure_ascii=False), event_id)
    return event_view(me, db.row("SELECT * FROM events WHERE id=?", event_id))


class Agreed(BaseModel):
    next_date: datetime | None = None
    buy: Maybe = ""


@router.post("/events/{event_id}/notes/yes")
def yes_to_note(me: Me, event_id: str, body: Agreed):
    """One thing from the list, after a tap: the return visit, or something to buy."""
    e = visit_of(me, event_id)
    out = json.loads(e["outcome"] or "null")
    if not out:
        raise HTTPException(409, "Nothing is written down for this visit yet.")
    if body.next_date and out["next"] and not out["next"]["added"]:
        db.insert(
            "events", family_id=e["family_id"], person_id=e["person_id"], title=out["next"]["title"], starts_at=in_india(body.next_date), kind="visit",
            place=e["place"], remind="both", created_by=me["id"],
        )  # fmt: skip
        out["next"] |= {"added": True, "date": body.next_date.date().isoformat()}
    for b in out["buy"]:
        if b["item"] == body.buy and not b["added"]:
            db.insert("needs", family_id=e["family_id"], item=b["item"], for_id=e["person_id"], added_by=me["id"])
            b["added"] = True
    db.run("UPDATE events SET outcome=? WHERE id=?", json.dumps(out, ensure_ascii=False), event_id)
    return event_view(me, db.row("SELECT * FROM events WHERE id=?", event_id))
