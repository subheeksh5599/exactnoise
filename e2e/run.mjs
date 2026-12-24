// Walks the whole site in Chrome and Safari's engine, and runs an accessibility scan
// on every screen. The model is a stand-in with fixed replies, so this tests the site,
// not the AI. For the real model use scripts/check-ai.mjs.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { webkit, chromium, devices } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';

const REPLIES = [
  [/turn/i, { noise: 'cvClick', adjust: { rate: 1 }, causes: ['cvJoint', 'tyres'], hazards: [], question: { text: 'Does it happen only on sharp turns?', options: [{ label: 'Only sharp turns', adjust: { rough: 2, pitch: 1 }, causes: ['cvJoint'] }, { label: 'Any turn', adjust: { rough: -2 }, causes: ['tyres'] }] } }],
  [/ब्रेक/, { noise: 'brakeGrind', adjust: {}, causes: ['brakePads'], hazards: [] }],
  [/./, { noise: 'none', hazards: [] }],
];
const model = createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const said = JSON.parse(body).messages.at(-1).content;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(REPLIES.find(([re]) => re.test(said))[1]) } }] }));
}).listen(4181, '127.0.0.1');
const site = spawn(process.execPath, [fileURLToPath(new URL('../scripts/dev.mjs', import.meta.url)), '4180'], {
  env: { ...process.env, LLM_BASE_URL: 'http://127.0.0.1:4181', LLM_API_KEY: 'stand-in', LLM_MODEL: 'stand-in' }, stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((ok, no) => { site.stdout.once('data', ok); site.once('exit', () => no(new Error('site did not start'))); });
const base = 'http://127.0.0.1:4180/';

const listen = () => { // measure the real output from outside the app
  const connect = AudioNode.prototype.connect; let an = null;
  AudioNode.prototype.connect = function (d, ...r) {
    if (d instanceof AudioDestinationNode && !an) { an = this.context.createAnalyser(); connect.call(this, an); }
    return connect.call(this, d, ...r);
  };
  window.__level = () => { if (!an) return 0; const b = new Float32Array(2048); an.getFloatTimeDomainData(b); return Math.max(...b.map(Math.abs)); };
};

const desktop = { viewport: { width: 1280, height: 900 } };
let failed = 0;
for (const [name, engine, opts] of [['iPhone size, Safari engine', webkit, devices['iPhone 15']], ['desktop, Safari engine', webkit, desktop], ['desktop, Chrome', chromium, desktop]]) {
  const browser = await engine.launch();
  try {
    const ctx = await browser.newContext(opts), p = await ctx.newPage(), errors = [], issues = [];
    await p.addInitScript(listen);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const loudest = async () => { let m = 0; for (let i = 0; i < 40; i++) { m = Math.max(m, await p.evaluate(() => window.__level())); await p.waitForTimeout(50); } return m; };
    const scan = async (screen) => {
      await p.waitForTimeout(800); // let the ticket finish sliding in
      const { violations } = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      for (const v of violations) issues.push(`${screen}: ${v.id} (${v.impact}) ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(', ')}`);
    };
    const say = async (text) => { await p.goto(base); await p.fill('#text', text); await p.click('#go'); };

    await p.goto(base); await scan('start');
    const screen = () => p.evaluate(() => document.querySelector('#scope').toDataURL());
    const own = await screen();
    await p.locator('.shot').nth(2).click(); assert.notEqual(await screen(), own);
    await p.locator('.shot').nth(2).click(); assert.equal(await screen(), own, 'a gallery sound stayed on the main screen');
    await p.click('#presets button'); await p.waitForSelector('#opts .opt');
    const level = await loudest();
    assert.ok(level > 0.02, 'no sound came out'); assert.ok(level <= 0.5, `too loud: ${level}`);
    const pictures = () => p.evaluate(() => [...document.querySelectorAll('#opts canvas')].map((c) => c.toDataURL()).join());
    const before = await pictures();
    await p.locator('#ctx button').first().click(); await p.waitForTimeout(300);
    assert.notEqual(await pictures(), before, 'answering the question did not change the sounds');
    await scan('compare');

    for (let i = 0; i < 6; i++) { await p.locator('#tap').dispatchEvent('pointerdown'); await p.waitForTimeout(300); }
    await p.waitForFunction(() => document.querySelector('#tapSay').textContent.startsWith('Using your rhythm'));
    for (let i = 0; i < 7; i++) await p.locator('#opts .pick').nth(i % 3).click();
    await p.waitForSelector('#save'); await scan('dials');

    await p.click('#save'); await scan('ticket');
    const facts = await p.locator('#card dd').allTextContents();
    const download = p.waitForEvent('download'); await p.getByText('Download .wav').click();
    assert.match((await download).suggestedFilename(), /\.wav$/);
    const other = await ctx.newPage(); await other.goto(p.url());
    assert.deepEqual(await other.locator('#card dd').allTextContents(), facts, 'the shared link shows a different ticket');

    await say('ब्रेक लगाने पर घिसने जैसी आवाज़'); await p.waitForSelector('#alert:not([hidden])');
    assert.match(await p.textContent('#alert'), /Do not drive/); assert.ok(await p.locator('#compare').isVisible());
    await say('I smell gas near the stove'); await p.waitForSelector('#alert:not([hidden])');
    assert.match(await p.textContent('#alert'), /Leave the building/); assert.ok(!(await p.locator('#compare').isVisible()));
    assert.ok((await loudest()) < 0.001, 'sound played during a gas warning');
    await scan('gas warning');

    assert.ok((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, 'page scrolls sideways');
    assert.deepEqual(errors, []); assert.deepEqual([...new Set(issues)], []);
    console.log(`ok    ${name}`);
  } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
  await browser.close();
}
site.kill(); model.close();
process.exit(failed ? 1 : 0);
