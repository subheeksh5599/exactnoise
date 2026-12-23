// Turns samples into a picture: time across, low to high notes going up.
// Drawn from the exact samples being played, so it is right even on mute.
const N = 1024;
const WIN = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
const COS = Float32Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N));
const SIN = Float32Array.from({ length: N / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / N));

function fft(re, im) {
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const half = len >> 1, step = N / len;
    for (let i = 0; i < N; i += len) for (let k = 0; k < half; k++) {
      const c = COS[k * step], s = SIN[k * step], p = i + k, q = p + half;
      const tr = re[q] * c - im[q] * s, ti = re[q] * s + im[q] * c;
      re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
    }
  }
}

// Returns cols*rows values from 0 to 1, row 0 at the top (high notes).
export function picture(x, cols, rows, sr = 44100) {
  const db = new Float32Array(cols * rows), re = new Float32Array(N), im = new Float32Array(N);
  let top = -200;
  for (let c = 0; c < cols; c++) {
    const at = Math.round((c / cols) * x.length) - N / 2;
    im.fill(0);
    for (let i = 0; i < N; i++) re[i] = WIN[i] * x[(at + i + x.length) % x.length]; // the sound loops
    fft(re, im);
    for (let r = 0; r < rows; r++) {
      const bin = Math.min(N / 2 - 1, Math.max(1, Math.round((60 * 200 ** (1 - r / rows) * N) / sr)));
      const v = 10 * Math.log10(re[bin] ** 2 + im[bin] ** 2 + 1e-9);
      db[r * cols + c] = v; if (v > top) top = v;
    }
  }
  return db.map((v) => Math.max(0, 1 + (v - top) / 42)); // show the loudest 42 dB
}
