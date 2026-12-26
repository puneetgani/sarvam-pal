import json

import pytest

from pal import db, health, sarvam


@pytest.mark.parametrize(
    ("printed", "slots"),
    [
        ("1-0-0 after food", ["morning"]),
        ("1-0-1 after food x 30 days", ["morning", "night"]),
        ("0-0-1", ["night"]),
        ("1 - 1 - 1", ["morning", "afternoon", "night"]),
        ("½-0-½", ["morning", "night"]),
        ("1/2-0-0", ["morning"]),
        ("1-0-1-1", ["morning", "evening", "night"]),
        ("0-0-10", ["night"]),
        ("before breakfast x 10 days", ["morning"]),
        ("at bedtime", ["night"]),
        ("HS", ["night"]),
        # Not clear enough to guess
        ("once a day", []),
        ("BD", []),
        ("SOS if pain at night", []),
        ("one at night, alternate days", []),
        ("1-0-0-0-1", []),
        ("28-10-2026", []),
        ("28-10-26", []),
        ("", []),
    ],
)
def test_times_come_from_the_printed_notation(printed, slots):
    assert health.slots_from(printed) == slots


def test_medicines_are_copied_from_their_own_line():
    paper = """1. Tab. Amlodipine 5 mg 1-0-0 after food x 30 days

2. Tab. Metformin 500 mg 1-0-1 after food
| 3 | Pantoprazole 40mg | before breakfast |
4. Cap. Becosules once a day"""
    found = [{"name": n} for n in ("Tab. Amlodipine 5 mg", "Metformin", "Pantoprazole", "Cap. Becosules", "Atenolol")]
    assert health.check_medicines(found, paper) == [
        {"name": "Amlodipine", "dose": "5 mg", "printed": "1-0-0 after food x 30 days", "slots": ["morning"]},
        {"name": "Metformin", "dose": "500 mg", "printed": "1-0-1 after food", "slots": ["morning", "night"]},
        {"name": "Pantoprazole", "dose": "40mg", "printed": "before breakfast", "slots": ["morning"]},
        {"name": "Becosules", "dose": "", "printed": "once a day", "slots": []},
    ]


async def test_a_translation_that_changes_a_number_is_not_shown(fam, monkeypatch):
    result = {"title": "", "date": "", "explanation": "BP 142/88", "questions": [], "medicines": []}
    d = db.insert(
        "documents", person_id=fam["Mummie"]["id"], kind="report", uploaded_by=fam["Mummie"]["id"], language="kn-IN", status="ready", result=json.dumps(result)
    )

    async def wrong(text, source, target):
        return "BP 124/88"

    monkeypatch.setattr(sarvam, "translate", wrong)
    assert (await health.view_in(d, "en-IN"))["result"]["explanation"] == "BP 142/88"

    db.run("DELETE FROM translations")

    async def right(text, source, target):
        return "The blood pressure is 142/88"

    monkeypatch.setattr(sarvam, "translate", right)
    assert (await health.view_in(d, "en-IN"))["result"]["explanation"] == "The blood pressure is 142/88"


def test_results_are_copied_from_their_own_row():
    paper = """| Test | Result | Unit | Usual range |
|---|---|---|---|
| Mean Cell Haemoglobin | 29 | pg | 27 - 32 |
| Haemoglobin | 12.4 | g/dL | 13.0 - 17.0 |
| Vitamin D (25-OH) | 18 | ng/mL | 30 to 100 |
| Platelets | 2,50,000 | /uL | 1,50,000 - 4,10,000 |
| LDL | 142 | mg/dL | < 100 |
| Creatinine | 0.9 | 1.4 | 0.7 - 1.3 |
| Blood group | O+ | | |
| Pus cells | 2-3 | /hpf | 0 - 5 |
HDL: 38 mg/dL (40 - 60)"""
    names = ["Haemoglobin", "Vitamin D", "Platelets", "LDL", "Creatinine", "Blood group", "Pus cells", "Iron"]
    got = health.check_readings([{"name": n, "about": "x"} for n in names], paper)
    assert [(r["name"], r["value"], r["usual"], r["side"]) for r in got] == [
        ("Haemoglobin", "12.4", "13.0 to 17.0", "low"),
        ("Vitamin D", "18", "30 to 100", "low"),
        ("Platelets", "250000", "150000 to 410000", ""),
        ("LDL", "142", "up to 100", "high"),
    ]  # two results in a row, a result that is itself a range, and a test that isn't there are all left out


def test_a_scanned_table_is_read_row_by_row():
    scan = (
        "<table><tr><td>Test</td><td>Result</td><td>Unit</td><td>Reference range</td></tr>"
        "<tr><td>HbA1c</td><td>6.9</td><td>%</td><td>4.0 - 5.6</td></tr>"
        '<tr><td colspan="1">Total Cholesterol</td><td>176</td><td>mg/dL</td><td>&lt; 200</td></tr></table>'
    )
    got = health.check_readings([{"name": n, "about": "x"} for n in ["HbA1c", "Total Cholesterol"]], health.as_rows(scan))
    assert [(r["value"], r["usual"], r["side"]) for r in got] == [("6.9", "4.0 to 5.6", "high"), ("176", "up to 200", "")]


def test_table_cells_do_not_run_together():
    paper = "| Moxifloxacin 0.5% eye drops | 1 drop, 4 times a day |  | 7 days |"
    assert health.check_medicines([{"name": "Moxifloxacin"}], paper)[0]["printed"] == "eye drops, 1 drop, 4 times a day, 7 days"
