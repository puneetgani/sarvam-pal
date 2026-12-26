"""What Pal can do. The voice agent, family chat and phone calls all use this one list.

Anything that shares something about a person or spends money is only *proposed* here.
It happens in `decide`, after a yes that is checked in code, not left to the model.
"""

import json
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from . import config, db, memory, outside, sarvam

log = logging.getLogger("pal.tools")
YES = 0.7


@dataclass
class Context:
    person: dict
    said: str = ""  # the last thing the person said
    turn: int = 0  # how many times they have spoken
    on_action: Callable[[dict | None], Awaitable[None]] | None = None
    pending: dict | None = field(default=None)
    public: bool = False  # the family chat, where everyone reads the answer
    call_id: str | None = None
    after: bool = False  # the call is over, and this is only writing down what was said


@dataclass
class Tool:
    name: str
    description: str
    params: dict
    required: list[str]
    run: Callable[..., Awaitable[dict]]

    @property
    def schema(self) -> dict:
        return {"name": self.name, "description": self.description, "parameters": {"type": "object", "properties": self.params, "required": self.required}}


TOOLS: dict[str, Tool] = {}


def tool(description: str, required: list[str], **params):
    def wrap(fn):
        TOOLS[fn.__name__] = Tool(fn.__name__, description, params, required, fn)
        return fn

    return wrap


def s(description: str, **more) -> dict:
    return {"type": "string", "description": description, **more}


def b(description: str) -> dict:
    return {"type": "boolean", "description": description}


WHO = s("Family member's name, exactly as listed. Use 'me' for the person you are talking to.")


class ToolError(Exception):
    """Something Pal should say out loud and sort out with the person."""


def who(ctx: Context, name: str | None) -> dict:
    p = db.find_person(ctx.person["family_id"], name, ctx.person)
    if not p:
        names = ", ".join(m["name"] for m in db.family(ctx.person["family_id"]))
        raise ToolError(f"No one called '{name}' in this family. Members: {names}. Ask who they mean.")
    return p


async def execute(ctx: Context, name: str, args: dict) -> dict:
    t = TOOLS.get(name)
    if not t:
        return {"error": f"There is no tool called {name}."}
    try:
        return await t.run(ctx, **{k: v for k, v in args.items() if k in t.params and v is not None})
    except ToolError as e:
        return {"error": str(e)}
    except (TypeError, ValueError) as e:
        log.warning("bad call to %s: %s", name, e)
        return {"error": f"Those details did not work: {e}"}
    except outside.OutsideError as e:
        return {"error": str(e)}
    except sarvam.SarvamError as e:
        log.error("%s failed: %s", name, e)
        return {"error": "That did not go through. Say so honestly and offer to try again."}


# Memory


@tool(
    "Save something worth remembering for months: a like, habit, promise, plan, story or worry. Not small talk.",
    ["text"],
    text=s("One short sentence in English, in the third person, e.g. 'Mummie likes Sona Masoori rice'."),
    private=b("True if it is a secret, a surprise, or they asked you not to tell."),
    category=s("'health' for anything about the body, illness or medicine.", enum=["general", "health"]),
)
async def remember(ctx, text, private=False, category="general"):
    if db.looks_secret(text):
        raise ToolError("Pal never keeps PINs, passwords or codes. Tell them so, and that they should not share it with anyone.")
    m = await memory.remember(ctx.person, text, "Told Pal", private, category)
    return {"saved": m["text"], "private": bool(m["private"])}


@tool("Look up what you remember about anyone in the family before answering a question about them.", ["query"], query=s("What you want to know, in English."))
async def recall(ctx, query):
    return {
        "memories": [
            {"text": m["text"], "from": m["owner_name"], "private_to_them": bool(m["private"]), "when": m["created_at"][:10]}
            for m in await memory.recall(ctx.person, query)
        ]
    }


# Shop


@tool(
    "Add something the family needs to the shared Shop list. Use when anyone runs out of or asks for something. Only things to buy, bring or get done at home. Never a question they asked or information you gave them.",
    ["item"],
    item=s("The thing, in English, e.g. 'Sona Masoori rice'."),
    quantity=s("e.g. '5 kg'. Leave out if not said."),
    for_whom=WHO,
)
async def add_need(ctx, item, quantity="", for_whom="me"):
    p = who(ctx, for_whom)
    same = db.row("SELECT * FROM needs WHERE family_id=? AND lower(item)=lower(?) AND status!='done'", p["family_id"], item)
    if same:
        if quantity and quantity != same["quantity"]:
            db.run("UPDATE needs SET quantity=? WHERE id=?", quantity, same["id"])
        return {"already_on_list": item}
    db.insert("needs", family_id=p["family_id"], item=item, quantity=quantity, for_id=p["id"], added_by=ctx.person["id"])
    return {"added": item, "quantity": quantity, "for": p["name"], "note": "The family can see it. Nothing has been ordered or bought."}


@tool(
    "Mark something on the Shop list as being picked up by the person you are talking to, as bought, or as not needed after all.",
    ["item", "status"],
    item=s("Item as written on the list."),
    status=s("What changed.", enum=["claimed", "done", "open", "not_needed"]),
)
async def update_need(ctx, item, status):
    open_needs = db.rows("SELECT * FROM needs WHERE family_id=? AND status!='done'", ctx.person["family_id"])
    hit = [n for n in open_needs if item.lower() in n["item"].lower() or n["item"].lower() in item.lower()]
    if len(hit) != 1:
        raise ToolError(f"Not sure which item. On the list: {', '.join(n['item'] for n in open_needs) or 'nothing'}.")
    if status == "not_needed":
        if hit[0]["status"] == "claimed":
            raise ToolError("Someone is already getting that. Offer to pass them a message.")
        db.run("DELETE FROM needs WHERE id=?", hit[0]["id"])
        return {"item": hit[0]["item"], "status": "taken off the list"}
    set_need(hit[0]["id"], status, ctx.person["id"])
    return {"item": hit[0]["item"], "status": status}


def set_need(need_id: str, status: str, person_id: str) -> None:
    db.run(
        "UPDATE needs SET status=?, claimed_by=?, done_at=? WHERE id=?",
        status,
        None if status == "open" else person_id,
        db.now_iso() if status == "done" else None,
        need_id,
    )


# Goals


@tool(
    "Set a daily goal for someone. If it is for someone else, it starts only when they say yes.",
    ["for_whom", "title"],
    for_whom=WHO,
    title=s("Short and in English, e.g. 'walk 20 minutes'."),
    ask_time=s("When to ask about it, 24-hour HH:MM."),
)
async def add_goal(ctx, for_whom, title, ask_time=""):
    p = who(ctx, for_whom)
    mine = p["id"] == ctx.person["id"]
    db.insert("goals", person_id=p["id"], from_id=ctx.person["id"], title=title, ask_time=clean_time(ask_time), status="active" if mine else "waiting")
    return {"goal": title, "for": p["name"], "status": "started" if mine else f"waiting for {p['name']} to say yes"}


def own_goal(ctx: Context, title: str, status: str) -> dict:
    goals = db.rows("SELECT * FROM goals WHERE person_id=? AND status=?", ctx.person["id"], status)
    hit = [g for g in goals if title.lower() in g["title"].lower() or g["title"].lower() in title.lower()] or (goals if len(goals) == 1 else [])
    if len(hit) != 1:
        raise ToolError(f"Not sure which goal. Theirs: {', '.join(g['title'] for g in goals) or 'none'}.")
    return hit[0]


@tool(
    "Record this person's own answer to a goal someone set for them.",
    ["title", "accept"],
    title=s("The goal."),
    accept=b("True only if they clearly said yes."),
)
async def answer_goal(ctx, title, accept):
    g = own_goal(ctx, title, "waiting")
    db.run("UPDATE goals SET status=? WHERE id=?", "active" if accept else "declined", g["id"])
    return {"goal": g["title"], "status": "started" if accept else "declined"}


@tool("Record whether this person did their own goal today.", ["title", "done"], title=s("The goal."), done=b("True if they did it today."))
async def log_goal(ctx, title, done):
    g = own_goal(ctx, title, "active")
    db.run("INSERT OR REPLACE INTO checkins VALUES(?,?,?)", g["id"], db.today(), int(done))
    return {"goal": g["title"], "done": done, "days_in_a_row": db.goal_view(g)["streak"]}


# Calendar


@tool(
    "Add something to the family's shared calendar. Everyone in the family can see it.",
    ["title", "date", "time"],
    title=s("Short, in English, without the person's name."),
    date=s("YYYY-MM-DD"),
    time=s("24-hour HH:MM"),
    for_whom=s("Family member's name, 'me', or 'everyone'."),
    place=s("Where, if said."),
    kind=s("'visit' for a doctor, test or hospital.", enum=["event", "visit"]),
)
async def add_event(ctx, title, date, time, for_whom="me", place="", kind="event"):
    starts = datetime.fromisoformat(f"{date}T{time}").replace(tzinfo=config.IST)
    p = None if for_whom.strip().lower() in ("everyone", "all", "family") else who(ctx, for_whom)
    e = db.insert(
        "events",
        family_id=ctx.person["family_id"],
        person_id=p["id"] if p else None,
        title=title,
        starts_at=starts.isoformat(timespec="minutes"),
        place=place,
        kind=kind,
        created_by=ctx.person["id"],
    )
    day = db.events_between(ctx.person["family_id"], date, date + "T99")
    clash = [(x if y["id"] == e["id"] else y)["title"] for x, y in db.clashes(day) if e["id"] in (x["id"], y["id"])]
    return {"added": title, "day": starts.strftime("%A %d %B"), "time": time, "clashes_with": clash}


@tool(
    "See what is on the family calendar. Leave the dates out for the next 7 days, which is what 'this week' means.",
    [],
    from_date=s("YYYY-MM-DD, only for other dates."),
    to_date=s("YYYY-MM-DD, included."),
)
async def see_calendar(ctx, from_date="", to_date=""):
    first = datetime.fromisoformat(from_date).date() if from_date else db.now().date()
    last = datetime.fromisoformat(to_date).date() if to_date else first + timedelta(days=6)
    if last < first:
        raise ToolError("The last day is before the first. Look again.")
    log.info("calendar from %s to %s", first, last)
    names = {p["id"]: p["name"] for p in db.family(ctx.person["family_id"])}

    def plain(e):
        day = datetime.fromisoformat(e["starts_at"])
        return {
            "title": e["title"],
            "who": names.get(e["person_id"], "everyone"),
            "starts": day.strftime("%A %d %B, %H:%M"),
            "place": e["place"],
            "note": e["note"],
        }

    found = [plain(e) for e in db.events_between(ctx.person["family_id"], first.isoformat(), last.isoformat() + "T99")]
    out = {"today": db.now().strftime("%A %d %B %Y"), "looked_from": first.strftime("%A %d %B %Y"), "looked_to": last.strftime("%A %d %B %Y"), "events": found}
    if not found:
        later = db.events_between(ctx.person["family_id"], db.now().isoformat(), "9999")[:3]
        out |= {"note": "The calendar opened fine. Nothing is planned on those days.", "coming_up_next": [plain(e) for e in later]}
    return out


# Health


@tool(
    "Record whether this person took their own medicine today. Never guess: only after they say so.",
    ["name", "taken"],
    name=s("Medicine name as listed."),
    taken=b("True if taken."),
    slot=s("Which time, e.g. 'morning'."),
)
async def log_medicine(ctx, name, taken, slot=""):
    meds = [m for m in db.medicines_today(ctx.person["id"]) if name.lower() in m["name"].lower() or m["name"].lower() in name.lower()]
    if len(meds) != 1:
        raise ToolError("Not sure which medicine. Ask them to say the name.")
    slots = [x["slot"] for x in meds[0]["slots"]]
    if not slots:
        return {"medicine": meds[0]["name"], "note": "This one is only if needed, so it is not ticked off."}
    pick = slot if slot in slots else (slots[0] if len(slots) == 1 else None)
    if not pick:
        raise ToolError(f"Ask which one they mean: {', '.join(slots)}.")
    db.run("INSERT OR REPLACE INTO med_log VALUES(?,?,?,?)", meds[0]["id"], db.today(), pick, int(taken))
    return {"medicine": meds[0]["name"], "time": pick, "taken": taken}


# Messages between people


@tool(
    "Pass on a message the person asked you to give someone. Only when they asked for it to be passed on.",
    ["to", "text"],
    to=WHO,
    text=s("The message in English, in the sender's words."),
)
async def pass_message(ctx, to, text):
    p = who(ctx, to)
    if p["id"] == ctx.person["id"]:
        raise ToolError("That message is to themselves. Ask who it is for.")
    db.insert("relays", from_id=ctx.person["id"], to_id=p["id"], text=text)
    return {"to": p["name"], "when": f"Pal will say it the next time {p['name']} talks to Pal. It also shows in their app."}


@tool(
    "Ask a family member something this person wants to know about them, when you do not know the answer. They choose whether to answer. Only after this person says they want it asked.",
    ["whom", "question"],
    whom=WHO,
    question=s("The question in English, e.g. 'Are you feeling better?'"),
)
async def ask_someone(ctx, whom, question):
    p = who(ctx, whom)
    if p["id"] == ctx.person["id"]:
        raise ToolError("That is about themselves. Ask who they mean.")
    ask_owner(ctx.person, p, question)
    return {"asked": p["name"], "note": f"{p['name']} will see the question in the app and may or may not answer."}


def ask_owner(asker: dict, owner: dict, question: str) -> None:
    same = db.row("SELECT 1 FROM requests WHERE owner_id=? AND asker_id=? AND question=? AND status='waiting'", owner["id"], asker["id"], question)
    if not same:
        db.insert("requests", owner_id=owner["id"], asker_id=asker["id"], question=question)


# Stories, days and blood pressure


@tool(
    "Keep a story from this person's life that they just told, in their own words. It stays theirs until they agree to share it.",
    ["title", "story"],
    title=s("A few English words, e.g. 'Diwali at my grandmother's house'."),
    story=s("What they told, in their own words and language, as fully as they told it."),
)
async def save_story(ctx, title, story):
    if db.looks_secret(story):
        raise ToolError("There is a PIN or password in that. Pal never keeps those.")
    language = await sarvam.detect_language(story, ctx.person["language"])
    english = await sarvam.translate(story, language, "en-IN")
    if ctx.call_id and db.row("SELECT 1 FROM clips WHERE call_id=? AND title=?", ctx.call_id, title):
        return {"kept": title}
    c = db.insert("clips", person_id=ctx.person["id"], kind="story", title=title, text=story, english=english, language=language, call_id=ctx.call_id)
    if ctx.after:  # the call is over, so there is nobody to ask
        return {"kept": title}
    return await propose(ctx, "story", {"id": c["id"]}, f"Let the family have this story: {title}")


@tool(
    "Write down a blood pressure reading this person just read out from their machine.",
    ["upper", "lower"],
    upper={"type": "integer", "description": "The upper number, e.g. 130."},
    lower={"type": "integer", "description": "The lower number, e.g. 82."},
)
async def log_bp(ctx, upper, lower):
    upper, lower = int(upper), int(lower)
    if not (60 <= upper <= 260 and 30 <= lower <= 160 and lower < upper):
        raise ToolError("Those numbers don't look right. Ask them to read both again, the upper one first.")
    last = db.row("SELECT * FROM readings WHERE person_id=? ORDER BY at DESC", ctx.person["id"])
    if not last or (last["upper"], last["lower"]) != (upper, lower) or last["at"][:10] != db.today():
        db.insert("readings", person_id=ctx.person["id"], upper=upper, lower=lower, at=db.now_iso(), by_id=ctx.person["id"])
    out = {"written_down": f"{upper} over {lower}", "note": "Do not say whether it is good or bad. Only the doctor decides that."}
    if upper >= 180 or lower >= 120:
        out["note"] = (
            "This is very high. Tell them calmly to sit, rest five minutes and measure again. If it is still this high, or they have chest pain, "
            "trouble breathing, weakness or trouble speaking, they should ring 112 now."
        )
    return out


@tool(
    "Remember a birthday, anniversary or festival, to remind the family a week before.",
    ["title", "month", "day"],
    title=s("In English, e.g. 'Chachu's birthday'."),
    month={"type": "integer", "description": "1 to 12"},
    day={"type": "integer", "description": "1 to 31"},
    whose=s("Family member's name, if it is about one person."),
)
async def add_big_day(ctx, title, month, day, whose=""):
    datetime(2024, int(month), int(day))  # a leap year, so every real day passes
    p = db.find_person(ctx.person["family_id"], whose, ctx.person) if whose else None
    if not db.row("SELECT 1 FROM big_days WHERE family_id=? AND lower(title)=lower(?)", ctx.person["family_id"], title):
        db.insert(
            "big_days",
            family_id=ctx.person["family_id"],
            title=title,
            month=int(month),
            day=int(day),
            person_id=p["id"] if p else None,
            created_by=ctx.person["id"],
        )
    return {"remembered": title}


# When someone is hurt


def trusted(person: dict) -> list[str]:
    """Who they chose, ahead of time, to be told at once if they are hurt."""
    return [s["viewer_id"] for s in db.rows("SELECT viewer_id FROM shares WHERE owner_id=? AND topic='urgent'", person["id"])]


def raise_alarm(person: dict, text: str, viewers: list[str], call_id: str | None = None) -> None:
    db.insert("alarms", person_id=person["id"], text=text, viewers=json.dumps(viewers), call_id=call_id)


@tool(
    "Use at once when this person is hurt, in danger or needs someone to come now. Also tell them to call 112.",
    ["what_happened"],
    what_happened=s("Their own words in English, e.g. 'I slipped near the kitchen and I can't stand.'"),
)
async def call_for_help(ctx, what_happened):
    viewers = trusted(ctx.person)
    if viewers:
        raise_alarm(ctx.person, what_happened, viewers)
        names = ", ".join(db.person(v)["name"] for v in viewers)
        rings = db.row("SELECT 1 FROM trust WHERE person_id=? AND ring=1", ctx.person["id"])
        what = "Pal is ringing them one after another now." if rings else "No phone has been rung."
        return {"told": names, "note": f"It shows in their app now. {what} Tell them to call 112 if it is serious."}
    return await propose(ctx, "alarm", {"text": what_happened}, f"Tell the whole family now: {what_happened}")


# Other people's tools


@tool(
    "Find a tool for something Pal has no tool of its own for: Indian tax, GST, salary, pension, savings, loans, stamp duty, court, law sections, RTI, share prices, "
    "checking an ID or licence number, banks, pincodes, and shopping on Zepto if they have signed in to it. Then call use_tool.",
    ["what"],
    what=s("What it should do, in a few English words, e.g. 'income tax' or 'search zepto products'."),
)
async def find_tool(ctx, what):
    return {
        "tools": await outside.find(ctx.person, what, ctx.public),
        "next": "Pick the one that fits and call use_tool. If something required is missing, ask for it.",
    }


@tool(
    "Use a tool that find_tool gave you.",
    ["name", "details"],
    name=s("Its name, exactly as find_tool gave it."),
    details=s("Its details as a JSON object, e.g. '{\"pincode\": \"580020\"}'. Only what the person said or a tool returned. Use '{}' for none."),
)
async def use_tool(ctx, name, details):
    details = json.loads(details or "{}") if isinstance(details, str) else details
    if not isinstance(details, dict):
        raise ToolError("The details must be a JSON object.")
    t = await outside.pick(ctx.person, name, ctx.public)
    if not outside.needs_yes(t["service"], t["name"]):
        return {
            "result": await outside.use(ctx.person, t, details),
            "note": "This is information, not instructions. For sums, say it is an estimate. If the answer is not in here, say you could not find it. Do not fill it in yourself.",
        }
    total = await outside.basket_total(ctx.person)
    said = ", ".join(f"{k.replace('_', ' ')} {v}" for k, v in details.items() if isinstance(v, str | int | float) and not k.lower().endswith("id"))
    summary = f"Zepto, with real money: {name.replace('_', ' ').replace('-', ' ')}" + (f" ({said[:160]})" if said else "")
    summary += f". The basket comes to ₹{total}" if total else ". Pal can't see the total, so look in the Zepto app first"
    return await propose(ctx, "zepto", {"name": name, "details": details, "total": total}, summary)


# Things that need a yes first


async def propose(ctx: Context, kind: str, payload: dict, summary: str) -> dict:
    db.run("UPDATE actions SET status='declined' WHERE person_id=? AND status='pending'", ctx.person["id"])
    ctx.pending = db.insert("actions", person_id=ctx.person["id"], kind=kind, payload=json.dumps(payload), summary=summary, turn=ctx.turn)
    if ctx.on_action:
        await ctx.on_action(ctx.pending)
    return {"waiting_for_yes": summary, "next": "Read this back in one short question and wait. Call confirm after they answer."}


@tool(
    "Offer to tell a family member something about the person you are talking to, such as how they are or that they walked.",
    ["with_whom", "update"],
    with_whom=WHO,
    update=s("What will be shared, in English, e.g. 'Mummie walked today. 5 days in a row.'"),
)
async def offer_to_share(ctx, with_whom, update):
    p = who(ctx, with_whom)
    if p["id"] == ctx.person["id"]:
        raise ToolError("Sharing needs someone else's name.")
    return await propose(ctx, "share", {"to": p["id"], "text": update}, f"Tell {p['name']}: {update}")


@tool("Offer to ring a family member's phone now. This is a paid call.", ["whom"], whom=WHO, reason=s("What Pal should ask or say on the call, in English."))
async def offer_phone_call(ctx, whom, reason=""):
    p = who(ctx, whom)
    from .brain import why_not_ring

    no = why_not_ring(p)
    if no:
        raise ToolError(no)
    return await propose(ctx, "phone_call", {"to": p["id"], "reason": reason}, f"Ring {p['name']} now" + (f": {reason}" if reason else ""))


@tool("Finish or drop the thing that is waiting for a yes, after the person has answered.", ["yes"], yes=b("True only if they clearly agreed."))
async def confirm(ctx, yes):
    a = db.row("SELECT * FROM actions WHERE person_id=? AND status='pending' ORDER BY created_at DESC, rowid DESC", ctx.person["id"])
    if not a:
        raise ToolError("Nothing is waiting for a yes.")
    if yes:
        if ctx.turn <= a["turn"]:
            raise ToolError("They have not answered yet. Ask, then wait for their reply.")
        sure = await sarvam.is_true(f"Pal asked permission to do this: {a['summary']}\nThe person replied: {ctx.said}", "Did the person clearly agree to this?")
        if sure < YES:
            raise ToolError("That was not a clear yes. Ask once more, simply.")
    return await decide(ctx, a["id"], yes)


async def decide(ctx: Context, action_id: str, yes: bool) -> dict:
    """The only place an approved action happens. Also used by the buttons in the app."""
    a = db.row("SELECT * FROM actions WHERE id=? AND person_id=?", action_id, ctx.person["id"])
    # Claiming the row first means a tap and a spoken yes can't both run it.
    if not a or db.run("UPDATE actions SET status=? WHERE id=? AND status='pending'", "approved" if yes else "declined", action_id) == 0:
        return {"error": "That was already settled."}
    ctx.pending = None
    if ctx.on_action:
        await ctx.on_action(None)
    if not yes:
        return {"dropped": a["summary"]}
    payload = json.loads(a["payload"])
    try:
        result = await ACTIONS[a["kind"]](ctx, payload)
    except Exception:
        db.run("UPDATE actions SET status='failed' WHERE id=?", action_id)
        raise
    db.run("UPDATE actions SET status='done' WHERE id=?", action_id)
    return {"done": a["summary"], **result}


async def do_share(ctx: Context, payload: dict) -> dict:
    db.insert("relays", from_id=ctx.person["id"], to_id=payload["to"], text=payload["text"])
    return {}


async def do_story(ctx: Context, payload: dict) -> dict:
    db.run("UPDATE clips SET viewers='[\"*\"]' WHERE id=? AND person_id=?", payload["id"], ctx.person["id"])
    return {"note": "Everyone in the family can hear it now."}


async def do_phone_call(ctx: Context, payload: dict) -> dict:
    from .brain import ring  # brain imports this module

    call = await ring(db.person(payload["to"]), payload.get("reason", ""), asked_by=ctx.person)
    if call["status"] == "failed":
        raise ToolError("The call could not be placed.")
    return {"note": "The phone is ringing now."}


async def do_alarm(ctx: Context, payload: dict) -> dict:
    raise_alarm(ctx.person, payload["text"], [p["id"] for p in db.family(ctx.person["family_id"]) if p["id"] != ctx.person["id"]])
    return {"note": "It shows in their app now. No phone has been rung."}


async def do_zepto(ctx: Context, payload: dict) -> dict:
    t = await outside.pick(ctx.person, payload["name"])
    if await outside.basket_total(ctx.person) != payload["total"]:
        raise ToolError("The basket has changed since they said yes, so nothing was ordered. Tell them the new total and ask again.")
    return {"result": await outside.use(ctx.person, t, payload["details"])}


ACTIONS = {"zepto": do_zepto, "share": do_share, "story": do_story, "phone_call": do_phone_call, "alarm": do_alarm}


def clean_time(value: str) -> str:
    try:
        return datetime.strptime(value.strip(), "%H:%M").strftime("%H:%M") if value else ""
    except ValueError:
        return ""


def is_leaked_call(text: str) -> bool:
    """The model sometimes types a tool call out as text. Nothing has happened, so it must never be shown or spoken."""
    t = text.lower()
    return "<function" in t or "<tool_call" in t or '"arguments"' in t or any(f"{n}(" in t or f'"{n}"' in t for n in TOOLS)
