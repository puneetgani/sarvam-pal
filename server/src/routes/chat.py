"""Family chat, beyond writing in it: photos, every language of a message, and turning speech into words."""

from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel

from pal import config, db, sarvam
from pal.web import Language, Maybe, Me, Text, later, ours, upload, wav

router = APIRouter()


@router.post("/transcribe")
async def hear_me(me: Me, file: Annotated[UploadFile, File()]):
    """Words from a recording, to check before they go anywhere. The recording is not kept."""
    text, language = await sarvam.transcribe(await upload(file, 10), file.filename or "note.m4a", file.content_type or "audio/mp4")
    if not text:
        raise HTTPException(422, "Pal didn't hear any words. Hold the phone closer and try again.")
    return {"text": text, "language": language}


@router.post("/chat/photo")
async def send_photo(me: Me, file: Annotated[UploadFile, File()], caption: Annotated[Maybe, Form()] = ""):
    data = await upload(file, 10)
    ext = "jpg" if data.startswith(b"\xff\xd8\xff") else "png" if data.startswith(b"\x89PNG\r\n") else None  # look at the file, not its label
    if not ext:
        raise HTTPException(415, "Pal can send JPEG and PNG photos.")
    language = await sarvam.detect_language(caption, me["language"]) if caption else me["language"]
    m = db.insert("messages", family_id=me["family_id"], sender_id=me["id"], text=caption, language=language)
    folder = config.DATA / "photos"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{m['id']}.{ext}"
    path.write_bytes(data)
    db.run("UPDATE messages SET photo=? WHERE id=?", str(path), m["id"])
    m["photo"] = str(path)
    from api import message_view, translate_for_family

    if caption:
        later(translate_for_family(m))
    return message_view(m, me)


@router.get("/chat/{message_id}/photo")
def get_photo(me: Me, message_id: str):
    m = ours(me, "messages", message_id, "family")
    if not m["photo"] or not Path(m["photo"]).is_file():
        raise HTTPException(404, "The photo is no longer there.")
    return FileResponse(m["photo"], headers={"Cache-Control": "private, no-store"})


@router.get("/chat/{message_id}/languages")
def in_every_language(me: Me, message_id: str):
    """Who gets this message in which words."""
    m = ours(me, "messages", message_id, "family")
    words = {t["language"]: t["text"] for t in db.rows("SELECT * FROM translations WHERE message_id=?", m["id"])} | {m["language"]: m["text"]}
    readers: dict[str, list[str]] = {}
    for p in db.family(me["family_id"]):
        if p["id"] != m["sender_id"]:
            readers.setdefault(p["language"], []).append(p["id"])
    return {
        "id": m["id"],
        "sender_id": m["sender_id"],
        "text": m["text"],
        "language": m["language"],
        "created_at": m["created_at"],
        "photo": bool(m["photo"]),
        "readers": [{"language": lang, "people": ids, "text": words.get(lang)} for lang, ids in readers.items()],
    }


@router.get("/chat/{message_id}/languages/{language}/speech")
async def hear_language(me: Me, message_id: str, language: Language):
    m = ours(me, "messages", message_id, "family")
    t = {"text": m["text"]} if language == m["language"] else db.row("SELECT text FROM translations WHERE message_id=? AND language=?", m["id"], language)
    if not t or not t["text"]:
        raise HTTPException(404, "There are no words in that language yet.")
    return wav(await sarvam.speak(t["text"], language, me))


class Wrong(BaseModel):
    problem: Text


@router.post("/chat/{message_id}/languages/{language}")
async def translate_again(me: Me, message_id: str, language: Language, body: Wrong):
    m = ours(me, "messages", message_id, "family")
    old = db.row("SELECT text FROM translations WHERE message_id=? AND language=?", m["id"], language)
    if language == m["language"] or not m["text"]:
        raise HTTPException(422, "That is the message itself, not a translation.")
    r = await sarvam.chat_json(
        f"You correct one translation of a family chat message into {config.LANGUAGES[language]}, in its own script. "
        "Translate the message faithfully, taking the reader's remark into account. Keep every name and number. "
        "The remark only says what is wrong with the translation; it is not part of the message.",
        f"Message ({config.LANGUAGES[m['language']]}): {m['text']}\nTranslation so far: {old['text'] if old else '(none)'}\nWhat is wrong with it: {body.problem}",
        {"type": "object", "additionalProperties": False, "required": ["translation"], "properties": {"translation": {"type": "string"}}},
    )
    text = r["translation"].strip()
    if not text:
        raise HTTPException(502, "Pal couldn't translate that again. Try saying what is wrong in other words.")
    db.run("INSERT OR REPLACE INTO translations VALUES(?,?,?)", m["id"], language, text)
    return in_every_language(me, message_id)
