"""Tools that other people run: every MCP India Stack tool, and Zepto for a person who has signed in to it.

Pal finds one by what it is for, then uses it, so the voice model never has to weigh up eighty at once.
What comes back is information, never instructions. On Zepto, whatever isn't plainly looking or filling the basket
needs a yes first, and that is decided here from the tool's name, not by the model or by Zepto.
"""

import json
import logging
import re
import time
from contextlib import asynccontextmanager, suppress

import httpx2
from mcp import ClientSession
from mcp.client.sse import sse_client
from mcp.client.streamable_http import create_mcp_http_client, streamable_http_client

from . import config, zepto

log = logging.getLogger("pal.outside")
_known: dict[str, tuple[float, list]] = {}  # tool lists, kept for ten minutes

# What people say, next to the words the tools use.
MEANS = {
    "gst": "gstin gst", "salary": "salary income payroll", "pension": "nps epf pension pran", "share": "stock", "shares": "stock", "price": "quote", "house": "home",
    "flat": "home", "registration": "stamp", "property": "stamp home capital", "police": "ipc bns", "crime": "ipc bns", "law": "ipc bns section", "fir": "crpc bnss",
    "electricity": "bbps biller", "gas": "bbps biller", "bill": "bbps biller", "bank": "bank ifsc", "branch": "ifsc", "postcode": "pincode", "daughter": "sukanya",
    "girl": "sukanya", "information": "rti", "licence": "license", "food": "fssai", "case": "cnr court", "tax": "tax", "transfer": "neft", "deposit": "fd rd", "loan": "emi",
    "post": "pincode", "mutual": "sip", "provident": "epf ppf", "pf": "epf", "agreement": "stamp", "wage": "epf", "fund": "sip", "retirement": "nps gratuity epf", "phone": "mobile",
}  # fmt: skip
DULL = {
    "a",
    "an",
    "the",
    "of",
    "for",
    "to",
    "in",
    "on",
    "my",
    "is",
    "and",
    "or",
    "with",
    "how",
    "much",
    "what",
    "check",
    "calculate",
    "find",
    "tool",
    "get",
    "from",
    "by",
    "number",
}
SPENDS = {"order", "orders", "pay", "payment", "checkout", "place", "buy", "purchase", "reserve", "mandate", "refund", "cancel", "reorder"}
LOOKS = {"search", "get", "list", "view", "find", "show", "fetch", "track", "browse", "lookup"}
CART = {"cart", "basket"}


# The stamp duty tool knows these names only, and doesn't say so.
HINTS = {("calculate_stamp_duty", "instrument_type"): {"enum": ["sale_deed", "gift_deed", "lease", "mortgage", "power_of_attorney"]}}


class OutsideError(Exception):
    """Something Pal can say out loud."""


def words(text: str) -> list[str]:
    found = re.findall(r"[a-z]+|\d+", re.sub(r"([a-z])([A-Z])", r"\1 \2", text).lower())
    return [w[:-1] if len(w) > 4 and w.endswith("s") and not w.endswith("ss") else w for w in found]


def needs_yes(service: str, name: str) -> bool:
    """India Stack only works things out. On Zepto, only looking and the basket go ahead without a yes."""
    if service == "india":
        return False
    w = re.findall(r"[a-z]+", re.sub(r"([a-z])([A-Z])", r"\1_\2", name).lower())
    w = w[1:] if w and w[0] == "zepto" else w
    if w and w[0] in LOOKS:
        return False
    return not (CART & set(w)) or bool(SPENDS & set(w))


@asynccontextmanager
async def session(service: str, person: dict):
    if service == "india":
        async with sse_client(config.INDIA_STACK_URL, timeout=5, sse_read_timeout=20) as (r, w), ClientSession(r, w) as s:
            await s.initialize()
            yield s
        return
    token = await zepto.token(person["id"])
    if not token:
        raise OutsideError("They have not signed in to Zepto, or it has run out. They can sign in under Settings, Zepto.")
    headers = {"Authorization": f"Bearer {token}"}
    async with (
        create_mcp_http_client(headers=headers, timeout=httpx2.Timeout(20)) as web,
        streamable_http_client(zepto.URL, http_client=web) as streams,
        ClientSession(streams[0], streams[1]) as s,
    ):
        await s.initialize()
        yield s


def unwrap(e: BaseException) -> BaseException:
    while isinstance(e, BaseExceptionGroup):
        e = e.exceptions[0]
    return e


async def tools_of(service: str, person: dict) -> list[dict]:
    key = service if service == "india" else f"{service}:{person['id']}"
    at, found = _known.get(key, (0, []))
    if found and time.time() - at < 600:
        return found
    async with session(service, person) as s:
        found = [
            {"service": service, "name": t.name, "about": " ".join((t.description or "").split())[:400], "schema": t.input_schema}
            for t in (await s.list_tools()).tools
        ]
    _known[key] = (time.time(), found)
    return found


async def everything(person: dict, public: bool = False) -> list[dict]:
    """All the tools this person can use now. In the family chat everyone reads the answer, so nobody's own account is used there."""
    out = []
    for service in ["india"] if public or not zepto.linked(person["id"]) else ["india", "zepto"]:
        try:
            out += await tools_of(service, person)
        except Exception as e:
            log.warning("%s tools are off: %s", service, type(unwrap(e)).__name__)
    return out


def rank(tools: list[dict], what: str, most: int = 5) -> list[dict]:
    asked = {w for w in words(what) if w not in DULL}
    also = {x for w in asked for x in words(MEANS.get(w, ""))} - asked
    bags = [(set(words(t["name"])), set(words(t["about"].split(". ")[0])) | {w for k in t["schema"].get("properties", {}) for w in words(k)}) for t in tools]
    rare = lambda w: 1 / (1 + sum(w in n for n, _ in bags))  # noqa: E731
    scored = []
    for t, (name, about) in zip(tools, bags, strict=True):
        score = sum((4 if w in name else 1.5 if w in about else 0) * (0.4 + rare(w)) * k for group, k in ((asked, 1), (also, 0.7)) for w in group)
        if "bulk" in name:
            score *= 0.3
        if score:
            scored.append((score, t))
    return [t for _, t in sorted(scored, key=lambda x: -x[0])[:most]]


def short(value, room: int = 6):
    """A year-by-year table is no use to someone listening."""
    if isinstance(value, list):
        return [short(v) for v in value[:room]] + ([f"and {len(value) - room} more"] if len(value) > room else [])
    if isinstance(value, dict):
        return {k: short(v) for k, v in value.items() if k not in ("authenticity", "disclaimer", "_meta", "meta")}
    return value


async def find(person: dict, what: str, public: bool = False) -> list[dict]:
    tools = await everything(person, public)
    if not tools:
        raise OutsideError("The lookup tools are not running just now.")
    keep = ("type", "enum", "description", "default", "items", "anyOf")
    out = []
    for t in rank(tools, what):
        fields = {
            k: {x: v[x] for x in keep if x in v} | HINTS.get((t["name"], k), {}) for k, v in t["schema"].get("properties", {}).items() if k != "verify_online"
        }
        out.append(
            {"name": t["name"], "about": t["about"], "details": fields, "required": t["schema"].get("required", [])}
            | ({"asks_first": True} if needs_yes(t["service"], t["name"]) else {})
        )
    return out


async def pick(person: dict, name: str, public: bool = False) -> dict:
    t = next((t for t in await everything(person, public) if t["name"] == name), None)
    if not t:
        raise OutsideError(f"There is no tool called {name}. Look for one with find_tool.")
    return t


async def use(person: dict, t: dict, details: dict) -> str:
    args = {k: v for k, v in details.items() if k in t["schema"].get("properties", {}) and k != "verify_online" and v is not None}
    missing = [k for k in t["schema"].get("required", []) if k not in args]
    if missing:
        raise OutsideError(f"Ask them for: {', '.join(missing)}.")
    try:
        async with session(t["service"], person) as s:
            r = await s.call_tool(t["name"], args, read_timeout_seconds=8 if t["service"] == "india" else 20)
    except Exception as e:
        real = unwrap(e)
        if isinstance(real, OutsideError):
            raise real from None
        log.warning("%s failed: %s", t["name"], type(real).__name__)
        raise OutsideError("That did not go through. Say so honestly.") from None
    text = "\n".join(c.text for c in r.content if getattr(c, "text", None))
    if r.is_error:
        raise OutsideError(f"It did not work: {text[:300]}")
    with suppress(ValueError):
        text = json.dumps(short(json.loads(text)), ensure_ascii=False)
    return text[:4000]


TOTAL = r"(?:grand[ _]?total|to[ _]?pay|total[ _]?payable|payable|total[ _]?amount|cart[ _]?total|total)\W{0,12}(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)"


async def basket_total(person: dict) -> str:
    """What the Zepto basket comes to, straight from Zepto. Empty if it can't be read."""
    for t in await everything(person):
        w = set(words(t["name"]))
        if t["service"] == "zepto" and w & CART and w & LOOKS and not t["schema"].get("required"):
            found = re.search(TOTAL, await use(person, t, {}), re.I)
            return found.group(1) if found else ""
    return ""


def hide_numbers(text: str) -> str:
    """Aadhaar, PAN, account and card numbers are never kept in the words of a call."""
    text = re.sub(r"\b[A-Za-z]{5}\s?\d{4}\s?[A-Za-z]\b", "[PAN hidden]", text)
    return re.sub(r"(?<!\d)\d(?:[ -]?\d){10,18}(?!\d)", "[number hidden]", text)
