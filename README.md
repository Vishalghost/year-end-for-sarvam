# Bhav

**Try it:** https://bhav-0mm1.onrender.com (the first visit can be slow while the server wakes up)

Bhav is a voice AI that bargains for a kirana (small grocery) shop. The owner says what they need, and Bhav talks to three suppliers at once. The calls run in the browser, not over the phone network. It speaks Hindi, Tamil, Telugu or English, depending on the supplier, and stays within the owner's price limits. The owner then approves one offer, and Bhav confirms it with that supplier. No payment is taken.

Some suppliers are simulated, and the app labels them as simulated. A real person can also join a call from a link.

**The main idea: AI talks, code decides.** The language model writes and understands sentences. Ordinary code decides every move, so a supplier cannot talk the AI past the owner's limit.

## How it works

One supplier turn, in order:

1. **Hear.** Saaras v4 turns the supplier's speech into text.
2. **Understand.** `sarvam-105b-conversations` reads that text and returns structured data: prices, items, delivery date, credit days, questions. The output is treated as untrusted. The engine validates it.
3. **Decide.** `src/engine` picks the next move (counter, ask, read back the deal, and so on). This is pure code with no network and no randomness. It uses the owner's limit. The limit is never in a prompt about a supplier.
4. **Word.** The model writes the sentence for that move. Some moves always use fixed text: the greeting (which says Bhav is an AI), the read-back, the hold, and the order confirmation.
5. **Check.** `checkWording` confirms the sentence carries the right numbers and no unknown words. If it fails, a fixed template is spoken instead.
6. **Speak.** Bulbul v4 Flash streams the voice.

Rules the code keeps:

- Bhav never offers or accepts a unit price above the owner's limit, and never says what the limit is.
- The owner's limit is not sent to supplier pages or to any model prompt about a supplier.
- An offer is ready for the owner only after a read-back and a clear "yes" from the supplier. A changed term needs a new read-back.
- Unclear prices are asked again, not guessed.
- Bhav says it is an AI in its first sentence.
- No order is confirmed without the owner choosing it.

The design is in `docs/architecture.md`.

## Run it locally

You need Node.js and npm. Tested on Node 24.

```bash
npm install
cp .env.example .env        # on Windows cmd: copy .env.example .env
```

Open `.env` and set `SARVAM_API_KEY`. The other settings have defaults. The server will not start without the key.

```bash
npm run build               # type-checks, then builds the web app into dist/
```

Start the server. Run it from the project root, because it serves `dist/` from there:

```bash
npm start
```

The server reads `.env` if there is one, and prints `Bhav is on http://localhost:8787`. The port can be changed with `PORT`.

For development, `npm run dev:server` runs the server in watch mode (reads `.env`), and `npm run dev` runs the Vite dev server for the web app.

Without a server, the web app still opens. It runs a saved example instead of real calls, and the screens say so. Open `#/s/example` to see the example call.

Other scripts: `npm test` (Vitest), `npm run typecheck`, `npm run lint`. `npm run speed-test` makes real paid calls to Sarvam and needs the key.

## Limits and privacy

**Spending and use limits** (defaults from `.env.example` and the code):

- `CREDIT_CAP=300`: the server refuses to spend past this total. The code takes one credit as one rupee.
- `DAILY_CREDIT_CAP=60`: the public link stops for the day past this. A session needs 15 credits left to start.
- `MAX_LIVE_SESSIONS=1`: one live session at a time.
- `SESSIONS_PER_HOUR=10`: per visitor. Drafts are allowed three times that.
- An owner can order up to 3 items. Each order has 3 suppliers.
- Calls end if no owner screen is open for 30 seconds. Calls stop 15 minutes after the session starts. The session is forgotten 5 minutes after that.
- Invite links expire after 30 minutes if nobody uses them.
- `TRUST_PROXY=1` only behind a hosting proxy that adds the visitor's address.

**Privacy:**

- The app does not store audio. The spend record (`private/ledger.jsonl` by default) records only service, units and credits.
- Sarvam receives the audio and text for transcription, understanding, wording, translation and speech. Check Sarvam's terms for how it keeps that data. This code does not control it.
- The owner's spoken request also goes to Sarvam.
- Captions, offers and the session live in server memory. They are gone when the session is forgotten.
- Session ids and invite links are random, but anyone who has one can use it. Do not post an invite link publicly.
- The API key stays on the server. `.env` is in `.gitignore`.
- No payment is taken.

**Run one server process only.** Limits and spending totals live in memory. A second process would not see them.

## Project layout

```
docs/               architecture.md (module contracts and rules), the video script and submission notes
src/shared/         types shared by engine, server and web (money in paise, dates YYYY-MM-DD)
src/engine/         pure negotiation logic, offer maths, wording check (no network, no clock)
src/dialogue/       prompts for the model, parsing, fallback sentences, simulated suppliers
src/server/sarvam/  Sarvam client: speech in, chat, translation, speech out, spend ledger
src/server/session/ calls, human suppliers, owner capture, the session that joins it all
src/server/http/    HTTP and WebSocket server, hub (sessions, invites, limits)
src/server/main.ts  server entry point (reads the settings from the environment)
src/web/            React app: screens (Ask, Watch, Join), audio capture and playback, saved example
scripts/            speed-test.ts (real calls, costs money)
public/             static files (favicon)
dist/               built web app (created by npm run build, served by the server)
private/            gitignored runtime files such as the spend ledger
```

Unit tests sit next to the code as `*.test.ts` files under `src/`. `tests/` holds the tests from an independent review: spending limits, trick answers, dropped connections.

## Limitations

- **The voices are AI.** Bhav and the simulated suppliers speak with synthetic voices, not people.
- **Simulated supplier prices are made up.** The demo prices in `src/dialogue/goods.ts` are not market data. For goods not in that list, the model guesses a usual price. Do not treat any simulated price as real.
- **No real shopkeeper has tested Bhav.**
- **No native speaker has reviewed the Hindi, Tamil or Telugu wording.** The model writes most of it, and the check catches numbers, dates and some unknown words, not wrong meaning.
- **Telugu is beta.** In a real call the model once added something nobody had agreed to, so in Telugu Bhav only uses prewritten sentences.
- **Not tested on Safari, Firefox or real phones.**
- **A persistent supplier can narrow the limit.** Bhav never says the limit, but the last counter is set 2% below it. A supplier who refuses every counter can work out roughly where the limit is. Bhav's answers do not give it away directly, but the number can be guessed.
- **Speech and understanding can be wrong.** A mis-heard price is asked again when unclear, but a wrong price that sounds clear can get through to the owner's read-back. The owner must check the read-back before approving.
- **State is in memory.** A restart loses all sessions. Only one process may run.
- **Speed was measured on one computer only.** In a 20-line test over the four languages, Bhav's first sound came about 1.4 seconds after the end of the sentence, and 3.3 seconds at worst. Four full test calls with AI-voiced suppliers gave the same 1.4 seconds. `npm run speed-test` repeats it.
- **No accounts, no order history, no payment.** Bhav stops once it has confirmed the approved offer with the supplier.
