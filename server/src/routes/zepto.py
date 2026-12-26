"""Signing in to Zepto, and what Pal may do there."""

from html import escape

from fastapi import APIRouter, HTTPException
from fastapi.responses import HTMLResponse

from pal import outside, zepto
from pal.web import Me

router = APIRouter()


@router.get("/zepto")
async def get_zepto(me: Me):
    linked = zepto.linked(me["id"])
    tools = [t for t in await outside.everything(me) if t["service"] == "zepto"] if linked else []
    return {
        "linked": linked,
        "working": bool(tools),
        "tools": [{"name": t["name"], "title": t["name"].replace("_", " ").replace("-", " "), "asks": outside.needs_yes("zepto", t["name"])} for t in tools],
    }


@router.post("/zepto")
async def sign_in(me: Me):
    try:
        return {"url": await zepto.start(me["id"])}
    except zepto.ZeptoError as e:
        raise HTTPException(502, str(e)) from e


@router.delete("/zepto")
async def sign_out(me: Me):
    await zepto.forget(me["id"])
    return await get_zepto(me)


@router.get("/callback", response_class=HTMLResponse)
async def back_from_zepto(state: str = "", code: str = "", iss: str = ""):
    """Zepto sends the browser here. The one-time state says whose sign-in it is."""
    try:
        if not code:
            raise zepto.ZeptoError("Zepto was not linked. You can try again from Settings in Pal.")
        await zepto.finish(state, code, iss)
        said = "Zepto is linked. You can go back to Pal."
    except zepto.ZeptoError as e:
        said = str(e)
    return HTMLResponse(
        f"<!doctype html><meta name=viewport content='width=device-width'><title>Pal</title><p style='font:20px system-ui;margin:20vh auto;max-width:18em;text-align:center'>{escape(said)}",
        headers={"Referrer-Policy": "no-referrer", "Cache-Control": "no-store"},
    )
