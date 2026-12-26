"""Medicines over a week, a missed dose, and putting a scan right."""

import json
from datetime import date, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field, StringConstraints

from pal import db, health, paper, plan, sarvam
from pal.web import Maybe, Me, Short, health_of, may_open, my_document, ours, wav
from routes.calendar import in_india

router = APIRouter()


@router.get("/health/{person_id}/week")
def medicine_week(me: Me, person_id: str):
    return db.medicine_week(health_of(me, person_id)["id"])


@router.get("/health/{person_id}/rings")
def rings_today(me: Me, person_id: str):
    """Today's phone calls, to see whether Pal has reached them about a medicine."""
    p = health_of(me, person_id)
    return db.rows(
        "SELECT status, started_at FROM calls WHERE person_id=? AND channel='phone' AND started_at>=? AND status!='failed' ORDER BY started_at",
        p["id"],
        db.today(),
    )


class Result(BaseModel):
    name: Short
    value: Annotated[str, StringConstraints(pattern=r"^\d{1,6}(\.\d{1,3})?$")]


class FixedMedicine(BaseModel):
    name: Short
    dose: Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)] = ""
    printed: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""


class FixedVisit(BaseModel):
    title: Short
    date: date
    about: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""


class Fix(BaseModel):
    title: Short | None = None
    dated: Annotated[str, StringConstraints(max_length=40)] | None = Field(None, alias="date")
    readings: Annotated[list[Result], Field(max_length=60)] = []
    medicines: Annotated[list[FixedMedicine], Field(max_length=40)] | None = None  # the whole list as it should be
    visits: Annotated[list[FixedVisit], Field(max_length=20)] | None = None
    checked: bool | None = None
    only_for: Annotated[list[str], Field(max_length=20)] | None = None  # empty means everyone who sees their health


@router.patch("/documents/{document_id}")
async def put_right(me: Me, document_id: str, body: Fix):
    d = ours(me, "documents", document_id, "person")
    health_of(me, d["person_id"])
    if not may_open(me, d):
        raise HTTPException(404, "That's no longer there.")
    if body.only_for is not None:
        if me["id"] not in (d["person_id"], d["uploaded_by"]):
            raise HTTPException(403, "Only the person it is about, or who scanned it, can change who sees it.")
        family = {p["id"] for p in db.family(me["family_id"])}
        if not set(body.only_for) <= family:
            raise HTTPException(404, "That person isn't in your family.")
        only = list(dict.fromkeys([*body.only_for, me["id"]])) if body.only_for else []
        db.run("UPDATE documents SET only_for=? WHERE id=?", json.dumps(only), document_id)
    if (body.title or body.dated is not None or body.readings or body.medicines is not None or body.visits is not None) and d["result"]:
        result = json.loads(d["result"])
        result["title"] = body.title or result["title"]
        result["date"] = body.dated if body.dated is not None else result["date"]
        for fix in body.readings:
            for r in result.get("readings", []):
                if r["name"] == fix.name and r["value"] != fix.value:
                    r["value"], r["side"], r["corrected"] = fix.value, health.side_of(fix.value, r["usual"]), True
        if body.medicines is not None:
            before = {(m["name"], m["dose"], m["printed"]): m for m in result.get("medicines", [])}
            after = [
                before.get((m.name, m.dose, m.printed)) or m.model_dump() | {"slots": health.slots_from(m.printed), "corrected": True} for m in body.medicines
            ]
            result["corrected"] = result.get("corrected", False) or after != result.get("medicines", [])
            result["medicines"] = after
        if body.visits is not None:
            visits = sorted((v.model_dump(mode="json") for v in body.visits), key=lambda v: v["date"])
            result["corrected"] = result.get("corrected", False) or visits != result.get("follow_ups", [])
            result["follow_ups"] = visits
        db.run("UPDATE documents SET title=?, result=? WHERE id=?", result["title"], json.dumps(result, ensure_ascii=False), document_id)
    if body.checked is not None:
        db.run("UPDATE documents SET checked=? WHERE id=?", int(body.checked), document_id)
    return await health.view_in(db.row("SELECT * FROM documents WHERE id=?", document_id), me["language"])


def read_one(me: dict, document_id: str) -> dict:
    d = my_document(me, document_id)
    if d["status"] != "ready":
        raise HTTPException(409, "Pal is still reading this.")
    return d


@router.get("/documents/{document_id}/page/{number}")
def page(me: Me, document_id: str, number: int):
    """A page of a scanned PDF, as a picture."""
    d = my_document(me, document_id)
    if not d["file_path"].endswith(".pdf") or not 1 <= number <= d["pages"]:
        raise HTTPException(404, "That page isn't there.")
    try:
        return Response(health.page_picture(d["file_path"], number), media_type="image/jpeg", headers={"Cache-Control": "private, max-age=600"})
    except FileNotFoundError:
        raise HTTPException(404, "The original is no longer there.") from None


# From the paper to a plan


Day = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}-\d{2}$")]


@router.get("/documents/{document_id}/plan")
async def look_at_plan(me: Me, document_id: str, start: date | None = None):
    d = read_one(me, document_id)
    if start and abs((start - db.now().date()).days) > 366:
        raise HTTPException(422, "Pick a day closer to today.")
    return plan.suggest(d, start)


class Course(BaseModel):
    slots: Annotated[list[Literal["morning", "afternoon", "evening", "night"]], Field(max_length=4)]
    starts: Day
    ends: Day | Literal[""] = ""


class PlannedMedicine(BaseModel):
    name: Short
    dose: Maybe = ""
    food: Literal["", "before", "after", "with"] = ""
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=400)] = ""
    if_needed: bool = False
    courses: Annotated[list[Course], Field(min_length=1, max_length=12)]


class PlannedVisit(BaseModel):
    title: Short
    starts_at: datetime


class PlannedCare(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]
    ends: Day | Literal[""] = ""


class Agreed(BaseModel):
    """Only what the person ticked."""

    medicines: Annotated[list[PlannedMedicine], Field(max_length=30)] = []
    visits: Annotated[list[PlannedVisit], Field(max_length=12)] = []
    care: Annotated[list[PlannedCare], Field(max_length=20)] = []


@router.post("/documents/{document_id}/plan")
def put_in_place(me: Me, document_id: str, body: Agreed):
    d = read_one(me, document_id)
    if any(not c.slots and not m.if_needed for m in body.medicines for c in m.courses):
        raise HTTPException(422, "Choose the times for every medicine first.")
    # Claimed first, so tapping twice can't add everything twice.
    if not db.run("UPDATE documents SET planned=?, checked=1 WHERE id=? AND planned=''", db.today(), document_id):
        raise HTTPException(409, "This plan is already in place.")
    who = d["person_id"]
    for m in body.medicines:
        for c in m.courses:
            db.insert(
                "medicines",
                person_id=who,
                name=m.name,
                dose=m.dose,
                food=m.food,
                note=m.note,
                slots=json.dumps([] if m.if_needed else list(dict.fromkeys(c.slots))),
                starts=c.starts,
                ends=c.ends,
            )
    for v in body.visits:
        # The whole family sees the calendar, so what the visit is for stays on the paper.
        at = in_india(v.starts_at)
        db.insert("events", family_id=me["family_id"], person_id=who, title=v.title, starts_at=at, kind="visit", remind="both", created_by=me["id"])
    for c in body.care:
        db.insert("care", person_id=who, document_id=document_id, text=c.text, ends=c.ends)
    return {"ok": True}


@router.delete("/care/{care_id}")
def care_done(me: Me, care_id: str):
    c = ours(me, "care", care_id, "person")
    health_of(me, c["person_id"])
    db.run("DELETE FROM care WHERE id=?", care_id)
    return {"ok": True}


# Asking about a paper


@router.get("/documents/{document_id}/chat")
def asked(me: Me, document_id: str):
    return paper.history(my_document(me, document_id)["id"], me["id"])


class Question(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


@router.post("/documents/{document_id}/chat")
async def ask(me: Me, document_id: str, body: Question):
    d = read_one(me, document_id)
    if not d["paper"]:
        raise HTTPException(409, "Pal read this before it could answer questions. Scan it again.")
    lately = (db.now() - timedelta(minutes=1)).isoformat(timespec="seconds")
    if db.row("SELECT COUNT(*) n FROM paper_chat WHERE person_id=? AND created_at>?", me["id"], lately)["n"] >= 12:
        raise HTTPException(429, "That's a lot of questions at once. Wait a minute, then ask again.")
    try:
        return await paper.ask(d, me, body.text)
    except sarvam.SarvamError:
        raise HTTPException(502, "Pal couldn't answer just now. Try again.") from None


@router.get("/documents/{document_id}/chat/{answer_id}/speech")
async def hear_answer(me: Me, document_id: str, answer_id: str):
    d = my_document(me, document_id)
    x = db.row("SELECT * FROM paper_chat WHERE id=? AND document_id=? AND person_id=?", answer_id, d["id"], me["id"])
    if not x:
        raise HTTPException(404, "That's no longer there.")
    return wav(await sarvam.speak(x["answer"], x["language"], me))
