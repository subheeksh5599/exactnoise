import { render, toWav, speedRatio, RANGES, SAMPLE_RATE } from './src/engine.js';
import { createMatch, nextQuestion, answer, best, lock, toUnit, fromUnit, AUDIBLE } from './src/match.js';
import { NOISES, CAUSES, byKeywords, applyAdjust, warnings } from './src/catalog.js';
import { encode, decode } from './src/share.js';
import { picture } from './src/picture.js';
import { rhythm } from './src/tap.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const ROUNDS = 7;
const st = { noise: null, params: null, speed: 40, text: '', causes: [], question: null, answer: '', picks: 0, match: null, q: null };

// ---------- sound ----------
let ctx, gain, an, node = null, playing = null;
function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    gain = ctx.createGain(); an = ctx.createAnalyser();
    an.fftSize = 2048;
    gain.gain.value = 0; gain.connect(an); an.connect(ctx.destination);
    volume(); draw();
  }
  if (ctx.state !== 'running') ctx.resume();
}
const volume = () => gain?.gain.setTargetAtTime(($('vol').value / 100) ** 1.5, ctx.currentTime, 0.03);
function silence() {
  if (!node) return;
  node.g.gain.setTargetAtTime(0, ctx.currentTime, 0.02); node.src.stop(ctx.currentTime + 0.15); node = null;
}
function stop() { silence(); playing = null; paint(); }
function play(params, id) {
  audio();
  const data = render(params, { seconds: 4, speed: st.speed });
  const b = ctx.createBuffer(1, data.length, SAMPLE_RATE); b.copyToChannel(data, 0);
  silence();
  const src = ctx.createBufferSource(), g = ctx.createGain();
  g.gain.value = 0; g.gain.setTargetAtTime(1, ctx.currentTime, 0.02);
  src.buffer = b; src.loop = true; src.connect(g).connect(gain); src.start();
  node = { src, g }; playing = { params, id, at: ctx.currentTime, secs: b.duration }; scope(data); paint();
}
const toggle = (params, id) => (playing?.id === id ? stop() : play(params, id));
function paint() {
  $('stop').disabled = !playing; $('head').hidden = !playing;
  document.querySelectorAll('[data-play]').forEach((b) => {
    const on = playing?.id === b.dataset.play;
    b.setAttribute('aria-pressed', on);
    b.closest('.opt')?.classList.toggle('on', on);
    const t = b.querySelector('small') || b; t.textContent = on ? 'Stop' : 'Play';
  });
}
const COLS = 700, ROWS = 180;
let env = [];
function scope(data) {
  const c = $('scope'), g = c.getContext('2d'), v = picture(data, COLS, ROWS), img = g.createImageData(COLS, ROWS);
  v.forEach((x, i) => img.data.set([255 * Math.min(1, x * 1.7), 235 * x * x, 150 * x ** 4, 255 * Math.min(1, x * 1.6)], i * 4));
  c.width = COLS; c.height = ROWS; g.putImageData(img, 0, 0);
  const hop = data.length / COLS;
  env = Array.from({ length: COLS }, (_, i) => { let m = 0; for (let k = i * hop | 0; k < (i + 1) * hop; k++) m = Math.max(m, Math.abs(data[k])); return m; });
  const top = Math.max(...env); env = env.map((x) => x / top);
}
function draw() {
  (function tick() {
    requestAnimationFrame(tick);
    if (!playing) return;
    const at = ((ctx.currentTime - playing.at) % playing.secs) / playing.secs;
    $('head').style.left = `${at * 100}%`;
    $('beat').style.opacity = 0.12 + 0.88 * env[Math.min(COLS - 1, Math.floor(at * COLS))] ** 2;
  })();
}

// ---------- screens ----------
function show(id) { for (const s of ['ask', 'work', 'card']) $(s).hidden = s !== id; scrollTo(0, 0); }
function speedUI() {
  const c = st.params.coupling;
  $('speedRow').hidden = c === 'none';
  $('speedName').textContent = c === 'engine' ? 'Engine speed' : 'Car speed';
  $('speed').value = st.speed;
  $('speedOut').textContent = c === 'engine' ? `${Math.round(speedRatio(st.params, st.speed) * 100)}%` : `${st.speed} km/h`;
}
function begin(s, text) {
  Object.assign(st, { noise: s.noise, params: applyAdjust(NOISES[s.noise], s.adjust), text, causes: s.causes, question: s.question, answer: '', picks: 0 });
  st.speed = st.params.refSpeed;
  st.match = createMatch(st.params);
  $('note').textContent = { 'no-ai': 'Starting point matched from your keywords.', 'ai-failed': 'The AI did not answer, so this was matched from keywords.' }[s.note] || '';
  $('compare').hidden = false; $('tune').hidden = true;
  taps = []; $('tapSay').textContent = 'Remember how fast it went? Tap at least 4 times.';
  $('tapBox').hidden = st.params.family !== 'impact';
  show('work'); speedUI(); ask(true);
}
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
    // what was tapped is the rhythm at the speed shown now
    lock(st.match, 'rate', r.perSecond / speedRatio(st.params, st.speed));
    lock(st.match, 'uneven', r.uneven);
    st.params = best(st.match); taps = [];
    $('tapSay').textContent = `Using your rhythm: ${r.perSecond.toFixed(1)} per second. Tap again to change it.`;
    if ($('tune').hidden) ask(true); else tune();
  }, Math.max(900, 1800 / r.perSecond));
}
function ask(autoplay) {
  if (st.match.round >= ROUNDS) return tune();
  st.q = nextQuestion(st.match);
  $('count').textContent = `Question ${st.match.round + 1} of ${ROUNDS}`;
  $('opts').replaceChildren(...st.q.sounds.map((p, i) => {
    const name = 'ABC'[i];
    const pb = el('button', { className: 'play', onclick: () => toggle(p, name) }, name, el('small', { textContent: 'Play' }));
    pb.dataset.play = name; pb.setAttribute('aria-label', `Play sound ${name}`);
    return el('div', { className: 'opt' }, pb, el('button', { className: 'pick', textContent: 'Closest', onclick: () => choose(i) }));
  }));
  if (autoplay) play(st.q.sounds[st.q.guess], 'ABC'[st.q.guess]); else paint();
}
function choose(i) { if (i !== null) st.picks++; answer(st.match, st.q, i); st.params = best(st.match); ask(true); }

const NAMES = { rate: ['How often', 'Slower', 'Faster'], pitch: ['Pitch', 'Lower', 'Higher'], ring: ['Ring', 'Dead', 'Rings on'], bright: ['Edge', 'Dull', 'Sharp'], rough: ['Texture', 'Clean', 'Rough'], uneven: ['Rhythm', 'Steady', 'Uneven'] };
function tune() {
  $('compare').hidden = true; $('tune').hidden = false;
  let t;
  $('sliders').replaceChildren(...Object.keys(AUDIBLE[st.params.family]).map((k) => {
    const [name, lo, hi] = NAMES[k];
    const input = el('input', { type: 'range', min: 0, max: 1000, value: toUnit(k, st.params[k]) * 1000 });
    input.setAttribute('aria-label', `${name}: ${lo} to ${hi}`);
    input.oninput = () => { st.params = { ...st.params, [k]: fromUnit(k, input.value / 1000) }; lock(st.match, k, st.params[k]); clearTimeout(t); t = setTimeout(() => play(st.params, 'final'), 50); };
    return el('label', {}, el('span', { textContent: name }), el('span', { className: 'note', textContent: `${lo} / ${hi}` }), input);
  }));
  $('replay').dataset.play = 'final';
  $('ctx').replaceChildren();
  if (st.question) {
    const base = { params: null, causes: st.causes };
    const row = el('div', { className: 'row' }, ...st.question.options.map((o) => el('button', {
      type: 'button', textContent: o.label,
      onclick: (e) => { st.answer = `${st.question.text} ${o.label}`; st.causes = o.causes.length ? o.causes : base.causes; for (const b of row.children) b.setAttribute('aria-pressed', b === e.target); },
    })));
    $('ctx').append(el('fieldset', {}, el('legend', { textContent: st.question.text }), row));
  }
  play(st.params, 'final');
}

function facts(c) {
  const p = c.params, r = speedRatio(p, c.speed), out = [];
  if (c.answer) out.push(['Asked', c.answer]);
  const per = p.rate * r;
  if (p.family === 'impact') out.push(['Rhythm', per >= 1 ? `About ${per < 10 ? per.toFixed(1) : Math.round(per)} hits per second` : `One hit about every ${(1 / per).toFixed(1)} seconds`]);
  out.push(['Main pitch', `Around ${Math.round(p.pitch / 10) * 10 || Math.round(p.pitch)} Hz`]);
  if (p.coupling === 'wheel') out.push(['Set at', `${c.speed} km/h, and it speeds up with the wheels`]);
  if (p.coupling === 'engine') out.push(['Follows', 'Engine speed, not road speed']);
  return out;
}
function card(c, shared) {
  Object.assign(st, c); silence(); playing = null;
  const link = `${location.origin}/#s=${encode(c)}`;
  const pb = el('button', { className: 'main', textContent: 'Play', onclick: () => toggle(st.params, 'card') }); pb.dataset.play = 'card';
  const copy = el('button', { textContent: 'Copy link', onclick: async () => {
    try { await navigator.clipboard.writeText(link); copy.textContent = 'Link copied'; } catch { prompt('Copy this link', link); }
  } });
  const wav = el('button', { textContent: 'Download .wav', onclick: () => {
    const url = URL.createObjectURL(new Blob([toWav(render(st.params, { seconds: 8, speed: st.speed }))], { type: 'audio/wav' }));
    el('a', { href: url, download: 'exactnoise-rebuilt-from-memory.wav' }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  } });
  const slot = el('div', { id: 'speedSlot' });
  $('card').replaceChildren(
    ...warnings(`${c.text} ${c.answer}`, c.noise).map((w) => el('p', { className: 'warn', textContent: w })),
    el('h1', { textContent: c.text || NOISES[c.noise].label }),
    el('p', { className: 'made', textContent: 'Rebuilt from memory by the person who heard it. This is not a recording.' }),
    el('div', { className: 'row' }, pb, copy, wav), slot,
    el('h2', { textContent: 'What to listen for' }),
    el('dl', {}, ...facts(c).flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })])),
    el('h2', { textContent: 'Possible causes to check' }),
    el('ul', {}, ...c.causes.map((id) => el('li', {}, el('strong', { textContent: CAUSES[id][0] }), el('span', { textContent: CAUSES[id][1] })))),
    el('p', { className: 'note', style: 'margin:14px 0 0', textContent: 'These are starting points from a fixed list, not a diagnosis.' }),
    el('div', { className: 'row' }, el('button', { className: 'quiet', textContent: shared ? 'Rebuild a noise of your own' : 'Start another noise', onclick: home })),
  );
  slot.append($('speedRow')); show('card'); speedUI(); paint();
  if (!shared) history.replaceState(null, '', link);
}
function home() { stop(); $('compare').before($('speedRow')); history.replaceState(null, '', '/'); $('text').value = ''; $('err').textContent = ''; show('ask'); }

// ---------- wiring ----------
$('form').onsubmit = async (e) => {
  e.preventDefault();
  const text = $('text').value.trim();
  if (!text) { $('err').textContent = 'Describe the noise first.'; return $('text').focus(); }
  audio(); // unlock sound inside the tap, before waiting on the network
  $('err').textContent = ''; $('go').disabled = true; $('go').textContent = 'Working it out';
  let s;
  try {
    const r = await fetch('/api/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
    s = await r.json();
    if (r.status === 400 || r.status === 429) { $('err').textContent = s.error; s = null; } else if (!r.ok) throw new Error(r.status);
  } catch { s = { ...byKeywords(text), note: 'ai-failed' }; }
  $('go').disabled = false; $('go').textContent = 'Make the noise';
  if (!s) return;
  if (!s.noise) { $('err').textContent = 'I couldn\'t match that to a noise. Try a sound word like click, squeal, hum or bang.'; return; }
  begin(s, text);
};
$('presets').append(...[
  ['Clicking when I turn', 'cvClick'], ['High squeal when I brake', 'brakeSqueal'], ['Banging in the wall when water stops', 'pipeBang'],
].map(([t]) => el('button', { type: 'button', textContent: t, onclick: () => begin(byKeywords(t), t) })));
$('tap').onpointerdown = (e) => { e.preventDefault(); audio(); tap(); };
$('tap').onkeydown = (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); audio(); tap(); } };
$('same').onclick = () => choose(null);
$('done').onclick = () => { st.params = best(st.match); tune(); };
$('replay').onclick = () => toggle(st.params, 'final');
$('save').onclick = () => card({ noise: st.noise, params: st.params, speed: st.speed, text: st.text, causes: st.causes, answer: st.answer, picks: st.picks });
$('stop').onclick = stop;
$('vol').oninput = volume;
let sp;
$('speed').oninput = () => { st.speed = +$('speed').value; speedUI(); clearTimeout(sp); sp = setTimeout(() => playing && play(playing.params, playing.id), 50); };
document.addEventListener('visibilitychange', () => document.hidden && playing && stop());
function open() {
  const m = location.hash.match(/^#s=([\w-]+)$/);
  if (!m) return;
  try { card(decode(m[1]), true); } catch { $('err').textContent = 'That link is damaged. You can rebuild the noise here instead.'; }
}
addEventListener('hashchange', open);
open();
window.__peek = () => { const d = new Float32Array(2048); an?.getFloatTimeDomainData(d); return { state: ctx?.state, playing: playing?.id ?? null, peak: Math.max(...d.map(Math.abs)) }; };
