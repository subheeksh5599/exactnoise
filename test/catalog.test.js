import test from 'node:test';
import assert from 'node:assert/strict';
import { NOISES, CAUSES, LIKELY, byKeywords, checkReply, applyAdjust, warnings } from '../src/catalog.js';
import { render, PEAK_CEILING } from '../src/engine.js';
import { encode, decode } from '../src/share.js';
import handler, { start } from '../api/start.js';

const env = { LLM_BASE_URL: 'http://x', LLM_API_KEY: 'k', LLM_MODEL: 'm' };
const reply = (content) => async () => ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) });

test('every noise renders, stays under the ceiling and has known causes', () => {
  for (const [id, p] of Object.entries(NOISES)) {
    const b = render(p, { seconds: 2, speed: 40 });
    assert.ok(b.every((x) => Math.abs(x) <= PEAK_CEILING), id);
    assert.ok(LIKELY[id].length && LIKELY[id].every((c) => CAUSES[c]), id);
  }
});

test('plain descriptions reach the right starting noise without AI', () => {
  const cases = {
    'clicking when I turn left': 'cvClick', 'high-pitched whine when I brake': 'brakeSqueal', 'grinding when braking': 'brakeGrind',
    'banging in the wall when the washer stops': 'pipeBang', 'humming that gets louder on the highway': 'wheelHum',
    'my fridge buzzes at night': 'fridgeBuzz', 'clunk over speed bumps': 'suspensionClunk', 'something rattles under the car': 'looseRattle',
    'khat khat jab gaadi modta hoon': 'cvClick', 'ब्रेक लगाने पर चीं चीं': 'brakeSqueal', 'deewar mein thak thak jab paani band karo': 'pipeBang',
    'thumping when the washing machine spins': 'drumThump', 'squealing when I start the engine': 'beltSqueal', 'tap drips all night': 'dripTap',
    'ticking under the hood': 'engineTick', 'the fan scrapes': 'fanScrape', 'engine knocks when I accelerate': 'engineKnock',
  };
  for (const [t, want] of Object.entries(cases)) assert.equal(byKeywords(t)?.noise, want, t);
  assert.equal(byKeywords('qwerty'), null);
});

test('the model cannot invent a noise, a cause or an extreme setting', () => {
  assert.throws(() => checkReply({ noise: 'explosion' }));
  assert.throws(() => checkReply({ noise: 'constructor' }));
  const r = checkReply({ noise: 'cvClick', adjust: { pitch: 99, volume: 5 }, causes: ['cvJoint', 'ghost', 'toString'] });
  assert.deepEqual(r.adjust, { pitch: 2 });
  assert.deepEqual(r.causes, ['cvJoint']);
  assert.ok(applyAdjust(NOISES.cvClick, r.adjust).pitch < 6000);
});

test('a good model reply is used, a broken one falls back to keywords and says so', async () => {
  const good = await start('khat khat jab modta hoon', env, reply('```json\n{"noise":"cvClick","adjust":{"rate":1},"causes":["cvJoint"]}\n```'));
  assert.equal(good.source, 'ai'); assert.equal(good.noise, 'cvClick');
  for (const bad of [reply('sorry, no'), async () => ({ ok: false, status: 500 }), async () => { throw new Error('timeout'); }]) {
    const r = await start('clicking when turning', env, bad);
    assert.equal(r.source, 'keywords'); assert.equal(r.note, 'ai-failed'); assert.equal(r.noise, 'cvClick');
  }
  assert.equal((await start('clicking when turning', {})).note, 'no-ai');
});

test('a busy first model hands over to the next one', async () => {
  const asked = [];
  const r = await start('clicking when turning', { ...env, LLM_MODEL: 'big, small' }, async (_, o) => {
    asked.push(JSON.parse(o.body).model);
    return asked.length === 1 ? { ok: false, status: 503 } : reply('{"noise":"cvClick"}')();
  });
  assert.deepEqual(asked, ['big', 'small']); assert.equal(r.source, 'ai');
});

test('a silent first model does not hold everyone up', async () => {
  const t = Date.now();
  const r = await start('clicking when turning', { ...env, LLM_MODEL: 'slow,quick' }, async (_, o) => {
    if (JSON.parse(o.body).model === 'slow') await new Promise((d) => setTimeout(d, 5000).unref());
    return reply('{"noise":"cvClick"}')();
  });
  assert.equal(r.source, 'ai'); assert.ok(Date.now() - t < 3500);
});

test('safety warnings come from fixed rules', () => {
  for (const t of ['I smell gas near the stove, hissing', 'गैस की बदबू और सीं की आवाज़', 'huele a gas en la cocina']) assert.equal(warnings(t, 'airHiss')[0].id, 'gas', t);
  assert.ok(warnings('I smell gas', null)[0].urgent, 'warns even with no matched noise');
  for (const t of ['ब्रेक लगाने पर घिसने जैसी आवाज़ आती है', 'metal on metal scraping', 'chirrido al frenar']) assert.equal(warnings(t, 'brakeGrind')[0].id, 'brakes', t);
  assert.equal(byKeywords('metal on metal scraping').noise, 'brakeGrind');
  assert.ok(warnings('grinding when I brake', 'brakeGrind')[0].say.includes('Do not drive'));
  assert.ok(warnings('', 'engineKnock')[0].say.includes('Stop the engine'));
  assert.deepEqual(warnings('clicking when turning', 'cvClick'), []);
});

test('a question that sends someone to touch the car is dropped', () => {
  const q = (text, label = 'No') => checkReply({ noise: 'looseRattle', question: { text, options: [{ label: 'Yes' }, { label }] } }).question;
  assert.equal(q('Does it stop if you press on the exhaust with a gloved hand?'), null);
  assert.equal(q('कब आती है?', 'हाथ से दबाने पर'), null);
  assert.equal(q('Does it change?', 'When pressing on the exhaust'), null);
  for (const t of ['Does it happen when the engine is cold?', 'Does the clicking get faster as you drive faster?', 'Does it squeal when you press the brake lightly?', 'क्या ब्रेक दबाने पर हर बार आती है?', 'Does it happen when you hit a bump?']) assert.ok(q(t), t);
});

test('the AI can raise a hazard but not hide or invent one', () => {
  assert.deepEqual(checkReply({ noise: 'none', hazards: ['gas', 'ghost', 'brakes', 'toString'] }).hazards, ['gas']);
  assert.equal(warnings('Gasgeruch in der Kueche', null, ['gas'])[0].id, 'gas');
  assert.equal(warnings('sparks from the socket', 'fridgeBuzz', [])[0].id, 'burning');
  assert.equal(warnings('noise', 'brakeGrind', [])[0].id, 'brakes');
});

test('a share link brings back the same samples, and a tampered one is refused or cleaned', () => {
  const card = { noise: 'cvClick', params: NOISES.cvClick, speed: 30, text: 'clicks, caf\u00e9 \u0916\u091f', causes: ['cvJoint'], answer: 'Left', picks: 6, hazards: ['burning'], source: 'ai' };
  const back = decode(encode(card));
  assert.equal(back.text, card.text); assert.deepEqual(back.hazards, ['burning']); assert.equal(back.source, 'ai');
  assert.deepEqual(render(back.params, { speed: 30 }), render(card.params, { speed: 30 }));
  assert.throws(() => decode('garbage'));
  const evil = Buffer.from(JSON.stringify([1, 'cvClick', [1e9, 1e9, 1e9, 9, 9, 9], 9999, 'x', ['ghost'], '', 1e9])).toString('base64url');
  const d = decode(evil);
  assert.equal(d.params.pitch, 6000); assert.equal(d.speed, 130); assert.deepEqual(d.causes, []);
});

test('the API refuses empty, long and too many requests', async () => {
  const call = async (body, method = 'POST', ip = '1') => {
    let out; const res = { status: (c) => ({ json: (j) => { out = { c, j }; return out; } }) };
    await handler({ method, body, headers: { 'x-forwarded-for': ip } }, res); return out.c;
  };
  assert.equal(await call({}, 'GET'), 405);
  assert.equal(await call({ text: ' ' }), 400);
  assert.equal(await call({ text: 'x'.repeat(301) }), 400);
  for (let i = 0; i < 12; i++) assert.equal(await call({ text: 'click' }, 'POST', '9'), 200);
  assert.equal(await call({ text: 'click' }, 'POST', '9'), 429);
});
