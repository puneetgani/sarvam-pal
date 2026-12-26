"""One event: who is going, the ride, what to take, and what to ask."""

import json
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from pal import config, db
from pal.web import Maybe, Me, Short, ours, relative

router = APIRouter()
Lines = Annotated[list[Short], Field(max_length=20)]


def in_india(at: datetime) -> str:
    return (at if at.tzinfo else at.replace(tzinfo=config.IST)).astimezone(config.IST).isoformat(timespec="minutes")


def about_health(me: dict, e: dict) -> bool:
    """Questions for a doctor say a lot about someone, so they follow their health sharing."""
    return not e["person_id"] or db.can_see(me["id"], e["person_id"], "health")


def event_view(me: dict, e: dict) -> dict:
    sees = about_health(me, e)
    return (
        e
        | {"take": json.loads(e["take"]) if sees else [], "questions": json.loads(e["questions"]) if sees else [], "health_shared": sees}
        | {"outcome": json.loads(e["outcome"] or "null") if sees else None}
    )


@router.get("/events/{event_id}")
def one_event(me: Me, event_id: str):
    return event_view(me, ours(me, "events", event_id, "family"))


class Change(BaseModel):
    title: Short | None = None
    starts_at: datetime | None = None
    place: Maybe | None = None
    note: Maybe | None = None
    kind: Literal["event", "visit"] | None = None
    remind: Literal["", "day", "morning", "both"] | None = None
    # An empty text takes the person off again.
    person_id: str | None = None
    ride_by: str | None = None
    with_id: str | None = None
    take: Lines | None = None
    questions: Lines | None = None


@router.patch("/events/{event_id}")
def change_event(me: Me, event_id: str, body: Change):
    e = ours(me, "events", event_id, "family")
    change = body.model_dump(exclude_none=True)
    if {"take", "questions"} & change.keys() and not about_health(me, e):
        raise HTTPException(403, "They haven't shared health with you.")
    for k, v in change.items():  # keys come from Change, not the request
        if k in ("person_id", "ride_by", "with_id"):
            v = relative(me, v)["id"] if v else None
        elif k == "starts_at":
            v = in_india(v)
        elif k in ("take", "questions"):
            v = json.dumps(v, ensure_ascii=False)
        db.run(f"UPDATE events SET {k}=? WHERE id=?", v, event_id)
    if "starts_at" in change:
        db.run("DELETE FROM clash_ok WHERE a=?1 OR b=?1", event_id)
    return one_event(me, event_id)


class Clash(BaseModel):
    a: str
    b: str


@router.post("/clashes/ok")
def leave_clash(me: Me, body: Clash):
    for i in (body.a, body.b):
        ours(me, "events", i, "family")
    db.run("INSERT OR IGNORE INTO clash_ok VALUES(?,?)", body.a, body.b)
    return {"ok": True}
