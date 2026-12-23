// A/B narrowing. Keeps a cloud of candidate sounds, plays the pair that tells us
// the most, and reweights the cloud after each pick. No AI and no recordings here.
import { RANGES, clamp, rng, sanitize } from './engine.js';

export const KNOBS = Object.keys(RANGES);
const COUNT = 500;

// Which knobs a listener can actually hear, per family.
export const AUDIBLE = {
  impact: { rate: 1, pitch: 1, ring: 0.7, bright: 0.6, rough: 0.5, uneven: 0.4 },
  squeal: { rate: 0.3, pitch: 1.2, bright: 0.6, rough: 0.7, uneven: 0.5 },
  grind: { rate: 0.6, pitch: 1, bright: 0.6, rough: 0.7, uneven: 0.6 },
  hum: { rate: 0.6, pitch: 1.2, bright: 0.7, rough: 0.6, uneven: 0.6 },
  hiss: { pitch: 1, bright: 0.6, rough: 0.7, uneven: 0.4 },
};

// How wrong the starting guess may be, per knob (share of its full range).
// Rhythm and pitch stay close, so every choice still sounds like the thing described.
export const SPREAD = { rate: 0.08, pitch: 0.1, ring: 0.14, bright: 0.2, rough: 0.2, uneven: 0.2 };

export const toUnit = (k, v) => {
  const r = RANGES[k];
  return clamp(r.log ? Math.log(v / r.min) / Math.log(r.max / r.min) : (v - r.min) / (r.max - r.min), 0, 1);
};
export const fromUnit = (k, u) => {
  const r = RANGES[k], x = clamp(u, 0, 1);
  return r.log ? r.min * Math.pow(r.max / r.min, x) : r.min + x * (r.max - r.min);
};

const vec = (p) => KNOBS.map((k) => toUnit(k, p[k]));
const weightsFor = (family) => KNOBS.map((k) => AUDIBLE[family][k] ?? 0);

export function distance(a, b, w) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += w[i] * (a[i] - b[i]) ** 2;
  return Math.sqrt(s);
}

function gauss(rand) {
  return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
}

export function createMatch(start, { seed = 1 } = {}) {
  const base = sanitize(start), rand = rng(seed), w = weightsFor(base.family), c = vec(base);
  const cloud = Array.from({ length: COUNT }, (_, i) => ({
    v: i === 0 ? c.slice() : c.map((x, k) => (w[k] ? clamp(x + gauss(rand) * SPREAD[KNOBS[k]], 0, 1) : x)),
    p: 1 / COUNT,
  }));
  return { base, w, cloud, rand, round: 0 };
}

// Fix one quality to a measured value and stop asking about it.
export function lock(m, knob, value) {
  const k = KNOBS.indexOf(knob), u = toUnit(knob, value);
  m.base = { ...m.base, [knob]: fromUnit(knob, u) };
  m.w[k] = 0;
  for (const c of m.cloud) c.v[k] = u;
  return m;
}

// Move the whole search by an answer to the context question. Each step is 8% of a
// knob's range. Measured (locked) qualities stay where they are.
export function nudge(m, adjust) {
  KNOBS.forEach((k, i) => { const a = Number(adjust?.[k]) || 0; if (a && m.w[i]) for (const c of m.cloud) c.v[i] = clamp(c.v[i] + a * 0.08, 0, 1); });
  return m;
}

const mean = (m) => KNOBS.map((_, k) => m.cloud.reduce((s, c) => s + c.p * c.v[k], 0));

function toParams(m, v) {
  const out = { ...m.base };
  KNOBS.forEach((k, i) => { if (m.w[i]) out[k] = fromUnit(k, v[i]); });
  return out;
}

export const best = (m) => toParams(m, mean(m));

// 1 at the start, falls as the cloud tightens.
export function uncertainty(m) {
  const c = mean(m);
  return Math.sqrt(m.cloud.reduce((s, x) => s + x.p * distance(x.v, c, m.w) ** 2, 0));
}

function draw(m) {
  let r = m.rand();
  for (const c of m.cloud) if ((r -= c.p) <= 0) return c.v;
  return m.cloud.at(-1).v;
}

// People mostly prefer the closest sound, and sometimes pick wrong for no reason.
const SHARP = 16, LAPSE = 0.12;
function chances(v, options, w) {
  const d = options.map((o) => Math.exp(-SHARP * distance(v, o, w))), sum = d.reduce((x, y) => x + y, 0) || 1;
  return d.map((x) => LAPSE / options.length + ((1 - LAPSE) * x) / sum);
}
const entropy = (ps) => ps.reduce((s, p) => s - (p > 0 ? p * Math.log2(p) : 0), 0);

// Each question varies one quality around the current best guess, so the listener
// hears a clear difference. The quality with the most to teach us goes next.
export function nextQuestion(m, count = 3) {
  const c = mean(m);
  let top = null;
  KNOBS.forEach((knob, k) => {
    if (!m.w[k]) return;
    const sd = Math.sqrt(m.cloud.reduce((s, x) => s + x.p * (x.v[k] - c[k]) ** 2, 0));
    for (const step of [1, 1.5, 2]) {
      const h = Math.max(0.05, sd * step);
      const vs = (count === 3 ? [-h, 0, h] : [-h, h]).map((d) => { const v = c.slice(); v[k] = clamp(c[k] + d, 0, 1); return v; });
      const avg = vs.map(() => 0);
      let noise = 0;
      for (const x of m.cloud) {
        const q = chances(x.v, vs, m.w);
        q.forEach((p, i) => { avg[i] += x.p * p; });
        noise += x.p * entropy(q);
      }
      const gain = entropy(avg) - noise; // expected information from this question
      if (!top || gain > top.gain) top = { vs, gain, knob, mid: vs[1] };
    }
  });
  for (let i = top.vs.length - 1; i > 0; i--) { // no fixed "A is always lower"
    const j = Math.floor(m.rand() * (i + 1));
    [top.vs[i], top.vs[j]] = [top.vs[j], top.vs[i]];
  }
  return { ...top, guess: top.vs.indexOf(top.mid), sounds: top.vs.map((v) => toParams(m, v)) };
}

// pick: index of the closest sound, or null for "can't tell" (learn nothing, move on)
export function answer(m, q, pick) {
  if (pick !== null && !q.vs[pick]) throw new Error(`unknown pick: ${pick}`);
  m.round++;
  if (pick === null) return m;
  let sum = 0;
  for (const c of m.cloud) sum += c.p *= chances(c.v, q.vs, m.w)[pick];
  let sq = 0;
  for (const c of m.cloud) { c.p /= sum; sq += c.p * c.p; }
  if (1 / sq < COUNT / 3) { // too few live candidates: resample with small jitter
    const h = uncertainty(m) * 0.25;
    m.cloud = Array.from({ length: COUNT }, () => ({
      v: draw(m).map((x, k) => (m.w[k] ? clamp(x + gauss(m.rand) * h, 0, 1) : x)), p: 1 / COUNT,
    }));
  }
  return m;
}
