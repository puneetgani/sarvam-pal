"""Reports and prescriptions: read with Sarvam Document AI, then explained in plain words."""

import asyncio
import html
import json
import logging
import re
import threading
import unicodedata
from io import BytesIO
from pathlib import Path

import pypdfium2

from . import config, db, plan, sarvam

log = logging.getLogger("pal.health")
NAMES = {"report": "report", "prescription": "prescription", "discharge": "hospital discharge summary"}
TYPES = {"image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf"}
SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["title", "date", "explanation", "questions", "medicines", "readings"],
    "properties": {
        "title": {"type": "string", "description": "What this is, under 6 words, e.g. 'Blood test'. Include the doctor's name only for a prescription."},
        "date": {"type": "string", "description": "Date printed on it as YYYY-MM-DD, or empty."},
        "explanation": {"type": "string", "description": "3 to 6 short sentences saying what it says."},
        "questions": {
            "type": "array",
            "items": {"type": "string"},
            "description": "2 or 3 questions the family could ask the doctor at the next visit, that this paper does not already answer.",
        },
        "medicines": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["name"],
                "properties": {"name": {"type": "string", "description": "Medicine name exactly as printed."}},
            },
        },
        "readings": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["name", "about"],
                "properties": {
                    "name": {"type": "string", "description": "Test name exactly as printed."},
                    "about": {
                        "type": "string",
                        "description": "One short sentence on what this test measures. No numbers, and not whether the result is good or bad.",
                    },
                },
            },
        },
    },
}
RULES = """You explain medical papers to an Indian family in plain words a person with no medical training understands.
- The reader may be the patient or their family, so say "the patient", never "you" or "your".
- Use only what is printed. If something is unreadable or missing, say so. Never fill a gap with a guess.
- For test results, say which are outside the range printed on the report, and what that test measures. If no range is printed, do not judge the number.
- Do not diagnose. Do not suggest starting, stopping or changing any medicine. Do not say everything is fine, or that a treatment was a success, unless the paper does.
- explanation: at most three short sentences about the paper as a whole. No lists. For a report, name the tests that are outside their range; what each test measures goes in readings.
- readings: for a report, every test on it, with what it measures and never whether it is high, low or fine. For a prescription, leave it empty.
- title, medicines and test names stay in English letters as printed. List medicines only if this is a prescription or a discharge summary, and copy them exactly. Do not say in explanation when or how often to take a medicine."""


def as_rows(scan: str) -> str:
    """The scanner writes a table as one long line of HTML. Give every table row its own line, so nothing is read across rows."""
    scan = re.sub(r"</t[dh]>\s*<t[dh][^>]*>", " | ", re.sub(r"</tr>|<br\s*/?>", "\n", scan, flags=re.I), flags=re.I)
    return html.unescape(re.sub(r"</?[a-z][^>]*>", " ", scan, flags=re.I))


WORDS = [
    (r"\b(before|after|with) breakfast\b|\bmorning\b|\bmane\b", ["morning"]),
    (r"\b(before|after|with) lunch\b|\bafternoon\b", ["afternoon"]),
    (r"\bevening\b", ["evening"]),
    (r"\b(before|after|with) dinner\b|\bbed ?time\b|\bat night\b|\bnight\b|\bh\.?s\b", ["night"]),
]


def slots_from(printed: str) -> list[str]:
    """When to take it, read from the printed notation by fixed rules. Every model we tried got this wrong.

    1-0-1 is morning, afternoon, night. With four numbers the third is evening. Anything unclear, such as "once a day"
    or "BD", returns nothing, and a person fills it in.
    """
    text = printed.lower().replace("½", "0.5").replace("–", "-")
    dose = r"(\d+(?:[./]\d+)?)"
    m = re.search(rf"(?<![\d-]){dose}\s*-\s*{dose}\s*-\s*{dose}(?:\s*-\s*{dose})?(?![\d-])", text)
    if m:
        parts = [g for g in m.groups() if g is not None]
        if any(len(re.split(r"[./]", g)[0]) > 2 for g in parts) or (
            len(parts) == 3 and all(p.isdigit() and int(p) for p in parts) and max(map(int, parts)) > 10
        ):
            return []  # more like a date
        names = ["morning", "afternoon", "evening", "night"] if len(parts) == 4 else ["morning", "afternoon", "night"]
        return [n for n, amount in zip(names, parts, strict=True) if amount.strip("0./") != ""]
    if re.search(r"\bnot\b|\bavoid\b|\bif\b|\bsos\b|\bprn\b|\balternate\b|\bweek", text):
        return []
    return [slot for pattern, slots in WORDS if re.search(pattern, text) for slot in slots]


STRENGTH = r"\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|g|ml|iu|units?|%)(?:\s*/\s*\d*\s*ml)?"
FORM = r"^\W*(?:\d+[.)]\s*)?(?:(?:tab(?:let)?|cap(?:sule)?|syp|syrup|inj(?:ection)?|drops?)\b\.?\s*)?"


def check_medicines(found: list[dict], paper: str) -> list[dict]:
    """The model only points out which medicines are listed. The name, strength and timing are then copied by code
    from that medicine's own line, so nothing here is written by a model. Names that aren't on the paper are dropped."""
    out, used = [], set()
    cells = [re.sub(r"\s*(?:\||</t[dh]>\s*<t[dh][^>]*>)\s*", ", ", line.strip(" |")) for line in paper.splitlines()]
    lines = [re.sub(r"[*#]|<[^>]+>|&nbsp;", " ", line) for line in cells]
    for m in found:
        name = re.sub(STRENGTH + r".*$", "", re.sub(FORM, "", m["name"], flags=re.I), flags=re.I).strip(" .,-")
        at = [i for i, line in enumerate(lines) if name and i not in used and re.search(rf"\b{re.escape(name)}\b", line, re.I)]
        # A longer paper can mention it in passing first. Its own line starts with its name.
        at.sort(key=lambda i: not re.match(re.escape(name), re.sub(FORM, "", lines[i], flags=re.I), re.I))
        if not at:
            log.warning("dropped a medicine that is not on the paper")
            continue
        used.add(at[0])
        line = lines[at[0]]
        rest = line[re.search(rf"\b{re.escape(name)}\b", line, re.I).end() :]
        strength = re.search(STRENGTH, rest, re.I)
        printed = " ".join(re.sub(r"(?:\s*,)+", ",", rest[strength.end() :] if strength else rest).split()).strip(" .,-")
        out.append({"name": name, "dose": strength.group().strip() if strength else "", "printed": printed, "slots": slots_from(printed)})
    return out


NUMBER = r"\d+(?:\.\d+)?"
RANGE = rf"(?P<low>{NUMBER})\s*(?:-|–|—|to)\s*(?P<high>{NUMBER})|(?:<=?|≤|up ?to|below|less than)\s*(?P<below>{NUMBER})|(?:>=?|≥|above|more than)\s*(?P<above>{NUMBER})"


def check_readings(found: list[dict], paper: str) -> list[dict]:
    """Like medicines: the model names the tests, and code copies the result and range from that test's own row.

    A row is left out unless it has exactly one result and one range, so an earlier result or a range split by age or sex is never guessed at.
    """
    out, used = [], set()
    lines = [re.sub(r"[*#]", " ", line).replace(",", "") for line in paper.splitlines()]
    for r in found:
        name = re.sub(r"[*#,]", "", r["name"]).strip(" .:|")
        # The test's name must fill the start of its row, so "Haemoglobin" doesn't pick up "Mean cell haemoglobin".
        at = [i for i, line in enumerate(lines) if name and i not in used and re.match(rf"[\s|]*(?:\d+[.)|]\s*)?{re.escape(name)}(?!\w)", line, re.I)]
        if len(at) != 1:
            continue
        used.add(at[0])
        rest = lines[at[0]][re.search(rf"{re.escape(name)}(?!\w)", lines[at[0]], re.I).end() :]
        cells = [c.strip() for c in rest.split("|")[1:]] if "|" in rest else [re.sub(r"\([^)]*\)", " ", rest).strip()]
        if "|" not in rest:  # plain text: take the range out, then what is left starts with the result
            m = re.search(RANGE, cells[0], re.I)
            cells = [cells[0][: m.start()].strip(" :"), m.group()] if m else []
        ranges = [c for c in cells if re.fullmatch(rf"[(\[]?\s*(?:{RANGE})\s*[)\]]?[^\d]*", c, re.I)]
        results = [c for c in cells if c not in ranges and re.match(rf"{NUMBER}(?!\d|\s*[-–/^x]\s*\d)", c)]
        if len(ranges) != 1 or len(results) != 1 or len(re.findall(NUMBER, results[0])) != 1:
            continue
        value = re.match(NUMBER, results[0]).group()
        g = re.search(RANGE, ranges[0], re.I)
        low, high = g["low"] or g["above"], g["high"] or g["below"]
        side = "low" if low and float(value) < float(low) else "high" if high and float(value) > float(high) else ""
        usual = f"{low} to {high}" if low and high else f"above {low}" if low else f"up to {high}"
        out.append({"name": name, "value": value, "usual": usual, "side": side, "about": r["about"]})
    return out


def side_of(value: str, usual: str) -> str:
    """Whether a corrected result is outside the range printed next to it."""
    ends = [float(n) for n in re.findall(NUMBER, usual)]
    low, high = (ends[0], ends[1]) if len(ends) == 2 else (ends[0], None) if usual.startswith("above") else (None, ends[0])
    return "low" if low is not None and float(value) < low else "high" if high is not None and float(value) > high else ""


pdf_lock = threading.Lock()  # the PDF library can only do one thing at a time


def pages_in(data: bytes) -> int:
    with pdf_lock:
        pdf = pypdfium2.PdfDocument(data)
        try:
            return len(pdf)
        finally:
            pdf.close()


def page_picture(path: str, number: int) -> bytes:
    """One page of a PDF as a picture, because the app can't show a PDF."""
    with pdf_lock:
        pdf = pypdfium2.PdfDocument(path)
        try:
            page = pdf[number - 1]
            scale = min(2.0, 2000 / max(page.get_size()))
            image = page.render(scale=scale).to_pil().convert("RGB")
        finally:
            pdf.close()
    out = BytesIO()
    image.save(out, "JPEG", quality=85)
    return out.getvalue()


def save(person: dict, uploader: dict, kind: str, data: bytes, ext: str) -> dict:
    d = db.insert("documents", person_id=person["id"], kind=kind, uploaded_by=uploader["id"], language="en-IN")
    folder = config.DATA / "documents"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{d['id']}.{ext}"
    path.write_bytes(data)
    try:
        pages = pages_in(data) if ext == "pdf" else 1
    except pypdfium2.PdfiumError:
        pages = 0  # locked or damaged. Reading it will say so
    db.run("UPDATE documents SET file_path=?, pages=? WHERE id=?", str(path), pages, d["id"])
    return db.row("SELECT * FROM documents WHERE id=?", d["id"])


async def read(document_id: str, mime: str) -> None:
    d = db.row("SELECT * FROM documents WHERE id=?", document_id)
    try:
        with open(d["file_path"], "rb") as f:
            text = as_rows(await sarvam.read_document(f.read(), d["file_path"].rsplit("/", 1)[-1], mime, "en-IN"))
        if len(text.strip()) < 20:
            raise ValueError("no text")
        paper = f"This is a {NAMES[d['kind']]}.\n\n{text[:20000]}"
        result, act_on, concerns = await asyncio.gather(
            sarvam.chat_json(RULES + "\n- Write explanation and questions in English.", paper, SCHEMA),
            sarvam.chat_json(plan.RULES, paper, plan.only("follow_ups", "care", "warnings")),
            sarvam.chat_json(plan.RULES + "\n- Write title and why in English.", paper, plan.only("concerns")),
        )
        result |= plan.check(act_on | concerns, text)
        result["medicines"] = check_medicines(result["medicines"], text) if d["kind"] != "report" else []
        result["readings"] = check_readings(result["readings"], text) if d["kind"] == "report" else []
    except Exception as e:
        log.error("could not read document: %s", e)
        db.run(
            "UPDATE documents SET status='failed', error=? WHERE id=?", "Pal couldn't read this one. Lay it flat in good light and scan it again.", document_id
        )
        return
    db.run(
        "UPDATE documents SET status='ready', title=?, result=?, paper=? WHERE id=?", result["title"], json.dumps(result, ensure_ascii=False), text, document_id
    )


EMPTY = {"readings": [], "follow_ups": [], "care": [], "warnings": [], "concerns": []}


def in_order(r: dict) -> list[str]:
    """Everything that is translated for a reader. Words copied as proof stay as printed."""
    return [
        r["explanation"],
        *r["questions"],
        *[x["about"] for x in r["readings"]],
        *r["care"],
        *r["warnings"],
        *[c[k] for c in r["concerns"] for k in ("title", "why")],
    ]


def view(d: dict) -> dict:
    out = {k: d[k] for k in ("id", "person_id", "kind", "title", "status", "error", "created_at")}
    out |= {"checked": bool(d["checked"]), "only_for": json.loads(d["only_for"] or "[]"), "uploaded_by": d["uploaded_by"]}
    out |= {"pages": d["pages"], "planned": bool(d["planned"])}
    out["is_photo"] = not d["file_path"].endswith(".pdf")
    return out | {"result": EMPTY | json.loads(d["result"]) if d["result"] else None}


async def view_in(d: dict, language: str) -> dict:
    """The document with its explanation in the reader's language. It is explained once, in English, then translated for each reader."""
    shown = view(d)
    if d["status"] != "ready" or language == d["language"]:
        return shown
    r = shown["result"]
    original = in_order(r)
    saved = db.row("SELECT text FROM translations WHERE message_id=? AND language=?", d["id"], language)
    words = json.loads(saved["text"]) if saved else []
    if len(words) != len(original):
        try:
            words = await asyncio.gather(*[in_words(t, d["language"], language) for t in original])
        except sarvam.SarvamError as e:
            log.error("could not translate a document: %s", e)
            return shown
        db.run("INSERT OR REPLACE INTO translations VALUES(?,?,?)", d["id"], language, json.dumps(words, ensure_ascii=False))
    left = iter(words)
    take = lambda n: [next(left) for _ in range(n)]  # noqa: E731
    shown["result"] = {
        **r,
        "explanation": take(1)[0],
        "questions": take(len(r["questions"])),
        "readings": [x | {"about": next(left)} for x in r["readings"]],
        "care": take(len(r["care"])),
        "warnings": take(len(r["warnings"])),
        "concerns": [c | {"title": next(left), "why": next(left)} for c in r["concerns"]],
    }
    shown["language"] = language
    return shown


async def in_words(text: str, source: str, target: str) -> str:
    """A reading such as 142/88 must survive translation. If any number changed, show the original instead."""
    if source == target:
        return text
    for _ in range(2):
        there = await sarvam.translate(text, source, target)
        if numbers(text) == numbers(there):
            return there
    log.warning("a translation changed a number, so the original is shown")
    return text


def numbers(text: str) -> list[str]:
    """Sorted, because another language may put them in another order. Numbers in Indian digits count as the same."""
    return sorted(re.findall(r"\d+", "".join(str(unicodedata.digit(c)) if c.isdigit() and not c.isascii() else c for c in text)))


def remove(d: dict) -> None:
    Path(d["file_path"]).unlink(missing_ok=True)
    db.run("DELETE FROM translations WHERE message_id=?", d["id"])
    db.run("DELETE FROM paper_chat WHERE document_id=?", d["id"])
    db.run("DELETE FROM documents WHERE id=?", d["id"])
