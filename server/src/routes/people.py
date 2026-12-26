"""Who is who, who helps in an emergency, leaving, and the days and trips the family shares."""

import json
from datetime import date, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, StringConstraints

from pal import brain, config, db
from pal.web import Me, Short, may_manage, ours, relative
from routes import home

router = APIRouter()
Day = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}-\d{2}$")]


# Who is who, from where I stand


@router.get("/who")
def who_is_who(me: Me):
    mine = {r["person_id"]: r for r in db.rows("SELECT * FROM relations WHERE viewer_id=?", me["id"])}
    return [
        {"person_id": p["id"], "relation": mine.get(p["id"], {}).get("relation", ""), "nickname": mine.get(p["id"], {}).get("nickname", "")}
        for p in db.family(me["family_id"])
        if p["id"] != me["id"]
    ]


class Who(BaseModel):
    relation: Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)] | None = None
    nickname: Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)] | None = None


@router.put("/who/{person_id}")
def say_who(me: Me, person_id: str, body: Who):
    p = relative(me, person_id)
    if p["id"] == me["id"]:
        raise HTTPException(422, "Pick someone other than yourself.")
    db.run("INSERT OR IGNORE INTO relations(viewer_id, person_id) VALUES(?,?)", me["id"], p["id"])
    for k, v in body.model_dump(exclude_none=True).items():  # keys come from Who, not the request
        db.run(f"UPDATE relations SET {k}=? WHERE viewer_id=? AND person_id=?", v, me["id"], p["id"])
    return who_is_who(me)


# If someone needs help


def trust_view(me: dict, p: dict) -> dict:
    t = db.row("SELECT * FROM trust WHERE person_id=?", p["id"]) or {"people": "[]", "wait": 60, "ring": 0}
    told = [x["id"] for x in db.family(p["family_id"]) if x["id"] != p["id"] and db.can_see(x["id"], p["id"], "urgent")]
    order = [i for i in json.loads(t["people"]) if i in told]
    return {
        "people": order + [i for i in told if i not in order],
        "wait": t["wait"],
        "ring": bool(t["ring"]),
        "can_change": may_manage(me, p),
        "can_ring": all(v for v in config.SAMVAAD.values()),
    }


@router.get("/family/{person_id}/trust")
def get_trust(me: Me, person_id: str):
    p = relative(me, person_id)
    if not may_manage(me, p) and not db.can_see(me["id"], p["id"], "urgent"):
        raise HTTPException(403, f"{p['name']} hasn't shared this with you.")
    return trust_view(me, p)


class Trust(BaseModel):
    people: Annotated[list[str], Field(max_length=20)]
    wait: Literal[30, 60, 120] = 60
    ring: bool = False


@router.put("/family/{person_id}/trust")
def set_trust(me: Me, person_id: str, body: Trust):
    """The first person is rung first. Turning `ring` on is the yes for those calls, so it is only ever set here."""
    p = relative(me, person_id)
    if not may_manage(me, p):
        raise HTTPException(403, f"Only {p['name']} can change this.")
    people = [relative(me, i)["id"] for i in dict.fromkeys(body.people) if i != p["id"]]
    for x in db.family(p["family_id"]):
        if x["id"] != p["id"]:
            db.set_share(p["id"], "urgent", x["id"], x["id"] in people)
    db.run("INSERT OR REPLACE INTO trust VALUES(?,?,?,?)", p["id"], json.dumps(people), body.wait, int(body.ring))
    return trust_view(me, p)


# After someone says "I'm handling it"


class Coming(BaseModel):
    minutes: Annotated[int, Field(ge=0, le=600)]


@router.post("/alarms/{alarm_id}/coming")
def on_my_way(me: Me, alarm_id: str, body: Coming):
    a = home.alarm_for(me, alarm_id)
    coming = json.loads(a["coming"]) | {me["id"]: (db.now() + timedelta(minutes=body.minutes)).isoformat(timespec="seconds")}
    db.run("UPDATE alarms SET coming=? WHERE id=?", json.dumps(coming), alarm_id)
    return home.get_alarm(me, alarm_id)


@router.post("/alarms/{alarm_id}/ok")
def all_right_now(me: Me, alarm_id: str):
    home.alarm_for(me, alarm_id)
    db.run(
        "UPDATE alarms SET ok_at=COALESCE(ok_at, ?), handled_by=COALESCE(handled_by, ?), handled_at=COALESCE(handled_at, ?) WHERE id=?",
        db.now_iso(),
        me["id"],
        db.now_iso(),
        alarm_id,
    )
    return home.get_alarm(me, alarm_id)


# Leaving, or a week away


@router.post("/me/leave")
def leave(me: Me):
    code_until = db.leave_family(me["id"])
    return {"until": code_until, "code": db.person(me["id"])["code"]}


@router.post("/me/break")
def take_a_break(me: Me):
    db.start_break(me["id"], (db.now() + timedelta(days=7)).date().isoformat())
    return {"until": db.person(me["id"])["break_until"]}


@router.delete("/me/break")
def back_from_break(me: Me):
    db.end_break(me["id"])
    return {"until": ""}


def people_rounds() -> None:
    """Bring people back from a week away, and delete those who left a month ago."""
    from routes import settings

    for p in db.rows("SELECT id FROM people WHERE break_until!='' AND break_until<=?", db.today()):
        db.end_break(p["id"])
    for p in db.rows("SELECT * FROM people WHERE leaving!='' AND leaving<=?", db.today()):
        settings.delete_me(p)


# Pal's own number


@router.get("/pal-number")
def pal_number(me: Me):
    """The people who would want it saved are the ones Pal rings."""
    return {"number": config.SAMVAAD["phone"], "people": [p["id"] for p in db.family(me["family_id"]) if p["phone"] and not p["joined_at"]]}


@router.get("/family/{person_id}/number")
def number_to_text(me: Me, person_id: str):
    p = relative(me, person_id)
    if not may_manage(me, p) and not db.can_see(me["id"], p["id"], "number"):
        raise HTTPException(403, f"{p['name']} hasn't shared their number with you.")
    return {"phone": p["phone"]}


# Days to remember


class BigDay(BaseModel):
    title: Short
    month: Annotated[int, Field(ge=1, le=12)]
    day: Annotated[int, Field(ge=1, le=31)]
    year: Annotated[int, Field(ge=1900, le=2100)] | None = None
    person_id: str | None = None


@router.get("/days")
def get_days(me: Me):
    return brain.big_days(me["family_id"])


@router.post("/days")
def add_day(me: Me, body: BigDay):
    try:
        date(body.year or 2024, body.month, body.day)
    except ValueError:
        raise HTTPException(422, "There is no such day. Check the date.") from None
    who = relative(me, body.person_id)["id"] if body.person_id else None
    db.insert("big_days", family_id=me["family_id"], title=body.title, month=body.month, day=body.day, year=body.year, person_id=who, created_by=me["id"])
    return get_days(me)


@router.delete("/days/{day_id}")
def remove_day(me: Me, day_id: str):
    ours(me, "big_days", day_id, "family")
    db.run("DELETE FROM big_days WHERE id=?", day_id)
    return get_days(me)


# When is everyone free


HOURS = (10, 12, 16, 18, 20)


@router.get("/free")
def when_free(me: Me, day: Day):
    """From the family calendar. Something within two hours of a time makes it busy. No titles: only free or not."""
    try:
        start = datetime.fromisoformat(day).replace(tzinfo=config.IST)
    except ValueError:
        raise HTTPException(422, "There is no such day.") from None
    events = db.events_between(me["family_id"], day, (start + timedelta(days=1)).date().isoformat())
    people = db.family(me["family_id"])
    walks = [g for g in db.visible_goals(me) if g["status"] == "active" and g["ask_time"]]
    names = {p["id"]: p["name"] for p in people}

    def free(person_id: str, hour: int) -> bool:
        at = start.replace(hour=hour)
        return at > db.now() and not any(
            (not e["person_id"] or person_id in (e["person_id"], e["with_id"], e["ride_by"]))
            and abs(datetime.fromisoformat(e["starts_at"]) - at) < timedelta(hours=2)
            for e in events
        )

    rows = [{"person_id": p["id"], "free": [free(p["id"], h) for h in HOURS]} for p in people]
    good = []
    for i, h in enumerate(HOURS):
        if all(r["free"][i] for r in rows):
            near = next((g for g in walks if h - 2 < int(g["ask_time"][:2]) + int(g["ask_time"][3:]) / 60 <= h), None)
            why = (
                ""
                if not near
                else f"Around when you {near['title']}"
                if near["person_id"] == me["id"]
                else f"Around {names[near['person_id']]}'s time to {near['title']}"
            )
            good.append({"hour": h, "why": why})
    return {"hours": HOURS, "people": rows, "good": good}


# A trip home


class Trip(BaseModel):
    place: Short
    goes: Day
    comes: Day


class TripChange(BaseModel):
    place: Short | None = None
    goes: Day | None = None
    comes: Day | None = None
    take: Annotated[list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]], Field(max_length=40)] | None = None


def trip_view(me: dict, t: dict) -> dict:
    after = (date.fromisoformat(t["comes"]) + timedelta(days=1)).isoformat()
    events = [e for e in db.events_between(me["family_id"], t["goes"], after) if e["person_id"] in (None, t["person_id"])]
    keep = ("id", "title", "starts_at", "place", "note", "person_id")
    return t | {"take": json.loads(t["take"]), "told": bool(t["told"]), "events": [{k: e[k] for k in keep} for e in events]}


@router.get("/trips")
def get_trips(me: Me):
    """Mine, and the family's, that aren't over."""
    found = db.rows(
        "SELECT t.* FROM trips t JOIN people p ON p.id=t.person_id WHERE p.family_id=? AND p.leaving='' AND t.comes>=? ORDER BY t.person_id!=?, t.goes",
        me["family_id"],
        db.today(),
        me["id"],
    )
    return [trip_view(me, t) for t in found]


def right_way_round(goes: str, comes: str) -> None:
    try:
        ok = date.fromisoformat(goes) <= date.fromisoformat(comes) <= date.fromisoformat(goes) + timedelta(days=90)
    except ValueError:
        ok = False
    if not ok:
        raise HTTPException(422, "The day back has to be after the day you go.")


@router.post("/trips")
def add_trip(me: Me, body: Trip):
    right_way_round(body.goes, body.comes)
    db.insert("trips", person_id=me["id"], place=body.place, goes=body.goes, comes=body.comes)
    return get_trips(me)


@router.patch("/trips/{trip_id}")
def change_trip(me: Me, trip_id: str, body: TripChange):
    t = ours(me, "trips", trip_id, "person")
    change = body.model_dump(exclude_none=True)
    if t["person_id"] != me["id"] and change.keys() - {"take"}:
        raise HTTPException(403, "Only the person travelling can change the days.")
    right_way_round(change.get("goes", t["goes"]), change.get("comes", t["comes"]))
    for k, v in change.items():  # keys come from TripChange, not the request
        db.run(f"UPDATE trips SET {k}=? WHERE id=?", json.dumps(v, ensure_ascii=False) if k == "take" else v, trip_id)
    if {"goes", "comes"} & change.keys():
        db.run("UPDATE trips SET told=0 WHERE id=?", trip_id)
    return get_trips(me)


@router.post("/trips/{trip_id}/tell")
def tell_about_trip(me: Me, trip_id: str):
    """Pal tells the people there, on their next call."""
    t = ours(me, "trips", trip_id, "person")
    if t["person_id"] != me["id"]:
        raise HTTPException(403, "Only the person travelling can do that.")
    there = [p for p in db.family(me["family_id"]) if p["id"] != me["id"] and p["place"] and p["place"].lower() == t["place"].lower()]
    if not there:
        raise HTTPException(409, f"Nobody in the family lives in {t['place']}.")
    words = [date.fromisoformat(t[k]).strftime("%A %-d %B") for k in ("goes", "comes")]
    for p in there:
        db.insert("relays", from_id=me["id"], to_id=p["id"], text=f"I'm coming to {t['place']} on {words[0]}, and going back on {words[1]}.")
    db.run("UPDATE trips SET told=1 WHERE id=?", trip_id)
    return get_trips(me)


@router.delete("/trips/{trip_id}")
def remove_trip(me: Me, trip_id: str):
    t = ours(me, "trips", trip_id, "person")
    if t["person_id"] != me["id"]:
        raise HTTPException(403, "Only the person travelling can remove it.")
    db.run("DELETE FROM trips WHERE id=?", trip_id)
    return get_trips(me)


# What Pal tells me about, and when it stays quiet


TELL = {"yes": True, "calls": True, "medicine": True, "chat": False}


def told_about(me: dict) -> dict:
    if me["tell"]:
        return TELL | json.loads(me["tell"])
    return TELL if me["news"] == "all" else {**TELL, "calls": False, "medicine": False}


def is_quiet_now(me: dict) -> bool:
    """Their own quiet hours, or while they are at work on a weekday."""
    now = db.now().strftime("%H:%M")

    def inside(span: str) -> bool:
        a, _, b = span.partition("-")
        return bool(b) and (a <= now < b if a <= b else now >= a or now < b)

    return me["break_until"] > db.today() or inside(me["quiet"]) or (db.now().weekday() < 5 and inside(me["at_work"]))
