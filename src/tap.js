// Turns taps into a rhythm. Uses the middle gap, so one missed or doubled tap
// does not throw it off.
import { RANGES, clamp } from './engine.js';

export function rhythm(times) {
  if (times.length < 4) return null;
  const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  const mid = gaps.length >> 1, gap = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
  if (!(gap > 0)) return null;
  const off = gaps.map((g) => Math.abs(g - gap)).sort((a, b) => a - b)[mid];
  return { perSecond: clamp(1000 / gap, RANGES.rate.min, RANGES.rate.max), uneven: clamp((off / gap - 0.05) * 2.5, 0, 1) };
}
