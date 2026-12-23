// Compares engine output with real recordings on measurable features.
// Usage: node scripts/compare.mjs refs/*.mp3 out/*.wav   (needs ffmpeg on PATH)
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';

const SR = 44100, N = 4096;

function decode(file) {
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3)));
}

function fftMag(x) {
  const re = Float64Array.from(x, (v, i) => v * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N))), im = new Float64Array(N);
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= N; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(a * k), s = Math.sin(a * k), p = i + k, q = p + len / 2;
      const tr = re[q] * c - im[q] * s, ti = re[q] * s + im[q] * c;
      re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
    }
  }
  return Array.from({ length: N / 2 }, (_, i) => re[i] ** 2 + im[i] ** 2);
}

function features(x) {
  const frames = [];
  for (let i = 0; i + N <= x.length; i += N) frames.push(x.subarray(i, i + N));
  const energy = frames.map((f) => f.reduce((s, v) => s + v * v, 0));
  const cut = Math.max(...energy) * 0.05;
  const spec = new Float64Array(N / 2);
  frames.forEach((f, i) => { if (energy[i] >= cut) fftMag(f).forEach((v, k) => (spec[k] += v)); });
  const lo = Math.ceil((60 * N) / SR);
  let tot = 0, cen = 0, best = lo, log = 0;
  for (let k = lo; k < N / 2; k++) {
    tot += spec[k]; cen += spec[k] * k; log += Math.log(spec[k] + 1e-12);
    if (spec[k] > spec[best]) best = k;
  }
  const near = spec.slice(Math.max(lo, best - 3), best + 4).reduce((a, b) => a + b, 0);
  const rms = Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
  const pk = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return {
    peakHz: Math.round((best * SR) / N), centroidHz: Math.round(((cen / tot) * SR) / N),
    tonePct: Math.round((100 * near) / tot), flatness: +(Math.exp(log / (N / 2 - lo)) / (tot / (N / 2 - lo))).toFixed(4),
    crest: +(pk / rms).toFixed(1),
  };
}

console.table(Object.fromEntries(process.argv.slice(2).map((f) => [basename(f), features(decode(f))])));
