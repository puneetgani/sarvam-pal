"""What's new, and what needs someone now."""

import json
from datetime import datetime, timedelta

from fastapi import APIRouter, HTTPException

from pal import brain, db
from pal.web import Me, card

router = APIRouter()


# Someone is hurt


def alarm_for(me: dict, alarm_id: str) -> dict:
    a = db.row("SELECT * FROM alarms WHERE id=?", alarm_id)
    if not a or me["id"] not in json.loads(a["viewers"]) or not db.person(a["person_id"]):
        raise HTTPException(404, "That's no longer there.")
    return a


def alarm_view(a: dict) -> dict:
    p = db.person(a["person_id"])
    near = [x for x in db.family(p["family_id"]) if x["id"] != p["id"] and x["place"] and x["place"].lower() == p["place"].lower()]
    by = db.person(a["handled_by"] or "")
    return {
        "id": a["id"],
        "text": a["text"],
        "created_at": a["created_at"],
        "person": card(p) | {"phone": p["phone"]},  # whoever they trust with this may ring them
        "nearby": [card(x) | {"told": x["id"] in json.loads(a["viewers"])} for x in near],
        "handled_by": by and {"id": by["id"], "name": by["name"]},
        "handled_at": a["handled_at"],
        "ok_at": a["ok_at"],
        "coming": [{"person_id": i, "at": at} for i, at in json.loads(a["coming"]).items() if db.person(i)],
        "rung": [r["person_id"] for r in db.rows("SELECT person_id FROM alarm_rings WHERE alarm_id=? ORDER BY at", a["id"])],
        "ringing": db.row("SELECT 1 FROM trust WHERE person_id=? AND ring=1", p["id"]) is not None,
    }


@router.get("/alarms")
def get_alarms(me: Me):
    recent = db.rows("SELECT * FROM alarms WHERE created_at>? ORDER BY created_at DESC", (db.now() - timedelta(days=1)).isoformat(timespec="seconds"))
    return [alarm_view(a) for a in recent if me["id"] in json.loads(a["viewers"]) and db.person(a["person_id"])]


@router.get("/alarms/{alarm_id}")
def get_alarm(me: Me, alarm_id: str):
    return alarm_view(alarm_for(me, alarm_id))


@router.post("/alarms/{alarm_id}/handled")
def handle_alarm(me: Me, alarm_id: str):
    alarm_for(me, alarm_id)
    db.run("UPDATE alarms SET handled_by=?, handled_at=? WHERE id=? AND handled_by IS NULL", me["id"], db.now_iso(), alarm_id)
    return get_alarm(me, alarm_id)


# What's new


@router.get("/news")
def news(me: Me):
    """Only what I may see. Each item has a kind and a ref, and the app knows which page that opens."""
    from routes import money, together
    from routes import people as people_routes

    now, people = db.now(), {p["id"]: p for p in db.family(me["family_id"])}
    names = {i: "you" if i == me["id"] else p["name"] for i, p in people.items()}
    tell = people_routes.told_about(me)
    asks, know = [], []

    def add(to: list, kind: str, ref: str, title: str, detail: str, person_id: str | None, at: str) -> None:
        to.append({"kind": kind, "ref": ref, "title": title, "detail": detail, "person_id": person_id, "at": at})

    for a in get_alarms(me):
        if not a["handled_by"]:
            add(asks, "alarm", a["id"], f"{a['person']['name']} needs help", a["text"], a["person"]["id"], a["created_at"])
    if me["break_until"] > db.today():
        return {"asks": asks, "know": [], "quiet": True}
    together.call_news(me, lambda *x: add(asks, *x), names)
    for r in db.rows("SELECT * FROM requests WHERE owner_id=? AND status='waiting' ORDER BY created_at DESC", me["id"]):
        add(asks, "request", r["id"], f"May Pal tell {names.get(r['asker_id'], 'them')}?", r["question"], r["asker_id"], r["created_at"])
    for g in db.visible_goals(me):
        if g["person_id"] == me["id"] and g["status"] == "waiting":
            add(asks, "goal", g["id"], f"{names.get(g['from_id'], 'Someone')} set a goal for you", g["title"], g["from_id"], g["created_at"])

    soon = db.events_between(me["family_id"], now.isoformat(), (now + timedelta(days=14)).isoformat())
    for a, b in db.settled_clashes(soon):
        if {a["person_id"], b["person_id"]} & {me["id"]}:
            add(asks, "clash", f"{a['id']},{b['id']}", "Two things at once", f"{a['title']} and {b['title']}", None, a["starts_at"])
    for e in soon:
        if e["kind"] == "visit" and e["person_id"] and not e["ride_by"] and datetime.fromisoformat(e["starts_at"]) < now + timedelta(days=7):
            mine = e["person_id"] == me["id"]
            title = "Do you have a ride?" if mine else f"Does {names[e['person_id']]} have a ride?" if e["person_id"] in names else ""
            if title:
                add(asks, "ride", e["id"], title, e["title"], e["person_id"], e["starts_at"])

    money.money_news(me, lambda *x: add(asks, *x), lambda *x: add(know, *x), names)
    since = (now - timedelta(days=3)).isoformat(timespec="seconds")
    for g in db.visible_goals(me):
        if g["person_id"] == me["id"] and g["nudge"] and g["status"] == "active" and g["paused_until"] <= db.today() and not g["week"][-1]:
            at = now.replace(hour=int(g["nudge"][:2]), minute=int(g["nudge"][3:]), second=0)
            if at <= now <= at + timedelta(hours=2):
                add(
                    know,
                    "nudge",
                    g["id"],
                    g["title"][:1].upper() + g["title"][1:],
                    "You asked Pal to remind you now",
                    g["from_id"],
                    at.isoformat(timespec="seconds"),
                )
    if tell["medicine"]:
        for p in people.values():
            if p["id"] != me["id"] and db.can_see(me["id"], p["id"], "health"):
                late = [
                    f"{m['name']}, {x['slot']}"
                    for m in db.medicines_today(p["id"])
                    for x in m["slots"]
                    if not x["taken"] and now.strftime("%H:%M") > f"{int(db.SLOTS[x['slot']][:2]) + 1:02}{db.SLOTS[x['slot']][2:]}"
                ]
                if late:
                    add(know, "medicine", p["id"], f"{p['name']} hasn't ticked off a medicine", "; ".join(late[:3]), p["id"], db.now_iso())
    for d in brain.big_days(me["family_id"], 7):
        when = "today" if d["in_days"] == 0 else "tomorrow" if d["in_days"] == 1 else f"in {d['in_days']} days"
        add(know, "day", d["id"], d["title"], f"It's {when}", d["person_id"], db.now_iso())
    if now.weekday() == 1 and tell["calls"]:
        add(know, "week", db.today(), "The week at home", "Calls, medicines and what's still needed", None, db.now_iso())
    if tell["chat"]:
        for m in db.rows(
            "SELECT * FROM messages WHERE family_id=? AND photo='' AND created_at>? ORDER BY created_at DESC LIMIT 4",
            me["family_id"],
            (now - timedelta(days=1)).isoformat(timespec="seconds"),
        ):
            if m["sender_id"] in names and m["sender_id"] != me["id"]:
                said = db.row("SELECT text FROM translations WHERE message_id=? AND language=?", m["id"], me["language"])
                add(know, "chat", m["id"], f"{names[m['sender_id']]} wrote in the chat", (said or m)["text"][:140], m["sender_id"], m["created_at"])
    if tell["calls"]:
        for r in db.rows("SELECT * FROM relays WHERE to_id=? AND created_at>? AND from_id!=to_id ORDER BY created_at DESC LIMIT 6", me["id"], since):
            who = people.get(r["from_id"])
            if who:
                add(
                    know,
                    "message",
                    r["id"],
                    f"{who['name']} sent you {'a cheer' if r['kind'] == 'cheer' else 'a message'}",
                    r["text"],
                    who["id"],
                    r["created_at"],
                )
        shown = db.rows(
            """SELECT c.id, c.person_id, c.summary, c.started_at FROM calls c JOIN shares s ON s.owner_id=c.person_id AND s.topic='calls' AND s.viewer_id=?
               WHERE c.status='done' AND c.summary!='' AND c.started_at>? ORDER BY c.started_at DESC LIMIT 4""",
            me["id"],
            since,
        )
        for c in shown:
            if c["person_id"] in names and c["person_id"] != me["id"]:
                add(know, "call", c["id"], f"Pal spoke to {names[c['person_id']]}", c["summary"], c["person_id"], c["started_at"])
        for m in db.rows("SELECT * FROM messages WHERE family_id=? AND photo!='' AND created_at>? ORDER BY created_at DESC LIMIT 3", me["family_id"], since):
            if m["sender_id"] in names and m["sender_id"] != me["id"]:
                add(know, "photo", m["id"], f"{names[m['sender_id']]} sent a photo", m["text"] or "In the family chat", m["sender_id"], m["created_at"])
        for g in db.visible_goals(me):
            if g["person_id"] in names and g["total"] and g["total"] % 30 == 0 and g["week"][-1]:
                who = "You" if g["person_id"] == me["id"] else names[g["person_id"]]
                add(know, "milestone", g["id"], f"{who} did it {g['total']} days", g["title"], g["person_id"], db.now_iso())
        for e in soon:
            day = db.due_reminder(e, me["id"])
            if day:
                when = datetime.fromisoformat(e["starts_at"]).strftime("%-I:%M %p").replace(":00", "").lower()
                add(know, "event", e["id"], e["title"], f"{day.capitalize()} at {when}", e["person_id"], e["starts_at"])
        for c in db.rows("SELECT * FROM planned_calls WHERE asked_by=? AND status='waiting' ORDER BY at", me["id"]):
            if c["person_id"] in names:
                add(know, "planned", c["person_id"], f"Pal will call {names[c['person_id']]}", "", c["person_id"], c["at"])
    return {"asks": asks, "know": know, "quiet": people_routes.is_quiet_now(me) or not tell["yes"]}
