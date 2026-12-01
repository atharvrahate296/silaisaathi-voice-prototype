# SilaiSaathi (`silaisaathi-voice-prototype`)

A mobile-first, voice-first web prototype that helps independent tailors and home-based stitchers in India capture a custom garment order by speaking, confirm structured details before saving, and ask what is due next.

> For a deep dive into the internal architecture, state machine, parser, and storage fallback, see [`silasathi.md`](./silasathi.md).

**Live Demo:** _Add your deployed Vercel / Netlify URL here_

---

## Project Directory Structure

```text
silaisaathi-voice-prototype/
├── docs/
│   ├── DEMO_SCRIPT.md          # 3-minute YouTube demo storyboard & script
│   └── PITCH_DECK.md           # 8-slide competition pitch deck outline
├── api/                        # Vercel entry points → server/handlers.mjs
│   ├── speech-config.js        # GET  /api/speech-config (key present?)
│   ├── transcribe.js           # POST /api/transcribe    (Groq Whisper)
│   └── understand.js           # POST /api/understand    (Groq GPT-OSS)
├── server/
│   ├── index.mjs               # Production HTTP server: dist/ + /api on one port
│   ├── index.test.mjs          # Server, proxy-origin and zero-key tests
│   ├── handlers.mjs            # Shared API handler (origin guard, rate limit)
│   ├── groq.mjs                # Groq Whisper + structured extraction client
│   └── groq.test.mjs           # Hosted-voice tests (mocked provider)
├── supabase/
│   └── schema.sql              # Optional Postgres schema + RLS policy for Supabase
├── src/
│   ├── components/
│   │   ├── HomeView.tsx        # Primary mic CTA, due-tomorrow button, upcoming orders
│   │   ├── VoiceCaptureSheet.tsx # Listening orb, slot-filling, safe recovery & demo chips
│   │   ├── VoiceSettings.tsx   # Voice language + Whisper/Browser engine picker
│   │   ├── OrderReviewCard.tsx # Editable structured confirmation form + balance math
│   │   └── DueTomorrowView.tsx # Tomorrow's delivery list & pending balance summary
│   ├── data/
│   │   └── seedOrders.ts       # Fictional sample orders anchored to today/tomorrow
│   ├── services/
│   │   └── orderRepository.ts  # Hybrid Supabase Postgres + localStorage fallback
│   ├── styles/
│   │   └── app.css             # Mobile-first CSS, 3D tactile buttons & animations
│   ├── types/
│   │   └── order.ts            # TailoringOrder, MicState, and VoiceParseResult types
│   ├── utils/
│   │   ├── audioTranscription.ts # MediaRecorder → /api/transcribe
│   │   ├── dateResolver.ts     # English/Hindi/Hinglish relative & calendar date parser
│   │   ├── orderUnderstanding.ts # /api/understand client + result mapping
│   │   ├── speechService.ts    # Hosted/Web Speech API + speechSynthesis wrapper
│   │   ├── voiceParser.ts      # Deterministic order extraction & safe recovery rules
│   │   └── *.test.ts           # Vitest unit tests
│   ├── App.tsx                 # Top-level screen router & state orchestration
│   ├── main.tsx                # React entry point
│   └── vite-env.d.ts           # Vite client env type definitions
├── .dockerignore               # Keeps node_modules, media and .env out of the image
├── .env.example                # Placeholder env vars — no secrets required to start
├── Dockerfile                  # Multi-stage: npm ci → build → node:22-alpine runtime
├── docker-compose.yml          # `docker compose up --build` → http://localhost:3000
├── index.html                  # App shell & mobile viewport meta
├── LICENSE                     # MIT License
├── package.json                # Dependencies & npm scripts
├── silasathi.md                # Detailed internal workings documentation
├── tsconfig.json               # Strict TypeScript config
└── vite.config.ts              # Vite + Vitest configuration
```

---

## Setup Steps & Run Commands

Any developer or reviewer can clone and run the prototype locally with **zero secret keys, sign-in, or database setup**:

### One-command run (recommended for review)

```bash
docker compose up --build
```

Then open **http://localhost:3000** — `docker-compose.yml` maps `ports: 3000:3000`,
and that port serves the real app (the SPA **and** the `/api` routes), not a
default server page. No `.env` file is required: without `GROQ_API_KEY` the app
still boots, the main screen loads, and the voice sheet shows a
**"GROQ_API_KEY not set"** message while Browser mode and the demo chips keep
every flow usable. To enable hosted voice, create a `.env` from `.env.example`,
set `GROQ_API_KEY`, and run `docker compose up --build` again.

### Run without Docker

```bash
# 1. Install dependencies
npm install

# 2. Start the dev server (Vite serves the /api routes too)
npm run dev
```

### Other Useful Commands

| Command | Purpose |
| :--- | :--- |
| `npm test` | Run the Vitest suite (parser, dates, Marathi, hosted voice, production server) |
| `npm run build` | Type-check (`tsc -b`) and build static bundle into `dist/` |
| `npm start` | Serve the built app **and** `/api` on `PORT` (default 3000) |
| `npm run serve` | `build` then `start` — the same thing Docker runs |
| `npm run preview` | Preview the static `dist/` build only (**no `/api`**) |

> **Why `npm start` matters.** `vite dev` serves `/api` through a dev-only
> middleware and Vercel serves it through serverless functions; `vite preview`
> and a plain static host do not. `server/index.mjs` is the production server
> that pairs the built SPA with the same handler, so Docker (and any VPS)
> exposes a working voice API on one port.

---

## Optional Cloud Persistence (Supabase Postgres)

To enable cloud persistence on a live deployment (Vercel / Netlify):
1. Create a free [Supabase](https://supabase.com/) project and run [`supabase/schema.sql`](./supabase/schema.sql) in the SQL Editor.
2. Copy `.env.example` to `.env` (or add these in your hosting provider's Environment Variables):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

Orders are automatically scoped by an anonymous `demo_session_id` so concurrent visitors never collide — including the demo seed rows, whose ids are derived per session (a shared static id would violate the primary key on a second browser and silently drop it back to local mode). If env vars are omitted or unreachable, the app falls back to browser `localStorage` automatically and logs the reason to the console.

---

## Special Version & Package Considerations

* **Node.js**: Tested with **Node v22.23.5** and **npm 10.9.9** (Node 18+ recommended for Vite 6).
* **React 19 (`^19.0.0`) & TypeScript (`~5.7.2`)**: Strict TypeScript (`strict: true`, `noUnusedLocals`, `noUnusedParameters`) is enabled in `tsconfig.json`.
* **Vite 6 (`^6.1.0`) & Vitest 3 (`^3.0.5`)**: `vite.config.ts` imports `defineConfig` from `vitest/config` and runs unit tests in the `node` environment (no `jsdom` dependency required).
* **UI Icons (`lucide-react ^0.475.0`)**: Lightweight tree-shaken icons paired with visible text labels.
* **Cloud Client (`@supabase/supabase-js ^2.49.1`)**: Used only when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are defined; safe to leave unconfigured locally.
* **Browser Speech API Support**: Live microphone recognition (`SpeechRecognition` / `webkitSpeechRecognition`) works best in Chromium browsers (Chrome, Edge, Android Chrome). In browsers without Web Speech API support (or incognito without mic permission), the built-in **Demo Utterance Simulator** chips and **text fallback** keep 100% of flows testable.

---

## Supported Demo Utterances

| Scenario | Sample Utterance |
| :--- | :--- |
| **New order (English)** | `New blouse order for Meena, delivery Friday, 500 advance` |
| **New order (Hinglish)** | `Meena ka blouse Friday tak chahiye, paanch sau advance` |
| **Slot completion** | `boat neck, sleeve 10 inches, total 1,500` |
| **Due tomorrow query** | `What is due tomorrow?` / `Kal kya dena hai?` |
| **Noisy input recovery** | `[noise]` (prompts repeat/type instead of guessing) |
| **Low-confidence name** | `New blouse order for Mina, delivery Friday, 500 advance` |

---

## Known Limitations

* **Scoped NLU**: The parser is a deterministic rule-based prototype for the documented English, Hindi, and Hinglish tailoring examples—not general-purpose multilingual speech intelligence.
* **Round 2 Scope Boundaries**: Live UPI payments, invoicing, fabric inventory, multi-user shop roles, and customer marketplaces are intentionally excluded.

## Multilingual voice and order understanding

The default voice mode uses **Groq-hosted Whisper Large v3** for speech recognition
and the open-weight **GPT-OSS 120B** model on Groq for structured intent/field
extraction. Neither uses the OpenAI API. No model is downloaded to the device.
Groq has a free tier with usage limits; check your account's current limits.
See [speech-to-text](https://console.groq.com/docs/speech-to-text) and
[structured output](https://console.groq.com/docs/structured-outputs) documentation.

### Run locally

1. Create a [Groq API key](https://console.groq.com/keys).
2. Copy `.env.example` to `.env` and set `GROQ_API_KEY`.
3. Run `npm run dev`. The Vite dev server also serves the API routes; no second
   server is needed. Restart it after changing `.env`.
4. Choose **Whisper** and your spoken language, record, then tap stop. The transcript
   is shown and the understood details populate the draft for review.

### Run the built app anywhere (Docker)

```bash
docker compose up --build     # → http://localhost:3000
```

This is the same thing `npm run serve` does locally: build the SPA, then run
`server/index.mjs`, which serves `dist/` **and** `/api/*` on a single port.
`GROQ_API_KEY` is optional and is passed through from your shell/`.env` if present.

### Troubleshooting hosted voice

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| "GROQ_API_KEY not set" banner | No key in the deployment | Copy `.env.example` → `.env`, set `GROQ_API_KEY`, restart |
| "Voice API not reachable at /api" | Static host with no server (`vite preview`, GitHub Pages…) | Use `npm start` or `docker compose up --build` |
| "Recording origin is not allowed" (403) | Proxy/TLS terminator rewrites the host | Set `APP_ORIGIN` to your exact public origin, or upgrade — the origin guard now also trusts `X-Forwarded-Proto` / `X-Forwarded-Host` |
| "Groq usage limit reached" (429) | Free-tier rate limit | Wait a minute, or switch Recognition to Browser mode |
| Empty transcript | Mic permission denied, or silence | Allow the microphone, speak for 2+ seconds, tap stop |

### Deploy on Vercel

### Deploy on Vercel

Import the repository with the **Vite** preset. The included `vercel.json` builds
with `npm run build`, serves `dist`, and runs `api/transcribe.js`,
`api/understand.js`, and `api/speech-config.js` as server-side functions. Add
`GROQ_API_KEY` in **Project Settings → Environment Variables** and redeploy.
The optional model settings in `.env.example` can be set there too. Keep the key
server-side; never prefix it with `VITE_`. No external backend or GPU host is needed.
Use Node.js 22+ and HTTPS for microphone access. `npm run preview` previews the
static build; use `npm run dev` or a Vercel deployment for the hosted API flow.

### Language and intent support

Hindi, Hinglish, Marathi, English (India), and automatic speech-language detection
are available on capture and review. Hindi/Hinglish uses a Hindi decoding hint;
Marathi uses `mr`; English uses `en`; Auto omits the hint. Mixed speech may produce
native script or mixed script, so names and free-form descriptions retain their
transcribed language. The interface language follows what the user speaks: every
transcript is language-detected and the whole screen switches to English, Hindi
(Hinglish maps to Hindi) or Marathi, with a banner announcing the change. The
header toggle cycles the same three languages manually.

Understanding handles create/update orders, explicit save commands, and tomorrow's
delivery queries. Extracted fields include customer name, phone, garment, free-form
designs, measurements with units, delivery/fitting dates, total/advance amounts and
status. It uses the current draft and requested field to interpret short slot
answers. Hindi/Marathi number words and corrections are handled by the extraction
model. The server validates allowed fields, real calendar dates and nonnegative
payments. Relative dates use the current date in Asia/Kolkata. Uncertain dates,
conflicting details and duplicate customer matches are surfaced for confirmation.
Negated or uncertain save commands cannot trigger the model's voice-save action.

Audio and the relevant order text/current draft are sent to Groq. They are not
saved by this backend. The microphone requests noise suppression, echo cancellation
and automatic gain control. Each recording is limited to two minutes and upload
requests to 4 MB. Transcription and understanding have separate timeouts and errors.
Review names, dates and payments before saving; live accuracy must be evaluated
with representative recordings in each language.

**Browser recognition** remains an explicit alternative. It uses the browser's own
speech service and language coverage. Auto/Hinglish uses Hindi in this mode. Text
input and demo chips also use hosted understanding when configured; on failure the
app clearly reports that it used the limited deterministic parser. Hosted voice
does not silently switch to browser speech when the key is missing.

Per-instance request/concurrency guards are included, but do not form a distributed
quota across serverless instances. Configure Vercel firewall/rate limits or your
app authentication for broad public use. Provider free-tier limits also apply.

Validation: `npm test`, `npm run build`. Hosted model tests mock provider responses;
actual multilingual recognition and extraction require a configured Groq account.
