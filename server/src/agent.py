"""The live voice agent: LiveKit for the call, Sarvam for hearing, thinking and speaking.

Run with:  uv run src/agent.py dev
"""

import json
import logging
import os
import re
from collections.abc import AsyncIterable

from livekit import rtc
from livekit.agents import Agent, AgentServer, AgentSession, JobContext, cli, function_tool
from livekit.plugins import sarvam as lk_sarvam

from pal import brain, config, db, india, outside, tools

log = logging.getLogger("pal.agent")

# The script Pal is writing in decides which voice reads it. Devanagari is shared by Hindi and Marathi.
SCRIPTS = [
    (0x0900, 0x097F, "hi-IN"),
    (0x0980, 0x09FF, "bn-IN"),
    (0x0A00, 0x0A7F, "pa-IN"),
    (0x0A80, 0x0AFF, "gu-IN"),
    (0x0B00, 0x0B7F, "od-IN"),
    (0x0B80, 0x0BFF, "ta-IN"),
    (0x0C00, 0x0C7F, "te-IN"),
    (0x0C80, 0x0CFF, "kn-IN"),
    (0x0D00, 0x0D7F, "ml-IN"),
]


def script_language(text: str, usual: str) -> str | None:
    """The language of the first few letters, or None if there are no letters yet."""
    counts: dict[str, int] = {}
    for ch in text:
        if not ch.isalpha():
            continue
        lang = next((code for lo, hi, code in SCRIPTS if lo <= ord(ch) <= hi), "en-IN")
        counts[lang] = counts.get(lang, 0) + 1
    if not counts:
        return None
    # A reply like "OK, ..." is still in the Indian language that follows it.
    indian = {k: v for k, v in counts.items() if k != "en-IN"}
    lang = max(indian or counts, key=(indian or counts).get)
    return "mr-IN" if lang == "hi-IN" and usual == "mr-IN" else lang


def voice_for(language: str) -> dict:
    model, speaker = config.VOICES[language]
    return {"model": model, "speaker": speaker, "target_language_code": language}


class Pal(Agent):
    def __init__(self, ctx: tools.Context, instructions: str):
        self.ctx = ctx
        self.voice = ctx.person["language"]
        self.retried_turn = -1
        super().__init__(instructions=instructions, tools=[self._live_tool(t) for t in tools.TOOLS.values()])

    def _live_tool(self, t: tools.Tool):
        async def handler(raw_arguments: dict[str, object]):
            result = await tools.execute(self.ctx, t.name, raw_arguments)
            log.info("tool %s -> %s", t.name, "error" if "error" in result else "ok")
            return json.dumps(result, ensure_ascii=False)

        return function_tool(handler, raw_schema=t.schema)

    async def on_enter(self) -> None:
        name = self.ctx.person["name"]
        waiting = brain.undelivered(self.ctx.person)
        then = "Then give them the messages that are waiting for them." if waiting else "Then ask how they are."
        self.session.generate_reply(
            instructions=f"Speak {config.LANGUAGES[self.ctx.person['language']]}. Greet {name} by name in one short sentence. {then} Say nothing else yet."
        )

    async def on_user_turn_completed(self, turn_ctx, new_message) -> None:
        self.ctx.turn += 1
        self.ctx.said = new_message.text_content or ""
        lang = script_language(self.ctx.said, self.ctx.person["language"])
        if lang:
            turn_ctx.add_message(role="system", content=f"They just spoke {config.LANGUAGES[lang]}. Reply in {config.LANGUAGES[lang]}.")

    async def tts_node(self, text: AsyncIterable[str], model_settings):
        """Wait for the first real words, pick the matching voice, then speak."""

        async def with_voice():
            held, chosen = "", False
            async for chunk in text:
                if chosen:
                    yield chunk
                    continue
                held += chunk
                lang = script_language(held, self.ctx.person["language"])
                if lang and (len(held) >= 12 or re.search(r"[.!?।,]", held)):
                    self._use_voice(lang)
                    chosen = True
                    yield held
            if not chosen and held:
                self._use_voice(script_language(held, self.ctx.person["language"]) or self.voice)
                yield held

        # The voice has to be set before the speech stream opens, so read ahead to the first chunk.
        stream = with_voice()
        first = await anext(stream, None)
        if first is None:
            return
        if tools.is_leaked_call(first) or first.lstrip().startswith(("{", "<")):
            log.warning("tool call came back as speech, asking again")
            if self.retried_turn != self.ctx.turn:  # once per turn, so it can't loop
                self.retried_turn = self.ctx.turn
                self.session.generate_reply(instructions="Your last tool call did not run. Call the tool properly now, then reply.")
            return

        async def rest():
            yield first
            async for chunk in stream:
                yield chunk

        async for frame in Agent.default.tts_node(self, rest(), model_settings):
            yield frame

    def _use_voice(self, language: str) -> None:
        if language != self.voice:
            self.session.tts.update_options(**voice_for(language))
            self.voice = language


server = AgentServer()


@server.rtc_session(agent_name=config.AGENT_NAME)
async def pal_agent(job: JobContext) -> None:
    call_id = json.loads(job.job.metadata)["call_id"]  # set by our API, never by the app
    call = db.row("SELECT * FROM calls WHERE id=?", call_id)
    person = db.person(call["person_id"])
    job.log_context_fields = {"room": job.room.name, "call": call_id}
    turns: list[dict] = []

    async def show_action(action: dict | None) -> None:
        """Put the yes / not now buttons on screen, or take them away."""
        shown = {"id": action["id"], "summary": action["summary"]} if action else {}
        await job.room.local_participant.send_text(json.dumps(shown), topic="pal.action")

    ctx = tools.Context(person, on_action=show_action)
    session = AgentSession(
        stt=lk_sarvam.STTRealtime(
            model="saaras:v4",
            language="auto",
            mode="transcribe",
            stream_type="fast",
            # Older people pause mid-sentence, so wait longer than the usual 400 ms before replying.
            vad_min_silence_ms=700,
            vad_min_speech_ms=120,
            vad_sot_threshold=0.5,
        ),
        llm=lk_sarvam.LLM(model="sarvam-105b-conversations", temperature=0.3),
        tts=lk_sarvam.TTS(**voice_for(person["language"]), output_audio_codec="linear16", speech_sample_rate=24000, min_buffer_size=30, pace=config.VOICE_PACE),
        vad=None,  # Saaras does this on its side
        turn_handling={
            "turn_detection": "stt",
            "endpointing": {"mode": "fixed", "min_delay": 0.25},
            "interruption": {"enabled": True, "mode": "vad", "min_words": 1},
        },
        user_away_timeout=None,
        mcp_servers=await india.servers(),
        max_tool_steps=6,
    )

    @session.on("conversation_item_added")
    def keep(ev) -> None:
        text = getattr(ev.item, "text_content", None)
        role = getattr(ev.item, "role", None)
        if text and role in ("user", "assistant"):
            turns.append({"who": "them" if role == "user" else "pal", "text": outside.hide_numbers(text)})
            # Saved as we go, so a dropped call still leaves its words behind.
            db.run("UPDATE calls SET transcript=?, touched_at=? WHERE id=?", json.dumps(turns, ensure_ascii=False), db.now_iso(), call_id)

    @session.on("error")
    def on_error(ev) -> None:
        log.error("voice pipeline: %s", ev.error)

    @session.on("close")
    def on_close(ev) -> None:
        job.shutdown("the conversation is over")  # rather than wait for LiveKit to close the empty room

    async def end() -> None:
        # The API's background loop writes the summary and memories, so hanging up is instant.
        db.run("UPDATE calls SET status='ended', touched_at=? WHERE id=? AND status='live'", db.now_iso(), call_id)

    job.add_shutdown_callback(end)
    await session.start(agent=Pal(ctx, await brain.instructions(person)), room=job.room)
    await job.connect()

    @job.room.local_participant.register_rpc_method("decide")
    async def on_decide(data: rtc.RpcInvocationData) -> str:
        if data.caller_identity != person["id"]:
            return json.dumps({"error": "Not allowed."})
        choice = json.loads(data.payload)
        try:
            result = await tools.decide(ctx, choice["id"], bool(choice["yes"]))
        except Exception:
            log.exception("approved action failed")
            result = {"error": "It did not go through."}
        session.interrupt()
        session.generate_reply(
            instructions=(
                f"{person['name']} tapped {'Yes' if choice['yes'] else 'Not now'} on the screen. "
                f"Result: {json.dumps(result, ensure_ascii=False)}. Say what happened in one short sentence and carry on."
            )
        )
        return json.dumps(result)


if __name__ == "__main__":
    db.init()
    # A local `livekit-server --dev` is used when .env has no LiveKit settings.
    os.environ.setdefault("LIVEKIT_URL", "ws://localhost:7880")
    os.environ.setdefault("LIVEKIT_API_KEY", config.LIVEKIT_KEY)
    os.environ.setdefault("LIVEKIT_API_SECRET", config.LIVEKIT_SECRET)
    cli.run_app(server)
