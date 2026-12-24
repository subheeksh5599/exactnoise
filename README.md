<div align="center">

# ExactNoise

### Rebuild the car or home noise you couldn't record, then play it to whoever has to fix it.

[![Live](https://img.shields.io/badge/live-exactnoise.vercel.app-c2331f)](https://exactnoise.vercel.app)
![Tests](https://img.shields.io/badge/tests-31%20passing-2f7d4f)
![Dependencies](https://img.shields.io/badge/dependencies-0-13201d)

**[Try it](https://exactnoise.vercel.app)** · **[Watch the demo](https://youtu.be/vTw_T_D4HYw)** · **[How it works](#how-it-works)** · **[What is proven](#what-is-proven)** · **[Run it](#run-it-locally)**

[![Watch the demo, 1 min 48 s](docs/video.png)](https://youtu.be/vTw_T_D4HYw)

Demo video, 1 min 48 s. The narration is an AI voice. The app's sounds were regenerated with its own engine, because the screen recording had no audio.

</div>

Your car clicks on the way to work and goes silent at the garage. You make mouth noises, and the mechanic writes "could not reproduce".

ExactNoise turns your description into a sound. You pick the closest of three versions a few times, adjust it with dials, and get a card with the playable noise, a `.wav` file and a link.

## Try it in 20 seconds

1. Open [the site](https://exactnoise.vercel.app) with your sound on.
2. Press **Play**.
3. Turn the **Car speed** dial. The clicks speed up with the wheels, and the picture shows it even on mute.

## Contents

- [Status](#status)
- [How it works](#how-it-works)
- [What the AI may and may not do](#what-the-ai-may-and-may-not-do)
- [What is proven](#what-is-proven)
- [Limits](#limits)
- [Run it locally](#run-it-locally)

## Status

| Part | State |
|---|---|
| Sound engine: 15 noises from 5 sound types | Live |
| A/B/C matching, tap-the-rhythm and sliders | Live |
| Keyword start in English, Hindi and Hinglish | Live |
| Mechanic card, `.wav` download, share link | Live |
| AI start step (Gemini) | Live. 14 of 14 test descriptions correct on the last run |
| Safety warnings before listening, in any language | Live |
| Testing with real listeners | Not done |

## How it works

```mermaid
flowchart LR
  A[Your words] --> B[Start step: AI or keywords]
  B --> C[Sound engine]
  C --> D[Pick the closest of three]
  D --> C
  D --> E[Sliders]
  E --> F[Card, wav file, link]
```

- **Sound engine** (`src/engine.js`): every sound is calculated, with no recordings. Hits are groups of fading tones plus a burst of noise. Squeals, grinds, hums and hisses have their own models. The page, the download and the tests use the same samples.
- **Matching** (`src/match.js`): keeps 500 candidate sounds, asks about the one quality that would teach it most, and reweights after each pick.
- **Picture** (`src/picture.js`): drawn from the exact samples being played. Each click is a stripe.
- **Tap** (`src/tap.js`): for clicks and bangs, tap along to the noise you remember. The app uses your timing and stops asking about rhythm.
- **Card** (`src/share.js`): the settings are packed into the part of the link after `#`, which browsers do not send to the server.

## What the AI may and may not do

| The AI does | The AI cannot |
|---|---|
| Read a description in any language | Invent a noise outside the fixed list |
| Pick a starting noise and nudge its settings | Set a value outside safe limits |
| Pick possible causes from a fixed list | Write its own diagnosis |
| Ask one question about when it happens; the answer moves the search | Ask someone to touch, open or test anything (blocked by the prompt and a word filter) |
| Flag a gas or burning smell in any language | Remove or soften a safety warning |

If one model is busy, the next is asked. If all fail or return something invalid, the site falls back to keywords and tells the user.

## What is proven

**Understanding.** `scripts/check-ai.mjs` sends 14 descriptions to the real model: English, Hindi, Hinglish, Spanish, German and French, plus an off-topic question and an attempt to override the rules. We wrote these ourselves and adjusted the prompt while using them, so treat this as a check, not a benchmark.

| | Correct | Typical wait |
|---|---|---|
| Gemini, light models | 14 of 14 | 2.7 s |
| Keywords alone | 9 of 14 | instant |

Earlier runs missed one when the models were overloaded. The app now tries up to four in turn.

**Safety.** Grinding brakes and engine knock warn from the matched noise, whatever language was used. Gas and burning warn from the words or the AI's flag, stop the flow until confirmed, and show even when no noise was matched.

**Site and accessibility.** On every push, `e2e/run.mjs` walks the whole site in Chrome and Safari's engine and scans five screens with axe. It uses a stand-in for the model, so it tests the site and not the AI. An automatic scan catches only some accessibility problems; no screen reader user has tried it.

**Volume.** A test pushes every setting to both extremes. No sound passes half of full scale.

**Matching.** A simulated listener looks for a hidden sound. This tests the search, not human hearing. Run it with `npm run simulate`.

| After 8 questions | Error left (median) | Closer than the start |
|---|---|---|
| No wrong picks | 55% | 99% |
| 15% wrong picks | 68% | 86% |
| 30% wrong picks | 83% | 68% |
| Random clicking | 134% (worse than the start) | 20% |

Picks alone do not land on the exact sound. That is why tapping and the sliders exist. The site asks 7 questions.

**Realism.** The brake squeal and pipe bang were compared with public recordings on tone and brightness (`scripts/compare.mjs`). No real recording of a worn CV joint was available, so that click follows published timing only.

## Limits

- The typed description is sent to Google's Gemini. The sound, picks and taps stay in the browser.
- It is a sound rebuilt from memory, not evidence of a fault. The card says so.
- The same noise can have several causes. The card lists things to check, never percentages.
- Phone speakers play little deep bass, so thuds sound lighter there.
- Not tested with real listeners or mechanics.
- Tried on one physical phone, by the author. Every push is tested in Chrome and in Safari's engine at desktop and iPhone size.

## Run it locally

Needs Node 22 or newer. Nothing to install.

```bash
npm run dev     # http://127.0.0.1:4173
npm test

# browser tests
cd e2e && npm ci && npx playwright install chromium webkit && npm test
```

The AI step is optional. Copy `.env.example` to `.env` and fill in an OpenAI-compatible endpoint: `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`. Check it with `node --env-file=.env scripts/check-ai.mjs`.

The typeface is [Archivo](https://github.com/Omnibus-Type/Archivo), under the licence in `fonts/LICENSE`.

MIT licensed. See [LICENSE](LICENSE).
