"""The rules behind the third set of pages: money, leaving, emergencies, stories, and who may see what."""

import asyncio
import json
from datetime import timedelta

import pytest
from test_screens import heads, judge, rung, web  # noqa: F401  (fixtures)

from pal import brain, config, db, sarvam, tools
from routes import care, money, people


@pytest.fixture
def call(web, heads):  # noqa: F811
    """call("Rahul", "post", "/bills", json={...}) and get back the answer, or the status if `want` is given."""

    def go(who, method, path, want=200, **kw):
        r = getattr(web, method)(path, headers=heads[who], **kw)
        assert r.status_code == want, r.text
        return r.json()

    return go


def give(fam, item="Rice", price=None, by="Rahul", days_ago=0, status="done", quantity="5 kg"):
    at = (db.now() - timedelta(days=days_ago)).isoformat(timespec="seconds")
    f = fam["Rahul"]["family_id"]
    return db.insert(
        "needs", family_id=f, item=item, quantity=quantity, for_id=fam["Mummie"]["id"], added_by=fam[by]["id"], claimed_by=fam[by]["id"],
        status=status, price=price, created_at=at, done_at=at if status == "done" else None,
    )  # fmt: skip


def order(call, fam, **more):
    n = [give(fam, i, status="open") for i in ("Rice", "Dal")]
    db.run("UPDATE needs SET claimed_by=NULL WHERE status='open'")
    return call("Rahul", "post", "/orders", json={"for_id": fam["Mummie"]["id"], "need_ids": [x["id"] for x in n], **more})


# Money


def test_a_shared_bill_asks_the_other_person_and_moves_no_money(call, fam):
    call("Anu", "patch", "/me", json={"upi": "anu@okbank"})
    call("Anu", "post", "/bills", json={"title": "Diyas", "amount": 600, "split_with": fam["Rahul"]["id"]})
    s = call("Rahul", "get", "/splits")[0]
    assert (s["amount"], s["status"], s["upi"]) == (300, "waiting", "anu@okbank")
    assert call("Anu", "get", f"/splits/{s['id']}")["upi"] == ""
    call("Mummie", "get", f"/splits/{s['id']}", want=404)
    call("Stranger", "get", f"/splits/{s['id']}", want=404)
    call("Anu", "patch", f"/splits/{s['id']}", want=403, json={"status": "paid"})
    assert any(x["kind"] == "split" for x in call("Rahul", "get", "/news")["asks"])
    call("Rahul", "patch", f"/splits/{s['id']}", json={"status": "paid"})
    assert not any(x["kind"] == "split" for x in call("Rahul", "get", "/news")["asks"])
    call("Rahul", "patch", f"/splits/{s['id']}", want=409, json={"status": "declined"})


def test_evening_out():
    assert money.even_out({"r": 2180, "a": 1060}, []) == [{"from": "a", "to": "r", "amount": 560}]
    assert money.even_out({"r": 2180, "a": 1060}, [{"from_id": "a", "to_id": "r", "amount": 560}]) == []
    assert money.even_out({"r": 100}, []) == []
    three = money.even_out({"r": 900, "a": 0, "m": 0}, [])
    assert sorted((x["from"], x["amount"]) for x in three) == [("a", 300), ("m", 300)]


def test_an_order_bill_counts_once_and_asks_for_half(call, fam):
    o = order(call, fam, pay="split", split_with=fam["Anu"]["id"])
    call("Rahul", "patch", f"/orders/{o['id']}", json={"bill": 800})
    call("Rahul", "patch", f"/orders/{o['id']}", json={"bill": 860})
    assert call("Rahul", "get", "/spending")["total"] == 860
    assert [s["amount"] for s in call("Anu", "get", "/splits")] == [430]
    call("Rahul", "patch", f"/orders/{o['id']}", json={"bill": 0})
    assert call("Rahul", "get", "/spending")["total"] == 0 and call("Anu", "get", "/splits") == []


def test_old_bills_are_carried_over_once(call, fam):
    o = order(call, fam)
    db.run("UPDATE orders SET bill=500 WHERE id=?", o["id"])
    db.init()
    db.init()
    assert call("Rahul", "get", "/spending")["total"] == 500
    assert call("Stranger", "get", "/spending")["total"] == 0


def test_a_monthly_list_waits_for_a_yes_every_time(call, fam):
    body = {"for_id": fam["Mummie"]["id"], "items": [{"item": "Rice", "quantity": "5 kg", "price": 420}], "day": "low"}
    r = call("Rahul", "post", "/repeats", json=body)[0]
    give(fam, days_ago=60)
    give(fam, days_ago=30)
    money.ask_repeats()
    assert not call("Rahul", "get", "/repeats")[0]["due"]  # not on the day it was made
    db.run("UPDATE repeats SET created_at='2020-01-01'")
    money.ask_repeats()
    money.ask_repeats()
    assert call("Rahul", "get", "/repeats")[0]["due"]
    assert call("Rahul", "get", "/needs") == [n for n in call("Rahul", "get", "/needs") if n["status"] == "done"]
    assert db.row("SELECT COUNT(*) n FROM relays WHERE kind='ask'")["n"] == 1
    call("Stranger", "post", f"/repeats/{r['id']}/answer", want=404, json={"yes": True})
    call("Anu", "post", f"/repeats/{r['id']}/answer", json={"yes": True})
    assert [n["item"] for n in call("Rahul", "get", "/needs") if n["status"] == "open"] == ["Rice"]
    call("Rahul", "post", f"/repeats/{r['id']}/answer", want=409, json={"yes": True})


def test_usuals_know_price_and_when_it_runs_out(call, fam):
    give(fam, days_ago=62, price=400)
    give(fam, days_ago=31, price=420)
    u = call("Rahul", "get", "/shop/usuals")[0]
    assert (u["price"], u["every_days"], u["due_in"]) == (420, 31, 0)
    assert [x["item"] for x in call("Rahul", "get", "/shop/search?q=rice")] == ["Rice"]
    assert call("Rahul", "get", "/shop/search?q=oil") == []


def test_wrong_things_swaps_and_waiting(call, fam):
    a = call("Rahul", "post", "/addresses", json={"label": "Home", "text": "12 Station Road", "person_id": fam["Mummie"]["id"]})[0]
    call("Stranger", "delete", f"/addresses/{a['id']}", want=404)
    o = order(call, fam, address_id=a["id"], slot_day="2030-01-02", slot_time="17-18", tell=True)
    assert o["address"]["text"] == "12 Station Road"
    assert "between 5 and 6" in db.row("SELECT text FROM relays")["text"]
    rice, dal = (i["need_id"] for i in o["items"])
    o = call("Rahul", "post", f"/orders/{o['id']}/swap", json={"need_id": rice, "item": "Rice", "quantity": "10 kg", "price": 810})
    assert o["items"][0]["quantity"] == "10 kg"
    o = call("Rahul", "post", f"/orders/{o['id']}/wait/{dal}")
    assert len(o["items"]) == 1 and db.row("SELECT status FROM needs WHERE id=?", dal)["status"] == "open"
    call("Rahul", "post", f"/orders/{o['id']}/problems", json={"need_ids": [rice], "what": "damaged", "want": "again"})
    assert call("Rahul", "get", f"/orders/{o['id']}")["status"] == "arrived"
    assert db.row("SELECT status FROM needs WHERE id=?", rice)["status"] == "open"
    assert not any(x["kind"] == "problem" for x in call("Rahul", "get", "/news")["asks"])
    db.run("UPDATE problems SET created_at='2020-01-01'")
    assert any(x["kind"] == "problem" for x in call("Rahul", "get", "/news")["asks"])


# Leaving, and a week away


def test_leaving_hides_everything_now_and_deletes_it_later(call, fam, web):  # noqa: F811
    db.set_share(fam["Anu"]["id"], "goals", fam["Rahul"]["id"], True)
    db.insert("memories", owner_id=fam["Anu"]["id"], text="Anu likes chai")
    kid = call("Anu", "post", "/family", json={"name": "Chachu", "phone": "+919800000000"})
    code = call("Anu", "post", "/me/leave")["code"]
    assert "Anu" not in [p["name"] for p in call("Rahul", "get", "/family")["people"]]
    call("Rahul", "get", f"/family/{fam['Anu']['id']}", want=404)
    call("Anu", "get", "/me", want=401)
    assert db.person(kid["id"])["invited_by"] != fam["Anu"]["id"]
    people.people_rounds()
    assert db.person(fam["Anu"]["id"])  # still there for a month
    token = web.post("/join", json={"code": code}).json()["token"]
    assert web.get("/memories", headers={"Authorization": f"Bearer {token}"}).json()[0]["text"] == "Anu likes chai"
    db.leave_family(fam["Anu"]["id"])
    db.run("UPDATE people SET leaving='2020-01-01' WHERE id=?", fam["Anu"]["id"])
    people.people_rounds()
    assert not db.person(fam["Anu"]["id"]) and not db.rows("SELECT * FROM memories")


def test_a_break_holds_sharing_back_and_gives_it_back(call, fam):
    r, a = fam["Rahul"]["id"], fam["Anu"]["id"]
    for t in ("goals", "health", "urgent"):
        db.set_share(r, t, a, True)
    call("Rahul", "post", "/me/break")
    assert not db.can_see(a, r, "goals") and db.can_see(a, r, "urgent")
    assert call("Rahul", "get", "/shares")["goals"] == [a]
    call("Rahul", "put", "/shares", json={"topic": "health", "viewer_id": a, "on": False})
    call("Rahul", "delete", "/me/break")
    assert db.can_see(a, r, "goals") and not db.can_see(a, r, "health")


# Someone is hurt


@pytest.fixture
def line(fam, rung, monkeypatch):  # noqa: F811
    judge(monkeypatch)
    for i, n in enumerate(("Mummie", "Rahul", "Anu")):
        db.run("UPDATE people SET phone=?, consent='yes' WHERE id=?", f"+91980000000{i}", fam[n]["id"])
    return rung


def test_trusted_people_are_rung_one_by_one_only_if_turned_on(call, fam, line):
    m = fam["Mummie"]
    order_ = [fam["Anu"]["id"], fam["Rahul"]["id"]]
    call("Rahul", "put", f"/family/{m['id']}/trust", want=403, json={"people": order_, "ring": True})
    call("Mummie", "put", f"/family/{m['id']}/trust", json={"people": order_, "wait": 30, "ring": False})
    tools.raise_alarm(m, "I slipped", tools.trusted(m))
    asyncio.run(brain.ring_trusted())
    assert not line
    call("Mummie", "put", f"/family/{m['id']}/trust", json={"people": order_, "wait": 30, "ring": True})
    for _ in range(3):
        asyncio.run(brain.ring_trusted())
    assert [c["to"] for c in line] == ["+919800000002"]
    db.run("UPDATE alarm_rings SET at='2020-01-01'")
    asyncio.run(brain.ring_trusted())
    assert [c["to"] for c in line] == ["+919800000002", "+919800000001"]
    asyncio.run(brain.ring_trusted())
    assert len(line) == 2


def test_nobody_else_is_rung_once_someone_has_it(call, fam, line):
    m = fam["Mummie"]
    call("Mummie", "put", f"/family/{m['id']}/trust", json={"people": [fam["Rahul"]["id"]], "ring": True})
    tools.raise_alarm(m, "I slipped", tools.trusted(m))
    a = call("Rahul", "get", "/alarms")[0]
    call("Anu", "post", f"/alarms/{a['id']}/coming", want=404, json={"minutes": 10})
    call("Rahul", "post", f"/alarms/{a['id']}/handled")
    asyncio.run(brain.ring_trusted())
    assert not line
    assert call("Rahul", "post", f"/alarms/{a['id']}/coming", json={"minutes": 10})["coming"][0]["person_id"] == fam["Rahul"]["id"]
    assert call("Rahul", "post", f"/alarms/{a['id']}/ok")["ok_at"]


def test_a_medicine_is_asked_about_twice_at_most(fam, line, monkeypatch):
    m = fam["Mummie"]
    med = db.insert("medicines", person_id=m["id"], name="Amlodipine", slots='["night"]', created_at="2020-01-01")
    at = db.now().replace(hour=21, minute=1, second=0, microsecond=0)
    monkeypatch.setattr(db, "now", lambda: at)
    asyncio.run(brain.medicine_calls())
    assert not line  # off until someone turns it on
    db.run("UPDATE people SET med_rings=1 WHERE id=?", m["id"])
    asyncio.run(brain.medicine_calls())
    asyncio.run(brain.medicine_calls())
    assert len(line) == 1 and "Amlodipine" in db.row("SELECT reason FROM calls")["reason"]
    db.run("UPDATE calls SET status='done'")
    monkeypatch.setattr(db, "now", lambda: at + timedelta(minutes=11))
    asyncio.run(brain.medicine_calls())
    asyncio.run(brain.medicine_calls())
    db.run("UPDATE calls SET status='done', touched_at='2020-01-01'")
    asyncio.run(brain.medicine_calls())
    assert len(line) == 2
    db.run("DELETE FROM calls")
    db.run("INSERT INTO med_log VALUES(?,?,'night',1)", med["id"], db.today())
    asyncio.run(brain.medicine_calls())
    assert len(line) == 2


def test_the_second_number_is_tried_once(fam, line):
    db.run("UPDATE people SET phone2='+919811111111' WHERE id=?", fam["Mummie"]["id"])
    db.run("UPDATE families SET quiet_nights=0")
    c = asyncio.run(brain.ring(db.person(fam["Mummie"]["id"]), "Say hello", fam["Rahul"]))
    asyncio.run(brain.try_other_number(c))
    again = db.row("SELECT * FROM calls WHERE second=1")
    assert line[-1]["to"] == "+919811111111" and again["reason"] == "Say hello"
    asyncio.run(brain.try_other_number(again))
    assert len(line) == 2


# Who may know what


def test_a_memory_reaches_only_the_people_picked(call, fam):
    a = fam["Anu"]["id"]
    call("Rahul", "post", "/memories", json={"text": "Papa wants a watch", "who": [a]})
    call("Rahul", "post", "/memories", json={"text": "I am tired", "who": []})
    assert [m["text"] for m in call("Anu", "get", "/memories")] == ["Papa wants a watch"]
    assert call("Mummie", "get", "/memories") == []
    call("Rahul", "post", "/memories", json={"text": "Diwali is at home", "who": ["*"]})
    assert len(call("Mummie", "get", "/memories")) == 1 and call("Stranger", "get", "/memories") == []
    # Picking people for one memory doesn't open the others.
    db.set_share(fam["Rahul"]["id"], "memories", fam["Mummie"]["id"], True)
    assert [m["text"] for m in call("Mummie", "get", "/memories")] == ["Diwali is at home"]


@pytest.mark.parametrize("text", ["My UPI PIN is 4321", "the password is mango", "OTP: 889123", "ATM pin 1234", "Mummie's passcode is 9 9 1"])
def test_secrets_are_refused(call, text):
    call("Rahul", "post", "/memories", want=422, json={"text": text, "who": []})
    assert "error" in asyncio.run(tools.execute(tools.Context(db.row("SELECT * FROM people")), "remember", {"text": text}))


@pytest.mark.parametrize("text", ["Papa lost his hair pin", "Mummie pins flowers in her hair", "Papa forgets passwords", "Pin code of home is in the calendar"])
def test_ordinary_words_are_kept(text):
    assert not db.looks_secret(text)


def test_health_pages_follow_health_sharing(call, fam):
    m = fam["Mummie"]["id"]
    for path in ("bp", "card", "refill"):
        call("Rahul", "get", f"/health/{m}/{path}", want=403)
    db.set_share(m, "health", fam["Rahul"]["id"], True)
    call("Rahul", "post", f"/health/{m}/bp", want=422, json={"upper": 80, "lower": 90})
    r = call("Rahul", "post", f"/health/{m}/bp", json={"upper": 130, "lower": 82})["readings"][0]
    call("Anu", "delete", f"/bp/{r['id']}", want=403)
    card = {"blood": "B+", "born": "1959-02-01", "allergies": "Penicillin", "first": [fam["Anu"]["id"]]}
    db.run("UPDATE people SET phone='+919800000009', joined_at='2020-01-01' WHERE id=?", fam["Anu"]["id"])
    assert call("Rahul", "put", f"/health/{m}/card", json=card)["first"] == [{"id": fam["Anu"]["id"], "name": "Anu", "phone": ""}]
    call("Rahul", "put", f"/health/{m}/card", want=422, json={"born": "2999-01-01"})


def test_bp_note_never_judges_but_warns_when_very_high():
    at = [(db.now() - timedelta(days=i)).isoformat() for i in range(6)]
    down = [{"upper": 128 + i * 4, "lower": 82, "at": at[i]} for i in range(6)]
    assert "come down" in care.bp_note(down)
    assert "few more" in care.bp_note(down[:2])
    assert "112" in care.bp_note([{"upper": 185, "lower": 90, "at": at[0]}, *down])


def test_what_the_doctor_said_stays_with_health(call, fam, monkeypatch):
    e = call("Mummie", "post", "/events", json={"title": "Eye check-up", "starts_at": "2026-01-02T10:00", "person_id": fam["Mummie"]["id"], "kind": "visit"})

    async def reply(*a, **k):
        return {"notes": [{"title": "New spectacles", "detail": ""}], "next_title": "Eye check-up", "next_date": "2099-01-02", "buy": ["Spectacles"]}

    monkeypatch.setattr(sarvam, "chat_json", reply)
    path = f"/events/{e['id']}/notes"
    call("Rahul", "post", path, want=403, json={"said": "x"})
    assert call("Mummie", "post", path, json={"said": "I need new glasses"})["outcome"]["notes"][0]["title"] == "New spectacles"
    assert call("Rahul", "get", f"/events/{e['id']}")["outcome"] is None
    assert call("Rahul", "get", "/needs") == []  # nothing until a tap
    for _ in range(2):
        call("Mummie", "post", path + "/yes", json={"buy": "Spectacles", "next_date": "2099-01-02T10:00"})
    assert len(call("Rahul", "get", "/needs")) == 1
    assert db.row("SELECT COUNT(*) n FROM events WHERE starts_at LIKE '2099%'")["n"] == 1


# Stories and voices


def test_a_story_is_private_until_its_teller_says_yes(call, fam, monkeypatch):
    async def same(text, *a):
        return text

    async def lang(text, fallback):
        return fallback

    monkeypatch.setattr(sarvam, "translate", same)
    monkeypatch.setattr(sarvam, "detect_language", lang)
    judge(monkeypatch, "clearly agree")
    ctx = tools.Context(fam["Mummie"], turn=1)
    asyncio.run(tools.execute(ctx, "save_story", {"title": "Diwali", "story": "Lamps all over the house."}))
    assert call("Rahul", "get", "/clips?kind=story") == []
    ctx.turn, ctx.said = 2, "yes"
    asyncio.run(tools.execute(ctx, "confirm", {"yes": True}))
    c = call("Rahul", "get", "/clips?kind=story")[0]
    assert c["title"] == "Diwali" and call("Stranger", "get", "/clips?kind=story") == []
    call("Rahul", "delete", f"/clips/{c['id']}", want=403)
    call("Stranger", "get", f"/clips/{c['id']}", want=404)


def test_a_story_from_a_phone_call_needs_a_yes_too(fam, monkeypatch):
    c = db.insert("calls", person_id=fam["Mummie"]["id"], channel="phone", status="ended")
    clip = db.insert("clips", person_id=fam["Mummie"]["id"], kind="story", title="School", text="x", language="kn-IN", call_id=c["id"])
    judge(monkeypatch)
    asyncio.run(brain.share_stories(c, "", fam["Mummie"]))
    assert db.row("SELECT viewers FROM clips WHERE id=?", clip["id"])["viewers"] == "[]"
    judge(monkeypatch, "clearly say yes")
    asyncio.run(brain.share_stories(c, "", fam["Mummie"]))
    assert db.row("SELECT viewers FROM clips WHERE id=?", clip["id"])["viewers"] == '["*"]'


# Goals, days, trips and the rest


def test_doing_a_goal_together_shows_only_that_goal(call, fam):
    g = call("Rahul", "post", "/goals", json={"person_id": fam["Rahul"]["id"], "title": "Walk"})[0]
    call("Rahul", "post", "/goals", json={"person_id": fam["Rahul"]["id"], "title": "Sleep early"})
    assert len(call("Rahul", "post", f"/goals/{g['id']}/together")["people"]) == 3
    assert len(call("Rahul", "post", f"/goals/{g['id']}/together")["people"]) == 3
    mine = next(x for x in call("Anu", "get", "/goals") if x["person_id"] == fam["Anu"]["id"])
    assert mine["status"] == "waiting" and len(call("Anu", "get", "/goals")) == 1
    call("Anu", "patch", f"/goals/{mine['id']}", json={"accept": True})
    assert {x["title"] for x in call("Anu", "get", "/goals")} == {"Walk"}


def test_a_paused_goal_isnt_brought_up(call, fam):
    g = call("Mummie", "post", "/goals", json={"person_id": fam["Mummie"]["id"], "title": "Walk"})[0]
    assert "Walk" in brain.situation(fam["Mummie"], [])
    call("Mummie", "post", f"/goals/{g['id']}/pause", json={"until": (db.now() + timedelta(days=2)).date().isoformat()})
    assert "Walk" not in brain.situation(fam["Mummie"], [])
    call("Anu", "post", f"/goals/{g['id']}/pause", want=403, json={"until": ""})


def test_days_come_round_again(call):
    yesterday, soon = db.now() - timedelta(days=1), db.now() + timedelta(days=3)
    for t, d in (("Past", yesterday), ("Soon", soon)):
        call("Rahul", "post", "/days", json={"title": t, "month": d.month, "day": d.day, "year": 1988})
    call("Rahul", "post", "/days", want=422, json={"title": "x", "month": 2, "day": 30})
    found = call("Anu", "get", "/days")
    assert [(d["title"], d["in_days"] <= 7) for d in found] == [("Soon", True), ("Past", False)]
    assert found[1]["in_days"] >= 364 and "Soon" in brain.situation(db.row("SELECT * FROM people WHERE name='Anu'"), [])
    assert call("Stranger", "get", "/days") == []


def test_free_times_show_no_titles(call, fam):
    day = (db.now() + timedelta(days=1)).date().isoformat()
    call("Anu", "post", "/events", json={"title": "Secret party", "starts_at": f"{day}T18:00", "person_id": fam["Anu"]["id"]})
    r = call("Rahul", "get", f"/free?day={day}")
    assert [g["hour"] for g in r["good"]] == [10, 12, 16, 20] and "party" not in json.dumps(r)
    call("Rahul", "get", "/free?day=2026-99-99", want=422)


def test_a_trip(call, fam):
    db.run("UPDATE people SET place='Hubballi' WHERE id=?", fam["Mummie"]["id"])
    call("Rahul", "post", "/trips", want=422, json={"place": "Hubballi", "goes": "2030-01-09", "comes": "2030-01-06"})
    t = call("Rahul", "post", "/trips", json={"place": "Hubballi", "goes": "2030-01-06", "comes": "2030-01-09"})[0]
    call("Anu", "patch", f"/trips/{t['id']}", json={"take": ["Laddu"]})
    call("Anu", "patch", f"/trips/{t['id']}", want=403, json={"goes": "2030-01-05"})
    assert call("Rahul", "post", f"/trips/{t['id']}/tell")[0]["told"]
    assert "Hubballi" in db.row("SELECT text FROM relays WHERE to_id=?", fam["Mummie"]["id"])["text"]


def test_finding_people_by_what_i_call_them(call, fam):
    call("Rahul", "put", f"/who/{fam['Anu']['id']}", json={"relation": "Your sister", "nickname": "Chinni"})
    f = fam["Rahul"]["family_id"]
    assert db.find_person(f, "my sister", fam["Rahul"])["name"] == "Anu"
    assert db.find_person(f, "chinni", fam["Rahul"])["name"] == "Anu"
    assert db.find_person(f, "chinni", fam["Mummie"]) is None


def test_quiet_hours_and_choices(call, monkeypatch):
    s = call("Rahul", "patch", "/settings", json={"quiet": "22:00-07:00", "at_work": "09:00-18:00", "tell": {"calls": False}, "voice": "man", "pace": "slow"})
    assert s["tell"] == {"yes": True, "calls": False, "medicine": True, "chat": False}
    call("Rahul", "patch", "/settings", want=422, json={"quiet": "late"})
    me = db.row("SELECT * FROM people WHERE name='Rahul'")
    monday = db.now().replace(year=2026, month=11, day=2, minute=0)
    for hour, quiet in ((23, True), (3, True), (8, False), (12, True), (19, False)):
        monkeypatch.setattr(db, "now", lambda h=hour: monday.replace(hour=h))
        assert people.is_quiet_now(me) is quiet, hour
    assert config.voice("kn-IN", me) == ("bulbul:v3", "shubh", 0.9)


def test_chat_search_works_without_the_language_service(call, web, heads):  # noqa: F811
    f = db.row("SELECT * FROM people WHERE name='Rahul'")
    for t in ("Bring besan laddu, no raisins", "I am on my way"):
        db.insert("messages", family_id=f["family_id"], sender_id=f["id"], text=t, language="en-IN")
    assert [m["text"] for m in call("Rahul", "post", "/chat/search", json={"question": "which laddu?"})["messages"]] == ["Bring besan laddu, no raisins"]
    assert call("Stranger", "post", "/chat/search", json={"question": "which laddu?"})["messages"] == []


def test_a_family_call(call, fam):
    c = call("Rahul", "post", "/family-call")
    assert any(x["kind"] == "familycall" for x in call("Anu", "get", "/news")["asks"])
    assert not any(x["kind"] == "familycall" for x in call("Rahul", "get", "/news")["asks"])
    assert call("Anu", "post", "/family-call")["call_id"] == c["call_id"]
    call("Stranger", "post", f"/family-call/{c['call_id']}/here", want=404)
    assert len(call("Anu", "post", f"/family-call/{c['call_id']}/here")["inside"]) == 2
    call("Anu", "post", f"/family-call/{c['call_id']}/here?leaving=true")
    call("Rahul", "post", f"/family-call/{c['call_id']}/here?leaving=true")
    assert call("Rahul", "post", "/family-call")["call_id"] != c["call_id"]


def test_the_week_says_only_what_was_shared(call, fam):
    db.insert("calls", person_id=fam["Mummie"]["id"], channel="phone", status="done", summary="Mummie misses the studio.")
    assert call("Rahul", "get", "/week")["calls"] == []
    db.set_share(fam["Mummie"]["id"], "calls", fam["Rahul"]["id"], True)
    assert call("Rahul", "get", "/week")["calls"][0]["calls"] == 1


def test_pal_reads_the_calendar_without_being_given_dates(fam):
    me = fam["Rahul"]
    ctx = tools.Context(db.person(me["id"]))
    look = lambda **dates: asyncio.run(tools.execute(ctx, "see_calendar", dates))  # noqa: E731
    soon = (db.now() + timedelta(days=2)).replace(hour=10, minute=0, second=0, microsecond=0)
    db.insert("events", id="cal1", family_id=me["family_id"], title="Eye check-up", starts_at=soon.isoformat(timespec="minutes"), created_by=me["id"])
    assert [e["title"] for e in look()["events"]] == ["Eye check-up"]
    past = look(from_date="2020-01-01", to_date="2020-01-07")
    assert past["events"] == [] and "opened fine" in past["note"] and past["coming_up_next"][0]["title"] == "Eye check-up"
    assert "error" in look(from_date="next week") and "error" in look(from_date="2026-12-30", to_date="2026-12-01")
