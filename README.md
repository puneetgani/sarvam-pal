# Pal

One voice for the whole family. Tap one button and talk. Pal asks how you are, follows up on medicines and goals, passes on messages, and shows the family what is needed. It asks before it shares anything. The only things it can spend money on are a phone call someone asked for and, for a person who signs in to Zepto, their own order. Both wait for a yes.

- `mobile/` is the React Native app (Expo SDK 54), laid out like LiveKit's [agent-starter-react-native](https://github.com/livekit-examples/agent-starter-react-native). The look follows the 71-screen Pal design canvas: colours and type sizes are in `lib/theme.ts`, the drawings in `lib/art.ts`.
- `server/` is the voice agent and the API, laid out like LiveKit's [agent-starter-python](https://github.com/livekit-examples/agent-starter-python).

## Run it

You need [uv](https://docs.astral.sh/uv/), Node 20+, Xcode or Android Studio, and `brew install livekit`.

```sh
cp .env.example .env         # skip this if you already have one; SARVAM_API_KEY is needed
cd server
uv sync
uv run src/seed.py           # the demo family. --reset wipes all data and starts again
PAL_DEMO=1 ./run.sh          # LiveKit, India lookups, API and agent. Ctrl+C stops them all
```

In a second terminal:

```sh
cd mobile
npm install
npx expo run:ios             # or run:android. Expo Go won't work, because LiveKit needs native code
```

Join with `DEMORAHUL`, `DEMOMUMMIE`, `DEMOPAPA`, `DEMOANU` or `DEMOCHACHU`. `PAL_DEMO=1` lets a code be used more than once; leave it off for real families.

On a real phone, the phone and computer must be on the same Wi-Fi. To point the app at a hosted server, set `EXPO_PUBLIC_API_URL`.

If Xcode stops at `Failed to launch AssetCatalogSimulatorAgent`, its icon compiler is not working on that Mac. Restart it, or update Xcode.

## How a conversation works

1. The app asks the API for a call. The API makes a LiveKit room and sends the agent to it. The app never sees a Sarvam or LiveKit secret.
2. Saaras v4 hears, Sarvam 105B thinks, Bulbul speaks, all streaming.
3. The agent works through the tools in `server/src/pal/tools.py`. Sharing news and ringing a phone go through one gate: the person must answer in a later turn, and Prism must agree that the answer was a yes. The model can't skip it.
4. After the call, the API writes a short note, saves lasting memories and records anything the live agent missed.

| Sarvam API | Used for |
| --- | --- |
| Saaras v4 | Live calls, voice notes |
| Bulbul v4 flash (v3 for Tamil, Malayalam, Odia) | Pal's voice, Listen buttons |
| Sarvam 105B | Conversation, chat help |
| Gemma 4 on Sarvam | Structured output: call notes, scans |
| Prism | Was that a clear yes? Does this chat message need Pal? |
| Sarvam Translate, language detection, transliteration | Family chat, scans in the reader's language |
| Embeddings | Finding the right memory |
| Document AI | Reports, prescriptions and discharge summaries |
| Samvaad | Phone calls to people without the app |

## Privacy

- Nothing personal is shared until its owner chooses who may see it, separately for calls, goals, health and memories. The needs list, calendar and chat are always for the whole family.
- Private memories are never given to anyone else's conversation.
- Medicine names, strengths, times, test results and their usual ranges are copied from the scan by code, not written by a model. Unclear times are left blank for a person to fill in.
- What is said, written and scanned is sent to Sarvam to be processed. Everything is stored in `data/`, unencrypted. Before real use, host it on an encrypted disk, serve the API over HTTPS and turn on backups.

- Each person can keep the words of their calls always, for 30 or 7 days, or not at all, download everything Pal holds about them, or delete it, under Settings.

## Signing in

A new family can add a mobile number, checked with a six-digit code, and sign in with it on another phone. Codes are sent by text once the three `TWILIO_` settings in `.env` are filled in. Without them, `PAL_DEMO=1` prints the code in the window where the server runs, and otherwise the number step is skipped. Invite codes always work.

## India lookups

[MCP-India-Stack](https://github.com/rehan1020/MCP-India-Stack) runs as its own process, pinned to a reviewed commit, on localhost and without our keys. All 80 tools can be used: Pal finds the right one with `find_tool` and runs it with `use_tool` (`server/src/pal/outside.py`), and has the most common ones to hand (`india.py`).

- Pal never asks for an Aadhaar, PAN or account number. It can check one that someone gives it, which only shows that it is written correctly. Such numbers are blanked out in the saved words of a call.
- Tax sums use the 2025-26 rules. Share prices come from Yahoo Finance through that server and are delayed.

## Zepto

Settings, Zepto signs one person in to their own [Zepto](https://github.com/zeptonow/mcp) account. Orders are real. Searching and filling the basket go ahead; anything else waits for a yes, and an order is dropped if the total has changed since. The rule is `needs_yes` in `outside.py`.

Zepto only sends people back to `localhost`, so signing in works in the simulator on the computer that runs the server, not on a phone. For phones, ask Zepto to allow Pal's own address and set `ZEPTO_RETURN`. The keys are stored in `data/`, for that person only.

## Discharge summaries

Health, Add a hospital discharge summary. Pal reads it, someone checks and edits what it read, and then Pal explains it, shows the warning signs and anything that needs care, and answers questions from the paper only. Set up the plan puts the medicines (with their last days), visits and care at home in place, after someone has looked it over. The reading rules are in `server/src/pal/plan.py`, the answers in `paper.py`.

## Phone calls

Fill in the Samvaad settings in `.env`. The Samvaad agent needs these variables: `person_name`, `language`, `reason`, `context`. Set `PAL_PUBLIC_URL` so results can come back. `PAL_AUTO_CALLS=1` rings people at their chosen time, once someone in the family has made the first call. It is off by default because calls cost money.

The rules, in `why_not_ring` and `is_quiet` in `server/src/pal/brain.py`:

- On the first call Pal says who it is and asks. A no is final, and nothing said on that call is kept.
- Pal starts no regular or planned calls from 10 pm to 7 am, unless the family turns that off. Someone can still ring by hand.
- A family can set the most calls Pal may make in a month.
- A call planned for a time when the server was off is dropped, not made late.

## Tests

```sh
cd server
uv run pytest                # offline
uv run pytest -m live        # real models, uses a little Sarvam credit
cd ../mobile && npm run typescript && npm run lint
```

The fonts are [Urbanist](https://fonts.google.com/specimen/Urbanist), [Anek Kannada](https://fonts.google.com/specimen/Anek+Kannada) and [Anek Devanagari](https://fonts.google.com/specimen/Anek+Devanagari), under the SIL Open Font License 1.1. The licences are in `mobile/assets/fonts`.
