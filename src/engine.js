// ExactNoise sound engine. Pure functions: same params + seed => same samples,
// in the page, in the .wav export and in the tests. No recordings are used.

export const SAMPLE_RATE = 44100;
export const PEAK_CEILING = 0.5; // -6 dBFS, never exceeded by any render
const TARGET_RMS = 0.11;
const TAU = Math.PI * 2;

export const FAMILIES = ['impact', 'squeal', 'grind', 'hum', 'hiss'];
export const COUPLINGS = ['wheel', 'engine', 'none'];

// Every knob the A/B narrowing can move. log: perceived on a ratio scale.
export const RANGES = {
  rate: { min: 0.3, max: 30, log: true }, // events (or pulses) per second at refSpeed
  pitch: { min: 50, max: 6000, log: true }, // Hz
  ring: { min: 0.008, max: 1.2, log: true }, // seconds to fall 60 dB
  bright: { min: 0, max: 1, log: false },
  rough: { min: 0, max: 1, log: false },
  uneven: { min: 0, max: 1, log: false },
};

const MODES = {
  metal: [1, 1.47, 2.09, 2.56, 3.39, 4.08, 5.21],
  pipe: [1, 1.71, 2.76, 3.62, 5.4, 6.85, 8.93, 11.2, 13.34],
  box: [1, 1.58, 2.24, 2.92, 3.6],
};

export const PRESETS = {
  cvClick: {
    label: 'Clicking when I turn',
    family: 'impact', material: 'metal', coupling: 'wheel', refSpeed: 20,
    rate: 6, pitch: 1350, ring: 0.035, bright: 0.7, rough: 0.45, uneven: 0.35,
    pattern: [1, 0.55, 0.8, 0.45, 0.9, 0.6], room: 0.12,
  },
  brakeSqueal: {
    label: 'High squeal when I brake',
    family: 'squeal', material: 'metal', coupling: 'none', refSpeed: 20,
    rate: 2.6, pitch: 2350, ring: 0.2, bright: 0.6, rough: 0.45, uneven: 0.45,
    pattern: [1], room: 0.12,
  },
  pipeBang: {
    label: 'Banging in the wall when water stops',
    family: 'impact', material: 'pipe', coupling: 'none', refSpeed: 20,
    rate: 0.5, pitch: 210, ring: 0.26, bright: 0.85, rough: 0.6, uneven: 0.25,
    pattern: [1], echoes: 4, echoGap: 0.13, room: 0.4,
  },
};

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function sanitize(p) {
  const out = { ...p };
  if (!FAMILIES.includes(out.family)) throw new Error(`unknown family: ${out.family}`);
  if (!COUPLINGS.includes(out.coupling)) out.coupling = 'none';
  if (!MODES[out.material]) out.material = 'metal';
  for (const [k, r] of Object.entries(RANGES)) {
    const v = Number(out[k]);
    if (!Number.isFinite(v)) throw new Error(`${k} must be a number`);
    out[k] = clamp(v, r.min, r.max);
  }
  out.refSpeed = clamp(Number(out.refSpeed) || 20, 5, 130);
  out.pattern = Array.isArray(out.pattern) && out.pattern.length ? out.pattern.slice(0, 12) : [1];
  out.echoes = clamp(Math.round(out.echoes || 0), 0, 8);
  out.echoGap = clamp(out.echoGap || 0.12, 0.03, 0.5);
  out.room = clamp(out.room || 0, 0, 1);
  return out;
}

// How far the current speed scales the rhythm. Uncoupled sounds ignore speed.
export function speedRatio(p, speed) {
  if (p.coupling === 'none' || speed == null) return 1;
  return clamp(speed / p.refSpeed, 0.1, 8);
}

function bandpass(freq, q, sr) {
  const w = (TAU * clamp(freq, 20, sr * 0.45)) / sr;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0, a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = b0 * (x - x2) - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

function onePole(freq, sr) {
  const k = 1 - Math.exp((-TAU * freq) / sr);
  let y = 0;
  return (x) => (y += k * (x - y));
}

// One mechanical hit: a contact burst exciting a set of damped modes.
// Written circularly so a tail that passes the end wraps and the loop is seamless.
function addImpact(buf, at, gain, p, sr, rand) {
  const n = buf.length;
  const modes = MODES[p.material];
  const start = Math.round(at * sr);
  modes.forEach((ratio, i) => {
    const f = p.pitch * ratio * (1 + (rand() - 0.5) * 0.03);
    if (f > sr * 0.45) return;
    const t60 = p.ring / Math.pow(ratio, 0.6);
    const amp = gain * Math.pow(0.25 + 0.7 * p.bright, i) * (0.75 + rand() * 0.5);
    const len = Math.min(n, Math.ceil(t60 * 1.2 * sr));
    const decay = Math.exp(-6.91 / (t60 * sr));
    const attack = Math.max(1, Math.round(0.0004 * sr));
    const ph = rand() * TAU, dw = (TAU * f) / sr, dw2 = dw * (1.006 + 0.02 * rand());
    let env = amp * 0.6;
    for (let j = 0; j < len; j++) {
      buf[(start + j) % n] += env * Math.min(1, j / attack) * (Math.sin(ph + dw * j) + 0.8 * Math.sin(ph + dw2 * j));
      env *= decay;
    }
  });
  const dur = 0.002 + 0.012 * p.rough;
  const len = Math.ceil(dur * 4 * sr);
  const bp1 = bandpass(p.pitch * 2.2, 0.8, sr), bp2 = bandpass(p.pitch * 4.5, 0.9, sr);
  for (let j = 0; j < len; j++) {
    const w = rand() * 2 - 1;
    const e = Math.exp(-j / (dur * sr));
    buf[(start + j) % n] += gain * (0.8 + 2.4 * p.rough) * e * (bp1(w) + p.bright * bp2(w));
  }
}

function renderImpact(p, n, sr, ratio, rand) {
  const buf = new Float32Array(n);
  const seconds = n / sr;
  const count = Math.max(1, Math.round(p.rate * ratio * seconds));
  const gap = seconds / count;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.15 + (rand() - 0.5) * 0.5 * p.uneven) * gap;
    const accent = p.pattern[i % p.pattern.length];
    const g = accent * (1 - 0.5 * p.uneven * rand());
    addImpact(buf, (t + seconds) % seconds, g, p, sr, rand);
    let g2 = g, t2 = t;
    for (let e = 0; e < p.echoes; e++) {
      t2 += p.echoGap * (1 + 0.25 * (rand() - 0.5)) * Math.pow(0.88, e);
      g2 *= 0.58;
      addImpact(buf, t2 % seconds, g2, p, sr, rand);
    }
  }
  return buf;
}

// Continuous families render extra samples, then fold the overlap to loop cleanly.
function looped(n, sr, gen) {
  const fade = Math.min(Math.round(0.08 * sr), n >> 2);
  const raw = new Float32Array(n + fade);
  gen(raw);
  const out = raw.slice(0, n);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    out[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k);
  }
  return out;
}

function renderSqueal(p, n, sr, ratio, rand) {
  return looped(n, sr, (o) => {
    const drift = onePole(5, sr), flutter = onePole(28, sr), grit = onePole(400, sr);
    const breath = bandpass(p.pitch * 1.6, 1.2, sr);
    const am = p.rate * ratio;
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      const w = rand() * 2 - 1;
      const slip = drift(w) * 60 * p.uneven;
      const wob = slip * 0.35 + flutter(w) * 9 * p.rough + grit(w) * 1.4 * p.rough;
      ph += (TAU * p.pitch * (1 + 0.05 * wob)) / sr;
      let s = 0;
      for (let h = 1; h <= 6 && p.pitch * h < sr * 0.45; h++) {
        s += Math.pow(0.12 + 0.6 * p.bright, h - 1) * Math.sin(ph * h + h * h);
      }
      const rot = 1 - 0.45 * p.uneven * (0.5 + 0.5 * Math.sin((TAU * am * i) / sr));
      o[i] = rot * Math.exp(clamp(slip, -2.5, 1.2)) * (s * (1 + 0.4 * wob) + p.rough * 4 * breath(w));
    }
  });
}

function renderGrind(p, n, sr, ratio, rand) {
  return looped(n, sr, (o) => {
    const f = [1, 1.83, 3.1].map((m) => bandpass(p.pitch * m, 1.5 + (1 - p.rough) * 7, sr));
    const grain = onePole(60 + 240 * p.bright, sr);
    const am = p.rate * ratio;
    let hold = 0;
    for (let i = 0; i < o.length; i++) {
      const w = rand() * 2 - 1;
      if (rand() < (90 * (1 + ratio)) / sr) hold = rand();
      const g = grain(hold);
      const rot = 1 - (0.3 + 0.6 * p.uneven) * (0.5 + 0.5 * Math.sin((TAU * am * i) / sr));
      o[i] = rot * (0.15 + g) * (f[0](w) + 0.8 * f[1](w) + p.bright * 1.2 * f[2](w));
    }
  });
}

function renderHum(p, n, sr, ratio, rand) {
  return looped(n, sr, (o) => {
    const f0 = p.pitch * (p.coupling === 'none' ? 1 : Math.pow(ratio, 0.8));
    const drift = onePole(3, sr), air = bandpass(f0 * 3, 0.7, sr);
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      const w = rand() * 2 - 1;
      ph += (TAU * f0 * (1 + 0.25 * p.uneven * drift(w))) / sr;
      let s = 0;
      // Upper harmonics keep a low hum audible on phone speakers.
      for (let h = 1; h <= 12 && f0 * h < sr * 0.45; h++) {
        s += Math.pow(0.45 + 0.4 * p.bright, h - 1) * Math.sin(ph * h + h * 1.7);
      }
      const rot = 1 - 0.7 * p.uneven * (0.5 + 0.5 * Math.sin((TAU * p.rate * ratio * i) / sr));
      o[i] = rot * (s + p.rough * 3 * air(w));
    }
  });
}

function renderHiss(p, n, sr, ratio, rand) {
  return looped(n, sr, (o) => {
    const a = bandpass(p.pitch, 0.6 + (1 - p.rough) * 4, sr), b = bandpass(p.pitch * 2.1, 0.8, sr);
    const slow = onePole(6, sr);
    for (let i = 0; i < o.length; i++) {
      const w = rand() * 2 - 1;
      o[i] = (1 + 12 * p.uneven * slow(w)) * (a(w) + p.bright * b(w));
    }
  });
}

const RENDER = { impact: renderImpact, squeal: renderSqueal, grind: renderGrind, hum: renderHum, hiss: renderHiss };

// Short early reflections: enough to stop hits sounding like they are inside your head.
function addRoom(buf, amount, sr) {
  if (!amount) return buf;
  const n = buf.length, out = Float32Array.from(buf);
  const taps = [[0.0113, 0.5], [0.0197, 0.38], [0.0311, 0.3], [0.0473, 0.22], [0.0671, 0.15], [0.0937, 0.1]];
  for (const [t, g] of taps) {
    const d = Math.round(t * sr), lp = onePole(3200, sr);
    for (let i = 0; i < n; i++) out[(i + d) % n] += amount * g * lp(buf[i]);
  }
  return out;
}

// Loudness target first, then a soft limiter that cannot pass the ceiling.
export function level(buf) {
  let mean = 0;
  for (const x of buf) mean += x;
  mean /= buf.length;
  let sum = 0;
  for (const x of buf) sum += (x - mean) ** 2;
  const g = TARGET_RMS / (Math.sqrt(sum / buf.length) || 1);
  const out = new Float32Array(buf.length);
  for (let i = 0; i < buf.length; i++) out[i] = PEAK_CEILING * Math.tanh(((buf[i] - mean) * g) / PEAK_CEILING);
  return out;
}

export function render(params, { seconds = 4, speed = null, seed = 1, sr = SAMPLE_RATE } = {}) {
  const p = sanitize(params);
  const n = Math.round(seconds * sr);
  const dry = RENDER[p.family](p, n, sr, speedRatio(p, speed), rng(seed));
  return level(addRoom(dry, p.room, sr));
}

export function toWav(samples, sr = SAMPLE_RATE) {
  const v = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.round(clamp(samples[i], -1, 1) * 32767), true);
  return new Uint8Array(v.buffer);
}
