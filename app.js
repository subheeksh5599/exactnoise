import { render, toWav, speedRatio, SAMPLE_RATE } from './src/engine.js';
import { createMatch, nextQuestion, answer, best, lock, nudge, toUnit, fromUnit, AUDIBLE } from './src/match.js';
import { NOISES, CAUSES, byKeywords, applyAdjust, warnings } from './src/catalog.js';
import { encode, decode } from './src/share.js';
import { picture } from './src/picture.js';
import { rhythm } from './src/tap.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const ROUNDS = 7, COLS = 700, ROWS = 180, SECONDS = 4;
const st = { noise: 'cvClick', params: NOISES.cvClick, speed: 20, text: '', causes: [], question: null, answer: '', picks: 0, hazards: [], source: '', nudged: {}, match: null, q: null };

// ---------- sound ----------
let ctx, gain, node = null, playing = null, env = [];
let ready = { params: st.params, id: 'demo' }; // what the Play key plays

function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    gain = ctx.createGain(); gain.gain.value = 0; gain.connect(ctx.destination);
    volume(); requestAnimationFrame(tick);
  }
  if (ctx.state !== 'running') ctx.resume();
}
function volume() {
  $('volOut').textContent = `${$('vol').value}%`;
  gain?.gain.setTargetAtTime(($('vol').value / 100) ** 1.5, ctx.currentTime, 0.03);
}
function silence() {
  if (!node) return;
  node.g.gain.setTargetAtTime(0, ctx.currentTime, 0.02); node.src.stop(ctx.currentTime + 0.15); node = null;
}
function stop() {
  const sample = playing?.id.startsWith('g-'); // a gallery sound borrowed the screen
  silence(); playing = null;
  if (sample) load(ready.params, ready.id); else paint();
}
const samples = (params, seconds = SECONDS) => render(params, { seconds, speed: st.speed });
function load(params, id) { ready = { params, id }; scope(samples(params)); paint(); }
function play(params, id) {
  audio(); ready = { params, id };
  const data = samples(params), b = ctx.createBuffer(1, data.length, SAMPLE_RATE);
  b.copyToChannel(data, 0); silence();
  const src = ctx.createBufferSource(), g = ctx.createGain();
  g.gain.value = 0; g.gain.setTargetAtTime(1, ctx.currentTime, 0.02);
  src.buffer = b; src.loop = true; src.connect(g).connect(gain); src.start();
  node = { src, g }; playing = { params, id, at: ctx.currentTime, secs: b.duration };
  scope(data); paint();
}
const toggle = (params, id) => (playing?.id === id ? stop() : play(params, id));

function sketch(canvas, data, cols, rows) {
  const v = picture(data, cols, rows), g = canvas.getContext('2d');
  canvas.width = cols; canvas.height = rows;
  const img = g.createImageData(cols, rows);
  v.forEach((x, i) => img.data.set([225 * x ** 3, 255 * Math.min(1, x * 1.15), 70 * x + 130 * x ** 3, 255 * Math.min(1, x * 1.5)], i * 4));
  g.putImageData(img, 0, 0);
}
function scope(data) {
  sketch($('scope'), data, COLS, ROWS);
  const hop = data.length / COLS;
  env = Array.from({ length: COLS }, (_, i) => { let m = 0; for (let k = Math.floor(i * hop); k < (i + 1) * hop; k++) m = Math.max(m, Math.abs(data[k] || 0)); return m; });
  const top = Math.max(...env) || 1; env = env.map((x) => x / top);
}
function tick() {
  requestAnimationFrame(tick);
  if (!playing) return;
  const at = (Math.max(0, ctx.currentTime - playing.at) % playing.secs) / playing.secs;
  $('head').style.left = `calc(5px + (100% - 10px) * ${at})`;
  $('lamp').style.opacity = 0.25 + 0.75 * env[Math.min(COLS - 1, Math.floor(at * COLS))] ** 2;
}
function paint() {
  $('head').hidden = !playing;
  $('power').querySelector('b').textContent = playing ? 'Stop' : 'Play';
  if (!playing) $('lamp').style.opacity = '';
  document.querySelectorAll('[data-play]').forEach((b) => {
    const on = playing?.id === b.dataset.play;
    b.setAttribute('aria-pressed', on); b.closest('.opt')?.classList.toggle('on', on);
    const t = b.querySelector('small'); if (t) t.textContent = on ? 'Stop' : 'Play';
  });
}

// ---------- dials: a real range input underneath, so keyboards and screen readers work ----------
function turn(input) { input.parentElement.style.setProperty('--a', `${-135 + (270 * (input.value - input.min)) / (input.max - input.min)}deg`); }
function dial(input) {
  const box = input.parentElement; let from = null;
  const set = (v) => { const old = input.value; input.value = v; if (input.value !== old) input.dispatchEvent(new Event('input')); };
  box.onpointerdown = (e) => { if (input.disabled) return; box.setPointerCapture(e.pointerId); from = { x: e.clientX, y: e.clientY, v: +input.value }; input.focus({ focusVisible: false }); e.preventDefault(); };
  box.onpointermove = (e) => { if (from) set(from.v + (((e.clientX - from.x) + (from.y - e.clientY)) / 170) * (input.max - input.min)); };
  box.onpointerup = box.onpointercancel = () => { from = null; };
  box.addEventListener('wheel', (e) => { if (input.disabled || document.activeElement !== input) return; e.preventDefault(); set(+input.value - Math.sign(e.deltaY) * (input.max - input.min) * 0.02); }, { passive: false });
  input.addEventListener('input', () => turn(input)); turn(input);
}

// ---------- steps ----------
function step(id) {
  document.querySelector('h1').classList.toggle('unseen', id !== 'ask'); // still there for screen readers
  for (const s of ['ask', 'compare', 'tune']) $(s).hidden = s !== id; $('deck').hidden = !id; $('card').hidden = !!id; }
function speedUI() {
  const c = st.params.coupling, off = c === 'none';
  $('speedRow').classList.toggle('off', off); $('speed').disabled = off;
  $('speedName').textContent = c === 'engine' ? 'Engine speed' : 'Car speed';
  $('speed').value = st.speed; turn($('speed'));
  $('speedOut').textContent = off ? 'Not used' : c === 'engine' ? `${Math.round(speedRatio(st.params, st.speed) * 100)}%` : `${st.speed} km/h`;
}
function begin(s, text) {
  Object.assign(st, { noise: s.noise, params: applyAdjust(NOISES[s.noise], s.adjust), text, causes: s.causes, question: s.question, answer: '', picks: 0, hazards: s.hazards || [], source: s.source, nudged: {} });
  st.speed = st.params.refSpeed; st.match = createMatch(st.params);
  $('readout').textContent = text;
  $('note').textContent = { 'no-ai': 'Starting point matched from your keywords.', 'ai-failed': 'The AI did not answer, so this was matched from keywords.' }[s.note] || '';
  taps = []; $('tapSay').textContent = 'Remember how fast it went? Tap it at least 4 times.';
  $('tapBox').hidden = st.params.family !== 'impact';
  context(); speedUI();
  alertFor(text, s.noise, st.hazards, () => { step('compare'); ask(); });
}
// Safety comes before listening. Gas, smoke and sparks stop everything until confirmed.
function alertFor(text, noise, hazards, go) {
  const found = warnings(text, noise, hazards), urgent = found.some((w) => w.urgent);
  $('alert').replaceChildren(...found.map((w) => el('p', { textContent: w.say })));
  $('alert').hidden = !found.length;
  if (!urgent) return go?.();
  stop(); step('none');
  $('alert').append(el('button', { type: 'button', textContent: go ? "I'm safe, carry on" : "I'm safe, go back", onclick: (e) => { e.target.remove(); if (go) go(); else home(); } }));
  $('alert').scrollIntoView({ block: 'center' });
}
function context() {
  $('ctx').replaceChildren();
  if (!st.question) return;
  const first = st.causes;
  const row = el('div', { className: 'row' }, ...st.question.options.map((o) => el('button', { type: 'button', textContent: o.label, onclick: (e) => {
    const move = {}; // undo the last answer, apply this one
    for (const k of Object.keys(NAMES)) move[k] = (o.adjust[k] || 0) - (st.nudged[k] || 0);
    nudge(st.match, move); st.nudged = o.adjust; st.params = best(st.match);
    st.answer = `${st.question.text} ${o.label}`; st.causes = o.causes.length ? o.causes : first;
    for (const b of row.children) b.setAttribute('aria-pressed', b === e.target);
    ask();
  } })));
  $('ctx').append(el('fieldset', {}, el('legend', { textContent: st.question.text }), row));
}
function ask() {
  if (st.match.round >= ROUNDS) return tune();
  st.q = nextQuestion(st.match);
  $('count').textContent = `${st.match.round + 1} of ${ROUNDS}`;
  $('opts').replaceChildren(...st.q.sounds.map((p, i) => {
    const name = 'ABC'[i], c = el('canvas');
    sketch(c, samples(p, 2), 220, 60);
    const b = el('button', { className: 'play', type: 'button', onclick: () => toggle(p, name) }, c, el('b', { textContent: name }), ' ', el('small', { textContent: 'Play' }));
    b.dataset.play = name;
    return el('div', { className: 'opt' }, b, el('button', { className: 'pick', type: 'button', textContent: 'Closest', ariaLabel: `Sound ${name} is closest`, onclick: () => choose(i) }));
  }));
  play(st.q.sounds[st.q.guess], 'ABC'[st.q.guess]);
}
function choose(i) { if (i !== null) st.picks++; answer(st.match, st.q, i); st.params = best(st.match); ask(); }

let taps = [], tapEnd;
function tap() {
  const now = performance.now();
  if (taps.length && now - taps.at(-1) > 4000) taps = [];
  if (!taps.length) stop(); // so you tap your memory, not our guess
  taps.push(now); taps = taps.slice(-16);
  const r = rhythm(taps);
  $('tapSay').textContent = r ? `${r.perSecond.toFixed(1)} per second. Stop tapping to hear it.` : `${taps.length} of 4 taps`;
  clearTimeout(tapEnd);
  if (r) tapEnd = setTimeout(() => {
    taps = [];
    if ($('compare').hidden) return; // moved on before the taps settled
    lock(st.match, 'rate', r.perSecond / speedRatio(st.params, st.speed)); // tapped at the speed shown now
    lock(st.match, 'uneven', r.uneven);
    st.params = best(st.match);
    $('tapSay').textContent = `Using your rhythm: ${r.perSecond.toFixed(1)} per second. Tap again to change it.`;
    ask();
  }, Math.max(900, 1800 / r.perSecond));
}

const NAMES = { rate: ['How often', 'slow to fast'], pitch: ['Pitch', 'low to high'], ring: ['Ring', 'dead to ringing'], bright: ['Edge', 'dull to sharp'], rough: ['Texture', 'clean to rough'], uneven: ['Rhythm', 'steady to uneven'] };
function tune() {
  step('tune'); let t;
  const knobs = Object.keys(AUDIBLE[st.params.family]);
  $('dials').replaceChildren(...knobs.map((k) => {
    const [name, ends] = NAMES[k], input = el('input', { type: 'range', min: 0, max: 1000, value: toUnit(k, st.params[k]) * 1000 });
    input.setAttribute('aria-label', `${name}, ${ends}`);
    const box = el('div', { className: 'dial' }, el('i'), input);
    dial(input);
    input.addEventListener('input', () => { st.params = { ...st.params, [k]: fromUnit(k, input.value / 1000) }; clearTimeout(t); t = setTimeout(() => play(st.params, 'final'), 50); });
    return el('div', { className: 'ctl' }, el('span', { className: 'cap', textContent: name }), box, el('span', { className: 'ends', textContent: ends }));
  }));
  play(st.params, 'final');
}

// ---------- the ticket ----------
function facts(c) {
  const p = c.params, per = p.rate * speedRatio(p, c.speed), out = [];
  if (p.family === 'impact') out.push(['Rhythm', per >= 1 ? `About ${per < 10 ? per.toFixed(1) : Math.round(per)} hits per second` : `One hit about every ${(1 / per).toFixed(1)} seconds`]);
  out.push(['Main pitch', `Around ${Math.round(p.pitch / 10) * 10} Hz`]);
  if (p.coupling === 'wheel') out.push(['Set at', `${c.speed} km/h, and it speeds up with the wheels`]);
  if (p.coupling === 'engine') out.push(['Follows', 'Engine speed, not road speed']);
  if (c.answer) out.push(['When', c.answer]);
  return out;
}
function madeBy(c) {
  const start = `Started from "${NOISES[c.noise].label}"`;
  return [
    c.source === 'ai' ? ['Gemini', `${start}, picked causes from a fixed list${c.answer ? ' and asked the question above' : ''}.`] : ['Keywords', `${start}. No AI was used.`],
    ['Person', c.picks ? `Compared by ear ${c.picks} ${c.picks === 1 ? 'time' : 'times'}.` : 'Accepted or adjusted the starting sound.'],
    ['Code', 'Generated every sound, narrowed the search and held the safety warnings.'],
  ];
}
function ticket(c, shared) {
  stop(); $('alert').hidden = true; Object.assign(st, c);
  const link = `${location.origin}/#s=${encode(c)}`;
  const pb = el('button', { className: 'main', type: 'button', onclick: () => toggle(st.params, 'card') }, el('small', { textContent: 'Play', style: 'font-size:inherit' }));
  pb.dataset.play = 'card';
  const copy = el('button', { type: 'button', textContent: 'Copy link', onclick: async () => {
    try { await navigator.clipboard.writeText(link); copy.textContent = 'Link copied'; } catch { prompt('Copy this link', link); }
  } });
  const wav = el('button', { type: 'button', textContent: 'Download .wav', onclick: () => {
    const url = URL.createObjectURL(new Blob([toWav(samples(st.params, 8))], { type: 'audio/wav' }));
    el('a', { href: url, download: 'exactnoise-rebuilt-from-memory.wav' }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  } });
  $('card').replaceChildren(
    ...warnings(`${c.text} ${c.answer}`, c.noise, c.hazards).map((w) => el('p', { className: 'warn', textContent: w.say })),
    el('h2', { textContent: c.text || NOISES[c.noise].label }),
    el('p', { className: 'made', textContent: 'Rebuilt from memory by the person who heard it. This is not a recording.' }),
    el('div', { className: 'row' }, pb, copy, wav),
    el('h3', { textContent: 'What to listen for' }),
    el('dl', {}, ...facts(c).flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })])),
    el('h3', { textContent: 'Possible causes to check' }),
    el('ul', {}, ...c.causes.map((id) => el('li', {}, el('strong', { textContent: CAUSES[id][0] }), el('span', { textContent: CAUSES[id][1] })))),
    el('p', { className: 'soft', style: 'margin:14px 0 6px', textContent: 'Starting points from a fixed list, not a diagnosis.' }),
    ...(c.source ? [el('h3', { textContent: 'Who did what' }), el('dl', { className: 'by' }, ...madeBy(c).flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]))] : []),
    el('button', { className: 'flat', type: 'button', textContent: shared ? 'Rebuild a noise of your own' : 'Start another noise', onclick: home }),
  );
  $('readout').textContent = c.text || NOISES[c.noise].label;
  step(null); speedUI(); load(st.params, 'card');
  $('card').classList.remove('print'); void $('card').offsetWidth; $('card').classList.add('print');
  if (!shared) history.replaceState(null, '', link);
  $('screen').scrollIntoView({ block: 'nearest' });
}
function home() {
  stop(); $('alert').hidden = true; Object.assign(st, { noise: 'cvClick', params: NOISES.cvClick, speed: 20 });
  if (location.hash.startsWith('#s=')) history.replaceState(null, '', '/');
  $('readout').textContent = 'Example: a worn joint clicking in a turn'; $('text').value = ''; $('err').textContent = '';
  step('ask'); speedUI(); load(st.params, 'demo');
}

// ---------- wiring ----------
let busy = false;
async function submit(text) {
  if (busy) return;
  if (!text) { $('err').textContent = 'Describe the noise first.'; return $('text').focus(); }
  audio(); // unlock sound inside the tap, before waiting on the network
  busy = true; $('err').textContent = ''; $('go').textContent = 'Working it out';
  for (const b of $('ask').querySelectorAll('button')) b.disabled = true;
  let s;
  try {
    const r = await fetch('/api/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
    s = await r.json();
    if (r.status === 400 || r.status === 429) { $('err').textContent = s.error; s = null; } else if (!r.ok) throw new Error(r.status);
  } catch { s = { ...byKeywords(text), note: 'ai-failed' }; }
  busy = false; $('go').textContent = 'Make the noise';
  for (const b of $('ask').querySelectorAll('button')) b.disabled = false;
  if (s?.noise) return begin(s, text);
  if (s) $('err').textContent = s.note === 'ai-failed' ? 'The AI is busy right now. Try again, or use a sound word like click, squeal, hum or bang.' : 'I couldn\'t match that to a noise. Try a sound word like click, squeal, hum or bang.';
  alertFor(text, null, s?.hazards); // a gas smell matters even when no noise was matched
}
$('form').onsubmit = (e) => { e.preventDefault(); submit($('text').value.trim()); };
$('text').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('form').requestSubmit(); } };
$('presets').append(...['Clicking when I turn', 'High squeal when I brake', 'Banging in the wall when water stops'].map((t) => el('button', { type: 'button', textContent: t, onclick: () => { $('text').value = t; submit(t); } })));
$('tap').onpointerdown = (e) => { e.preventDefault(); audio(); tap(); };
$('tap').onkeydown = (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); audio(); tap(); } };
$('same').onclick = () => choose(null);
$('done').onclick = () => { st.params = best(st.match); tune(); };
$('save').onclick = () => ticket({ noise: st.noise, params: st.params, speed: st.speed, text: st.text, causes: st.causes, answer: st.answer, picks: st.picks, hazards: st.hazards, source: st.source });
$('power').onclick = () => (playing ? stop() : play(ready.params, ready.id));
dial($('vol')); dial($('speed'));
$('vol').addEventListener('input', volume);
let sp;
$('speed').addEventListener('input', () => { st.speed = +$('speed').value; speedUI(); clearTimeout(sp); sp = setTimeout(() => (playing ? play(playing.params, playing.id) : load(ready.params, ready.id)), 40); });
document.addEventListener('visibilitychange', () => document.hidden && playing && stop());

$('gallery').append(...[
  ['cvClick', 'Clicks are stripes', 'Each stripe is one click of a worn joint. Drive faster and they pack together.'],
  ['brakeSqueal', 'A squeal is a wavering line', 'One high note that slips as the pad grabs.'],
  ['pipeBang', 'A pipe bang has echoes', 'One hit, then weaker ones as water bounces back.'],
].map(([k, title, text]) => {
  const c = el('canvas'), data = render(NOISES[k], { seconds: SECONDS, speed: 20 });
  sketch(c, data, k === 'cvClick' ? 520 : 360, 120);
  const b = el('button', { className: 'shot', type: 'button', onclick: () => {
    if (playing?.id === `g-${k}`) return stop();
    const keep = ready, speed = st.speed; st.speed = 20; play(NOISES[k], `g-${k}`); st.speed = speed; ready = keep;
  } }, c, el('span', {}, el('b', { textContent: title }), text));
  b.dataset.play = `g-${k}`; return b;
}));

function open() {
  const m = location.hash.match(/^#s=([\w-]+)$/);
  if (!m) return;
  try { ticket(decode(m[1]), true); } catch { home(); $('err').textContent = 'That link is damaged. You can rebuild the noise here instead.'; }
}
addEventListener('hashchange', open);
volume(); home0();
function home0() { const h = location.hash; $('readout').textContent = 'Example: a worn joint clicking in a turn'; speedUI(); load(st.params, 'demo'); if (h) open(); }
