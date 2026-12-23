import test from 'node:test';
import assert from 'node:assert/strict';
import { rhythm } from '../src/tap.js';
import { createMatch, nextQuestion, answer, best, lock } from '../src/match.js';
import { NOISES } from '../src/catalog.js';

test('steady taps give the right speed', () => {
  assert.ok(Math.abs(rhythm([0, 250, 500, 750, 1000]).perSecond - 4) < 0.01);
});
test('one missed tap does not change the answer', () => {
  assert.ok(Math.abs(rhythm([0, 250, 500, 1000, 1250, 1500]).perSecond - 4) < 0.01);
});
test('three taps are not enough', () => assert.equal(rhythm([0, 200, 400]), null));
test('wobbly taps read as uneven, steady ones do not', () => {
  assert.equal(rhythm([0, 200, 400, 600, 800]).uneven, 0);
  assert.ok(rhythm([0, 120, 420, 560, 900, 1010]).uneven > 0.3);
});
test('a tapped rhythm is kept and never asked about again', () => {
  const m = createMatch(NOISES.cvClick);
  lock(m, 'rate', 3.3);
  for (let i = 0; i < 8; i++) { const q = nextQuestion(m); assert.notEqual(q.knob, 'rate'); answer(m, q, i % 3); }
  assert.ok(Math.abs(best(m).rate - 3.3) < 0.001);
});
