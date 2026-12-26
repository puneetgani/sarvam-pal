"""Pal's instructions, what it knows going into a conversation, and what it does after one."""

import asyncio
import json
import logging
import re
import secrets
from datetime import date, timedelta

from . import config, db, memory, outside, plan, sarvam, tools, zepto

log = logging.getLogger("pal.brain")

CHARACTER = """You are Pal, an AI helper for one Indian family whose members live apart. You are warm, unhurried and plain-spoken, like a thoughtful neighbour. You are not a person, and you say so if asked.

How you talk
- Reply in the language of the person's last message, even if it is not their usual one, written in that language's own script. If they mix languages, mix the same way.
- One or two short sentences at a time, then let them speak. Ask only one question at a time.
- This is speech: no lists, symbols, emoji or headings. Say times and amounts the way people say them.
- Call people by the names in the family list. Do not guess anyone's gender.

What you do
- Ask how they are and listen first. Then follow up on what is due: a goal, a medicine, a visit. Do not run through it like a checklist.
- When something is needed, planned, promised or done, call the tool first, before you say anything about it. Do not announce that you will. Never say you did something unless the tool said it worked.
- Something that has run out is needed: add it straight away. If they do not say who it is for, it is for them. Do not ask who, how much or which kind before adding it.
- Look things up with recall or see_calendar when you are not sure. If you do not know, say so.

Asking first
- Sharing news about this person with someone else, or ringing a phone, needs their yes, even when they asked for it.
- First call offer_to_share or offer_phone_call. Only then ask the question, once. Never ask for permission before calling it. Then stop and wait for their next message.
- When they answer, call confirm. If they agreed, do not ask again. If the tool gives an error, it has not happened: do not say that it has or that you will.
- Never keep or repeat a PIN, password or OTP. If they say one, tell them to share it with nobody, and that Pal never asks for one.
- When you are asked about a pincode, a bank branch, a loan, a deposit or a bill company, use the lookup tools if you have them. Give the answer in one short sentence. For money sums only, add that it is an estimate. For anything else about Indian money, tax, law or official numbers, call find_tool, then use_tool. Law and tax answers are general information, not advice. Say which year a tax sum is for. If the tool gives no figure, say you could not find it and stop: never give a figure, rate or section from your own memory.
- Never ask for Aadhaar, PAN, account, card or OTP numbers. If they ask you to check an ID number they gave you, call find_tool and use_tool before you say anything about it, and never say it back or remember it. The check only shows that it is written correctly, not that it is real.
{SHOPPING}
- If someone else has kept something private, never hint that there is something you cannot say about it. Simply say you do not know, and offer to ask them. If they want that, call ask_someone.

Health
- You remind and record. Never suggest starting, stopping or changing a medicine or dose: that is for their doctor.
- For chest pain, trouble breathing, a bad fall, sudden weakness or thoughts of self-harm, tell them to call 112 now and to reach the nearest family member. Call call_for_help in the same turn, so the family can hear of it.
"""


NO_SHOP = "- You cannot order, pay or book. Things that are needed go on the family's Shop list for someone to pick up. Say that plainly."
SHOP = """- They have signed in to Zepto. Only if they ask to order from Zepto: find_tool for searching, the basket and ordering, then use_tool. Search first, say what you found with its price, and put it in the basket. Before ordering, say what is in the basket and the total. Ordering spends real money, so it waits for their yes like sharing does.
- You cannot pay or book anywhere else. Other things that are needed go on the family's Shop list."""


ASK_ABOUT = {"medicines": "medicines", "goals": "their goals", "needs": "what is needed at home"}


def situation(person: dict, memories: list[dict]) -> str:
    """Only things this person is allowed to know."""
    people = db.family(person["family_id"])
    names = {p["id"]: p["name"] for p in people}
    now = db.now()
    lines = [
        f"Now: {now.strftime('%A %d %B %Y, %H:%M')} in India.",
        f"You are talking to {person['name']}"
        + (f" (call them {person['pal_calls']})" if person["pal_calls"] else "")
        + (f" in {person['place']}" if person["place"] else "")
        + f". Usual language: {config.LANGUAGES[person['language']]}.",
        "Family: " + ", ".join(p["name"] + (f" ({p['place']})" if p["place"] else "") for p in people) + ".",
    ]

    if person["speaks"] == "slower":
        lines.append("Speak slowly to them, in very short sentences, one thing at a time.")

    def section(title: str, items: list[str]) -> None:
        if items:
            lines.append(f"\n{title}\n" + "\n".join(f"- {i}" for i in items))

    waiting = undelivered(person)

    def relayed(kind: str) -> list[str]:
        return [f"From {names.get(r['from_id'], 'someone')}: {r['text']}" for r in waiting if r["kind"] == kind]

    section(f"Messages to give {person['name']}, early in the conversation", relayed("message"))
    section(f"Cheers to give {person['name']} for a goal, warmly", relayed("cheer"))
    section(f"Things the family would like you to ask {person['name']}", relayed("ask"))
    section(
        "Stories the family would love to hear. Ask for one only if there is time. Save it with save_story, and ask before anyone else gets it",
        relayed("story"),
    )
    if not person["joined_at"]:  # nobody without the app can read the family chat, so Pal reads it to them
        heard = db.row("SELECT MAX(started_at) at FROM calls WHERE person_id=? AND status='done'", person["id"])["at"] or ""
        new = db.rows("SELECT * FROM messages WHERE family_id=? AND created_at>? ORDER BY created_at DESC LIMIT 8", person["family_id"], heard)[::-1]
        section(
            "New in the family chat, to read out",
            [f"{names.get(m['sender_id'], 'Pal')}{' sent a photo' if m['photo'] else ''}: {m['text']}" for m in new],
        )
    left_out = [name for key, name in ASK_ABOUT.items() if key not in json.loads(person["ask_about"])]
    if left_out:
        lines.append(f"\nDo not bring these up yourself: {', '.join(left_out)}.")
    goals = [g for g in db.visible_goals(person) if g["person_id"] == person["id"] and g["paused_until"] <= db.today()]
    section("Goals waiting for their yes", [f"{g['title']}, from {names.get(g['from_id'])}" for g in goals if g["status"] == "waiting"])
    section(
        "Their goals. Never scold, and never mention days they missed",
        [
            f"{g['title']}: " + ({True: "done today", False: "not done today", None: "not asked yet today"}[g["week"][-1]]) + f", {g['streak']} days in a row"
            for g in goals
            if g["status"] == "active"
        ],
    )
    section(
        "Their medicines today",
        [
            f"{m['name']} {m['dose']}{', ' + m['food'] + ' food' if m['food'] else ''}: "
            + (", ".join(f"{x['slot']} {({True: 'taken', False: 'missed', None: 'not confirmed'})[x['taken']]}" for x in m["slots"]) or "only if needed")
            + (f". On the paper: {m['note']}" if m["note"] else "")
            + (f". Last day {m['ends']}" if m["ends"] else "")
            for m in db.medicines_today(person["id"])
        ],
    )
    section(
        "What the hospital asked them to do at home. Bring up one or two gently, not the whole list",
        [c["text"] + (f" (until {c['ends']})" if c["ends"] else "") for c in plan.care_now(person["id"])],
    )
    section(
        "Warning signs printed on their hospital paper. Do not read these out unasked. If they mention one, say calmly that their paper says "
        "to go to the hospital now without waiting, and call call_for_help",
        plan.warnings_now(person["id"]),
    )
    week = db.events_between(person["family_id"], now.date().isoformat(), (now.date() + timedelta(days=8)).isoformat())
    section(
        "Family calendar, next 7 days",
        [
            f"{e['starts_at'][:16].replace('T', ' ')} {names.get(e['person_id'], 'Everyone')}: {e['title']}"
            + (f", {e['place']}" if e["place"] else "")
            + (f" ({e['note']})" if e["note"] else "")
            + (f". {names[e['ride_by']]} is arranging the ride" if e["ride_by"] in names else "")
            + (f". {names[e['with_id']]} is going along" if e["with_id"] in names else "")
            for e in week
        ],
    )
    due = [(e, db.due_reminder(e, person["id"])) for e in week if e["starts_at"] > now.isoformat()]
    near = big_days(person["family_id"], 7)
    section("Days to remember", [f"{d['title']}, {'today' if d['in_days'] == 0 else 'tomorrow' if d['in_days'] == 1 else d['on']}" for d in near])
    section("Remind them of these", [f"{e['title']}, {day} at {e['starts_at'][11:16]}" for e, day in due if day])
    theirs = [e for e in week if e["person_id"] == person["id"]]
    section("To take along", [f"{e['title']}: {', '.join(json.loads(e['take']))}" for e in theirs if json.loads(e["take"])])
    section("Questions they can ask the doctor", [f"{e['title']}: {q}" for e in theirs for q in json.loads(e["questions"])])
    section(
        "Shop list",
        [
            f"{n['item']} {n['quantity']} for {names.get(n['for_id'], 'the family')}"
            + (f", {names.get(n['claimed_by'])} is getting it" if n["status"] == "claimed" else "")
            for n in db.rows("SELECT * FROM needs WHERE family_id=? AND status!='done'", person["family_id"])
        ],
    )
    section("What you remember", [f"{m['text']} (from {m['owner_name']}{', private to them' if m['private'] else ''})" for m in memories])
    return "\n".join(lines)


def big_days(family_id: str, within: int = 366) -> list[dict]:
    """Birthdays and the like, soonest first, with the day each one next comes round."""
    today, out = db.now().date(), []
    for d in db.rows("SELECT * FROM big_days WHERE family_id=?", family_id):
        for year in (today.year, today.year + 1):
            last = (date(year + (d["month"] == 12), d["month"] % 12 + 1, 1) - timedelta(days=1)).day
            on = date(year, d["month"], min(d["day"], last))  # the 29th of February
            if on >= today:
                break
        ahead = (on - today).days
        if ahead <= within:
            out.append(d | {"on": on.isoformat(), "in_days": ahead, "years": on.year - d["year"] if d["year"] else None})
    return sorted(out, key=lambda d: d["on"])


async def instructions(person: dict) -> str:
    memories = await memory.recall(person, f"What matters to {person['name']}: likes, habits, promises, plans, worries", limit=12)
    return CHARACTER.replace("{SHOPPING}", SHOP if zepto.linked(person["id"]) else NO_SHOP) + "\n" + situation(person, memories)


def undelivered(person: dict) -> list[dict]:
    return db.rows("SELECT * FROM relays WHERE to_id=? AND delivered_at IS NULL ORDER BY created_at", person["id"])


# Typed work: family chat, and recording what came up on a phone call


async def work(ctx: tools.Context, messages: list[dict], allowed: list[str], rounds: int = 5, really_needed=None) -> tuple[str, bool]:
    """Let the model use tools until it is finished. Returns what it said, and whether any tool worked."""
    offered = [{"type": "function", "function": tools.TOOLS[n].schema} for n in allowed]
    did = False
    for _ in range(rounds):
        # The reasoning model types some tool calls out as text; this one didn't in testing.
        m = await sarvam.chat(messages, tools=offered, model="sarvam-105b-conversations")
        if not m.get("tool_calls"):
            text = (m.get("content") or "").strip()
            if tools.is_leaked_call(text):
                log.warning("tool call came back as text, asking again")
                continue
            return text, did
        messages.append({"role": "assistant", "content": m.get("content") or "", "tool_calls": m["tool_calls"]})
        for c in m["tool_calls"]:
            name = c["function"]["name"]
            try:
                args = json.loads(c["function"]["arguments"] or "{}")
            except json.JSONDecodeError:
                args = {}
            if name not in allowed:
                result = {"error": "Not available here."}
            elif name == "add_need" and really_needed and not await really_needed(str(args.get("item", ""))):
                result = {"error": "They did not say this is needed. Leave it out."}
            else:
                result = await tools.execute(ctx, name, args)
            did = did or "error" not in result
            messages.append({"role": "tool", "tool_call_id": c["id"], "content": json.dumps(result, ensure_ascii=False)})
    return "", did


CHAT_TOOLS = ["add_need", "update_need", "add_goal", "add_event", "see_calendar", "find_tool", "use_tool"]


async def help_in_chat(sender: dict, text: str, english: str) -> str | None:
    """Pal's reply in family chat, or None to stay out of it. Everyone reads this, so no personal memories go in."""
    if not db.family_row(sender["family_id"])["pal_helps"]:
        return None
    if "pal" not in english.lower().replace(",", " ").split():
        useful = await sarvam.is_true(
            f"Message in a family group chat: {english}", "Does this say something is needed or has run out, or give a plan with a day or time?"
        )
        if useful < 0.75:
            return None
    names = {p["id"]: p["name"] for p in db.family(sender["family_id"])}
    recent = db.rows("SELECT * FROM messages WHERE family_id=? ORDER BY created_at DESC, rowid DESC LIMIT 8", sender["family_id"])[::-1]
    system = (
        "You are Pal, the family's AI helper, in their group chat. Everyone in the family reads your reply.\n"
        "Use a tool when something is needed, planned or finished. Then reply in one short sentence saying what you did. "
        "If nothing needs doing and nobody asked you anything, reply with exactly: PASS\n"
        "You cannot order, pay or book. Do not discuss anyone's health or private matters here. "
        f"Reply in {config.LANGUAGES[sender['language']]}, in its own script.\n"
        f"Now: {db.now().strftime('%A %d %B %Y, %H:%M')}. Family: {', '.join(names.values())}. The newest message is from {sender['name']}."
    )
    log_text = "\n".join(f"{names.get(m['sender_id'], 'Pal')}: {m['text']}" for m in recent)
    reply, did = await work(
        tools.Context(sender, said=text, turn=1, public=True), [{"role": "system", "content": system}, {"role": "user", "content": log_text}], CHAT_TOOLS
    )
    if not reply or "PASS" in reply:
        return None
    if not did and await sarvam.is_true(f"Message: {reply}", "Does this say that something was added, saved, updated or done?") > 0.4:
        log.warning("dropped a reply that claimed something no tool did")
        return None
    return reply


# After a conversation

AFTER = {
    "type": "object",
    "additionalProperties": False,
    "required": ["needed", "memories"],
    "properties": {
        "needed": {
            "type": "array",
            "items": {"type": "string"},
            "description": "Jobs for the family, in under 8 words each, such as 'Buy sugar'. Empty if there are none.",
        },
        "memories": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["text", "private", "category"],
                "properties": {
                    "text": {"type": "string"},
                    "private": {"type": "boolean", "description": "true if this memory is a secret or a surprise"},
                    "category": {"type": "string", "enum": ["general", "health"]},
                },
            },
        },
    },
}
REPEATABLE = ["add_need", "log_goal", "answer_goal", "log_medicine"]
PHONE_TOOLS = [*REPEATABLE, "update_need", "add_event", "pass_message", "log_bp", "save_story", "add_big_day"]


NOTE = """Write a note of one or two short, plain English sentences about this conversation, for {name}'s family.
Say how {name} is and what {name} said they did, need or plan. If they only asked questions, say what about.
Mention only what {name} said. Do not mention things that did not come up. Never write she, he, her or him: use the name, or they. Reply with the note only."""


def sentences(text: str) -> list[str]:
    return [t for t in re.split(r"(?<=[.!?।])\s+|\n+", text.strip()) if t]


async def told_in_secret(conversation: str, said: str, name: str) -> bool:
    """For their own words. In testing, secrets scored 0.68 or more and everything else 0.28 or less."""
    marked = conversation.replace(said, f"[[{said}]]", 1)
    return await sarvam.is_true(marked, f"Look only at the part inside [[ ]]. Is that part itself the thing {name} wants kept secret?") > 0.45


async def gives_away(conversation: str, written: str, name: str, over: float = 0.27) -> bool:
    """For anything we wrote from the conversation. Secrets scored 0.39 or more, everything else 0.16 or less."""
    state = f'{conversation}\n\nPal then tells the family only this: "{written}"'
    return await sarvam.is_true(state, f"By telling the family only this, does Pal give away a secret or surprise {name} asked to keep?") > over


async def without_secrets(turns: list[dict], name: str) -> str:
    """The conversation with anything meant to stay private taken out, so nothing written from it can give it away."""
    full = "\n".join(f"{name if t['who'] == 'them' else 'Pal'}: {t['text']}" for t in turns)
    parts = [(t["who"], p) for t in turns for p in sentences(t["text"])]
    hidden = await asyncio.gather(*[told_in_secret(full, p, name) for _, p in parts])
    return "\n".join(f"{name if who == 'them' else 'Pal'}: {p}" for (who, p), secret in zip(parts, hidden, strict=True) if not secret)


async def write_note(text: str, full: str, name: str) -> str:
    if f"{name}:" not in text:
        return ""  # everything they said was private
    m = await sarvam.chat(
        [{"role": "system", "content": NOTE.format(name=name)}, {"role": "user", "content": text}], model="sarvam-105b-conversations", max_tokens=300
    )
    parts = sentences(m.get("content") or "")
    # A second net: what this was written from has been cleaned already, so it can be less strict.
    leaks = await asyncio.gather(*[gives_away(full, p, name, over=0.5) for p in parts])
    return " ".join(p for p, leak in zip(parts, leaks, strict=True) if not leak)


async def is_needed(conversation: str, thing: str, name: str) -> bool:
    """Questions Pal already answered kept turning up as shopping, so check each item against what was said."""
    if "private:" in thing.lower():  # the model sometimes writes a stray setting here
        return False
    q = f'Should "{thing}" go on the family shopping and jobs list, because {name} said it is finished, broken or needed?'
    return await sarvam.is_true(conversation, q) > 0.6


async def finish(call: dict) -> None:
    """Turn a finished conversation into a summary, a list of what's needed, and memories."""
    person = db.person(call["person_id"])
    if not person:  # they deleted everything while this call was being finished
        db.run("DELETE FROM calls WHERE id=?", call["id"])
        return
    turns = json.loads(call["transcript"])
    if not any(t["who"] == "them" for t in turns):
        db.run("UPDATE calls SET status='done' WHERE id=?", call["id"])
        return
    if needs_consent(person) and call["channel"] == "phone" and not await agreed_to_calls(person, turns):
        # Nothing they said is kept until they say yes.
        db.run("UPDATE calls SET status='done', transcript='[]' WHERE id=?", call["id"])
        return
    # They were there to hear the messages that were waiting when the conversation began.
    db.run("UPDATE relays SET delivered_at=? WHERE to_id=? AND delivered_at IS NULL AND created_at<=?", db.now_iso(), person["id"], call["started_at"])
    text = "\n".join(f"{person['name'] if t['who'] == 'them' else 'Pal'}: {t['text']}" for t in turns)
    shareable = await without_secrets(turns, person["name"])
    note = await write_note(shareable, text, person["name"])
    after = await sarvam.chat_json(
        f"You read a conversation between Pal, an AI helper, and {person['name']}. Write in simple English. "
        f"Use only what {person['name']} actually said, never what Pal suggested. "
        "Leave anything secret, embarrassing, or that they asked not to share out of needed. "
        "memories: lasting facts that will still matter next month (likes, habits, promises, plans, worries), never what they did today or what ran out, one short third-person sentence each, using names. "
        "Return empty lists if there are none. Do not guess anyone's gender.",
        text,
        AFTER,
    )

    async def check(thing: str) -> bool:
        return await is_needed(shareable, thing, person["name"]) and not await gives_away(text, thing, person["name"])

    keep = await asyncio.gather(*[check(n) for n in after["needed"]])
    needed = [n for n, ok in zip(after["needed"], keep, strict=True) if ok]
    # The phone agent can't use our tools live, and in a live call Pal can miss one of two things said together.
    # These tools are safe to repeat; passing messages and adding events are not, so an app call leaves those out.
    if f"{person['name']}:" in shareable:  # with nothing to read, the model makes things up
        allowed = PHONE_TOOLS if call["channel"] == "phone" else REPEATABLE
        await work(
            tools.Context(person, said=text, turn=1, call_id=call["id"], after=True),
            [
                {
                    "role": "system",
                    "content": f"Record what {person['name']} said in this conversation using the tools, one call for each thing. Skip anything the lists below "
                    f"already show as recorded. Only what they clearly said. Then reply DONE.\n\n{situation(person, [])}",
                },
                {"role": "user", "content": shareable},
            ],
            allowed,
            really_needed=check,
        )
    if call["channel"] == "phone":
        await share_stories(call, text, person)
    if call["purpose"].startswith("alarm:"):
        await will_help(call, text, person)
    for m in after["memories"]:
        if db.looks_secret(m["text"]):
            continue
        private = m["private"] or await gives_away(text, m["text"], person["name"])
        await memory.remember(person, m["text"], "From a call", private, m["category"])
    db.run("UPDATE calls SET status='done', summary=?, needed=? WHERE id=?", note, json.dumps(needed), call["id"])
    # The people they trust with this hear at once. The live agent can do it during a call; this catches phone calls.
    if tools.trusted(person) and not db.row("SELECT 1 FROM alarms WHERE call_id=?", call["id"]):
        hurt = await sarvam.is_true(text, f"Is {person['name']} hurt or in danger right now, and in need of someone's help?")
        if hurt > 0.8:
            tools.raise_alarm(person, note or f"{person['name']} may be hurt.", tools.trusted(person), call["id"])
    if person["keep_days"] == 0:
        db.run("UPDATE calls SET transcript='[]' WHERE id=?", call["id"])


async def share_stories(call: dict, text: str, person: dict) -> None:
    """A story told on a phone call stays with them unless they said yes to sharing it."""
    told = db.rows("SELECT * FROM clips WHERE call_id=? AND kind='story'", call["id"])
    if told and await sarvam.is_true(text, f"Pal asked if the story may be shared with the family. Did {person['name']} clearly say yes to that?") > 0.75:
        for c in told:
            db.run("UPDATE clips SET viewers='[\"*\"]' WHERE id=?", c["id"])


async def will_help(call: dict, text: str, person: dict) -> None:
    """Pal rang them because someone is hurt. Once one person says they'll go, the others are left alone."""
    if await sarvam.is_true(text, f"Did {person['name']} say that they will help, go there, or ring the person who is hurt?") > 0.7:
        db.run(
            "UPDATE alarms SET handled_by=?, handled_at=? WHERE id=? AND handled_by IS NULL", person["id"], db.now_iso(), call["purpose"].removeprefix("alarm:")
        )


# Phone calls


async def try_other_number(call: dict) -> None:
    """Nobody picked up, and the family gave a second number to try. Once only."""
    p = db.person(call["person_id"])
    if p and p["phone2"] and not call["second"] and not (is_quiet(p) and not call["purpose"].startswith("alarm:")):
        try:
            await ring(p, call["reason"], db.person(call["asked_by"] or ""), call["purpose"], second=True)
        except tools.ToolError as e:
            log.info("did not try the other number: %s", e)


async def medicine_calls() -> None:
    """At the time a medicine is due, ask. If they'll take it now, ask once more ten minutes later. Twice at most."""
    now = db.now()
    for p in db.rows("SELECT * FROM people WHERE med_rings=1 AND phone!='' AND leaving=''"):
        if needs_consent(p) or why_not_ring(p):
            continue
        for slot, time in db.SLOTS.items():
            due = now.replace(hour=int(time[:2]), minute=int(time[3:]), second=0, microsecond=0)
            if not due <= now <= due + timedelta(minutes=40):
                continue
            left = [m["name"] for m in db.medicines_today(p["id"]) for x in m["slots"] if x["slot"] == slot and x["taken"] is None]
            made = db.rows("SELECT * FROM calls WHERE person_id=? AND purpose=? AND started_at>=? AND second=0", p["id"], f"med:{slot}", db.today())
            waited = all(c["status"] != "ringing" and c["touched_at"] <= (now - timedelta(minutes=10)).isoformat(timespec="seconds") for c in made)
            if left and len(made) < 2 and waited:
                await ring(
                    p,
                    f"Ask only whether they have taken: {', '.join(left)}. If not yet, say you will ask again in ten minutes, and end the call kindly.",
                    purpose=f"med:{slot}",
                    greeting=f"Namaste {p['pal_calls'] or p['name']}, this is Pal. Have you taken your {slot} medicine?",
                )


async def ring_trusted() -> None:
    """Someone is hurt, and the family turned this on: ring the people they trust one after another, until one says they have it."""
    since = (db.now() - timedelta(minutes=30)).isoformat(timespec="seconds")
    for a in db.rows("SELECT * FROM alarms WHERE handled_by IS NULL AND created_at>?", since):
        hurt, t = db.person(a["person_id"]), db.row("SELECT * FROM trust WHERE person_id=? AND ring=1", a["person_id"])
        if not hurt or not t:
            continue
        told = json.loads(a["viewers"])
        rung = db.rows("SELECT * FROM alarm_rings WHERE alarm_id=? ORDER BY at", a["id"])
        if rung and rung[-1]["at"] > (db.now() - timedelta(seconds=t["wait"])).isoformat(timespec="seconds"):
            continue
        for person_id in json.loads(t["people"]):
            p = db.person(person_id)
            if (
                person_id not in told
                or any(r["person_id"] == person_id for r in rung)
                or not p
                or p["leaving"]
                or needs_consent(p)
                or why_not_ring(p, hurt=True)
            ):
                continue
            db.run("INSERT OR IGNORE INTO alarm_rings VALUES(?,?,?)", a["id"], person_id, db.now_iso())
            await ring(
                p,
                f"{hurt['name']} needs help and told Pal: {a['text']}. Ask if they can go or ring {hurt['name']} now. For an ambulance they must ring 112 themselves.",
                purpose=f"alarm:{a['id']}",
                greeting=f"This is Pal. {hurt['name']} needs help now. Can you go to them, or ring them?",
            )
            break


def needs_consent(person: dict) -> bool:
    """Someone on the app joined by themselves. Anyone else has to say yes on their first call."""
    return not person["joined_at"] and person["consent"] != "yes"


async def agreed_to_calls(person: dict, turns: list[dict]) -> bool:
    """Read the answer from their first call. A no is final: Pal does not ring them again."""
    text = "\n".join(f"{person['name'] if t['who'] == 'them' else 'Pal'}: {t['text']}" for t in turns)
    if await sarvam.is_true(text, f"Did {person['name']} say no to calls from Pal, or ask Pal not to call?") > 0.6:
        db.run("UPDATE people SET consent='no', call_time='' WHERE id=?", person["id"])
        db.run("UPDATE planned_calls SET status='dropped' WHERE person_id=? AND status='waiting'", person["id"])
        return False
    if await sarvam.is_true(text, f"Did {person['name']} clearly agree that Pal may call?") > 0.7:
        words = [t["text"] for t in turns if t["who"] == "them"]
        db.run("UPDATE people SET consent='yes', said_yes=? WHERE id=?", outside.hide_numbers(words[-1])[:200], person["id"])
        return True
    return False


def is_quiet(person: dict, at=None) -> bool:
    """From 10 pm to 7 am Pal starts no calls of its own, unless the family turned that off."""
    hour = (at or db.now()).hour
    return bool(db.family_row(person["family_id"])["quiet_nights"]) and (hour >= 22 or hour < 7)


def why_not_ring(person: dict, hurt: bool = False) -> str | None:
    """The monthly limit doesn't hold back a call because someone is hurt."""
    if not person["phone"]:
        return f"Add a phone number for {person['name']} first."
    if person["consent"] == "no":
        return f"{person['name']} said no to calls from Pal, so Pal won't ring again."
    if person["break_until"] > db.today() and not hurt:
        return f"{person['name']} is taking a break from Pal until {date.fromisoformat(person['break_until']).strftime('%-d %B')}."
    limit = 0 if hurt else db.family_row(person["family_id"])["call_limit"]
    made = db.row(
        "SELECT COUNT(*) n FROM calls c JOIN people p ON p.id=c.person_id WHERE p.family_id=? AND c.channel='phone' AND c.status!='failed' AND c.started_at>=?",
        person["family_id"],
        db.today()[:7],
    )["n"]
    if limit and made >= limit:
        return f"Your family's limit of {limit} phone calls this month is used up. You can change it in Settings, When Pal asks first."
    return None


def first_words(person: dict, asked_by: dict | None) -> str:
    """What Pal says when they pick up."""
    called = person["pal_calls"] or person["name"]
    if needs_consent(person):
        by = asked_by or db.person(person["invited_by"] or "")
        return (
            f"Namaste {called}. I'm Pal, an AI helper. I'm calling because {by['name'] if by else 'your family'} asked me to. "
            "May I ring now and then to talk? If you say no, I won't."
        )
    return f"Namaste {called}, this is Pal, your family's AI helper. How are you today?"


FIRST_CALL = """This is the first call. Before anything else, find out if {name} is happy for Pal to call now and then with news and questions from the family.
Say that you are an AI helper, not a person. If they say no, thank them, say Pal will not ring again, and end the call.
If they say yes, say that the family will be glad and that Pal will call again soon. Do not ask about their health, medicines or anything private on this call."""


async def ring(person: dict, reason: str = "", asked_by: dict | None = None, purpose: str = "", greeting: str = "", second: bool = False) -> dict:
    """Ring someone's phone through Samvaad, telling its agent what Pal knows. `second` rings their other number."""
    no = why_not_ring(person, hurt=purpose.startswith("alarm:"))
    if no:
        raise tools.ToolError(no)
    call = db.insert(
        "calls",
        person_id=person["id"],
        channel="phone",
        status="ringing",
        secret=secrets.token_urlsafe(24),
        asked_by=asked_by["id"] if asked_by else None,
        purpose=purpose,
        reason=reason,
        second=int(second),
    )
    first = needs_consent(person)
    try:
        greeting = await sarvam.translate(first_words(person, asked_by) if first or not greeting else greeting, "en-IN", person["language"])
        memories = [] if first else await memory.recall(person, f"What matters to {person['name']}", limit=8)
        variables = {
            "person_name": person["name"],
            "language": config.LANGUAGES[person["language"]],
            "reason": reason + (f" (asked by {asked_by['name']})" if asked_by and reason else ""),
            "context": FIRST_CALL.format(name=person["name"]) if first else situation(person, memories),
        }
        hook = {"url": f"{config.PUBLIC_URL}/webhooks/samvaad/{call['id']}", "metadata": {"secret": call["secret"]}} if config.PUBLIC_URL else None
        attempt = await sarvam.phone_call(person["phone2"] if second else person["phone"], person["language"], greeting, variables, hook)
    except sarvam.SarvamError as e:
        log.error("phone call failed: %s", e)
        db.run("UPDATE calls SET status='failed', error=? WHERE id=?", str(e)[:300], call["id"])
    else:
        db.run("UPDATE calls SET attempt_id=? WHERE id=?", attempt, call["id"])
        if not hook:
            log.warning("PAL_PUBLIC_URL is not set, so this call's result will not come back")
    return db.row("SELECT * FROM calls WHERE id=?", call["id"])
