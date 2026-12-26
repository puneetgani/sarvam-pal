"""SQLite storage, plus the rules about who may see what."""

import hashlib
import json
import re
import secrets
import sqlite3
import threading
import uuid
from datetime import date, datetime, timedelta

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS families(id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS people(
  id TEXT PRIMARY KEY, family_id TEXT NOT NULL REFERENCES families(id), name TEXT NOT NULL,
  place TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT 'en-IN', phone TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT 'blue', code TEXT UNIQUE, token_hash TEXT UNIQUE, joined_at TEXT,
  call_time TEXT NOT NULL DEFAULT '', call_days TEXT NOT NULL DEFAULT 'daily', invited_by TEXT);
CREATE TABLE IF NOT EXISTS shares(owner_id TEXT, topic TEXT, viewer_id TEXT, PRIMARY KEY(owner_id, topic, viewer_id));
CREATE TABLE IF NOT EXISTS memories(
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, text TEXT NOT NULL, source TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general', private INTEGER NOT NULL DEFAULT 0, embedding TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS needs(
  id TEXT PRIMARY KEY, family_id TEXT NOT NULL, item TEXT NOT NULL, quantity TEXT NOT NULL DEFAULT '',
  for_id TEXT, added_by TEXT, claimed_by TEXT, status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL, done_at TEXT);
CREATE TABLE IF NOT EXISTS goals(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, from_id TEXT NOT NULL, title TEXT NOT NULL,
  ask_time TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'waiting', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS checkins(goal_id TEXT, day TEXT, done INTEGER NOT NULL, PRIMARY KEY(goal_id, day));
CREATE TABLE IF NOT EXISTS events(
  id TEXT PRIMARY KEY, family_id TEXT NOT NULL, person_id TEXT, title TEXT NOT NULL, starts_at TEXT NOT NULL,
  place TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT 'event',
  created_by TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS medicines(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, name TEXT NOT NULL, dose TEXT NOT NULL DEFAULT '',
  slots TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS med_log(medicine_id TEXT, day TEXT, slot TEXT, taken INTEGER NOT NULL, PRIMARY KEY(medicine_id, day, slot));
CREATE TABLE IF NOT EXISTS documents(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'reading', file_path TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT 'en-IN',
  result TEXT, error TEXT NOT NULL DEFAULT '', uploaded_by TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS messages(
  id TEXT PRIMARY KEY, family_id TEXT NOT NULL, sender_id TEXT, text TEXT NOT NULL, language TEXT NOT NULL,
  spoken INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS translations(message_id TEXT, language TEXT, text TEXT NOT NULL, PRIMARY KEY(message_id, language));
CREATE TABLE IF NOT EXISTS relays(
  id TEXT PRIMARY KEY, from_id TEXT NOT NULL, to_id TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL, delivered_at TEXT);
CREATE TABLE IF NOT EXISTS calls(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, channel TEXT NOT NULL, status TEXT NOT NULL, transcript TEXT NOT NULL DEFAULT '[]',
  summary TEXT NOT NULL DEFAULT '', needed TEXT NOT NULL DEFAULT '[]', secret TEXT, attempt_id TEXT, error TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL, touched_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS actions(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL, summary TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', turn INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS planned_calls(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, asked_by TEXT NOT NULL, at TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'waiting', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS requests(
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, asker_id TEXT NOT NULL, question TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS alarms(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, text TEXT NOT NULL, viewers TEXT NOT NULL, call_id TEXT, handled_by TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders(
  id TEXT PRIMARY KEY, family_id TEXT NOT NULL, placed_by TEXT NOT NULL, for_id TEXT NOT NULL, items TEXT NOT NULL, pay TEXT NOT NULL DEFAULT 'me',
  split_with TEXT, bill INTEGER, status TEXT NOT NULL DEFAULT 'sent', told INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, out_at TEXT, arrived_at TEXT);
CREATE TABLE IF NOT EXISTS clash_ok(a TEXT, b TEXT, PRIMARY KEY(a, b));
CREATE TABLE IF NOT EXISTS phone_codes(
  id TEXT PRIMARY KEY, phone TEXT NOT NULL, code_hash TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, proof_hash TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS care(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, document_id TEXT NOT NULL, text TEXT NOT NULL, ends TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS zepto(person_id TEXT PRIMARY KEY, client_id TEXT NOT NULL, access TEXT NOT NULL, refresh TEXT NOT NULL, until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS paper_chat(
  id TEXT PRIMARY KEY, document_id TEXT NOT NULL, person_id TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL,
  quotes TEXT NOT NULL DEFAULT '[]', warning TEXT NOT NULL DEFAULT '', language TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS held_shares(owner_id TEXT, topic TEXT, viewer_id TEXT, PRIMARY KEY(owner_id, topic, viewer_id));
CREATE TABLE IF NOT EXISTS bills(
  id TEXT PRIMARY KEY, family_id TEXT NOT NULL, paid_by TEXT NOT NULL, title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'groceries',
  amount INTEGER NOT NULL, day TEXT NOT NULL, order_id TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS splits(
  id TEXT PRIMARY KEY, family_id TEXT NOT NULL, from_id TEXT NOT NULL, to_id TEXT NOT NULL, title TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  total INTEGER NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'waiting', bill_id TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS repeats(
  id TEXT PRIMARY KEY, family_id TEXT NOT NULL, by_id TEXT NOT NULL, for_id TEXT NOT NULL, items TEXT NOT NULL, day TEXT NOT NULL,
  asked_on TEXT NOT NULL DEFAULT '', answered_on TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS addresses(
  id TEXT PRIMARY KEY, family_id TEXT NOT NULL, label TEXT NOT NULL, text TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', person_id TEXT,
  created_by TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS problems(
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL, need_ids TEXT NOT NULL, what TEXT NOT NULL, want TEXT NOT NULL, by_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'told', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS readings(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, upper INTEGER NOT NULL, lower INTEGER NOT NULL, at TEXT NOT NULL, by_id TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS health_cards(
  person_id TEXT PRIMARY KEY, blood TEXT NOT NULL DEFAULT '', born TEXT NOT NULL DEFAULT '', allergies TEXT NOT NULL DEFAULT '',
  conditions TEXT NOT NULL DEFAULT '', doctor TEXT NOT NULL DEFAULT '', doctor_phone TEXT NOT NULL DEFAULT '', first TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS big_days(
  id TEXT PRIMARY KEY, family_id TEXT NOT NULL, title TEXT NOT NULL, month INTEGER NOT NULL, day INTEGER NOT NULL, year INTEGER, person_id TEXT,
  created_by TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS trips(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, place TEXT NOT NULL, goes TEXT NOT NULL, comes TEXT NOT NULL, take TEXT NOT NULL DEFAULT '[]',
  told INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS clips(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', text TEXT NOT NULL, english TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL, file TEXT NOT NULL DEFAULT '', seconds INTEGER NOT NULL DEFAULT 0, viewers TEXT NOT NULL DEFAULT '[]', call_id TEXT,
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS relations(
  viewer_id TEXT, person_id TEXT, relation TEXT NOT NULL DEFAULT '', nickname TEXT NOT NULL DEFAULT '', PRIMARY KEY(viewer_id, person_id));
CREATE TABLE IF NOT EXISTS trust(person_id TEXT PRIMARY KEY, people TEXT NOT NULL DEFAULT '[]', wait INTEGER NOT NULL DEFAULT 60, ring INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS alarm_rings(alarm_id TEXT, person_id TEXT, at TEXT NOT NULL, PRIMARY KEY(alarm_id, person_id));
CREATE TABLE IF NOT EXISTS recaps(person_id TEXT, week TEXT, facts TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY(person_id, week));
CREATE TABLE IF NOT EXISTS family_calls(
  id TEXT PRIMARY KEY, family_id TEXT NOT NULL, by_id TEXT NOT NULL, inside TEXT NOT NULL DEFAULT '{}', ended_at TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS messages_family ON messages(family_id, created_at);
CREATE INDEX IF NOT EXISTS memories_owner ON memories(owner_id);
"""

# Added after the first version. `init` puts them into a database that was made before them.
ADDED = {
    "families": {
        "quiet_nights": "INTEGER NOT NULL DEFAULT 1",
        "pal_helps": "INTEGER NOT NULL DEFAULT 1",
        "call_limit": "INTEGER NOT NULL DEFAULT 0",
        "spend_limit": "INTEGER NOT NULL DEFAULT 0",
    },
    "people": {
        "role": "TEXT NOT NULL DEFAULT ''",
        "picture": "TEXT NOT NULL DEFAULT ''",
        "consent": "TEXT NOT NULL DEFAULT ''",  # to phone calls, for someone who isn't on the app: '', 'yes' or 'no'
        "ask_about": """TEXT NOT NULL DEFAULT '["medicines", "goals", "needs"]'""",
        "keep_days": "INTEGER NOT NULL DEFAULT -1",  # how long the words of their calls are kept. -1 is until they delete them
        "news": "TEXT NOT NULL DEFAULT 'all'",
        "tell": "TEXT NOT NULL DEFAULT ''",  # what to be told about, as JSON. Empty follows `news`
        "quiet": "TEXT NOT NULL DEFAULT ''",  # hours with no notices, as 22:00-07:00
        "at_work": "TEXT NOT NULL DEFAULT ''",  # the same, on weekdays only
        "voice": "TEXT NOT NULL DEFAULT ''",
        "pace": "TEXT NOT NULL DEFAULT ''",
        "captions": "INTEGER NOT NULL DEFAULT 1",
        "pal_calls": "TEXT NOT NULL DEFAULT ''",  # what Pal calls them, if not their name
        "phone2": "TEXT NOT NULL DEFAULT ''",
        "speaks": "TEXT NOT NULL DEFAULT ''",  # how Pal should talk to them: '', 'slower' or 'louder'
        "upi": "TEXT NOT NULL DEFAULT ''",
        "leaving": "TEXT NOT NULL DEFAULT ''",  # they left, and everything about them is deleted on this day
        "break_until": "TEXT NOT NULL DEFAULT ''",
        "med_rings": "INTEGER NOT NULL DEFAULT 0",
        "said_yes": "TEXT NOT NULL DEFAULT ''",  # their words when they agreed to calls
    },
    "memories": {"about_id": "TEXT", "only_for": "TEXT NOT NULL DEFAULT ''"},  # only_for: who may know, whatever else is shared. '*' is the whole family
    "needs": {"price": "INTEGER"},
    "goals": {
        "often": "TEXT NOT NULL DEFAULT 'daily'",
        "note": "TEXT NOT NULL DEFAULT ''",
        "paused_until": "TEXT NOT NULL DEFAULT ''",
        "group_id": "TEXT",  # the same goal, done together
        "nudge": "TEXT NOT NULL DEFAULT ''",
        "tell": "INTEGER NOT NULL DEFAULT 0",  # whoever set it may see how it goes
    },
    "orders": {
        "address_id": "TEXT",
        "slot_day": "TEXT NOT NULL DEFAULT ''",
        "slot_time": "TEXT NOT NULL DEFAULT ''",
        "door_note": "TEXT NOT NULL DEFAULT ''",
    },
    "events": {
        "remind": "TEXT NOT NULL DEFAULT ''",
        "take": "TEXT NOT NULL DEFAULT '[]'",
        "questions": "TEXT NOT NULL DEFAULT '[]'",
        "ride_by": "TEXT",
        "with_id": "TEXT",
        "outcome": "TEXT NOT NULL DEFAULT ''",  # what the doctor said
    },
    "medicines": {
        "food": "TEXT NOT NULL DEFAULT ''",
        "until": "TEXT NOT NULL DEFAULT ''",  # the day the tablets run out
        "starts": "TEXT NOT NULL DEFAULT ''",  # the first and last day to take it. Empty is no limit
        "ends": "TEXT NOT NULL DEFAULT ''",
        "note": "TEXT NOT NULL DEFAULT ''",  # how to take it, as printed. No slots means only if needed
    },
    "documents": {
        "only_for": "TEXT NOT NULL DEFAULT ''",
        "checked": "INTEGER NOT NULL DEFAULT 0",
        "paper": "TEXT NOT NULL DEFAULT ''",  # every word that was read
        "pages": "INTEGER NOT NULL DEFAULT 1",
        "planned": "TEXT NOT NULL DEFAULT ''",  # the day its medicines, visits and care were put in place
    },
    "messages": {"photo": "TEXT NOT NULL DEFAULT ''", "embedding": "TEXT"},
    "relays": {"kind": "TEXT NOT NULL DEFAULT 'message'", "goal_id": "TEXT"},
    "alarms": {"coming": "TEXT NOT NULL DEFAULT '{}'", "handled_at": "TEXT", "ok_at": "TEXT"},
    "calls": {
        "asked_by": "TEXT",
        "purpose": "TEXT NOT NULL DEFAULT ''",  # 'med:night' or 'alarm:<id>' when Pal rings for one thing
        "reason": "TEXT NOT NULL DEFAULT ''",
        "second": "INTEGER NOT NULL DEFAULT 0",  # rang their other number
    },
}

# "urgent" is who hears at once if someone says they are hurt. "number" is who may see their phone number.
TOPICS = ("calls", "goals", "health", "memories", "urgent", "number")
COLORS = ("pink", "green", "blue", "yellow", "lavender", "peach")


_local = threading.local()


def connect() -> sqlite3.Connection:
    """One connection per thread, kept open.

    Opening and closing for every query can deadlock inside SQLite 3.51.0 when one thread opens while another closes.
    """
    path = config.DATA / "pal.db"
    if getattr(_local, "path", None) != path:
        config.DATA.mkdir(parents=True, exist_ok=True)
        _local.con = sqlite3.connect(path, timeout=10, isolation_level=None)
        _local.con.row_factory = sqlite3.Row
        _local.con.execute("PRAGMA journal_mode=WAL")
        _local.path = path
    return _local.con


def init() -> None:
    connect().executescript(SCHEMA)
    for table, columns in ADDED.items():
        have = {c["name"] for c in rows(f"PRAGMA table_info({table})")}
        for name, kind in columns.items():
            if name not in have:
                try:
                    run(f"ALTER TABLE {table} ADD COLUMN {name} {kind}")
                except sqlite3.OperationalError as e:  # the API and the voice agent can start together
                    if "duplicate column" not in str(e):
                        raise
    run(
        """INSERT INTO bills(id, family_id, paid_by, title, amount, day, order_id, created_at)
           SELECT 'order-' || id, family_id, placed_by, 'From the shop', bill, substr(COALESCE(arrived_at, created_at), 1, 10), id, created_at
           FROM orders o WHERE bill>0 AND status!='cancelled' AND NOT EXISTS(SELECT 1 FROM bills b WHERE b.order_id=o.id)"""
    )


def clear() -> None:
    """Empty every table and delete the scans. The database file stays, because a running server has it open."""
    for folder in ("documents", "photos", "clips"):
        for file in (config.DATA / folder).glob("*"):
            file.unlink()
    for t in rows("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"):
        run(f"DELETE FROM {t['name']}")


def rows(sql: str, *args) -> list[dict]:
    return [dict(r) for r in connect().execute(sql, args)]


def row(sql: str, *args) -> dict | None:
    found = rows(sql, *args)
    return found[0] if found else None


def run(sql: str, *args) -> int:
    return connect().execute(sql, args).rowcount


def insert(table: str, **values) -> dict:
    """Table and column names are always literals in our code, never user input."""
    values.setdefault("id", uuid.uuid4().hex)
    values.setdefault("started_at" if table == "calls" else "created_at", now_iso())
    if table == "calls":
        values.setdefault("touched_at", now_iso())
    cols = ",".join(values)
    run(f"INSERT INTO {table}({cols}) VALUES({','.join('?' * len(values))})", *values.values())
    return row(f"SELECT * FROM {table} WHERE id=?", values["id"])


def now() -> datetime:
    return datetime.now(config.IST)


def now_iso() -> str:
    return now().isoformat(timespec="seconds")


def today() -> str:
    return now().date().isoformat()


# People


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_code() -> str:
    letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # nothing that looks like something else
    return "".join(secrets.choice(letters) for _ in range(8))


def person(person_id: str) -> dict | None:
    return row("SELECT * FROM people WHERE id=?", person_id)


def family(family_id: str) -> list[dict]:
    return rows("SELECT * FROM people WHERE family_id=? AND leaving='' ORDER BY rowid", family_id)


def family_row(family_id: str) -> dict:
    return row("SELECT * FROM families WHERE id=?", family_id)


def remove_person(person_id: str) -> None:
    """Take someone out, with everything Pal holds about them. What the family needs or plans stays."""
    for sql in (
        "DELETE FROM shares WHERE owner_id=?1 OR viewer_id=?1",
        "DELETE FROM held_shares WHERE owner_id=?1 OR viewer_id=?1",
        "DELETE FROM memories WHERE owner_id=?1",
        "UPDATE memories SET about_id=NULL WHERE about_id=?1",
        "DELETE FROM splits WHERE from_id=?1 OR to_id=?1",
        "DELETE FROM repeats WHERE by_id=?1 OR for_id=?1",
        "DELETE FROM addresses WHERE person_id=?1",
        "DELETE FROM readings WHERE person_id=?1",
        "DELETE FROM health_cards WHERE person_id=?1",
        "DELETE FROM big_days WHERE person_id=?1",
        "DELETE FROM trips WHERE person_id=?1",
        "DELETE FROM clips WHERE person_id=?1",
        "DELETE FROM relations WHERE viewer_id=?1 OR person_id=?1",
        "DELETE FROM trust WHERE person_id=?1",
        "DELETE FROM alarm_rings WHERE person_id=?1 OR alarm_id IN (SELECT id FROM alarms WHERE person_id=?1)",
        "DELETE FROM recaps WHERE ?1!=''",
        "DELETE FROM relays WHERE from_id=?1 OR to_id=?1",
        "DELETE FROM requests WHERE owner_id=?1 OR asker_id=?1",
        "DELETE FROM checkins WHERE goal_id IN (SELECT id FROM goals WHERE person_id=?1)",
        "DELETE FROM goals WHERE person_id=?1",
        "DELETE FROM med_log WHERE medicine_id IN (SELECT id FROM medicines WHERE person_id=?1)",
        "DELETE FROM medicines WHERE person_id=?1",
        "DELETE FROM translations WHERE message_id IN (SELECT id FROM documents WHERE person_id=?1 UNION SELECT id FROM messages WHERE sender_id=?1)",
        "DELETE FROM paper_chat WHERE person_id=?1 OR document_id IN (SELECT id FROM documents WHERE person_id=?1)",
        "DELETE FROM zepto WHERE person_id=?1",
        "DELETE FROM care WHERE person_id=?1",
        "DELETE FROM documents WHERE person_id=?1",
        "DELETE FROM messages WHERE sender_id=?1",
        "DELETE FROM calls WHERE person_id=?1",
        "DELETE FROM planned_calls WHERE person_id=?1 OR asked_by=?1",
        "DELETE FROM actions WHERE person_id=?1",
        "DELETE FROM alarms WHERE person_id=?1",
        "DELETE FROM events WHERE person_id=?1",
        "UPDATE events SET ride_by=NULL WHERE ride_by=?1",
        "UPDATE events SET with_id=NULL WHERE with_id=?1",
        "UPDATE needs SET status='open', claimed_by=NULL WHERE claimed_by=?1 AND status='claimed'",
        "UPDATE orders SET status='cancelled' WHERE placed_by=?1 AND status IN ('sent', 'out')",
        "DELETE FROM people WHERE id=?1",
    ):
        run(sql, person_id)


def leave_family(person_id: str) -> str:
    """They stop being part of the family now. What Pal holds about them goes a month later. Returns that day."""
    p, until = person(person_id), (now() + timedelta(days=30)).date().isoformat()
    run("DELETE FROM shares WHERE owner_id=?1 OR viewer_id=?1", person_id)
    run("DELETE FROM held_shares WHERE owner_id=?1 OR viewer_id=?1", person_id)
    run("UPDATE planned_calls SET status='dropped' WHERE status='waiting' AND (person_id=?1 OR asked_by=?1)", person_id)
    run("UPDATE requests SET status='kept' WHERE status='waiting' AND (owner_id=?1 OR asker_id=?1)", person_id)
    run("UPDATE needs SET status='open', claimed_by=NULL WHERE claimed_by=? AND status='claimed'", person_id)
    run("UPDATE people SET leaving=?, token_hash=NULL, code=? WHERE id=?", until, new_code(), person_id)
    # Someone else looks after the people they invited. If nobody is left to, Pal stops ringing them.
    heir = next((x for x in family(p["family_id"]) if x["joined_at"]), None)
    if heir:
        run("UPDATE people SET invited_by=? WHERE invited_by=? AND joined_at IS NULL", heir["id"], person_id)
    else:
        run("UPDATE people SET call_time='', med_rings=0 WHERE family_id=?", p["family_id"])
    return until


SECRET = r"\b(pins?|otps?|cvv|passwords?|passcodes?|m-?pin|upi pin)\b"


def looks_secret(text: str) -> bool:
    """A PIN, password or code. Pal never keeps these, even if asked to."""
    said = text.lower()
    return bool(re.search(SECRET + r"\W+(is|are|was|:|=|to)?\W*\S*\d", said) or re.search(r"\bpass(word|code)\b\W+(is|:|=)\W*\S", said))


# A week away. What they share is held back, and comes back by itself.


def start_break(person_id: str, until: str) -> None:
    run("INSERT OR IGNORE INTO held_shares SELECT * FROM shares WHERE owner_id=? AND topic NOT IN ('urgent', 'number')", person_id)
    run("DELETE FROM shares WHERE owner_id=? AND topic NOT IN ('urgent', 'number')", person_id)
    run("UPDATE people SET break_until=? WHERE id=?", until, person_id)


def end_break(person_id: str) -> None:
    run("INSERT OR IGNORE INTO shares SELECT * FROM held_shares WHERE owner_id=?", person_id)
    run("DELETE FROM held_shares WHERE owner_id=?", person_id)
    run("UPDATE people SET break_until='' WHERE id=?", person_id)


def forget_old_words() -> None:
    """Delete the words of calls once their owner's time for keeping them is up. The short notes stay."""
    for p in rows("SELECT id, keep_days FROM people WHERE keep_days>=0"):
        before = (now() - timedelta(days=p["keep_days"])).isoformat(timespec="seconds")
        run("UPDATE calls SET transcript='[]' WHERE person_id=? AND status='done' AND started_at<? AND transcript!='[]'", p["id"], before)


def find_person(family_id: str, name: str | None, speaker: dict) -> dict | None:
    """Match a spoken name. 'me' and the speaker's own name both mean the speaker."""
    said = re.sub(r"^my ", "", (name or "").strip().lower())
    if said in ("", "me", "myself", "self", "i", speaker["name"].lower()):
        return speaker
    members = family(family_id)
    exact = [p for p in members if p["name"].lower() == said]
    close = [p for p in members if said.startswith(p["name"].lower()) or p["name"].lower().startswith(said)]
    known = {
        r["person_id"]
        for r in rows("SELECT * FROM relations WHERE viewer_id=?", speaker["id"])
        if said in (r["relation"].lower().removeprefix("your "), r["nickname"].lower())
    }
    match = exact or [p for p in members if p["id"] in known] or close
    return match[0] if len(match) == 1 else None


def issue_token(person_id: str) -> str:
    token = secrets.token_urlsafe(32)
    run("UPDATE people SET token_hash=?, joined_at=COALESCE(joined_at, ?), leaving='' WHERE id=?", hash_token(token), now_iso(), person_id)
    return token


# Sharing. Nothing in these topics is visible to anyone else until its owner says so.


def can_see(viewer_id: str, owner_id: str, topic: str) -> bool:
    if viewer_id == owner_id:
        return True
    return row("SELECT 1 FROM shares WHERE owner_id=? AND topic=? AND viewer_id=?", owner_id, topic, viewer_id) is not None


def set_share(owner_id: str, topic: str, viewer_id: str, on: bool) -> None:
    if on:
        run("INSERT OR IGNORE INTO shares VALUES(?,?,?)", owner_id, topic, viewer_id)
    else:
        run("DELETE FROM shares WHERE owner_id=? AND topic=? AND viewer_id=?", owner_id, topic, viewer_id)
        run("DELETE FROM held_shares WHERE owner_id=? AND topic=? AND viewer_id=?", owner_id, topic, viewer_id)


def visible_memories(viewer: dict) -> list[dict]:
    """The viewer's own memories, plus what others chose to share. Private ones never leave their owner."""
    return rows(
        """SELECT m.*, p.name AS owner_name FROM memories m JOIN people p ON p.id=m.owner_id
           WHERE m.owner_id=?1 OR (p.family_id=?2 AND p.leaving='' AND m.private=0 AND (instr(m.only_for, ?1)>0 OR instr(m.only_for, '*')>0))
             OR (p.family_id=?2 AND p.leaving='' AND m.private=0 AND m.only_for='' AND EXISTS(SELECT 1 FROM shares s WHERE s.owner_id=m.owner_id AND s.viewer_id=?1 AND s.topic='memories')
             AND (m.category!='health' OR EXISTS(
               SELECT 1 FROM shares s WHERE s.owner_id=m.owner_id AND s.viewer_id=?1 AND s.topic='health')))
           ORDER BY m.created_at DESC""",
        viewer["id"],
        viewer["family_id"],
    )


# Goals


def goal_view(goal: dict) -> dict:
    """The last seven days, oldest first, and the current run of days."""
    marks = {c["day"]: bool(c["done"]) for c in rows("SELECT day, done FROM checkins WHERE goal_id=?", goal["id"])}
    start = date.fromisoformat(today())
    week = [marks.get((start - timedelta(days=n)).isoformat()) for n in range(6, -1, -1)]
    streak, day = 0, start
    if marks.get(day.isoformat()) is None:  # today not asked yet doesn't break the run
        day -= timedelta(days=1)
    while marks.get(day.isoformat()):
        streak, day = streak + 1, day - timedelta(days=1)
    return {**goal, "week": week, "streak": streak, "total": sum(marks.values())}


def goal_history(goal: dict) -> dict:
    """The last four weeks, newest first, and the longest run of days."""
    done = {c["day"] for c in rows("SELECT day FROM checkins WHERE goal_id=? AND done=1", goal["id"])}
    start = date.fromisoformat(today())
    weeks = [
        {"to": (start - timedelta(days=7 * w)).isoformat(), "days": [(start - timedelta(days=7 * w + n)).isoformat() in done for n in range(6, -1, -1)]}
        for w in range(4)
    ]
    best = run_now = 0
    before = None
    for d in sorted(map(date.fromisoformat, done)):
        run_now = run_now + 1 if before and d - before == timedelta(days=1) else 1
        best, before = max(best, run_now), d
    return {"weeks": weeks, "best": best}


def visible_goals(viewer: dict) -> list[dict]:
    found = rows(
        "SELECT g.* FROM goals g JOIN people p ON p.id=g.person_id WHERE p.family_id=? AND p.leaving='' AND g.status!='declined' ORDER BY g.created_at",
        viewer["family_id"],
    )
    # Whoever set a goal knows it exists, but only sees progress if it was shared.
    # Doing one together, or saying "tell them how I'm doing", shares that goal only.
    together = {g["group_id"] for g in found if g["group_id"] and g["person_id"] == viewer["id"] and g["status"] == "active"}
    out = []
    for g in found:
        told = g["tell"] and g["from_id"] == viewer["id"]
        joined = g["group_id"] in together and g["status"] == "active"
        if can_see(viewer["id"], g["person_id"], "goals") or told or joined:
            out.append({**goal_view(g), "progress_shared": True})
        elif g["from_id"] == viewer["id"]:
            out.append({**g, "week": [None] * 7, "streak": 0, "total": 0, "progress_shared": False})
    return out


# Calendar


def events_between(family_id: str, start: str, end: str) -> list[dict]:
    return rows("SELECT * FROM events WHERE family_id=? AND starts_at>=? AND starts_at<? ORDER BY starts_at", family_id, start, end)


def due_reminder(e: dict, person_id: str) -> str:
    """'today' or 'tomorrow' if this person should be reminded of the event now, else ''. Whoever drives or goes along counts too."""
    if e["person_id"] and person_id not in (e["person_id"], e["with_id"], e["ride_by"]):
        return ""
    days = (datetime.fromisoformat(e["starts_at"]).date() - now().date()).days
    if days == 1 and e["remind"] in ("day", "both"):
        return "tomorrow"
    return "today" if days == 0 and e["remind"] in ("morning", "both") else ""


def clashes(events: list[dict]) -> list[tuple[dict, dict]]:
    """Two things for the same person less than two hours apart. No person means everyone."""
    found = []
    for i, a in enumerate(events):
        for b in events[i + 1 :]:
            gap = datetime.fromisoformat(b["starts_at"]) - datetime.fromisoformat(a["starts_at"])
            if gap >= timedelta(hours=2):
                break
            if a["person_id"] == b["person_id"] or not a["person_id"] or not b["person_id"]:
                found.append((a, b))
    return found


def settled_clashes(events: list[dict]) -> list[tuple[dict, dict]]:
    """Clashes, without the ones somebody said to leave as they are."""
    fine = {(c["a"], c["b"]) for c in rows("SELECT * FROM clash_ok")}
    return [(a, b) for a, b in clashes(events) if (a["id"], b["id"]) not in fine]


# Health

SLOTS = {"morning": "08:00", "afternoon": "13:30", "evening": "18:00", "night": "21:00"}  # roughly when each is due


def medicines_today(person_id: str) -> list[dict]:
    """What they are taking now. Courses that are over, or haven't begun, are left out."""
    log = {(x["medicine_id"], x["slot"]): bool(x["taken"]) for x in rows("SELECT * FROM med_log WHERE day=?", today())}
    return [
        {**m, "slots": [{"slot": s, "taken": log.get((m["id"], s))} for s in json.loads(m["slots"])]}
        for m in rows("SELECT * FROM medicines WHERE person_id=?1 AND starts<=?2 AND (ends='' OR ends>=?2) ORDER BY created_at, rowid", person_id, today())
    ]


def medicines_later(person_id: str) -> list[dict]:
    """Courses that begin on a later day."""
    found = rows("SELECT * FROM medicines WHERE person_id=? AND starts>? ORDER BY starts, rowid", person_id, today())
    return [m | {"slots": [{"slot": s, "taken": None} for s in json.loads(m["slots"])]} for m in found]


def medicine_week(person_id: str) -> list[dict]:
    """How many were due and taken on each of the last seven days, oldest first."""
    meds = [m | {"slots": json.loads(m["slots"])} for m in rows("SELECT * FROM medicines WHERE person_id=?", person_id)]
    log = {
        (x["medicine_id"], x["day"], x["slot"])
        for x in rows("SELECT l.* FROM med_log l JOIN medicines m ON m.id=l.medicine_id WHERE m.person_id=? AND l.taken=1", person_id)
    }
    out = []
    for n in range(6, -1, -1):
        day = (date.fromisoformat(today()) - timedelta(days=n)).isoformat()
        on = [m for m in meds if max(m["created_at"][:10], m["starts"]) <= day and (not m["ends"] or day <= m["ends"])]
        due = [(m, s) for m in meds for s in m["slots"] if m in on or (m["id"], day, s) in log]
        missed = [{"name": m["name"], "slot": s} for m, s in due if (m["id"], day, s) not in log]
        out.append({"day": day, "due": len(due), "taken": len(due) - len(missed), "missed": missed})
    return out


def insert_person(
    family_id: str, name: str, place: str = "", language: str = "en-IN", phone: str = "", invited_by: str | None = None, with_code: bool = False
) -> dict:
    color = COLORS[len(family(family_id)) % len(COLORS)]
    person_id = uuid.uuid4().hex
    run(
        "INSERT INTO people(id, family_id, name, place, language, phone, color, invited_by, code) VALUES(?,?,?,?,?,?,?,?,?)",
        person_id,
        family_id,
        name,
        place,
        language,
        phone,
        color,
        invited_by,
        new_code() if with_code else None,
    )
    return person(person_id)
