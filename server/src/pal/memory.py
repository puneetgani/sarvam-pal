"""Long-term memory: what Pal knows, found by meaning rather than by matching words."""

import json
import logging

from . import db, sarvam

log = logging.getLogger("pal.memory")
SAME = 0.92  # above this, two memories say the same thing


def similarity(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b, strict=True))  # vectors are unit length


async def remember(owner: dict, text: str, source: str, private: bool = False, category: str = "general") -> dict:
    text = text.strip()
    try:
        vector = (await sarvam.embed([text]))[0]
    except sarvam.SarvamError as e:
        log.warning("saved a memory without its vector: %s", e)
        vector = None
    if vector:
        for m in db.rows("SELECT * FROM memories WHERE owner_id=? AND embedding IS NOT NULL", owner["id"]):
            if similarity(vector, json.loads(m["embedding"])) >= SAME:
                # Newest wording wins, and a secret stays a secret.
                db.run(
                    "UPDATE memories SET text=?, source=?, private=MAX(private, ?), embedding=?, created_at=? WHERE id=?",
                    text,
                    source,
                    int(private),
                    json.dumps(vector),
                    db.now_iso(),
                    m["id"],
                )
                return db.row("SELECT * FROM memories WHERE id=?", m["id"])
    return db.insert(
        "memories", owner_id=owner["id"], text=text, source=source, private=int(private), category=category, embedding=json.dumps(vector) if vector else None
    )


async def correct(memory_id: str, text: str) -> None:
    try:
        vector = json.dumps((await sarvam.embed([text]))[0])
    except sarvam.SarvamError:
        vector = None
    db.run("UPDATE memories SET text=?, embedding=? WHERE id=?", text, vector, memory_id)


async def closest(owner: dict, question: str) -> dict | None:
    """The one thing they told Pal that fits a question about them, if anything does."""
    mine = db.rows("SELECT * FROM memories WHERE owner_id=? AND embedding IS NOT NULL", owner["id"])
    if not mine:
        return None
    try:
        q = (await sarvam.embed([question], query=True))[0]
    except sarvam.SarvamError:
        return None
    score, best = max(((similarity(q, json.loads(m["embedding"])), m) for m in mine), key=lambda s: s[0])
    return {"text": best["text"], "created_at": best["created_at"]} if score > 0.45 else None


async def recall(viewer: dict, query: str, limit: int = 6) -> list[dict]:
    """The best matches among memories this viewer is allowed to see."""
    pool = db.visible_memories(viewer)
    if len(pool) <= limit:
        return pool
    try:
        q = (await sarvam.embed([query], query=True))[0]
    except sarvam.SarvamError as e:
        log.warning("recall fell back to the newest memories: %s", e)
        return pool[:limit]
    scored = [(similarity(q, json.loads(m["embedding"])) if m["embedding"] else 0.0, m) for m in pool]
    return [m for _, m in sorted(scored, key=lambda s: -s[0])[:limit]]
