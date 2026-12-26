import asyncio

import pytest

from pal import config, db, sarvam


@pytest.fixture(autouse=True)
def fresh(tmp_path, monkeypatch, request):
    """Every test gets its own empty database, and offline tests can't reach Sarvam."""
    monkeypatch.setattr(config, "DATA", tmp_path)
    monkeypatch.setattr(sarvam, "_client", None)
    db.init()
    if "live" not in request.keywords:

        async def offline(*a, **k):
            raise sarvam.SarvamError(0, "offline in tests")

        monkeypatch.setattr(sarvam, "call", offline)
        monkeypatch.setattr(sarvam, "phone_call", offline)
        monkeypatch.setattr(asyncio, "sleep", asyncio.sleep)


@pytest.fixture
def fam():
    f = db.insert("families", name="Test")["id"]
    out = {n: db.insert_person(f, n, "", lang) for n, lang in [("Mummie", "kn-IN"), ("Rahul", "en-IN"), ("Anu", "hi-IN")]}
    other = db.insert("families", name="Other")["id"]
    out["Stranger"] = db.insert_person(other, "Stranger")
    return out
