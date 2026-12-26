"""The rules behind the newer pages: consent to calls, who hears what, and signing in by phone."""

import asyncio
import json
import sqlite3
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

import api
from pal import brain, config, db, sarvam, tools
from pal import web as shared
from routes import family as family_routes
from routes import signin

PHONE = "+919800000000"


@pytest.fixture
def web():
    shared.attempts.clear()
    return TestClient(api.app)


@pytest.fixture
def heads(fam):
    return {n: {"Authorization": f"Bearer {db.issue_token(p['id'])}"} for n, p in fam.items()}


@pytest.fixture
def rung(monkeypatch):
    """Phone calls that would have been made."""
    made = []

    async def call(to, language, greeting, variables, webhook):
        made.append({"to": to, "greeting": greeting, "context": variables["context"]})
        return "attempt"

    async def same(text, *a):
        return text

    monkeypatch.setattr(sarvam, "phone_call", call)
    monkeypatch.setattr(sarvam, "translate", same)
    return made


def judge(monkeypatch, *answers):
    """Yes to any question containing one of these words."""

    async def fake(state, question):
        return 0.95 if any(a in question for a in answers) else 0.02

    monkeypatch.setattr(sarvam, "is_true", fake)


def invited(fam, web, heads, name="Chachu", phone=PHONE):
    return web.post("/family", json={"name": name, "phone": phone, "language": "hi-IN"}, headers=heads["Rahul"]).json()


def test_an_older_database_gains_the_new_columns(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA", tmp_path / "old")
    (tmp_path / "old").mkdir()
    con = sqlite3.connect(tmp_path / "old" / "pal.db")
    con.executescript(db.SCHEMA)
    con.execute("INSERT INTO families(id, name, created_at) VALUES('f', 'Old', 'x')")
    con.commit()
    con.close()
    db.init()
    db.init()
    assert db.family_row("f")["quiet_nights"] == 1


async def test_a_no_on_the_first_call_is_final(fam, web, heads, rung, monkeypatch):
    p = db.person(invited(fam, web, heads)["id"])
    await brain.ring(p, "", fam["Rahul"])
    assert "AI helper" in rung[0]["greeting"] and "Rahul asked me" in rung[0]["greeting"]
    assert "first call" in rung[0]["context"] and "Family calendar" not in rung[0]["context"]
    db.run("UPDATE calls SET status='ended', transcript=?", json.dumps([{"who": "them", "text": "No, please do not call me"}]))
    judge(monkeypatch, "say no to calls")
    await brain.finish(db.row("SELECT * FROM calls"))
    assert db.person(p["id"])["consent"] == "no"
    assert db.row("SELECT transcript, summary FROM calls") == {"transcript": "[]", "summary": ""}
    with pytest.raises(tools.ToolError):
        await brain.ring(db.person(p["id"]))
    assert web.post("/calls/phone", json={"person_id": p["id"]}, headers=heads["Rahul"]).status_code == 409
    assert len(rung) == 1


async def test_nothing_is_kept_from_a_call_nobody_agreed_to(fam, web, heads, monkeypatch):
    p = invited(fam, web, heads)
    c = db.insert("calls", person_id=p["id"], channel="phone", status="ended", transcript=json.dumps([{"who": "them", "text": "Who is this?"}]))
    judge(monkeypatch)
    await brain.finish(c)
    assert db.person(p["id"])["consent"] == ""
    assert db.row("SELECT transcript FROM calls")["transcript"] == "[]"


async def test_planned_calls_ring_once_and_never_late_or_at_night(fam, web, heads, rung, monkeypatch):
    p = invited(fam, web, heads)
    noon = db.now().replace(hour=12, minute=0, second=0, microsecond=0) + timedelta(days=1)
    url, me = "/planned-calls", heads["Rahul"]
    assert web.post(url, json={"person_id": p["id"], "at": noon.replace(hour=23).isoformat()}, headers=me).status_code == 409
    assert web.post(url, json={"person_id": p["id"], "at": noon.isoformat()}, headers=heads["Stranger"]).status_code == 404
    assert web.post(url, json={"person_id": p["id"], "at": noon.isoformat()}, headers=me).status_code == 200
    await family_routes.ring_planned()
    assert rung == []
    monkeypatch.setattr(db, "now", lambda: noon + timedelta(minutes=1))
    await family_routes.ring_planned()
    await family_routes.ring_planned()
    assert len(rung) == 1
    db.insert("planned_calls", person_id=p["id"], asked_by=fam["Rahul"]["id"], at=(noon - timedelta(hours=3)).isoformat())
    await family_routes.ring_planned()
    assert len(rung) == 1


async def test_the_monthly_limit_on_paid_calls_holds(fam, web, heads, rung):
    p = db.person(invited(fam, web, heads)["id"])
    web.patch("/settings", json={"call_limit": 1}, headers=heads["Rahul"])
    await brain.ring(p)
    with pytest.raises(tools.ToolError):
        await brain.ring(p)
    assert len(rung) == 1


def test_an_invitation_can_be_seen_turned_down_and_taken_back(fam, web, heads):
    p = invited(fam, web, heads)
    look = web.post("/join/look", json={"code": p["code"]}).json()
    assert look["from"]["name"] == "Rahul" and "phone" not in json.dumps(look)
    assert web.post("/join/decline", json={"code": p["code"]}).status_code == 200
    assert db.person(p["id"]) is None
    p = invited(fam, web, heads)
    assert web.delete(f"/family/{p['id']}", headers=heads["Anu"]).status_code == 403
    assert web.delete(f"/family/{p['id']}", headers=heads["Rahul"]).status_code == 200
    assert web.delete(f"/family/{fam['Anu']['id']}", headers=heads["Rahul"]).status_code == 403


def test_signing_in_by_phone(fam, web, heads, monkeypatch):
    p = invited(fam, web, heads)
    monkeypatch.setattr(config, "DEMO", False)
    assert web.get("/signin").json() == {"codes": "off"}
    assert web.post("/signin/start", json={"phone": PHONE}).status_code == 503
    sent = []

    async def text(to, words):
        sent.append(words[:6])

    monkeypatch.setattr(signin, "text_message", text)
    monkeypatch.setattr(config, "TWILIO", {"sid": "a", "token": "b", "from": "c"})
    assert web.post("/signin/start", json={"phone": PHONE}).json() == {"codes": "sms"}
    assert web.post("/signin/start", json={"phone": PHONE}).status_code == 429
    assert sent[0] not in json.dumps(db.rows("SELECT * FROM phone_codes"))  # only its hash is stored
    wrong = "000000" if sent[0] != "000000" else "111111"
    assert web.post("/signin/check", json={"phone": PHONE, "code": wrong}).status_code == 422
    ok = web.post("/signin/check", json={"phone": PHONE, "code": sent[0]}).json()
    assert [x["name"] for x in ok["people"]] == ["Chachu"]
    assert web.post("/signin/check", json={"phone": PHONE, "code": sent[0]}).status_code == 410  # once
    assert web.post("/signin/as", json={"proof": ok["proof"], "person_id": fam["Anu"]["id"]}).status_code == 404
    token = web.post("/signin/as", json={"proof": ok["proof"], "person_id": p["id"]}).json()["token"]
    assert web.get("/me", headers={"Authorization": f"Bearer {token}"}).json()["name"] == "Chachu"
    assert web.post("/signin/as", json={"proof": ok["proof"], "person_id": p["id"]}).status_code == 410


def test_five_wrong_codes_end_it(web, monkeypatch):
    db.insert("phone_codes", phone=PHONE, code_hash=db.hash_token(PHONE + "123456"))
    for _ in range(5):
        assert web.post("/signin/check", json={"phone": PHONE, "code": "000000"}).status_code == 422
    assert web.post("/signin/check", json={"phone": PHONE, "code": "123456"}).status_code == 410


async def test_an_alarm_goes_at_once_only_to_people_chosen_ahead(fam, web, heads):
    ctx = tools.Context(fam["Mummie"], said="I slipped", turn=1)
    await tools.execute(ctx, "call_for_help", {"what_happened": "I slipped"})
    assert db.rows("SELECT * FROM alarms") == []  # nobody was chosen, so Pal asks first
    assert db.row("SELECT kind FROM actions")["kind"] == "alarm"
    db.set_share(fam["Mummie"]["id"], "urgent", fam["Rahul"]["id"], True)
    await tools.execute(ctx, "call_for_help", {"what_happened": "I slipped"})
    a = web.get("/alarms", headers=heads["Rahul"]).json()[0]
    assert web.get("/alarms", headers=heads["Anu"]).json() == []
    assert web.get(f"/alarms/{a['id']}", headers=heads["Anu"]).status_code == 404
    assert web.post(f"/alarms/{a['id']}/handled", headers=heads["Rahul"]).json()["handled_by"]["name"] == "Rahul"
    assert not any(x["kind"] == "alarm" for x in web.get("/news", headers=heads["Rahul"]).json()["asks"])


async def test_a_question_about_me_reaches_nobody_until_i_answer(fam, web, heads):
    await tools.execute(tools.Context(fam["Mummie"]), "ask_someone", {"whom": "Rahul", "question": "Is Rahul well?"})
    r = db.row("SELECT * FROM requests")
    assert web.get(f"/requests/{r['id']}", headers=heads["Anu"]).status_code == 404
    assert web.get(f"/requests/{r['id']}", headers=heads["Rahul"]).json()["from"]["name"] == "Mummie"
    assert web.post(f"/requests/{r['id']}", json={}, headers=heads["Rahul"]).status_code == 200
    assert db.rows("SELECT * FROM relays") == []
    assert web.post(f"/requests/{r['id']}", json={"text": "Better now"}, headers=heads["Rahul"]).status_code == 404  # once
    web.post("/requests", json={"person_id": fam["Rahul"]["id"], "question": "May I see your reports?"}, headers=heads["Mummie"])
    r = db.row("SELECT * FROM requests WHERE status='waiting'")
    web.post(f"/requests/{r['id']}", json={"share": "health"}, headers=heads["Rahul"])
    assert db.can_see(fam["Mummie"]["id"], fam["Rahul"]["id"], "health")
    assert not db.can_see(fam["Anu"]["id"], fam["Rahul"]["id"], "health")


def test_a_paper_can_be_kept_to_fewer_people(fam, web, heads, tmp_path):
    for n in ("Rahul", "Anu"):
        db.set_share(fam["Mummie"]["id"], "health", fam[n]["id"], True)
    result = {
        "title": "Blood test",
        "date": "",
        "explanation": "x",
        "questions": [],
        "medicines": [],
        "readings": [{"name": "Haemoglobin", "value": "12.4", "usual": "13 to 17", "side": "low", "about": "x"}],
    }
    d = db.insert(
        "documents",
        person_id=fam["Mummie"]["id"],
        kind="report",
        status="ready",
        title="Blood test",
        uploaded_by=fam["Rahul"]["id"],
        file_path=str(tmp_path / "a.jpg"),
        result=json.dumps(result),
    )
    url = f"/documents/{d['id']}"
    assert web.patch(url, json={"only_for": [fam["Mummie"]["id"]]}, headers=heads["Anu"]).status_code == 403
    fixed = web.patch(
        url, json={"only_for": [fam["Mummie"]["id"]], "readings": [{"name": "Haemoglobin", "value": "14.2"}], "checked": True}, headers=heads["Rahul"]
    ).json()
    assert fixed["result"]["readings"][0]["side"] == "" and fixed["checked"]
    assert web.get(url, headers=heads["Anu"]).status_code == 404
    assert web.get(f"/health/{fam['Mummie']['id']}", headers=heads["Anu"]).json()["documents"] == []
    assert web.get(url, headers=heads["Rahul"]).status_code == 200


def test_doctor_questions_follow_health_sharing(fam, web, heads):
    at = (db.now() + timedelta(days=2)).isoformat()
    e = web.post("/events", json={"title": "Eye check-up", "starts_at": at, "person_id": fam["Mummie"]["id"], "kind": "visit"}, headers=heads["Rahul"]).json()
    url = f"/events/{e['id']}"
    assert web.patch(url, json={"questions": ["Why do they water?"]}, headers=heads["Rahul"]).status_code == 403
    assert web.patch(url, json={"questions": ["Why do they water?"]}, headers=heads["Mummie"]).status_code == 200
    assert web.get(url, headers=heads["Rahul"]).json()["questions"] == []
    everyone = web.get(f"/events?start={db.today()}&end=2099-01-01", headers=heads["Rahul"]).json()["events"]
    assert everyone[0]["questions"] == []
    assert web.patch(url, json={"ride_by": fam["Rahul"]["id"]}, headers=heads["Rahul"]).json()["ride_by"] == fam["Rahul"]["id"]
    assert web.patch(url, json={"ride_by": ""}, headers=heads["Rahul"]).json()["ride_by"] is None


def test_a_shop_list_from_sent_to_arrived(fam, web, heads):
    f, me = fam["Rahul"]["family_id"], fam["Rahul"]["id"]
    a, b = (db.insert("needs", family_id=f, item=i, for_id=fam["Mummie"]["id"], added_by=me)["id"] for i in ("Rice", "Dal"))
    body = {"for_id": fam["Mummie"]["id"], "need_ids": [a, b], "tell": True}
    o = web.post("/orders", json=body, headers=heads["Rahul"]).json()
    assert web.post("/orders", json=body, headers=heads["Anu"]).status_code == 409
    assert web.get(f"/orders/{o['id']}", headers=heads["Stranger"]).status_code == 404
    assert "Rice" in db.row("SELECT text FROM relays")["text"]
    assert web.patch(f"/orders/{o['id']}", json={"status": "arrived", "missing": [b]}, headers=heads["Anu"]).json()["status"] == "arrived"
    assert {n["id"]: n["status"] for n in db.rows("SELECT * FROM needs")} == {a: "done", b: "open"}


def test_how_long_things_last_comes_only_from_what_was_bought(fam, web, heads):
    f = fam["Rahul"]["family_id"]
    for ago in (62, 31):
        db.insert("needs", family_id=f, item="Rice", quantity="5 kg", status="done", done_at=(db.now() - timedelta(days=ago)).isoformat())
    db.insert("needs", family_id=f, item="Oil", status="done", done_at=(db.now() - timedelta(days=2)).isoformat())
    usual = web.get("/needs/usual", headers=heads["Rahul"]).json()
    assert [(u["item"], u["every_days"]) for u in usual] == [("Rice", 31)]
    assert len(web.get("/needs/past", headers=heads["Rahul"]).json()["items"]) == 3
    assert web.get("/needs/past", headers=heads["Stranger"]).json()["items"] == []


def test_a_goal_changed_by_someone_else_needs_a_new_yes(fam, web, heads):
    g = db.insert("goals", person_id=fam["Mummie"]["id"], from_id=fam["Rahul"]["id"], title="walk", status="active")
    db.run("INSERT INTO checkins VALUES(?,?,1)", g["id"], db.today())
    url = f"/goals/{g['id']}"
    seen = web.get(url, headers=heads["Rahul"]).json()
    assert seen["weeks"] == [] and seen["total"] == 0  # progress isn't shared
    assert web.get(url, headers=heads["Anu"]).status_code == 404
    assert web.put(url, json={"title": "run"}, headers=heads["Anu"]).status_code == 403
    assert web.put(url, json={"ask_time": "18:00"}, headers=heads["Rahul"]).json()["status"] == "active"
    assert web.put(url, json={"title": "walk 40 minutes"}, headers=heads["Rahul"]).json()["status"] == "waiting"
    assert web.get(url, headers=heads["Mummie"]).json()["weeks"][0]["days"][-1] is True


def test_photos_are_checked_and_stay_in_the_family(fam, web, heads):
    fake = web.post("/chat/photo", files={"file": ("a.jpg", b"<script>", "image/jpeg")}, headers=heads["Anu"])
    assert fake.status_code == 415
    m = web.post("/chat/photo", files={"file": ("a.jpg", b"\xff\xd8\xff\xe0data", "image/jpeg")}, headers=heads["Anu"]).json()
    assert m["photo"] and web.get(f"/chat/{m['id']}/photo", headers=heads["Rahul"]).status_code == 200
    assert web.get(f"/chat/{m['id']}/photo", headers=heads["Stranger"]).status_code == 404


def test_deleting_everything_about_me(fam, web, heads):
    me = fam["Rahul"]["id"]
    db.insert("memories", owner_id=me, text="Rahul likes coffee")
    db.insert("relays", from_id=me, to_id=fam["Anu"]["id"], text="hi")
    db.insert("messages", family_id=fam["Rahul"]["family_id"], sender_id=me, text="hello", language="en-IN")
    n = db.insert("needs", family_id=fam["Rahul"]["family_id"], item="rice", claimed_by=me, status="claimed")
    copy = web.get("/me/export", headers=heads["Rahul"])
    assert "Rahul likes coffee" in copy.text and "token" not in copy.text and "code" not in copy.json()["me"]
    assert web.delete("/me", headers=heads["Rahul"]).status_code == 200
    assert web.get("/me", headers=heads["Rahul"]).status_code == 401
    for t in ("memories", "relays", "messages"):
        assert db.rows(f"SELECT * FROM {t}") == []
    assert db.row("SELECT status FROM needs WHERE id=?", n["id"])["status"] == "open"
    assert db.person(fam["Anu"]["id"])


def test_words_of_calls_go_when_asked_and_notes_stay(fam, web, heads):
    db.insert(
        "calls",
        person_id=fam["Rahul"]["id"],
        channel="app",
        status="done",
        transcript='[{"who":"them","text":"x"}]',
        summary="Note",
        started_at="2026-01-01T10:00:00+05:30",
    )
    web.patch("/settings", json={"keep_days": 30}, headers=heads["Anu"])
    assert db.row("SELECT transcript FROM calls")["transcript"] != "[]"  # Anu's choice is about Anu
    web.patch("/settings", json={"keep_days": 30}, headers=heads["Rahul"])
    assert db.row("SELECT transcript, summary FROM calls") == {"transcript": "[]", "summary": "Note"}


def test_past_calls_hide_what_was_not_shared(fam, web, heads):
    db.insert("calls", person_id=fam["Mummie"]["id"], channel="phone", status="no_answer", asked_by=fam["Rahul"]["id"])
    db.insert("calls", person_id=fam["Mummie"]["id"], channel="phone", status="done", summary="Private", asked_by=fam["Rahul"]["id"])
    mine = web.get("/past-calls", headers=heads["Rahul"]).json()
    assert len(mine) == 2 and "Private" not in json.dumps(mine)
    assert web.get("/past-calls", headers=heads["Anu"]).json() == []


def test_the_family_chat_reaches_someone_on_the_phone(fam):
    m = db.insert("messages", family_id=fam["Rahul"]["family_id"], sender_id=fam["Rahul"]["id"], text="I reach on Friday", language="en-IN")
    assert m["text"] in brain.situation(fam["Mummie"], [])
    db.issue_token(fam["Mummie"]["id"])
    assert m["text"] not in brain.situation(db.person(fam["Mummie"]["id"]), [])  # they can read it themselves


def test_drafts_and_unsending(fam, web, heads):
    to = [fam["Mummie"]["id"]]
    sent = web.post("/messages", json={"to": to, "text": "On my way"}, headers=heads["Rahul"]).json()
    assert web.delete(f"/sent/{sent[0]['id']}", headers=heads["Anu"]).status_code == 409
    assert web.delete(f"/sent/{sent[0]['id']}", headers=heads["Rahul"]).json() == []
    family_routes.drafts["d"] = {"owner": fam["Rahul"]["id"], "text": "x", "language": "en-IN"}
    assert web.get("/drafts/d/speech", headers=heads["Anu"]).status_code == 404


def test_reminders_reach_the_app_and_the_phone(fam, web, heads):
    at = (db.now() + timedelta(days=1)).replace(hour=10, minute=0).isoformat()
    body = {"title": "Eye check-up", "starts_at": at, "person_id": fam["Mummie"]["id"], "remind": "day"}
    e = web.post("/events", json=body, headers=heads["Rahul"]).json()
    heard = lambda n: "Remind them of these\n- Eye check-up, tomorrow at 10:00" in brain.situation(db.person(fam[n]["id"]), [])  # noqa: E731
    assert heard("Mummie") and not heard("Rahul")
    web.patch(f"/events/{e['id']}", json={"ride_by": fam["Rahul"]["id"]}, headers=heads["Rahul"])
    assert heard("Rahul")  # whoever drives needs to know too
    assert any(x["kind"] == "event" for x in web.get("/news", headers=heads["Rahul"]).json()["know"])
    web.patch(f"/events/{e['id']}", json={"remind": "morning"}, headers=heads["Rahul"])
    assert not heard("Mummie")


def test_a_call_pal_never_joined_is_closed_soon(fam, web, heads):
    status = lambda c: db.row("SELECT status FROM calls WHERE id=?", c)["status"]  # noqa: E731
    later = lambda: db.run("UPDATE calls SET touched_at=?", (db.now() - api.QUIET - timedelta(seconds=1)).isoformat(timespec="seconds"))  # noqa: E731
    call = db.insert("calls", person_id=fam["Rahul"]["id"], channel="app", status="live")["id"]
    before = db.row("SELECT touched_at FROM calls WHERE id=?", call)["touched_at"]
    web.post(f"/calls/{call}/end", headers=heads["Anu"])
    assert db.row("SELECT touched_at FROM calls WHERE id=?", call)["touched_at"] == before  # only your own calls

    web.post(f"/calls/{call}/end", headers=heads["Rahul"])
    asyncio.run(api.finish_calls())
    assert status(call) == "live"  # a few seconds for the agent to save the last words
    marked = db.row("SELECT touched_at FROM calls WHERE id=?", call)["touched_at"]
    assert db.now() - api.QUIET < datetime.fromisoformat(marked) <= db.now() - api.QUIET + timedelta(seconds=8)
    later()
    asyncio.run(api.finish_calls())
    assert status(call) == "done"
