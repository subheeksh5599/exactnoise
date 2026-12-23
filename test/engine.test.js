import test from 'node:test';
import assert from 'node:assert/strict';
import { render, toWav, PRESETS, PEAK_CEILING, FAMILIES, RANGES, SAMPLE_RATE } from '../src/engine.js';

const peak = (b) => b.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

// Count hits by looking for energy rises in 2 ms frames.
export function onsets(buf, sr = SAMPLE_RATE) {
  const hop = Math.round(sr * 0.002), env = [];
  for (let i = 0; i + hop <= buf.length; i += hop) {
    let s = 0;
    for (let j = 0; j < hop; j++) s += buf[i + j] ** 2;
    env.push(Math.sqrt(s / hop));
  }
  const top = Math.max(...env), hits = [];
  for (let i = 3; i < env.length; i++) {
    if (env[i] > top * 0.2 && env[i] > 2.2 * env[i - 3] && (!hits.length || i - hits.at(-1) > 12)) hits.push(i);
  }
  return hits.map((h) => h * 0.002);
}

test('no setting of any knob can pass the volume ceiling', () => {
  for (const family of FAMILIES) {
    for (const end of ['min', 'max']) {
      const p = { family, material: 'metal', coupling: 'wheel', refSpeed: 20 };
      for (const k in RANGES) p[k] = RANGES[k][end];
      for (const speed of [5, 130]) {
        const b = render(p, { seconds: 1, speed });
        assert.ok(b.every(Number.isFinite), `${family} ${end} produced a non-number`);
        assert.ok(peak(b) <= PEAK_CEILING, `${family} ${end} peaked at ${peak(b)}`);
      }
    }
  }
});

test('same settings and seed give identical samples', () => {
  assert.deepEqual(render(PRESETS.cvClick, { seed: 7 }), render(PRESETS.cvClick, { seed: 7 }));
});

test('CV click speeds up with the car', () => {
  const slow = onsets(render(PRESETS.cvClick, { speed: 13, seconds: 4 })).length;
  const fast = onsets(render(PRESETS.cvClick, { speed: 39, seconds: 4 })).length;
  assert.ok(fast / slow > 2.3 && fast / slow < 3.7, `3x speed gave ${slow} -> ${fast} clicks`);
});

test('a pipe bang ignores the speed slider', () => {
  assert.deepEqual(render(PRESETS.pipeBang, { speed: 10 }), render(PRESETS.pipeBang, { speed: 100 }));
});

test('loops have no jump at the seam', () => {
  for (const [name, p] of Object.entries(PRESETS)) {
    const b = render(p, { speed: 20 });
    let biggest = 0;
    for (let i = 1; i < b.length; i++) biggest = Math.max(biggest, Math.abs(b[i] - b[i - 1]));
    assert.ok(Math.abs(b[0] - b.at(-1)) <= biggest, name);
  }
});

test('wav header matches the samples', () => {
  const w = toWav(new Float32Array(100)), v = new DataView(w.buffer);
  assert.equal(w.length, 244);
  assert.equal(v.getUint32(24, true), SAMPLE_RATE);
  assert.equal(v.getUint32(40, true), 200);
});

test('bad input is refused, not guessed', () => {
  assert.throws(() => render({ ...PRESETS.cvClick, family: 'banana' }));
  assert.throws(() => render({ ...PRESETS.cvClick, pitch: 'high' }));
});
