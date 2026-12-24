# Evidence

What has been measured, how, and what each result does not show.

## Understanding descriptions

`scripts/check-ai.mjs` sends 14 descriptions to the real model: English, Hindi, Hinglish, Spanish, German and French, plus an off-topic question and an attempt to override the rules.

| | Correct | Median wait |
|---|---|---|
| Gemini light models, last full run | 14 of 14 | 2.7 s |
| Keywords alone | 9 of 14 | instant |

- We wrote these descriptions and adjusted the prompt while using them. This is a check, not a benchmark.
- Earlier runs missed one description when the models were overloaded. The app now tries up to four models in turn.

```bash
node --env-file=.env scripts/check-ai.mjs
```

## Matching

`scripts/simulate.mjs` hides a sound near the starting guess and lets a simulated listener choose the closest of three. It runs 400 trials per row. This tests the search, not human hearing.

| After 8 questions | Error left (median) | Ended closer than the start |
|---|---|---|
| No wrong picks | 55% | 99% |
| 15% wrong picks | 68% | 86% |
| 30% wrong picks | 83% | 68% |
| Random clicking | 134% | 20% |

- The app asks up to 7 questions, one fewer than this table.
- Random clicking ends up further away than the start, so the improvement comes from the picks.
- Three choices per question beat two when the listener makes mistakes: 68% of the error left against 74%, with 15% wrong picks.

```bash
npm run simulate
```

## Realism

`scripts/compare.mjs` compares main pitch, brightness and tone between generated sounds and real recordings. The brake squeal and pipe bang were compared with public recordings and rebuilt after the first versions came out too close to pure beeps.

- No real recording of a worn CV joint was available, so that click follows published timing only.
- The other 12 noises have not been compared with recordings.
- The recordings are not in this repository. The script needs `ffmpeg` and your own files.

## Volume

A test renders each of the five sound types with every setting at its lowest and highest, at two speeds. No sound passes half of full scale.

## Safety

Tests cover gas warnings in English, Hindi and Spanish, brake warnings from the matched noise in any language, and replies in which the model tries to invent or hide a hazard. The browser tests confirm that no sound plays during a gas warning.

The wording of the warnings has not been reviewed by a professional.

## Site and accessibility

On every push, `e2e/run.mjs` walks through the site in Chrome and in Safari's engine, and scans five screens with axe. It uses a stand-in for the model, so it tests the site and not the AI.

An automatic scan finds only some accessibility problems. No screen reader user has tried the app.
