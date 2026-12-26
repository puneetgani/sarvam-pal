"""From a discharge summary to medicines, visits and care at home."""

import json
from datetime import date

import pytest
from fastapi.testclient import TestClient

import api
from pal import brain, db, health, paper, plan, sarvam
from pal import web as shared

PAPER = """## Patient and admission details
   Field | Details
  Admitted | 24 Dec 2026, 8:00 AM
  Discharged | 25 Dec 2026, 11:00 AM
  Discharge type | Routine, to home with attendant

The patient takes Metformin for diabetes.
the anterior chamber shows mild (1+) cells, and the lens implant is well centred.

## Discharge medicines
   Medicine | Dose | Duration
  Moxifloxacin 0.5% eye drops | 1 drop, right eye, 4 times a day | 7 days
  Prednisolone acetate 1% eye drops | 1 drop, right eye: 4 times a day in week 1, 3 times in week 2, twice in week 3, once in week 4 | 4 weeks, then stop
  Nepafenac 0.1% eye drops | 1 drop, right eye, 3 times a day | 4 weeks
  Paracetamol 500 mg tablet | 1 tablet if needed for pain, at least 6 hours apart, maximum 4 a day | Up to 3 days
  Metformin 500 mg tablet | 1 tablet twice a day with food | Continue as before
  Telmisartan 40 mg tablet | 1 tablet once a day | Continue as before

## Instructions for the patient
- Do not rub or press the eye. Wear the eye shield at night for 1 week.

3 / 4

---

• Do not swim for 4 weeks.

## When to seek urgent care
Come to the hospital immediately for any of these:
• Sudden drop in vision
- Injury to the operated eye

## Follow-up

   Visit | Date | Purpose
  First review | 1 Jan 2027 | Vision, eye pressure and wound check
  Second review | 22 Jan 2027 | Inflammation check, end of drops"""
NAMES = ["Moxifloxacin 0.5% eye drops", "Prednisolone acetate 1% eye drops", "Nepafenac", "Paracetamol 500 mg tablet", "Metformin 500 mg tablet", "Telmisartan"]
NOTED = {
    "follow_ups": [
        {"title": "First review", "date": "1 Jan 2027"},
        {"title": "Second review", "date": "22 Jan 2027"},
        {"title": "Third review", "date": "1 Jan 2027"},  # not a visit on the paper
        {"title": "First review", "date": "2 Jan 2027"},  # not a date on the paper
    ],
    "care": ["Wear the eye shield at night for 1 week.", "Drink warm water."],
    "warnings": ["Sudden drop in vision", "Fever"],
    "concerns": [
        {"title": "Mild cells", "why": "Some inflammation.", "quote": "the anterior chamber shows mild (1+) cells"},
        {"title": "Made up", "why": "x", "quote": "severe infection"},
    ],
}


@pytest.fixture
def web(monkeypatch):
    shared.attempts.clear()
    monkeypatch.setattr(db, "today", lambda: "2026-12-26")
    return TestClient(api.app)


@pytest.fixture
def heads(fam):
    return {n: {"Authorization": f"Bearer {db.issue_token(p['id'])}"} for n, p in fam.items()}


@pytest.fixture
def doc(fam):
    result = {"title": "Discharge summary", "date": "25 Dec 2026", "explanation": "x", "questions": [], "readings": []} | plan.check(NOTED, PAPER)
    result["medicines"] = health.check_medicines([{"name": n} for n in NAMES], PAPER)
    db.set_share(fam["Mummie"]["id"], "health", fam["Rahul"]["id"], True)
    return db.insert(
        "documents",
        file_path="none.pdf",
        person_id=fam["Mummie"]["id"],
        kind="discharge",
        uploaded_by=fam["Rahul"]["id"],
        status="ready",
        result=json.dumps(result),
        paper=PAPER,
    )


@pytest.mark.parametrize(
    ("printed", "times", "days"),
    [
        ("1 drop, right eye, 4 times a day 7 days", 4, 7),
        ("1 tablet twice a day with food Continue as before", 2, None),
        ("once daily for 2 weeks", 1, 14),
        ("BD x 5 days", 2, 5),
        ("1 tab T.D.S.", 3, None),
        ("for 1 day", None, 1),
        ("twice a day, then once a day", None, None),
        ("6 times a day", None, None),
        ("5 days, then 10 days", None, None),
    ],
)
def test_how_often_and_how_long_are_read_by_rule(printed, times, days):
    u = plan.usage(printed)
    assert (u["times"], u["days"]) == (times, days)


def test_a_dose_that_goes_down_each_week():
    assert plan.by_week("4 times a day in week 1, 3 times in week 2, twice in week 3, once in week 4") == [4, 3, 2, 1]
    assert plan.by_week("4 times a day in week 1, twice in week 3") == []  # week 2 is missing, so a person sorts it out


@pytest.mark.parametrize("printed", ["1 Jan 2027", "1st January, 2027", "Jan 1, 2027", "01/01/2027", "01-01-2027", "2027-01-01", "1-Jan-2027"])
def test_dates_as_papers_print_them(printed):
    assert plan.read_date(printed) == date(2027, 1, 1)


def test_only_what_is_printed_is_kept():
    got = plan.check(NOTED, PAPER)
    assert [(v["title"], v["date"], v["about"]) for v in got["follow_ups"]] == [
        ("First review", "2027-01-01", "Vision, eye pressure and wound check"),
        ("Second review", "2027-01-22", "Inflammation check, end of drops"),
    ]
    # The model pointed at one line of each list. The rest is copied by code, over the page break too.
    assert got["care"] == ["Do not rub or press the eye.", "Wear the eye shield at night for 1 week.", "Do not swim for 4 weeks."]
    assert got["warnings"] == ["Sudden drop in vision", "Injury to the operated eye"]
    assert [c["title"] for c in got["concerns"]] == ["Mild cells"]


def test_warning_signs_are_found_even_if_the_model_misses_them():
    got = plan.check(NOTED | {"warnings": []}, PAPER)
    assert got["warnings"] == ["Sudden drop in vision", "Injury to the operated eye"]
    assert plan.check(NOTED | {"warnings": []}, "## Advice\n- Rest well\n- Drink water")["warnings"] == []


def test_the_plan_to_look_over(fam, doc, web, heads):
    db.insert("medicines", person_id=fam["Mummie"]["id"], name="Amlodipine", slots='["morning"]')
    db.insert("medicines", person_id=fam["Mummie"]["id"], name="metformin", slots='["morning"]')
    p = web.get(f"/documents/{doc['id']}/plan", headers=heads["Rahul"]).json()
    m = {x["name"]: x for x in p["medicines"]}
    assert p["start"] == "2026-12-25"  # the day of discharge, not of admission or the paper's "Discharge type" row
    assert m["Moxifloxacin"]["dose"] == "0.5%, 1 drop, right eye"
    assert m["Moxifloxacin"]["courses"] == [{"slots": ["morning", "afternoon", "evening", "night"], "times": 4, "starts": "2026-12-25", "ends": "2026-12-31"}]
    assert [(c["times"], c["slots"], c["starts"], c["ends"]) for c in m["Prednisolone acetate"]["courses"]] == [
        (4, ["morning", "afternoon", "evening", "night"], "2026-12-25", "2026-12-31"),
        (3, ["morning", "afternoon", "night"], "2027-01-01", "2027-01-07"),
        (2, ["morning", "night"], "2027-01-08", "2027-01-14"),
        (1, [], "2027-01-15", "2027-01-21"),
    ]
    assert m["Paracetamol"]["if_needed"] and m["Paracetamol"]["courses"][0]["ends"] == "2026-12-27"
    # The line in the medicines table, not the mention in the history. "Continue" has no last day.
    assert (m["Metformin"]["dose"], m["Metformin"]["food"], m["Metformin"]["on_list"], m["Metformin"]["courses"][0]["ends"]) == (
        "500 mg, 1 tablet",
        "with",
        True,
        "",
    )
    assert m["Telmisartan"]["courses"][0]["slots"] == []  # once a day, but when? The paper doesn't say
    assert p["not_on_paper"] == ["Amlodipine"]
    assert [c["ends"] for c in p["care"]] == ["", "2026-12-31", "2027-01-21"]


def test_putting_the_plan_in_place(fam, doc, web, heads):
    path = f"/documents/{doc['id']}/plan"
    course = lambda slots, starts="2026-12-25", ends="": {"slots": slots, "starts": starts, "ends": ends}  # noqa: E731
    body = {
        "medicines": [
            {"name": "Prednisolone", "courses": [course(["morning", "night"], ends="2026-12-31"), course(["night"], "2027-01-01", "2027-01-07")]},
            {"name": "Paracetamol", "note": "if needed for pain", "if_needed": True, "courses": [course([], ends="2026-12-27")]},
            {"name": "Old one", "courses": [course(["morning"], "2026-12-01", "2026-12-20")]},
        ],
        "visits": [{"title": "First review", "starts_at": "2027-01-01T10:30:00+05:30"}],
        "care": [{"text": "Wear the eye shield at night for 1 week.", "ends": "2026-12-31"}],
    }
    assert web.post(path, json=body, headers=heads["Anu"]).status_code == 403  # nobody shared their health with Anu
    empty = {"medicines": [{"name": "Telmisartan", "courses": [course([])]}]}
    assert web.post(path, json=empty, headers=heads["Rahul"]).status_code == 422
    assert web.post(path, json=body, headers=heads["Rahul"]).status_code == 200
    assert web.post(path, json=body, headers=heads["Rahul"]).status_code == 409  # tapping twice adds nothing twice

    h = web.get(f"/health/{fam['Mummie']['id']}", headers=heads["Rahul"]).json()
    assert [(m["name"], len(m["slots"])) for m in h["medicines"]] == [("Prednisolone", 2), ("Paracetamol", 0)]
    assert [(m["name"], m["starts"]) for m in h["later"]] == [("Prednisolone", "2027-01-01")]
    assert h["care"][0]["text"].startswith("Wear the eye shield")
    e = db.row("SELECT * FROM events WHERE title='First review'")
    assert (e["kind"], e["person_id"], e["starts_at"]) == ("visit", fam["Mummie"]["id"], "2027-01-01T10:30+05:30")
    assert "wound" not in json.dumps(e)  # the whole family sees the calendar

    said = brain.situation(db.person(fam["Mummie"]["id"]), [])
    assert "only if needed. On the paper: if needed for pain" in said and "Wear the eye shield" in said and "Sudden drop in vision" in said
    assert "Sudden drop in vision" not in brain.situation(db.person(fam["Anu"]["id"]), [])


async def test_answers_stay_on_the_paper(fam, doc, monkeypatch):
    replies = []

    async def reply(system, user, schema, tries=3):
        return replies.pop(0)

    monkeypatch.setattr(sarvam, "chat_json", reply)
    me = db.person(fam["Rahul"]["id"])
    good = {"answer": "For 7 days.", "quotes": ["1 drop, right eye, 4 times a day | 7 days", "for 9 days"], "warning": ""}
    replies[:] = [{"answer": "For 97 days.", "quotes": [], "warning": ""}, good]
    got = await paper.ask(doc, me, "How long are the drops?")
    assert got["answer"] == "For 7 days." and got["quotes"] == ["1 drop, right eye, 4 times a day | 7 days"]

    replies[:] = [{"answer": "Take 97.", "quotes": [], "warning": "sudden drop in vision."}] * 2
    got = await paper.ask(doc, me, "Vision went dark")
    assert got["answer"] == paper.UNSURE and got["warning"] == "Sudden drop in vision"
    assert len(paper.history(doc["id"], me["id"])) == 2 and not paper.history(doc["id"], fam["Mummie"]["id"])  # only I see what I asked


def test_deleting_the_paper_deletes_the_questions(fam, doc, web, heads):
    db.insert("paper_chat", document_id=doc["id"], person_id=fam["Rahul"]["id"], question="q", answer="a", language="en-IN")
    assert web.get(f"/documents/{doc['id']}/chat", headers=heads["Anu"]).status_code == 403
    assert len(web.get(f"/documents/{doc['id']}/chat", headers=heads["Rahul"]).json()) == 1
    web.delete(f"/documents/{doc['id']}", headers=heads["Rahul"])
    assert not db.rows("SELECT * FROM paper_chat")


def test_a_person_can_put_the_medicines_and_visits_right(fam, doc, web, heads):
    got = web.get(f"/documents/{doc['id']}", headers=heads["Rahul"]).json()["result"]
    meds = [{k: m[k] for k in ("name", "dose", "printed")} for m in got["medicines"]]
    fixed = [meds[0], {"name": "Timolol", "dose": "0.5%", "printed": "1 drop, twice a day, 7 days"}]
    r = web.patch(f"/documents/{doc['id']}", headers=heads["Rahul"], json={"medicines": fixed, "visits": [{"title": "Review", "date": "2027-01-03"}]})
    assert r.status_code == 200, r.text
    now = r.json()["result"]
    assert now["medicines"][0] == got["medicines"][0]  # left alone, so not marked
    assert now["medicines"][1]["corrected"] and len(now["medicines"]) == 2
    assert now["follow_ups"] == [{"title": "Review", "date": "2027-01-03", "about": ""}]
    p = plan.suggest(db.row("SELECT * FROM documents WHERE id=?", doc["id"]))
    assert p["medicines"][1]["corrected"] and p["medicines"][1]["courses"][0]["slots"] == ["morning", "night"]
    assert "Timolol" in paper.corrections(health.EMPTY | json.loads(db.row("SELECT * FROM documents WHERE id=?", doc["id"])["result"]))
    assert web.patch(f"/documents/{doc['id']}", headers=heads["Rahul"], json={"medicines": [{"name": " "}]}).status_code == 422
