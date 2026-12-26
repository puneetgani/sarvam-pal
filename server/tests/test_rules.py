"""The promises Pal makes: private stays private, and nothing is shared or spent without a yes."""

import json

import pytest
from fastapi.testclient import TestClient

import agent
import api
from pal import brain, config, db, memory, sarvam, tools
from pal import web as shared


def as_(person):
    return {"Authorization": f"Bearer {db.issue_token(person['id'])}"}


@pytest.fixture
def web():
    shared.attempts.clear()
    return TestClient(api.app)  # no lifespan: background rounds stay off


def yes_is(monkeypatch, score):
    async def fake(state, question):
        return score

    monkeypatch.setattr(sarvam, "is_true", fake)


async def test_private_memories_never_reach_anyone_else(fam):
    db.set_share(fam["Rahul"]["id"], "memories", fam["Anu"]["id"], True)
    await memory.remember(fam["Rahul"], "Rahul likes filter coffee", "x")
    await memory.remember(fam["Rahul"], "Birthday surprise for Anu", "x", private=True)
    await memory.remember(fam["Rahul"], "Rahul has a bad knee", "x", category="health")
    assert [m["text"] for m in db.visible_memories(fam["Anu"])] == ["Rahul likes filter coffee"]
    assert len(db.visible_memories(fam["Rahul"])) == 3
    assert db.visible_memories(fam["Mummie"]) == []
    assert db.visible_memories(fam["Stranger"]) == []


async def test_share_needs_an_answer_after_the_question(fam, monkeypatch):
    yes_is(monkeypatch, 0.99)
    ctx = tools.Context(fam["Mummie"], said="I walked today", turn=1)
    await tools.execute(ctx, "offer_to_share", {"with_whom": "Rahul", "update": "Mummie walked"})
    assert "error" in await tools.execute(ctx, "confirm", {"yes": True})  # same turn: she hasn't replied
    assert db.rows("SELECT * FROM relays") == []
    ctx.turn, ctx.said = 2, "Haan, tell him"
    assert "done" in await tools.execute(ctx, "confirm", {"yes": True})
    assert [r["text"] for r in db.rows("SELECT * FROM relays")] == ["Mummie walked"]
    assert "error" in await tools.execute(ctx, "confirm", {"yes": True})  # never twice


async def test_unclear_answer_is_not_a_yes(fam, monkeypatch):
    yes_is(monkeypatch, 0.4)
    ctx = tools.Context(fam["Mummie"], turn=1)
    await tools.execute(ctx, "offer_to_share", {"with_whom": "Rahul", "update": "x"})
    ctx.turn, ctx.said = 2, "hmm, what time is it"
    assert "error" in await tools.execute(ctx, "confirm", {"yes": True})
    assert db.rows("SELECT * FROM relays") == []


async def test_only_the_person_asked_can_approve(fam):
    ctx = tools.Context(fam["Mummie"], turn=1)
    await tools.execute(ctx, "offer_to_share", {"with_whom": "Rahul", "update": "x"})
    action = db.row("SELECT * FROM actions")
    assert "error" in await tools.decide(tools.Context(fam["Rahul"]), action["id"], True)
    assert db.row("SELECT status FROM actions")["status"] == "pending"


async def test_goal_for_someone_else_waits_for_their_yes(fam):
    await tools.execute(tools.Context(fam["Rahul"]), "add_goal", {"for_whom": "Mummie", "title": "walk 20 minutes"})
    assert db.row("SELECT status FROM goals")["status"] == "waiting"
    assert "error" in await tools.execute(tools.Context(fam["Rahul"]), "answer_goal", {"title": "walk", "accept": True})
    await tools.execute(tools.Context(fam["Mummie"]), "answer_goal", {"title": "walk", "accept": True})
    assert db.row("SELECT status FROM goals")["status"] == "active"
    assert (await tools.execute(tools.Context(fam["Mummie"]), "log_goal", {"title": "walk", "done": True}))["days_in_a_row"] == 1


def test_goal_progress_hidden_until_shared(fam):
    g = db.insert("goals", person_id=fam["Mummie"]["id"], from_id=fam["Rahul"]["id"], title="walk", status="active")
    db.run("INSERT INTO checkins VALUES(?,?,1)", g["id"], db.today())
    assert db.visible_goals(fam["Rahul"])[0]["week"] == [None] * 7
    assert db.visible_goals(fam["Anu"]) == []
    db.set_share(fam["Mummie"]["id"], "goals", fam["Rahul"]["id"], True)
    assert db.visible_goals(fam["Rahul"])[0]["streak"] == 1


def test_health_is_closed_by_default(fam, web):
    me, url = as_(fam["Rahul"]), f"/health/{fam['Mummie']['id']}"
    assert web.get(url, headers=me).status_code == 403
    db.set_share(fam["Mummie"]["id"], "health", fam["Rahul"]["id"], True)
    assert web.get(url, headers=me).status_code == 200
    assert web.get(url, headers=as_(fam["Stranger"])).status_code == 404


def test_families_are_sealed_off(fam, web):
    need = db.insert("needs", family_id=fam["Rahul"]["family_id"], item="rice")
    s = as_(fam["Stranger"])
    assert web.get("/needs", headers=s).json() == []
    assert web.patch(f"/needs/{need['id']}", json={"status": "done"}, headers=s).status_code == 404
    assert web.post("/goals", json={"person_id": fam["Rahul"]["id"], "title": "x"}, headers=s).status_code == 404
    assert web.put("/shares", json={"topic": "health", "viewer_id": fam["Rahul"]["id"], "on": True}, headers=s).status_code == 404
    assert web.get("/needs").status_code == 401


def test_invite_code_works_once(fam, web, monkeypatch):
    monkeypatch.setattr(config, "DEMO", False)
    code = web.post("/family", json={"name": "Papa"}, headers=as_(fam["Rahul"])).json()["code"]
    assert web.post("/join", json={"code": code.lower()}).json()["me"]["name"] == "Papa"
    assert web.post("/join", json={"code": code}).status_code == 404


def test_need_cannot_be_taken_twice(fam, web):
    need = db.insert("needs", family_id=fam["Rahul"]["family_id"], item="rice")["id"]
    assert web.patch(f"/needs/{need}", json={"status": "claimed"}, headers=as_(fam["Rahul"])).status_code == 200
    assert web.patch(f"/needs/{need}", json={"status": "claimed"}, headers=as_(fam["Anu"])).status_code == 409


def test_phone_webhook_needs_its_secret(fam, web):
    c = db.insert("calls", person_id=fam["Mummie"]["id"], channel="phone", status="ringing", secret="right")
    body = {"status": "connected", "interaction_transcript": [{"role": "user", "en_text": "Hello"}], "webhook_config": {"metadata": {"secret": "wrong"}}}
    assert web.post(f"/webhooks/samvaad/{c['id']}", json=body).status_code == 404
    body["webhook_config"]["metadata"]["secret"] = "right"
    assert web.post(f"/webhooks/samvaad/{c['id']}", json=body).status_code == 200
    assert json.loads(db.row("SELECT transcript FROM calls")["transcript"]) == [{"who": "them", "text": "Hello"}]


async def test_clash_is_reported_and_bad_input_is_not_fatal(fam):
    ctx = tools.Context(fam["Rahul"])
    await tools.execute(ctx, "add_event", {"title": "Dentist", "date": "2027-01-05", "time": "10:00"})
    r = await tools.execute(ctx, "add_event", {"title": "Bank", "date": "2027-01-05", "time": "11:00"})
    assert r["clashes_with"] == ["Dentist"]
    assert "error" in await tools.execute(ctx, "add_event", {"title": "x", "date": "Thursday", "time": "ten"})
    assert "error" in await tools.execute(ctx, "add_need", {"item": "rice", "for_whom": "Nobody"})


def test_voice_follows_the_script():
    pick = agent.script_language
    assert pick("ನಮಸ್ತೆ", "en-IN") == "kn-IN"
    assert pick("नमस्कार", "mr-IN") == "mr-IN"
    assert pick("OK Rahul, चावल", "en-IN") == "hi-IN"
    assert pick("12, ", "hi-IN") is None


def test_long_text_is_split_without_losing_words():
    text = "One two three. " * 300
    parts = sarvam.split_text(text, 200)
    assert max(map(len, parts)) <= 200
    assert " ".join(parts).split() == text.split()


def test_typed_out_tool_calls_are_caught():
    for text in ['add_need(item="rice")', "<function=add_need>\n<parameter=item>rice", '{"name": "add_need", "arguments": {}}']:
        assert tools.is_leaked_call(text)
    assert not tools.is_leaked_call("ಅಕ್ಕಿಯನ್ನು ಪಟ್ಟಿಗೆ ಸೇರಿಸಿದ್ದೇನೆ. I can confirm that.")


async def test_pal_stays_quiet_rather_than_claim_what_it_did_not_do(fam, monkeypatch):
    async def fake_chat(messages, tools=None, **k):
        return {"content": "I have added rice to the list."}

    monkeypatch.setattr(sarvam, "chat", fake_chat)
    yes_is(monkeypatch, 0.95)
    assert await brain.help_in_chat(fam["Mummie"], "rice is over", "rice is over") is None


async def test_a_secret_never_reaches_the_note(fam, monkeypatch):
    """Even if the model would repeat it: the secret is gone before the note is asked for."""
    seen = []

    async def fake_chat(messages, **k):
        seen.append(messages[-1]["content"])
        return {"content": "Mummie is fine. Mummie is planning a party."}

    async def judge(state, question):
        about = state.split("[[")[1] if "[[" in state else state.split("only this:")[1]
        return 0.9 if "party" in about.split("]]")[0] else 0.05

    monkeypatch.setattr(sarvam, "chat", fake_chat)
    monkeypatch.setattr(sarvam, "is_true", judge)
    turns = [{"who": "them", "text": "I am fine. I am planning a party for Rahul, do not tell anyone."}]
    clean = await brain.without_secrets(turns, "Mummie")
    assert "party" not in clean
    assert await brain.write_note(clean, turns[0]["text"], "Mummie") == "Mummie is fine."
    assert "party" not in seen[0]


def test_notes_and_health_only_come_from_people_who_share(fam, web):
    db.insert("calls", person_id=fam["Mummie"]["id"], channel="app", status="done", summary="Mummie is well.")
    db.insert("medicines", person_id=fam["Mummie"]["id"], name="Amlodipine", slots='["morning"]')
    rahul = as_(fam["Rahul"])

    def seen():
        return len(web.get("/notes", headers=rahul).json()), [h["person_id"] for h in web.get("/health", headers=rahul).json()]

    assert seen() == (0, [fam["Rahul"]["id"]])
    db.set_share(fam["Mummie"]["id"], "calls", fam["Rahul"]["id"], True)
    db.set_share(fam["Mummie"]["id"], "health", fam["Rahul"]["id"], True)
    assert seen() == (1, [fam["Mummie"]["id"], fam["Rahul"]["id"]])


def test_a_scan_and_a_message_open_only_for_the_right_person(fam, web, tmp_path):
    paper = tmp_path / "a.jpg"
    paper.write_bytes(b"scan")
    d = db.insert("documents", person_id=fam["Mummie"]["id"], kind="report", file_path=str(paper))
    r = db.insert("relays", from_id=fam["Mummie"]["id"], to_id=fam["Anu"]["id"], text="Eat on time")
    assert web.get(f"/documents/{d['id']}/scan", headers=as_(fam["Mummie"])).content == b"scan"
    assert web.get(f"/documents/{d['id']}/scan", headers=as_(fam["Rahul"])).status_code == 403
    assert web.get(f"/updates/{r['id']}/speech", headers=as_(fam["Rahul"])).status_code == 404


async def test_pal_never_makes_the_first_call_by_itself(fam, monkeypatch):
    rung = []

    async def ring(person, reason):
        rung.append(person["name"])

    monkeypatch.setattr(brain, "ring", ring)
    who = fam["Mummie"]["id"]
    db.run("UPDATE people SET phone='+910000000000', call_time=?, call_days='daily' WHERE id=?", db.now().strftime("%H:%M"), who)
    db.run("UPDATE families SET quiet_nights=0")
    await api.scheduled_calls()
    assert rung == []
    db.insert("calls", person_id=who, channel="phone", status="done", started_at="2026-01-01T10:00:00+05:30")
    await api.scheduled_calls()
    assert rung == []  # they picked up once, but haven't agreed to be called
    db.run("UPDATE people SET consent='yes' WHERE id=?", who)
    await api.scheduled_calls()
    assert rung == ["Mummie"]
    db.insert("calls", person_id=who, channel="phone", status="done")
    await api.scheduled_calls()
    assert rung == ["Mummie"]  # once a day
