"""One goal: how it has gone, who is cheering, doing it together, and changing it."""

import uuid
from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, StringConstraints

from pal import db
from pal.web import Clock, Maybe, Me, Short, ours

router = APIRouter()
Often = Literal["daily", "3 a week", "2 a week", "weekly"]


@router.get("/goals/{goal_id}")
def one_goal(me: Me, goal_id: str):
    g = next((g for g in db.visible_goals(me) if g["id"] == goal_id), None)
    if not g:
        raise HTTPException(404, "That goal is no longer there.")
    history = db.goal_history(g) if g["progress_shared"] else {"weeks": [], "best": 0}
    mine = me["id"] in (g["person_id"], g["from_id"])
    cheers = db.rows("SELECT DISTINCT from_id FROM relays WHERE goal_id=? AND kind='cheer'", goal_id) if mine else []
    sees = [p["id"] for p in db.family(me["family_id"]) if db.can_see(p["id"], g["person_id"], "goals") or p["id"] == g["from_id"]]
    return g | history | {"cheering": [c["from_id"] for c in cheers], "seen_by": sees if mine else []}


# Doing one together


@router.post("/goals/{goal_id}/together")
def do_together(me: Me, goal_id: str):
    """Ask everyone else to take the same goal on. Each of them says yes for themselves."""
    g = next((g for g in db.visible_goals(me) if g["id"] == goal_id), None)
    if not g:
        raise HTTPException(404, "That goal is no longer there.")
    group = g["group_id"] or uuid.uuid4().hex
    db.run("UPDATE goals SET group_id=? WHERE id=?", group, goal_id)
    inside = {x["person_id"] for x in db.rows("SELECT person_id FROM goals WHERE group_id=? AND status!='declined'", group)}
    for p in db.family(me["family_id"]):
        if p["id"] not in inside:
            mine = p["id"] == me["id"]
            db.insert(
                "goals",
                person_id=p["id"],
                from_id=me["id"],
                title=g["title"],
                ask_time=g["ask_time"],
                often=g["often"],
                group_id=group,
                status="active" if mine else "waiting",
            )
    return together(me, goal_id)


@router.get("/goals/{goal_id}/together")
def together(me: Me, goal_id: str):
    seen = db.visible_goals(me)
    g = next((g for g in seen if g["id"] == goal_id), None)
    if not g:
        raise HTTPException(404, "That goal is no longer there.")
    group = [x for x in seen if g["group_id"] and x["group_id"] == g["group_id"]] or [g]
    per_week = {"daily": 7, "3 a week": 3, "2 a week": 2, "weekly": 1}[g["often"]]
    going = [x for x in group if x["status"] == "active"]
    return {
        "title": g["title"],
        "often": g["often"],
        "group": bool(g["group_id"]),
        "done": sum(sum(bool(d) for d in x["week"]) for x in going),
        "of": per_week * len(going),
        "people": [{k: x[k] for k in ("id", "person_id", "status", "week", "progress_shared")} for x in group],
    }


class Pause(BaseModel):
    until: Annotated[str, StringConstraints(pattern=r"^(\d{4}-\d{2}-\d{2})?$")]


@router.post("/goals/{goal_id}/pause")
def pause(me: Me, goal_id: str, body: Pause):
    """Pal stops asking until then. Empty starts it again."""
    g = ours(me, "goals", goal_id, "person")
    if me["id"] not in (g["person_id"], g["from_id"]):
        raise HTTPException(403, "Only the person whose goal it is, or who set it, can change it.")
    if body.until and not db.today() < body.until <= (db.now() + timedelta(days=60)).date().isoformat():
        raise HTTPException(422, "Pick a day in the next two months.")
    db.run("UPDATE goals SET paused_until=? WHERE id=?", body.until, goal_id)
    return one_goal(me, goal_id)


class Edit(BaseModel):
    title: Short | None = None
    ask_time: Clock | None = None
    often: Often | None = None
    note: Maybe | None = None
    nudge: Clock | None = None
    tell: bool | None = None


@router.put("/goals/{goal_id}")
def edit_goal(me: Me, goal_id: str, body: Edit):
    """The person themselves, or whoever set it. A change by someone else needs a new yes."""
    g = ours(me, "goals", goal_id, "person")
    if me["id"] not in (g["person_id"], g["from_id"]):
        raise HTTPException(403, "Only the person whose goal it is, or who set it, can change it.")
    changes = {k: v for k, v in body.model_dump(exclude_none=True).items() if v != g[k]}
    if {"nudge", "tell"} & changes.keys() and me["id"] != g["person_id"]:
        raise HTTPException(403, "Only the person whose goal it is can change that.")
    for k, v in changes.items():
        db.run(f"UPDATE goals SET {k}=? WHERE id=?", v, goal_id)  # keys come from Edit, not the request
    if me["id"] != g["person_id"] and {"title", "often"} & changes.keys():
        db.run("UPDATE goals SET status='waiting' WHERE id=?", goal_id)
    return one_goal(me, goal_id)
