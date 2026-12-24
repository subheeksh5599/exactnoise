<div align="center">

# ExactNoise

**Rebuild the car or home noise you couldn't record, then play it to whoever has to fix it.**

[![Tests](https://github.com/subheeksh5599/exactnoise/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/subheeksh5599/exactnoise/actions/workflows/test.yml)
[![Live](https://img.shields.io/badge/live-exactnoise.vercel.app-c2331f)](https://exactnoise.vercel.app)
![Runtime dependencies](https://img.shields.io/badge/runtime%20dependencies-0-13201d)
[![License: MIT](https://img.shields.io/badge/license-MIT-13201d)](LICENSE)

**[Open the app](https://exactnoise.vercel.app)** · **[Watch the demo](https://youtu.be/vTw_T_D4HYw)** · **[Evidence](docs/EVIDENCE.md)** · **[Run it locally](#getting-started)**

[![Watch the demo, 1 min 48 s](docs/video.png)](https://youtu.be/vTw_T_D4HYw)

<sub>Demo, 1 min 48 s. The narration is an AI voice. The app's sounds were regenerated with its own engine, because the screen recording had no audio.</sub>

</div>

## Overview

Your car clicks on the way to work and goes silent at the garage. You try to copy the noise with your mouth, and the mechanic can't find anything wrong.

ExactNoise turns your description into the sound itself. You describe the noise, pick the closest of three versions, tap the rhythm you remember and turn dials until it's right. You leave with a ticket holding the playable sound, a `.wav` file, a link and possible causes to check.

> **Status:** live. It has not been tested with real listeners or mechanics yet. See [Known limitations](#known-limitations).

**Try it in 20 seconds:** open [the app](https://exactnoise.vercel.app) with your sound on, press **Play**, then turn the **Car speed** dial. The clicks speed up with the wheels, and the picture shows it even on mute.

## Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [API](#api)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Deployment](#deployment)
- [Testing](#testing)
- [Security and privacy](#security-and-privacy)
- [Known limitations](#known-limitations)
- [Project structure](#project-structure)
- [License](#license)

## Features

- **Describe it your way.** Gemini reads plain descriptions, including Hindi, Hinglish and sounds like "eeeee".
- **15 car and home noises.** Clicks, squeals, grinds, hums and hisses, all generated in the browser. No recordings are used.
- **Pick the closest.** Each question plays three versions that differ in one quality, so the choice is easy to hear.
- **Tap the rhythm.** For clicks and bangs, tap along to the noise you remember and the app uses your timing.
- **Linked to speed.** Wheel noises follow road speed and engine noises follow engine speed. A banging pipe ignores both.
- **A ticket to hand over.** Play it, download the `.wav`, or send a link that rebuilds the same sound.
- **Safety first.** Gas, smoke and sparks stop the app with a warning before any sound plays.

## How it works

1. **Start.** Gemini picks a starting noise and possible causes from fixed lists, and may ask one question about when the noise happens. If no model answers, the app matches keywords and says so.
2. **Compare.** The app keeps 500 candidate sounds and asks about the quality that would teach it the most. It repeats this up to seven times.
3. **Refine.** Tapped rhythms and dial settings are kept as given.
4. **Hand over.** The ticket shows the sound, what to listen for, what to check, and who did what: Gemini, the person or the code.

### What the AI can and cannot do

| Gemini can | Gemini cannot |
|---|---|
| Pick a noise and causes from fixed lists | Add a noise or cause, or write a diagnosis |
| Nudge the starting sound within limits | Set a value outside the safe range |
| Ask one question about when it happens | Remove or soften a safety warning |
| Flag a gas or burning hazard | Generate any of the audio |

Every reply is checked by `checkReply` in `src/catalog.js` before the app uses it. Gemini is told never to ask someone to touch, open or test anything, and a word filter drops such questions in English and Hindi.

### Safety warnings

| Hazard | What triggers it | What happens |
|---|---|---|
| Gas | The person's words, or Gemini's flag | Everything stops until the person confirms they are safe |
| Burning, smoke or sparks | The person's words, or Gemini's flag | Everything stops until the person confirms they are safe |
| Grinding brakes | The matched noise | Warning shown above the comparison and on the ticket |
| Engine knock | The matched noise | Warning shown above the comparison and on the ticket |

## Architecture

```mermaid
flowchart TB
  subgraph Browser
    direction LR
    UI["app.js<br/>screens and playback"]
    Match["match.js and tap.js<br/>narrow the search"]
    Engine["engine.js<br/>makes every sound"]
    Picture["picture.js<br/>draws the samples"]
    Share["share.js<br/>packs the ticket into a link"]
    UI --> Match --> Engine --> Picture
    UI --> Share
  end
  subgraph Vercel
    API["api/start.js<br/>limits, checks, fallback"]
  end
  subgraph Google
    Gemini["Gemini models<br/>tried in order"]
  end
  UI -- "typed description" --> API
  API --> Gemini
  Gemini -- "JSON from fixed lists" --> API
  API -- "checked reply" --> UI
```

Only the typed description is sent to the server. Picks, taps and sounds stay on the device. A ticket's settings sit after the `#` in its link, which browsers do not send to the server.

| Module | Job |
|---|---|
| `src/engine.js` | Generates the five sound types, caps the volume and writes the `.wav` |
| `src/match.js` | Chooses each question and updates the candidates after each answer |
| `src/tap.js` | Turns taps into a rhythm, ignoring one missed or doubled tap |
| `src/picture.js` | Draws the exact samples being played |
| `src/catalog.js` | Holds the noises, causes, hazards, keywords and reply checks |
| `src/share.js` | Packs a ticket into a link, and cleans or refuses damaged ones |
| `api/start.js` | Calls the models and falls back to keywords |

The same settings and seed always give the same samples.

## API

`POST /api/start` with a JSON body:

```json
{ "text": "Clicking from the front when I turn left" }
```

| Field | Meaning |
|---|---|
| `noise` | Starting noise, or `null` if the text does not describe one |
| `adjust` | Small changes to the starting sound, from -2 to 2 per quality |
| `causes` | Up to three cause ids from the fixed list |
| `hazards` | `gas`, `burning` or empty |
| `question` | One question with two or three answers, or `null` |
| `source` | `ai` or `keywords` |
| `note` | `ai-failed` or `no-ai` when no model answered |

Fields that don't apply can be missing, for example when the text matches no noise.

| Status | When |
|---|---|
| `200` | Answered, by a model or by keywords |
| `400` | Text is empty or over 300 characters |
| `405` | Not a `POST` request |
| `429` | More than 12 requests a minute from one address |

## Getting started

You need Node 22.9 or newer. The app has nothing to install.

```bash
git clone https://github.com/subheeksh5599/exactnoise.git
cd exactnoise
npm run dev
```

Open http://127.0.0.1:4173. Without a model key, the app starts from keywords and skips the AI's question. Everything after that works the same.

## Configuration

To turn on the AI step, copy `.env.example` to `.env` and fill in all three values. It uses the OpenAI-compatible chat format with JSON replies. Only Gemini has been tested end to end.

| Variable | Purpose | Example |
|---|---|---|
| `LLM_BASE_URL` | Endpoint address | `https://generativelanguage.googleapis.com/v1beta/openai` |
| `LLM_API_KEY` | Key for that endpoint, used only on the server | |
| `LLM_MODEL` | One or more models, separated by commas | `gemini-3.5-flash-lite,gemini-3.1-flash-lite` |

Models are tried in order. The next one is asked when the last one fails or stays silent for 2 seconds, and the first valid reply wins.

## Deployment

The app is static files plus one serverless function, with no build step. On Vercel:

```bash
vercel env add LLM_BASE_URL production
vercel env add LLM_API_KEY production
vercel env add LLM_MODEL production
vercel deploy --prod
```

`vercel.json` sets the security headers.

## Testing

```bash
npm test                 # code tests
npm run simulate         # how well the matching finds a hidden sound

cd e2e                   # browser tests
npm ci
npx playwright install chromium webkit
npm test
```

| Suite | Tests | Covers |
|---|---|---|
| `test/catalog.test.js` | 11 | AI reply checks, safety warnings, keywords, links, API limits |
| `test/engine.test.js` | 7 | Volume cap, speed, seamless loops, `.wav` output |
| `test/match.test.js` | 6 | Finding a hidden sound, question design |
| `test/tap.test.js` | 5 | Rhythm from taps |
| `test/picture.test.js` | 2 | Pitch height and click stripes |
| `e2e/run.mjs` | 3 full walks | Chrome and Safari's engine on desktop, Safari's engine at iPhone size, with an accessibility scan of five screens |

Every suite in the table runs on each push. The browser tests use a stand-in for the model. To check a real model, run `node --env-file=.env scripts/check-ai.mjs`.

Results, methods and their limits are in [docs/EVIDENCE.md](docs/EVIDENCE.md).

## Security and privacy

- **Your description** goes to this app's server and then to Google's Gemini. Leave out personal details.
- **The microphone** is never used, and the site's headers block it.
- **The model key** stays on the server. It is not in the code or the page.
- **Model replies** are treated as untrusted and checked against fixed lists.
- **Volume** is capped at half of full scale for every sound.
- **Shared links** contain the description and the sound settings. Anyone with the link can read them.

To report a security problem, [open an issue](https://github.com/subheeksh5599/exactnoise/issues) asking for a private contact. Please don't post the details publicly.

## Known limitations

- **Not a recording or a diagnosis.** The sound is rebuilt from memory, and different faults can sound alike.
- **No listener or mechanic testing.** The matching has only been measured with a simulated listener. The causes and warnings have not been reviewed by a professional.
- **Picking gets close, not exact.** Tapping and the dials are there for the rest.
- **Hazard words depend on the language.** If every model is down, gas and burning warnings rely on a word list covering mainly English and Hindi, with some Spanish and French.
- **Request limits are basic.** They are kept in memory, so they reset when the server restarts.
- **Small speakers** play little deep bass, so thuds sound lighter on phones.
- **One physical phone tried**, by the author. No screen reader user has tested the app.

## Project structure

```text
app.js, index.html, style.css   the page
src/                            sound, matching, pictures, links and fixed lists
api/start.js                    the one server function
test/                           code tests
e2e/                            browser and accessibility tests
scripts/                        local server, simulation, model and recording checks
docs/                           evidence and images
fonts/                          Archivo and its licence
```

## License

[MIT](LICENSE). The typeface is [Archivo](https://github.com/Omnibus-Type/Archivo), under the licence in `fonts/LICENSE`.
