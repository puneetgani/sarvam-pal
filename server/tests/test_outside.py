import time

import pytest
from fastapi.testclient import TestClient

import api
from pal import brain, db, outside, tools, zepto


def made(service, name, about="", required=(), **fields):
    return {
        "service": service,
        "name": name,
        "about": about,
        "schema": {"type": "object", "properties": {k: {"type": "string"} for k in fields}, "required": list(required)},
    }


SHOP = [
    made("zepto", "search_products", "Search", ["query"], query=1),
    made("zepto", "get_cart"),
    made("zepto", "add_to_cart", "", ["id"], id=1),
    made("zepto", "place_order", payment=1),
]


@pytest.fixture
def shop(monkeypatch, fam):
    """A pretend Zepto. Nothing leaves the computer."""
    used, cart = [], {"total": "240"}
    db.run("INSERT INTO zepto VALUES(?,?,?,?,?)", fam["Rahul"]["id"], "client", "key", "again", int(time.time()) + 3600)

    async def of(service, person):
        return SHOP if service == "zepto" else [made("india", "calculate_income_tax", "Tax")]

    async def use(person, t, details):
        used.append(t["name"])
        return f'{{"items": 2, "grand_total": {cart["total"]}}}' if t["name"] == "get_cart" else "ok"

    monkeypatch.setattr(outside, "tools_of", of)
    monkeypatch.setattr(outside, "use", use)
    return used, cart


@pytest.mark.parametrize(
    "name",
    ["place_order", "placeOrder", "checkout", "create_payment_link", "cancel_order", "zepto_place_order", "order_cart", "update_address", "do_something", ""],
)
def test_anything_that_may_spend_needs_a_yes(name):
    assert outside.needs_yes("zepto", name)


@pytest.mark.parametrize(
    "name", ["search_products", "get_cart", "getOrderHistory", "add_to_cart", "update_cart", "remove_from_cart", "zepto_search", "list_orders"]
)
def test_looking_and_the_basket_do_not(name):
    assert not outside.needs_yes("zepto", name)


async def test_an_order_waits_for_a_yes(fam, shop):
    used, _ = shop
    ctx = tools.Context(fam["Rahul"], turn=1)
    r = await tools.execute(ctx, "use_tool", {"name": "place_order", "details": '{"payment": "cod"}'})
    assert "₹240" in r["waiting_for_yes"] and "cod" in r["waiting_for_yes"]
    assert "place_order" not in used
    assert "done" in await tools.decide(ctx, ctx.pending["id"], True)
    assert used.count("place_order") == 1


async def test_a_basket_that_changed_is_not_ordered(fam, shop):
    used, cart = shop
    ctx = tools.Context(fam["Rahul"], turn=1)
    await tools.execute(ctx, "use_tool", {"name": "place_order", "details": "{}"})
    cart["total"] = "900"
    with pytest.raises(tools.ToolError):
        await tools.decide(ctx, ctx.pending["id"], True)
    assert "place_order" not in used


async def test_nobody_uses_someone_elses_zepto(fam, shop):
    for ctx in (tools.Context(fam["Anu"]), tools.Context(fam["Rahul"], public=True)):
        assert "error" in await tools.execute(ctx, "use_tool", {"name": "get_cart", "details": "{}"})
    assert "cannot order" in brain.NO_SHOP and not zepto.linked(fam["Anu"]["id"])


async def test_bad_details_are_an_error_not_a_crash(fam, shop):
    ctx = tools.Context(fam["Rahul"])
    for bad in ("not json", "[1]"):
        assert "error" in await tools.execute(ctx, "use_tool", {"name": "search_products", "details": bad})


def test_id_numbers_are_not_kept():
    assert outside.hide_numbers("My Aadhaar is 2345 6789 0123 and PAN ABCDE1234F") == "My Aadhaar is [number hidden] and PAN [PAN hidden]"
    assert outside.hide_numbers("Call 9876543210, pincode 580020, ₹1,25,000") == "Call 9876543210, pincode 580020, ₹1,25,000"


async def test_signing_in_to_zepto(fam, monkeypatch):
    sent = []

    async def post(path, **kw):
        sent.append((path, kw))
        return {"client_id": "c1"} if path == "/register" else {"access_token": f"a{len(sent)}", "refresh_token": "r", "expires_in": 0}

    monkeypatch.setattr(zepto, "_post", post)
    url = await zepto.start(fam["Rahul"]["id"])
    state = next(iter(zepto._waiting))
    assert state in url and "S256" in url and fam["Rahul"]["name"] not in str(sent)
    web = TestClient(api.app)
    assert "run out" in web.get("/callback?state=wrong&code=x").text
    assert "linked" in web.get(f"/callback?state={state}&code=x").text
    assert "run out" in web.get(f"/callback?state={state}&code=x").text  # once only
    first = db.row("SELECT * FROM zepto")["access"]
    assert await zepto.token(fam["Rahul"]["id"]) not in (None, first)  # it had run out, so it was renewed
    db.remove_person(fam["Rahul"]["id"])
    assert not db.rows("SELECT * FROM zepto")
