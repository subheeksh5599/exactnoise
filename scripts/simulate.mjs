// Can A/B picks find a sound the program doesn't know?
// Hides a random target near each starting guess, then lets a simulated listener
// choose. The listener is a model, not a person: this tests the search, not hearing.
import { PRESETS, rng } from '../src/engine.js';
import { createMatch, nextQuestion, answer, best, distance, KNOBS, SPREAD, toUnit } from '../src/match.js';

const vec = (p) => KNOBS.map((k) => toUnit(k, p[k]));

export function run({ trials = 400, rounds = 8, wrong = 0.15, random = false, options = 3 } = {}) {
  const starts = Object.values(PRESETS), ratios = [];
  let closer = 0;
  for (let t = 0; t < trials; t++) {
    const rand = rng(1000 + t), start = starts[t % starts.length];
    const m = createMatch(start, { seed: 5000 + t });
    const s = vec(start), target = s.map((x, k) => (m.w[k] ? Math.min(1, Math.max(0, x + (rand() - 0.5) * 3 * SPREAD[KNOBS[k]])) : x));
    for (let r = 0; r < rounds; r++) {
      const q = nextQuestion(m, options), d = q.vs.map((v) => distance(target, v, m.w));
      let pick = d.indexOf(Math.min(...d));
      if (random) pick = Math.floor(rand() * options);
      else if (rand() < wrong) pick = (pick + 1 + Math.floor(rand() * (options - 1))) % options; // always truly wrong
      answer(m, q, pick);
    }
    const ratio = distance(vec(best(m)), target, m.w) / distance(s, target, m.w);
    ratios.push(ratio);
    if (ratio < 1) closer++;
  }
  ratios.sort((a, b) => a - b);
  return { options, rounds, wrongPicks: random ? 'coin flip' : `${wrong * 100}%`, medianErrorLeft: +ratios[trials >> 1].toFixed(2), closerThanStart: `${Math.round((100 * closer) / trials)}%` };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.table([2, 3].flatMap((options) => [4, 6, 8].flatMap((rounds) => [0, 0.15, 0.3].map((wrong) => run({ options, rounds, wrong })))).concat(run({ random: true })));
}
