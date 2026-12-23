import test from 'node:test';
import assert from 'node:assert/strict';
import { picture } from '../src/picture.js';
import { render, PRESETS } from '../src/engine.js';

test('a pure tone lights one row at the right height', () => {
  const x = Float32Array.from({ length: 44100 }, (_, i) => Math.sin((2 * Math.PI * 1000 * i) / 44100));
  const v = picture(x, 10, 200), col = Array.from({ length: 200 }, (_, r) => v[r * 10 + 5]);
  const hz = 60 * 200 ** (1 - col.indexOf(Math.max(...col)) / 200);
  assert.ok(Math.abs(hz - 1000) < 60, `${hz} Hz`);
});

test('clicks show as separate stripes, and more of them when the car is faster', () => {
  const stripes = (speed) => {
    const v = picture(render(PRESETS.cvClick, { speed, seconds: 4 }), 700, 60);
    const cols = Array.from({ length: 700 }, (_, c) => { let s = 0; for (let r = 0; r < 60; r++) s += v[r * 700 + c]; return s; });
    const mid = (Math.max(...cols) + Math.min(...cols)) / 2;
    return cols.filter((x, i) => x > mid && cols[(i + 699) % 700] <= mid).length;
  };
  const slow = stripes(10), fast = stripes(20);
  assert.ok(slow >= 9 && slow <= 15, `slow ${slow}`);
  assert.ok(fast > slow * 1.5, `${slow} -> ${fast}`);
});
