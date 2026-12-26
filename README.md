<p align="center"><img src="docs/banner.png" alt="Pal. One voice for the whole family. Tap once and talk, in your own language." width="100%"></p>

<p align="center">
<a href="https://expo.dev"><img alt="Expo SDK 54" src="https://img.shields.io/badge/Expo-SDK%2054-22212B?style=flat-square"></a>
<a href="https://livekit.io"><img alt="LiveKit voice agent" src="https://img.shields.io/badge/LiveKit-voice%20agent-2F6F69?style=flat-square"></a>
<a href="https://www.sarvam.ai"><img alt="Sarvam speech and language" src="https://img.shields.io/badge/Sarvam-speech%20and%20language-D95F57?style=flat-square"></a>
<a href="https://fastapi.tiangolo.com"><img alt="Python FastAPI" src="https://img.shields.io/badge/Python-FastAPI-3472B0?style=flat-square"></a>
</p>

<p align="center">
<a href="#run-it">Run it</a> &nbsp;|&nbsp; <a href="#what-pal-does">What Pal does</a> &nbsp;|&nbsp; <a href="#how-it-works">How it works</a> &nbsp;|&nbsp; <a href="#privacy">Privacy</a> &nbsp;|&nbsp; <a href="#setting-up-the-extras">Extras</a>
</p>

Rahul lives in Bengaluru. His parents are in Hubballi, one of them on a keypad phone. Pal keeps them close: it asks how everyone is, follows up on medicines and goals, passes on messages and shows the family what's needed at home.

> **Pal remembers what matters, and asks before it spends or shares anything.**

<table>
<tr><td align="center" width="25%"><img src="docs/home.png" alt="Tap once and talk"><br><sub>Tap once and talk</sub></td><td align="center" width="25%"><img src="docs/goals.png" alt="Goals for each other"><br><sub>Goals for each other</sub></td><td align="center" width="25%"><img src="docs/week.png" alt="The week at home"><br><sub>The week at home</sub></td><td align="center" width="25%"><img src="docs/bp.png" alt="Readings, in plain words"><br><sub>Readings, in plain words</sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/free.png" alt="When is everyone free?"><br><sub>When is everyone free?</sub></td><td align="center" width="25%"><img src="docs/voice.png" alt="Hear it, not just read it"><br><sub>Hear it, not just read it</sub></td><td align="center" width="25%"><img src="docs/trip.png" alt="Plan the trip home"><br><sub>Plan the trip home</sub></td><td align="center" width="25%"><img src="docs/basket.png" alt="What home needs"><br><sub>What home needs</sub></td></tr>
</table>

<p align="center"><sub>The people and details in these screens are made up.</sub></p>

## What Pal does

| | |
| --- | --- |
| **Talks** | Live voice in Indian languages. Interrupt it, or ask it to say that again. |
| **Rings home** | Phones people without the app, once they have said yes to calls. |
| **Remembers** | Likes, habits, promises and family stories. Private ones stay private. |
| **Looks after health** | Medicines, BP, visits, an emergency card, and hospital papers explained simply. |
| **Runs the house** | A shared shopping list, monthly basket, spending and split bills. |
| **Brings people together** | Family chat in each person's language, goals, birthdays and trips. |

<details>
<summary><b>What it doesn't do</b></summary>
<br>

Some screens look like services Pal has no part in. The app says so on the screen. In short:

- **Money.** Pal never pays. Spending is what the family writes down. A shared bill opens the phone's own UPI app, then asks whether it went through.
- **Shops and medicines.** Lists go out through the phone's share sheet to a shop or chemist someone knows. Prices are the ones the family paid before.
- **Trains and clinics.** Pal can't see trains or book. It opens IRCTC or dials the clinic, then keeps what was arranged in the calendar.
- **Emergencies.** Pal can't call an ambulance. It shows an alarm in the app to the people someone chose. Ringing their phones one by one is off until that person turns it on, and needs the Samvaad settings.
- **Emergency card.** Kept on the phone, so it opens without internet.
- **What's new.** Shows inside the app only. There are no push notifications to a locked phone.
- **Family call.** For people with the app. Keypad phones can't join, and it isn't translated.
- **Stories.** Shared only after the person who told them says yes. If they weren't recorded, Pal reads the words in its own voice and says so.
- **Calls to Pal's own number.** These need to be set up in Samvaad. Pal rings out, but nothing here answers.

</details>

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

<details>
<summary><b>On a real phone, and if Xcode gets stuck</b></summary>
<br>

On a real phone, the phone and computer must be on the same Wi-Fi. To point the app at a hosted server, set `EXPO_PUBLIC_API_URL`.

If Xcode stops at `Failed to launch AssetCatalogSimulatorAgent`, its icon compiler is not working on that Mac. Restart it, or update Xcode.

</details>

## How it works

```mermaid
flowchart LR
  app["Pal app<br/>React Native"] <-->|live voice| lk["LiveKit"]
  lk <--> agent["Voice agent"]
  app <--> api["API<br/>FastAPI"]
  agent --> gate{"Did they<br/>say yes?"}
  gate -->|yes| act["Share, ring<br/>or order"]
  agent <--> sarvam["Sarvam<br/>hears, thinks, speaks"]
  agent --> india["India lookups"]
  agent <--> db[("Family data")]
  api <--> db
  api --> phone["Samvaad<br/>phone calls"]
```

1. The app asks the API for a call. The API makes a LiveKit room and sends the agent to it. The app never sees a Sarvam or LiveKit secret.
2. Saaras v4 hears, Sarvam 105B thinks, Bulbul speaks, all streaming.
3. The agent works through the tools in `server/src/pal/tools.py`. Sharing news and ringing a phone go through one gate: the person must answer in a later turn, and Prism must agree that the answer was a yes. The model can't skip it.
4. After the call, the API writes a short note, saves lasting memories and records anything the live agent missed.

<details>
<summary><b>Which Sarvam API does what</b></summary>
<br>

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

</details>

<details>
<summary><b>Where things are</b></summary>
<br>

```text
mobile/          the app
  app/           one file per screen
  components/    shared pieces, live talk
  lib/           colours, drawings, helpers
server/src/
  agent.py       the live voice agent
  api.py         the API
  pal/           memory, tools, phone calls, health papers
  routes/        the API, by topic
```

`mobile/` is laid out like LiveKit's [agent-starter-react-native](https://github.com/livekit-examples/agent-starter-react-native), and `server/` like [agent-starter-python](https://github.com/livekit-examples/agent-starter-python).

</details>

## Privacy

- Nothing personal is shared until its owner chooses who may see it, separately for calls, goals, health and memories. The needs list, calendar and chat are always for the whole family.
- Private memories are never given to anyone else's conversation.
- Medicine names, strengths, times, test results and their usual ranges are copied from the scan by code, not written by a model. Unclear times are left blank for a person to fill in.
- What is said, written and scanned is sent to Sarvam to be processed. Everything is stored in `data/`, unencrypted. Before real use, host it on an encrypted disk, serve the API over HTTPS and turn on backups.
- Each person can keep the words of their calls always, for 30 or 7 days, or not at all, download everything Pal holds about them, or delete it, under Settings.

## Setting up the extras

Pal runs without any of these.

<details>
<summary><b>Sign in with a mobile number</b></summary>
<br>

A new family can add a mobile number, checked with a six-digit code, and sign in with it on another phone. Codes are sent by text once the three `TWILIO_` settings in `.env` are filled in. Without them, `PAL_DEMO=1` prints the code in the window where the server runs, and otherwise the number step is skipped. Invite codes always work.

</details>

<details>
<summary><b>Phone calls</b></summary>
<br>

Fill in the Samvaad settings in `.env`. The Samvaad agent needs these variables: `person_name`, `language`, `reason`, `context`. Set `PAL_PUBLIC_URL` so results can come back. `PAL_AUTO_CALLS=1` rings people at their chosen time, once someone in the family has made the first call. It is off by default because calls cost money.

The rules, in `why_not_ring` and `is_quiet` in `server/src/pal/brain.py`:

- On the first call Pal says who it is and asks. A no is final, and nothing said on that call is kept.
- Pal starts no regular or planned calls from 10 pm to 7 am, unless the family turns that off. Someone can still ring by hand.
- A family can set the most calls Pal may make in a month.
- A call planned for a time when the server was off is dropped, not made late.

</details>

<details>
<summary><b>India lookups</b></summary>
<br>

[MCP-India-Stack](https://github.com/rehan1020/MCP-India-Stack) runs as its own process, pinned to a reviewed commit, on localhost and without our keys. All 80 tools can be used: Pal finds the right one with `find_tool` and runs it with `use_tool` (`server/src/pal/outside.py`), and has the most common ones to hand (`india.py`).

- Pal never asks for an Aadhaar, PAN or account number. It can check one that someone gives it, which only shows that it is written correctly. Such numbers are blanked out in the saved words of a call.
- Tax sums use the 2025-26 rules. Share prices come from Yahoo Finance through that server and are delayed.

</details>

<details>
<summary><b>Zepto</b></summary>
<br>

Settings, Zepto signs one person in to their own [Zepto](https://github.com/zeptonow/mcp) account. Orders are real. Searching and filling the basket go ahead; anything else waits for a yes, and an order is dropped if the total has changed since. The rule is `needs_yes` in `outside.py`.

Zepto only sends people back to `localhost`, so signing in works in the simulator on the computer that runs the server, not on a phone. For phones, ask Zepto to allow Pal's own address and set `ZEPTO_RETURN`. The keys are stored in `data/`, for that person only.

</details>

<details>
<summary><b>Discharge summaries</b></summary>
<br>

Health, Add a hospital discharge summary. Pal reads it, someone checks and edits what it read, and then Pal explains it, shows the warning signs and anything that needs care, and answers questions from the paper only. Set up the plan puts the medicines (with their last days), visits and care at home in place, after someone has looked it over. The reading rules are in `server/src/pal/plan.py`, the answers in `paper.py`.

</details>

## Tests

```sh
cd server
uv run pytest                # offline
uv run pytest -m live        # real models, uses a little Sarvam credit
cd ../mobile && npm run typescript && npm run lint
```

## Thanks

Built on [LiveKit Agents](https://github.com/livekit/agents), [Sarvam](https://www.sarvam.ai), [MCP-India-Stack](https://github.com/rehan1020/MCP-India-Stack) and [Zepto's MCP server](https://github.com/zeptonow/mcp). The fonts are [Urbanist](https://fonts.google.com/specimen/Urbanist), [Anek Kannada](https://fonts.google.com/specimen/Anek+Kannada) and [Anek Devanagari](https://fonts.google.com/specimen/Anek+Devanagari), under the SIL Open Font License 1.1. The licences are in `mobile/assets/fonts`.
