"""Fill an empty database with the family from the design.  Run: uv run src/seed.py  (--reset starts over)"""

import asyncio
import json
import sys
from datetime import timedelta

from pal import db, memory


async def main() -> None:
    db.init()
    if "--reset" in sys.argv:
        db.clear()
    if db.row("SELECT 1 FROM families"):
        sys.exit("There is already a family in the database. Use --reset to delete everything and start over.")
    fam = db.insert("families", name="Our family")["id"]
    p = {}
    for name, place, language, color, call, days in [
        ("Mummie", "Hubballi", "kn-IN", "pink", "18:00", "daily"),
        ("Papa", "Hubballi", "kn-IN", "green", "10:00", "sunday"),
        ("Rahul", "Bengaluru", "en-IN", "blue", "", "daily"),
        ("Anu", "Pune", "hi-IN", "lavender", "", "daily"),
        ("Chachu", "", "hi-IN", "yellow", "", "daily"),
    ]:
        x = db.insert_person(fam, name, place, language)
        # Fixed codes so the demo is easy to open. Real invites get random ones.
        db.run(
            "UPDATE people SET color=?, code=?, call_time=?, call_days=?, joined_at=? WHERE id=?",
            color,
            f"DEMO{name.upper()}",
            call,
            days,
            None if name == "Chachu" else db.now_iso(),
            x["id"],
        )
        p[name] = db.person(x["id"])
    ids = {k: v["id"] for k, v in p.items()}
    for owner, topic, viewers in [
        ("Mummie", "calls", ["Rahul", "Anu"]),
        ("Mummie", "goals", ["Rahul", "Anu", "Papa"]),
        ("Mummie", "memories", ["Rahul", "Anu"]),
        ("Papa", "health", ["Rahul", "Anu"]),
        ("Papa", "memories", ["Rahul"]),
        ("Papa", "goals", ["Rahul", "Anu"]),
        ("Rahul", "goals", ["Mummie"]),
        ("Mummie", "urgent", ["Rahul", "Anu"]),
    ]:
        for v in viewers:
            db.set_share(ids[owner], topic, ids[v], True)

    today = db.now().replace(hour=0, minute=0, second=0, microsecond=0)

    def at(day: int, hour: int) -> str:
        return (today + timedelta(days=day, hours=hour)).isoformat(timespec="minutes")

    for who, by, title, ask, status, ago in [
        ("Mummie", "Rahul", "walk 20 minutes", "18:00", "active", [1, 2, 3, 4, 5]),
        ("Rahul", "Mummie", "sleep by 11", "22:30", "active", [1, 2, 4]),
        ("Papa", "Anu", "learn video calls", "", "waiting", []),
    ]:
        g = db.insert("goals", person_id=ids[who], from_id=ids[by], title=title, ask_time=ask, status=status)
        for n in ago:
            db.run("INSERT INTO checkins VALUES(?,?,1)", g["id"], (today - timedelta(days=n)).date().isoformat())
    for who, title, when, place, note, kind in [
        ("Papa", "Eye check-up", at(2, 10), "Hubballi", "", "visit"),
        ("Rahul", "Travel to Hubballi", at(3, 7), "", "Train not booked yet", "event"),
        (None, "Anu's birthday call", at(4, 20), "", "", "event"),
    ]:
        db.insert("events", family_id=fam, person_id=ids.get(who), title=title, starts_at=when, place=place, note=note, kind=kind, created_by=ids["Rahul"])
    for item, qty, who in [("Sona Masoori rice", "5 kg", "Mummie"), ("Toor dal", "1 kg", "Mummie"), ("Filter coffee", "500 g", "Papa")]:
        db.insert("needs", family_id=fam, item=item, quantity=qty, for_id=ids[who], added_by=ids[who])
    db.insert("needs", family_id=fam, item="Diyas", quantity="2 dozen", for_id=ids["Mummie"], added_by=ids["Mummie"], claimed_by=ids["Anu"], status="claimed")
    for item, qty, who, by, ago in [
        ("Cooking oil", "1 litre", "Mummie", "Papa", 41),
        ("Cooking oil", "1 litre", "Mummie", "Anu", 9),
        ("Milk powder", "500 g", "Mummie", "Rahul", 55),
        ("Milk powder", "500 g", "Mummie", "Rahul", 25),
        ("Phone recharge", "", "Papa", "Rahul", 12),
    ]:
        day = (today - timedelta(days=ago)).isoformat()
        db.insert(
            "needs", family_id=fam, item=item, quantity=qty, for_id=ids[who], added_by=ids[who], claimed_by=ids[by], status="done", created_at=day, done_at=day
        )
    db.insert("requests", owner_id=ids["Rahul"], asker_id=ids["Mummie"], question="Is Rahul well?")
    db.insert(
        "goals",
        person_id=ids["Rahul"],
        from_id=ids["Anu"],
        title="call home twice a week",
        often="2 a week",
        ask_time="20:00",
        note="Mummie never says it, but she waits for your calls.",
    )
    for name, dose, slots, taken in [("Amlodipine", "5 mg", ["morning"], ["morning"]), ("Metformin", "500 mg", ["morning", "night"], ["morning"])]:
        m = db.insert("medicines", person_id=ids["Papa"], name=name, dose=dose, slots=json.dumps(slots))
        for s in taken:
            db.run("INSERT INTO med_log VALUES(?,?,?,1)", m["id"], db.today(), s)
    db.insert(
        "calls",
        person_id=ids["Mummie"],
        channel="phone",
        status="done",
        summary="Mummie is well and walked for fifteen minutes. The rice has run out.",
        needed=json.dumps(["Get 5 kg of rice"]),
    )
    db.insert("relays", from_id=ids["Mummie"], to_id=ids["Rahul"], text="I walked today. 5 days in a row.")
    for name, text, language in [("Mummie", "ಅಕ್ಕಿ ಮುಗಿದಿದೆ, ಯಾರಾದರೂ ತರುತ್ತೀರಾ?", "kn-IN"), ("Anu", "मैं दिवाली पर घर आ रही हूँ", "hi-IN")]:
        db.insert("messages", family_id=fam, sender_id=ids[name], text=text, language=language)

    from api import translate_for_family

    for m in db.rows("SELECT * FROM messages"):
        await translate_for_family(m)
    for name, text, private, category in [
        ("Mummie", "Mummie likes Sona Masoori rice", False, "general"),
        ("Papa", "Papa prefers morning visits", False, "health"),
        ("Rahul", "Rahul promised to come home for Diwali", False, "general"),
        ("Rahul", "Birthday surprise for Anu", True, "general"),
        ("Rahul", "Rahul had a fever last week and is better now", False, "health"),
    ]:
        await memory.remember(p[name], text, "Told Pal", private, category)
    print("Ready. Join with", ", ".join(f"DEMO{n.upper()}" for n in p))


asyncio.run(main())
