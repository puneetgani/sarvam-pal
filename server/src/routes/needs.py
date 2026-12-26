"""Shop, beyond the list: what runs out when, what was bought before, and lists sent to a shop."""

import json
from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from pal import db, tools
from pal.web import Me, ours, relative

router = APIRouter()


def bought(family_id: str) -> dict[str, list[dict]]:
    """Everything the family has got before, by item, newest first."""
    out: dict[str, list[dict]] = {}
    for n in db.rows("SELECT * FROM needs WHERE family_id=? AND status='done' AND done_at IS NOT NULL ORDER BY done_at DESC", family_id):
        out.setdefault(n["item"].strip().lower(), []).append(n)
    return out


def lasts(times: list[dict]) -> int | None:
    """About how many days one lot lasts, once it has been bought on two different days."""
    days = sorted({date.fromisoformat(n["done_at"][:10]) for n in times})
    return round((days[-1] - days[0]).days / (len(days) - 1)) if len(days) > 1 else None


@router.get("/needs/usual")
def usually_needed(me: Me):
    """Things that have probably run out again. Only from what the family really bought."""
    on_list = {n["item"].strip().lower() for n in db.rows("SELECT item FROM needs WHERE family_id=? AND status!='done'", me["family_id"])}
    out = []
    for item, times in bought(me["family_id"]).items():
        ago, every = (date.fromisoformat(db.today()) - date.fromisoformat(times[0]["done_at"][:10])).days, lasts(times)
        if item not in on_list and ago >= (0.8 * every if every else 20):
            out.append({"item": times[0]["item"], "quantity": times[0]["quantity"], "last": times[0]["done_at"], "every_days": every})
    return sorted(out, key=lambda x: x["last"])[:8]


@router.get("/needs/past")
def past_needs(me: Me):
    history = bought(me["family_id"])
    items = sorted((n for times in history.values() for n in times), key=lambda n: n["done_at"], reverse=True)[:80]
    repeats = [{"item": t[0]["item"], "quantity": t[0]["quantity"], "last": t[0]["done_at"], "every_days": lasts(t)} for t in history.values() if lasts(t)]
    return {"items": [{k: n[k] for k in ("id", "item", "quantity", "for_id", "claimed_by", "done_at")} for n in items], "repeats": repeats}


@router.get("/needs/{need_id}")
def one_need(me: Me, need_id: str):
    n = ours(me, "needs", need_id, "family")
    before = [x for x in bought(me["family_id"]).get(n["item"].strip().lower(), []) if x["id"] != n["id"]]
    order = next(
        (
            o["id"]
            for o in db.rows("SELECT * FROM orders WHERE family_id=? AND status IN ('sent','out')", me["family_id"])
            if any(i["need_id"] == need_id for i in json.loads(o["items"]))
        ),
        None,
    )
    return n | {"last_bought": before[0]["done_at"] if before else None, "last_by": before[0]["claimed_by"] if before else None, "order_id": order}


# Lists sent to a shop. Pal never pays or orders: these are the steps the family tells it about.


def order_view(o: dict) -> dict:
    return o | {"items": json.loads(o["items"]), "told": bool(o["told"])}


@router.get("/orders")
def get_orders(me: Me):
    return [order_view(o) for o in db.rows("SELECT * FROM orders WHERE family_id=? ORDER BY created_at DESC, rowid DESC LIMIT 20", me["family_id"])]


@router.get("/orders/{order_id}")
def get_order(me: Me, order_id: str):
    return order_view(ours(me, "orders", order_id, "family"))


class Order(BaseModel):
    for_id: str
    need_ids: Annotated[list[str], Field(min_length=1, max_length=50)]
    pay: Literal["me", "split", "door"] = "me"
    split_with: str | None = None
    tell: bool = False


@router.post("/orders")
def list_sent(me: Me, body: Order):
    """The person sent the list to a shop themselves. Everything on it is now theirs to get."""
    who = relative(me, body.for_id)
    if (body.pay == "split") != bool(body.split_with) or body.split_with == me["id"]:
        raise HTTPException(422, "Pick who shares the bill.")
    if body.split_with:
        relative(me, body.split_with)
    needs = [ours(me, "needs", i, "family") for i in dict.fromkeys(body.need_ids)]
    if any(n["status"] == "done" or (n["status"] == "claimed" and n["claimed_by"] != me["id"]) for n in needs):
        raise HTTPException(409, "Someone else is getting one of these now. Look at the list again.")
    for n in needs:
        tools.set_need(n["id"], "claimed", me["id"])
    o = db.insert(
        "orders",
        family_id=me["family_id"],
        placed_by=me["id"],
        for_id=who["id"],
        items=json.dumps([{"need_id": n["id"], "item": n["item"], "quantity": n["quantity"]} for n in needs]),
        pay=body.pay,
        split_with=body.split_with,
        told=int(body.tell and who["id"] != me["id"]),
    )
    if o["told"]:
        db.insert("relays", from_id=me["id"], to_id=who["id"], text=f"I asked a shop for {', '.join(n['item'] for n in needs)}. Expect a delivery.")
    return order_view(o)


class Step(BaseModel):
    status: Literal["out", "arrived", "cancelled"] | None = None
    missing: list[str] = []
    bill: Annotated[int, Field(ge=0, le=1_000_000)] | None = None


@router.patch("/orders/{order_id}")
def next_step(me: Me, order_id: str, body: Step):
    o = ours(me, "orders", order_id, "family")
    ids = [i["need_id"] for i in json.loads(o["items"])]
    if body.status in ("out", "cancelled") and o["status"] not in ("sent", "out"):
        raise HTTPException(409, "This one is already finished.")
    if body.status == "cancelled" and me["id"] != o["placed_by"]:
        raise HTTPException(403, f"Only {db.person(o['placed_by'])['name']} can take this back.")
    if body.status == "arrived" and o["status"] == "cancelled":
        raise HTTPException(409, "This one was taken back.")
    if body.bill is not None:
        db.run("UPDATE orders SET bill=? WHERE id=?", body.bill, order_id)
    if body.status:
        stamp = {"out": "out_at", "arrived": "arrived_at"}.get(body.status)
        db.run("UPDATE orders SET status=? WHERE id=?", body.status, order_id)
        if stamp:
            db.run(f"UPDATE orders SET {stamp}=COALESCE({stamp}, ?) WHERE id=?", db.now_iso(), order_id)
        for i in ids:
            if body.status == "arrived":
                tools.set_need(i, "open" if i in body.missing else "done", o["placed_by"])
            elif body.status == "cancelled":
                tools.set_need(i, "open", o["placed_by"])
    return get_order(me, order_id)
