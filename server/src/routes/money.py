"""Shop, the money side: usuals, monthly lists, addresses, what was spent, sharing a bill, and things that went wrong.

Pal doesn't sell or pay. Prices and totals are only what the family has written down.
"""

import json
import re
from calendar import monthrange
from datetime import date, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, StringConstraints

from pal import db, tools
from pal.web import Maybe, Me, Short, ours, relative
from routes import needs

router = APIRouter()
Rupees = Annotated[int, Field(ge=1, le=1_000_000)]
Kind = Literal["groceries", "medicines", "recharge", "other"]
MEDICINE = re.compile(r"\b(tablets?|medicines?|capsules?|syrup|insulin|drops)\b|\d\s*mg\b", re.I)


def kind_of(items: list[str]) -> str:
    if items and all(MEDICINE.search(i) for i in items):
        return "medicines"
    if items and all(re.search(r"\b(recharge|bill)\b", i, re.I) for i in items):
        return "recharge"
    return "groceries"


# Usuals


def usuals(family_id: str) -> list[dict]:
    """What they buy most, with what it last cost and about how long until it runs out."""
    on_list = {n["item"].strip().lower() for n in db.rows("SELECT item FROM needs WHERE family_id=? AND status!='done'", family_id)}
    out = []
    for item, times in needs.bought(family_id).items():
        every = needs.lasts(times)
        ago = (date.fromisoformat(db.today()) - date.fromisoformat(times[0]["done_at"][:10])).days
        price = next((t["price"] for t in times if t["price"] and t["quantity"] == times[0]["quantity"]), None)
        out.append(
            {
                "item": times[0]["item"],
                "quantity": times[0]["quantity"],
                "for_id": times[0]["for_id"],
                "price": price,
                "every_days": every,
                "due_in": every - ago if every else None,
                "times": len(times),
                "on_list": item in on_list,
            }
        )
    return sorted(out, key=lambda x: (x["due_in"] is None, x["due_in"] or 0, -x["times"]))


@router.get("/shop/usuals")
def get_usuals(me: Me):
    return usuals(me["family_id"])[:20]


@router.get("/shop/search")
def search(me: Me, q: Short):
    """Only through what this family has bought or listed before. Pal has no shop of its own to look in."""
    asked = [w for w in re.findall(r"\w+", q.lower()) if len(w) > 1]
    near = lambda w, name: any(w in x or (len(x) > 3 and x in w) for x in re.findall(r"\w+", name.lower()))  # noqa: E731
    return sorted((u for u in usuals(me["family_id"]) if any(near(w, u["item"]) for w in asked)), key=lambda u: -u["times"])[:8]


# Every month


class Line(BaseModel):
    item: Short
    quantity: Maybe = ""
    price: Rupees | None = None


class Repeat(BaseModel):
    for_id: str
    items: Annotated[list[Line], Field(min_length=1, max_length=40)]
    day: Literal["1", "2", "low"]


def repeat_view(r: dict) -> dict:
    return r | {"items": json.loads(r["items"]), "due": bool(r["asked_on"] and r["asked_on"] > r["answered_on"])}


@router.get("/repeats")
def get_repeats(me: Me):
    return [repeat_view(r) for r in db.rows("SELECT * FROM repeats WHERE family_id=? ORDER BY created_at DESC", me["family_id"])]


@router.post("/repeats")
def start_repeat(me: Me, body: Repeat):
    """One list for each person. Starting again replaces it."""
    who = relative(me, body.for_id)
    db.run("DELETE FROM repeats WHERE family_id=? AND for_id=?", me["family_id"], who["id"])
    items = json.dumps([i.model_dump() for i in body.items], ensure_ascii=False)
    db.insert("repeats", family_id=me["family_id"], by_id=me["id"], for_id=who["id"], items=items, day=body.day)
    return get_repeats(me)


@router.delete("/repeats/{repeat_id}")
def stop_repeat(me: Me, repeat_id: str):
    ours(me, "repeats", repeat_id, "family")
    db.run("DELETE FROM repeats WHERE id=?", repeat_id)
    return get_repeats(me)


class Yes(BaseModel):
    yes: bool


@router.post("/repeats/{repeat_id}/answer")
def answer_repeat(me: Me, repeat_id: str, body: Yes):
    """Nothing goes on the list until someone says yes this month."""
    r = ours(me, "repeats", repeat_id, "family")
    if db.run("UPDATE repeats SET answered_on=asked_on WHERE id=? AND asked_on>answered_on", repeat_id) == 0:
        raise HTTPException(409, "Someone already answered this one.")
    if body.yes:
        open_now = {n["item"].lower() for n in db.rows("SELECT item FROM needs WHERE family_id=? AND status!='done'", me["family_id"])}
        for i in json.loads(r["items"]):
            if i["item"].lower() not in open_now:
                db.insert(
                    "needs", family_id=me["family_id"], item=i["item"], quantity=i["quantity"], price=i.get("price"), for_id=r["for_id"], added_by=me["id"]
                )
    return get_repeats(me)


def ask_repeats() -> None:
    """On its day, a monthly list waits for a yes, and Pal asks the person it is for if they still need everything."""
    today = db.now().date()
    for r in db.rows("SELECT * FROM repeats"):
        if r["asked_on"][:7] == db.today()[:7] or r["created_at"][:10] == db.today():
            continue
        items = json.loads(r["items"])
        if r["day"] == "low":
            low = {u["item"].lower() for u in usuals(r["family_id"]) if u["due_in"] is not None and u["due_in"] <= 3}
            ready = any(i["item"].lower() in low for i in items)
        else:
            ready = int(r["day"]) <= today.day <= int(r["day"]) + 6
        if ready and db.run("UPDATE repeats SET asked_on=? WHERE id=? AND asked_on=?", db.today(), r["id"], r["asked_on"]):
            by, who = db.person(r["by_id"]), db.person(r["for_id"])
            if by and who and by["id"] != who["id"]:
                names = ", ".join(i["item"] for i in items)
                db.insert(
                    "relays",
                    from_id=by["id"],
                    to_id=who["id"],
                    kind="ask",
                    text=f"It's time for the monthly list: {names}. Is there still some left? Do you need anything else?",
                )


# Where it goes


class Address(BaseModel):
    label: Short
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=4, max_length=300)]
    note: Maybe = ""
    person_id: str | None = None


@router.get("/addresses")
def get_addresses(me: Me):
    return db.rows("SELECT * FROM addresses WHERE family_id=? ORDER BY created_at", me["family_id"])


@router.post("/addresses")
def add_address(me: Me, body: Address):
    who = relative(me, body.person_id)["id"] if body.person_id else None
    db.insert("addresses", family_id=me["family_id"], label=body.label, text=body.text, note=body.note, person_id=who, created_by=me["id"])
    return get_addresses(me)


@router.patch("/addresses/{address_id}")
def change_address(me: Me, address_id: str, body: Address):
    ours(me, "addresses", address_id, "family")
    db.run("UPDATE addresses SET label=?, text=?, note=? WHERE id=?", body.label, body.text, body.note, address_id)
    return get_addresses(me)


@router.delete("/addresses/{address_id}")
def remove_address(me: Me, address_id: str):
    ours(me, "addresses", address_id, "family")
    db.run("UPDATE orders SET address_id=NULL WHERE address_id=?", address_id)
    db.run("DELETE FROM addresses WHERE id=?", address_id)
    return get_addresses(me)


# What was spent


class Bill(BaseModel):
    title: Short
    amount: Rupees
    kind: Kind = "groceries"
    split_with: str | None = None
    note: Maybe = ""


def ask_split(me_id: str, to_id: str, title: str, total: int, amount: int, bill_id: str | None = None, note: str = "") -> None:
    family_id = db.person(me_id)["family_id"]
    old = bill_id and db.row("SELECT * FROM splits WHERE bill_id=? AND to_id=?", bill_id, to_id)
    if old:
        if old["status"] == "waiting":
            db.run("UPDATE splits SET total=?, amount=? WHERE id=?", total, amount, old["id"])
        return
    db.insert("splits", family_id=family_id, from_id=me_id, to_id=to_id, title=title, note=note, total=total, amount=amount, bill_id=bill_id)


@router.post("/bills")
def add_bill(me: Me, body: Bill):
    with_ = relative(me, body.split_with) if body.split_with else None
    if with_ and with_["id"] == me["id"]:
        raise HTTPException(422, "Pick someone other than yourself.")
    b = db.insert("bills", family_id=me["family_id"], paid_by=me["id"], title=body.title, kind=body.kind, amount=body.amount, day=db.today())
    if with_:
        ask_split(me["id"], with_["id"], body.title, body.amount, body.amount // 2, b["id"], body.note)
    return spending(me)


@router.delete("/bills/{bill_id}")
def remove_bill(me: Me, bill_id: str):
    b = ours(me, "bills", bill_id, "family")
    if b["paid_by"] != me["id"]:
        raise HTTPException(403, "Only the person who paid can remove this.")
    db.run("UPDATE orders SET bill=NULL WHERE id=?", b["order_id"])
    db.run("DELETE FROM splits WHERE bill_id=? AND status='waiting'", bill_id)
    db.run("DELETE FROM bills WHERE id=?", bill_id)
    return spending(me, b["day"][:7])


def order_bill(o: dict, amount: int) -> None:
    """The total someone wrote down for a list that went to a shop."""
    items = [i["item"] for i in json.loads(o["items"])]
    old = db.row("SELECT * FROM bills WHERE order_id=?", o["id"])
    if amount < 1:
        if old:
            db.run("DELETE FROM splits WHERE bill_id=? AND status='waiting'", old["id"])
            db.run("DELETE FROM bills WHERE id=?", old["id"])
        return
    title = ", ".join(items)[:120]
    if old:
        db.run("UPDATE bills SET amount=? WHERE id=?", amount, old["id"])
    else:
        old = db.insert(
            "bills", family_id=o["family_id"], paid_by=o["placed_by"], title=title, kind=kind_of(items), amount=amount, day=db.today(), order_id=o["id"]
        )
    if o["pay"] == "split" and o["split_with"]:
        ask_split(o["placed_by"], o["split_with"], title, amount, amount // 2, old["id"])


def even_out(paid: dict[str, int], moved: list[dict]) -> list[dict]:
    """Who sends whom what, so that everyone has paid the same. Money already sent counts."""
    if len(paid) < 2:
        return []
    each = sum(paid.values()) / len(paid)
    over = {i: v - each for i, v in paid.items()}
    for m in moved:
        if m["from_id"] in over and m["to_id"] in over:
            over[m["from_id"]] += m["amount"]
            over[m["to_id"]] -= m["amount"]
    out = []
    owed, owing = sorted((-v, i) for i, v in over.items() if v > 0), sorted((v, i) for i, v in over.items() if v < 0)
    owed, owing = [[-v, i] for v, i in owed], [[-v, i] for v, i in owing]
    while owed and owing:
        n = min(owed[0][0], owing[0][0])
        if round(n) >= 1:
            out.append({"from": owing[0][1], "to": owed[0][1], "amount": round(n)})
        for side in (owed, owing):
            side[0][0] -= n
            if side[0][0] < 0.5:
                side.pop(0)
    return out


def spent(family_id: str, month: str) -> int:
    return db.row("SELECT COALESCE(SUM(amount), 0) n FROM bills WHERE family_id=? AND substr(day, 1, 7)=?", family_id, month)["n"]


@router.get("/spending")
def spending(me: Me, month: Annotated[str, StringConstraints(pattern=r"^(\d{4}-(0[1-9]|1[0-2]))?$")] = "", between: str = ""):
    month = month or db.today()[:7]
    bills = db.rows("SELECT * FROM bills WHERE family_id=? AND substr(day, 1, 7)=? ORDER BY day DESC, created_at DESC", me["family_id"], month)
    kinds: dict[str, int] = {}
    paid: dict[str, int] = {}
    for b in bills:
        kinds[b["kind"]] = kinds.get(b["kind"], 0) + b["amount"]
        paid[b["paid_by"]] = paid.get(b["paid_by"], 0) + b["amount"]
    names = {p["id"] for p in db.family(me["family_id"])}
    sharing = {i: paid.get(i, 0) for i in [*paid, *filter(None, between.split(","))] if i in names}
    moved = db.rows("SELECT * FROM splits WHERE family_id=? AND status='paid' AND substr(created_at, 1, 7)=?", me["family_id"], month)
    return {
        "month": month,
        "total": sum(b["amount"] for b in bills),
        "bills": bills,
        "kinds": dict(sorted(kinds.items(), key=lambda k: -k[1])),
        "paid": [{"person_id": i, "amount": n} for i, n in sorted(paid.items(), key=lambda x: (x[0] != me["id"], -x[1]))],
        "even": even_out(sharing, moved),
        "limit": db.family_row(me["family_id"])["spend_limit"],
    }


# Sharing a bill


class Split(BaseModel):
    to: str
    title: Short
    total: Rupees
    amount: Rupees
    note: Maybe = ""


def split_view(me: dict, s: dict) -> dict:
    # Their UPI ID goes only to the person who is about to pay them.
    payee = db.person(s["from_id"])
    return s | {"upi": payee["upi"] if payee and me["id"] == s["to_id"] else ""}


def my_split(me: dict, split_id: str) -> dict:
    s = db.row("SELECT * FROM splits WHERE id=? AND ?2 IN (from_id, to_id)", split_id, me["id"])
    if not s:
        raise HTTPException(404, "That's no longer there.")
    return s


@router.get("/splits")
def get_splits(me: Me):
    return [split_view(me, s) for s in db.rows("SELECT * FROM splits WHERE ?1 IN (from_id, to_id) ORDER BY created_at DESC LIMIT 30", me["id"])]


@router.get("/splits/{split_id}")
def get_split(me: Me, split_id: str):
    return split_view(me, my_split(me, split_id))


@router.post("/splits")
def ask_to_split(me: Me, body: Split):
    to = relative(me, body.to)
    if to["id"] == me["id"]:
        raise HTTPException(422, "Pick someone other than yourself.")
    if body.amount > body.total:
        raise HTTPException(422, "Their share can't be more than the total.")
    ask_split(me["id"], to["id"], body.title, body.total, body.amount, None, body.note)
    return get_splits(me)


class SplitAnswer(BaseModel):
    status: Literal["agreed", "all", "declined", "paid", "waiting"]


@router.patch("/splits/{split_id}")
def answer_split(me: Me, split_id: str, body: SplitAnswer):
    """Pal moves no money. `paid` is the person saying they sent it."""
    s = my_split(me, split_id)
    if me["id"] != s["to_id"]:
        raise HTTPException(403, "Only the person who was asked can answer.")
    if s["status"] == "paid":
        raise HTTPException(409, "This one is already paid.")
    if body.status == "all":
        db.run("UPDATE splits SET amount=total, status='agreed' WHERE id=?", split_id)
    else:
        db.run("UPDATE splits SET status=? WHERE id=?", body.status, split_id)
    return get_split(me, split_id)


# Something went wrong


class Trouble(BaseModel):
    need_ids: Annotated[list[str], Field(min_length=1, max_length=40)]
    what: Literal["missing", "damaged", "wrong"]
    want: Literal["again", "refund"]


@router.get("/orders/{order_id}/problems")
def get_problems(me: Me, order_id: str):
    ours(me, "orders", order_id, "family")
    return [p | {"need_ids": json.loads(p["need_ids"])} for p in db.rows("SELECT * FROM problems WHERE order_id=? ORDER BY created_at DESC", order_id)]


@router.post("/orders/{order_id}/problems")
def told_the_shop(me: Me, order_id: str, body: Trouble):
    """They have written to the shop. What they want sent again goes back on the family's list."""
    o = ours(me, "orders", order_id, "family")
    on = [i["need_id"] for i in json.loads(o["items"]) if i["need_id"] in body.need_ids]
    if not on:
        raise HTTPException(422, "Pick something from this basket.")
    db.insert("problems", order_id=order_id, need_ids=json.dumps(on), what=body.what, want=body.want, by_id=me["id"])
    if o["status"] in ("sent", "out"):
        needs.next_step(me, order_id, needs.Step(status="arrived", missing=on if body.want == "again" else []))
    elif body.want == "again":
        for i in on:
            tools.set_need(i, "open", o["placed_by"])
    return get_problems(me, order_id)


@router.patch("/problems/{problem_id}")
def problem_settled(me: Me, problem_id: str, body: Yes):
    p = db.row("SELECT p.* FROM problems p JOIN orders o ON o.id=p.order_id WHERE p.id=? AND o.family_id=?", problem_id, me["family_id"])
    if not p:
        raise HTTPException(404, "That's no longer there.")
    # Not settled yet: Pal brings it up again tomorrow.
    db.run("UPDATE problems SET status=?, created_at=? WHERE id=?", "settled" if body.yes else "told", db.now_iso(), problem_id)
    return get_problems(me, p["order_id"])


class Swap(BaseModel):
    need_id: str
    item: Short
    quantity: Maybe = ""
    price: Rupees | None = None


@router.post("/orders/{order_id}/swap")
def swap(me: Me, order_id: str, body: Swap):
    """The shop had none, and the family chose something else."""
    o = ours(me, "orders", order_id, "family")
    if o["status"] not in ("sent", "out"):
        raise HTTPException(409, "This one is already finished.")
    items = json.loads(o["items"])
    if not any(i["need_id"] == body.need_id for i in items):
        raise HTTPException(404, "That isn't in this basket.")
    items = [i | {"item": body.item, "quantity": body.quantity} if i["need_id"] == body.need_id else i for i in items]
    db.run("UPDATE orders SET items=? WHERE id=?", json.dumps(items, ensure_ascii=False), order_id)
    db.run("UPDATE needs SET item=?, quantity=?, price=? WHERE id=?", body.item, body.quantity, body.price, body.need_id)
    return needs.get_order(me, order_id)


@router.post("/orders/{order_id}/wait/{need_id}")
def wait_for_it(me: Me, order_id: str, need_id: str):
    """Leave it out of this basket. It goes back on the family's list."""
    o = ours(me, "orders", order_id, "family")
    items = json.loads(o["items"])
    left = [i for i in items if i["need_id"] != need_id]
    if len(left) == len(items) or o["status"] not in ("sent", "out"):
        raise HTTPException(409, "This one is already finished.")
    tools.set_need(need_id, "open", o["placed_by"])
    db.run("UPDATE orders SET items=?, status=? WHERE id=?", json.dumps(left, ensure_ascii=False), o["status"] if left else "cancelled", order_id)
    return needs.get_order(me, order_id)


def money_news(me: dict, add_ask, add_know, names: dict) -> None:
    for x in db.rows("SELECT * FROM splits WHERE to_id=? AND status IN ('waiting', 'agreed') ORDER BY created_at DESC LIMIT 5", me["id"]):
        if x["from_id"] in names:
            title = f"{names[x['from_id']]} wants to split a bill" if x["status"] == "waiting" else f"Send {names[x['from_id']]} ₹{x['amount']:,}"
            add_ask("split", x["id"], title, f"Your share is ₹{x['amount']:,}" if x["status"] == "waiting" else x["title"], x["from_id"], x["created_at"])
    for r in db.rows("SELECT * FROM repeats WHERE family_id=? AND asked_on>answered_on", me["family_id"]):
        if r["for_id"] in names:
            whose = "your" if r["for_id"] == me["id"] else f"{names[r['for_id']]}'s"
            add_ask("repeat", r["for_id"], f"Time for {whose} monthly list", ", ".join(i["item"] for i in json.loads(r["items"])), None, r["asked_on"])
    yesterday = (db.now() - timedelta(hours=20)).isoformat(timespec="seconds")
    for p in db.rows(
        "SELECT p.* FROM problems p JOIN orders o ON o.id=p.order_id WHERE o.family_id=? AND p.by_id=? AND p.status='told' AND p.created_at<?",
        me["family_id"],
        me["id"],
        yesterday,
    ):
        add_ask("problem", p["order_id"], "Did the shop put it right?", "You told them something was wrong", None, p["created_at"])
    limit, month = db.family_row(me["family_id"])["spend_limit"], db.today()[:7]
    total = spent(me["family_id"], month) if limit else 0
    if limit and total >= limit * 0.9:
        left = monthrange(*map(int, month.split("-")))[1] - db.now().day
        add_know("limit", month, f"₹{total:,} of ₹{limit:,} spent this month", f"{left} days to go" if left else "The month ends today", None, db.now_iso())
