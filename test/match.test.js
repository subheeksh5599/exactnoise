import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../src/engine.js';
import { createMatch, nextQuestion, answer, uncertainty } from '../src/match.js';
import { run } from '../scripts/simulate.mjs';

test('picks move the guess toward a hidden sound, even with some wrong picks', () => {
  const r = run({ trials: 120, rounds: 8, wrong: 0.15 });
  assert.ok(r.medianErrorLeft < 0.75, JSON.stringify(r));
});

test('random clicking does not look like success', () => {
  assert.ok(run({ trials: 120, random: true }).medianErrorLeft > 1);
});

test('"can\'t tell" changes nothing but the round count', () => {
  const m = createMatch(PRESETS.cvClick), before = uncertainty(m);
  answer(m, nextQuestion(m), null);
  assert.equal(uncertainty(m), before);
  assert.equal(m.round, 1);
});

test('the sounds in a question differ in exactly one quality', () => {
  const { sounds, knob } = nextQuestion(createMatch(PRESETS.brakeSqueal));
  const diff = Object.keys(sounds[0]).filter((k) => new Set(sounds.map((s) => JSON.stringify(s[k]))).size > 1);
  assert.equal(sounds.length, 3);
  assert.deepEqual(diff, [knob]);
});
