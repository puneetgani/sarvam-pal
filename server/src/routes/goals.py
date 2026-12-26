"""One goal: how it has gone, who is cheering, and changing it."""

from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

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


class Edit(BaseModel):
    title: Short | None = None
    ask_time: Clock | None = None
    often: Often | None = None
    note: Maybe | None = None


@router.put("/goals/{goal_id}")
def edit_goal(me: Me, goal_id: str, body: Edit):
    """The person themselves, or whoever set it. A change by someone else needs a new yes."""
    g = ours(me, "goals", goal_id, "person")
    if me["id"] not in (g["person_id"], g["from_id"]):
        raise HTTPException(403, "Only the person whose goal it is, or who set it, can change it.")
    changes = {k: v for k, v in body.model_dump(exclude_none=True).items() if v != g[k]}
    for k, v in changes.items():
        db.run(f"UPDATE goals SET {k}=? WHERE id=?", v, goal_id)  # keys come from Edit, not the request
    if me["id"] != g["person_id"] and {"title", "often"} & changes.keys():
        db.run("UPDATE goals SET status='waiting' WHERE id=?", goal_id)
    return one_goal(me, goal_id)
