// E2E Browser Verification for Built-in Stage Calculator & Unified 8-Stage Scoring/Leaderboard System. Node 22+.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { findSpanningTree } from '../mjs/shift-ai.mjs';

const externalUrl = process.env.SHOP_ROUTE_URL;
const dir = fileURLToPath(new URL('../', import.meta.url));
const out = join(dir, 'tests', 'evidence', 'calculator-scoring');
mkdirSync(out, { recursive: true });
const profile = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'shop-route-calc-score-'));
const chrome = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find(existsSync);
assert.ok(chrome, 'Set CHROME_PATH to a Chromium executable');

const server = externalUrl
  ? null
  : spawn(process.env.PYTHON || 'python', ['-u', 'server/serve.py', '--no-browser'], { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'] });
const browser = spawn(
  chrome,
  [
    '--headless=new',
    '--no-first-run',
    '--disable-default-apps',
    '--disable-extensions',
    '--disable-background-networking',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    `--use-angle=${process.env.CHROME_ANGLE || 'd3d11'}`,
    '--enable-unsafe-swiftshader',
    '--window-size=1280,860',
    'about:blank'
  ],
  { stdio: 'ignore' }
);

let ws, seq = 0;
const pending = new Map();
const errors = [];
const failedRequests = [];

async function until(fn, label = 'condition', timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn();
    if (val) return val;
    await delay(120);
  }
  throw Error(`Timed out waiting for: ${label}`);
}

try {
  const url = externalUrl || await new Promise((ok, no) => {
    server.stdout.once('data', b => ok(String(b).match(/http:\/\/127\.0\.0\.1:\d+\//)[0]));
    server.once('error', no);
  });
  await until(() => existsSync(join(profile, 'DevToolsActivePort')), 'Chromium DevToolsActivePort');
  const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split(/\s+/)[0];
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl);
  await new Promise(ok => ws.addEventListener('open', ok, { once: true }));
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const f = pending.get(m.id);
      pending.delete(m.id);
      if (f) (m.error ? f.no(m.error) : f.ok(m.result));
    } else if (m.method === 'Runtime.exceptionThrown') {
      errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push(m.params.args.map(a => a.value || a.description).join(' '));
    } else if (m.method === 'Network.responseReceived') {
      const r = m.params.response;
      if (r.url.startsWith(url) && r.status >= 400) failedRequests.push([r.url, r.status]);
    }
  };

  const call = (method, params = {}) => new Promise((ok, no) => {
    pending.set(++seq, { ok, no });
    ws.send(JSON.stringify({ id: seq, method, params }));
  });
  const js = async expression => {
    const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const clickAct = id => js(`(()=>{const e=document.querySelector('[data-act="${id}"]');if(!e||e.disabled)throw Error('Unavailable: ${id}');e.click();return true})()`);
  const clickCalcKey = k => js(`(()=>{const e=document.querySelector('#stage-calculator [data-calc-key="${k}"]');if(!e)throw Error('Calc key missing: ${k}');e.click();return true})()`);
  const phase = () => js(`document.querySelector('#panel')?.dataset.phase`);
  const scoreNum = async () => Number((await js(`document.querySelector('#player-score').textContent`)).replace(/[^0-9-]/g, '') || 0);
  const shot = async name => {
    const r = await call('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, name + '.png'), Buffer.from(r.data, 'base64'));
  };
  const key = async (k, code = k) => {
    const vk = k === 'Escape' ? 27 : k === 'Backspace' ? 8 : k.charCodeAt(0);
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, text: k.length === 1 ? k : '' });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
  };

  await Promise.all(['Runtime.enable', 'Page.enable', 'Network.enable'].map(m => call(m)));
  await call('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
  await call('Page.navigate', { url });
  await until(async () => {
    if (errors.length) throw Error(errors.join('\n'));
    return await js(`window.shopRouteScene?.().meshes > 0 && !!window.shopRouteCalc`);
  }, '3D scene & calculator ready', 120000);

  // Ensure Light mode first & English language optional later
  if (await js(`document.documentElement.dataset.theme`) === 'dark') {
    await js(`document.querySelector('#theme-toggle').click()`);
  }

  // Register account so we test live header #player-score + Leaderboard protection
  await js(`document.querySelector('#login').click()`);
  await js(`document.querySelector('.account-dialog[open] #register').click()`);
  await js(`(()=>{
    const f=document.querySelector('.account-dialog[open] form');
    f.alias.value='score_audit_01';
    f.secret.value='audit-pass-123';
    f.requestSubmit();
  })()`);
  await until(() => js(`!document.querySelector('.account-dialog')`), 'account registered');

  // --- SUITE A + B (Part 1): FAILED DAY 1 SHIFT + STAGE CALCULATOR ---
  await js(`document.querySelector('#start-shift').click()`);
  assert.equal(await phase(), 'goal');

  // Check Calculator toggle visibility on Stage 01
  const calcBtn01 = await js(`(()=>{const r=document.querySelector('#calc-toggle-btn').getBoundingClientRect();return {w:r.width,h:r.height,exp:document.querySelector('#calc-toggle-btn').getAttribute('aria-expanded')}})()`);
  assert.ok(calcBtn01.w >= 44 && calcBtn01.h >= 44, `Calc trigger too small: ${JSON.stringify(calcBtn01)}`);
  assert.equal(calcBtn01.exp, 'false');

  // Open Calculator & perform 40 * 10% = 4 and (3 + 1) * 2.5 = 10
  await js(`document.querySelector('#calc-toggle-btn').click()`);
  for (const k of ['4', '0', '*', '1', '0', '%', '=']) await clickCalcKey(k);
  const c1 = await js(`window.shopRouteCalc()`);
  assert.equal(c1.open, true);
  assert.equal(c1.result, '4');
  assert.equal(c1.rmHint, 'RM 4.00');

  // Verify Calculator does NOT overlap right-side #panel (non-blocking)
  const nonBlock = await js(`(()=>{
    const cr=document.querySelector('#stage-calculator').getBoundingClientRect();
    const pr=document.querySelector('#panel').getBoundingClientRect();
    return { calcRight: cr.right, panelLeft: pr.left, calcBottom: cr.bottom, vh: window.innerHeight };
  })()`);
  assert.ok(nonBlock.calcRight <= nonBlock.panelLeft + 8, `Calculator blocks #panel: ${JSON.stringify(nonBlock)}`);

  await shot('01-calc-desktop-light');

  // Switch to Dark Mode and compute (3 + 1) * 2.5 = 10
  await js(`document.querySelector('#theme-toggle').click()`);
  for (const k of ['(', '3', '+', '1', ')', '*', '2', '.', '5', '=']) await clickCalcKey(k);
  const c2 = await js(`window.shopRouteCalc()`);
  assert.equal(c2.result, '10');
  assert.equal(c2.history.length, 2);
  await shot('02-calc-desktop-dark');

  // Click older history item (result 4) -> inserts 4
  await js(`document.querySelectorAll('#stage-calculator [data-calc-hist]')[1].click()`);
  assert.equal(await js(`window.shopRouteCalc().expression`), '4');

  // Fail goal twice (800 -> 600 marks) then pass -> points.goal = false, stageMarks.goal = 600
  await clickAct('goal1');
  await clickAct('goal1');
  await clickAct('goal0');
  assert.equal(await phase(), 'order');
  assert.equal(await scoreNum(), 600);

  // Verify calculator history persists across stages while calculator toggle stays visible
  assert.equal(await js(`window.shopRouteCalc().history.length`), 2);
  assert.ok(await js(`document.querySelector('#calc-toggle-btn').getBoundingClientRect().height >= 44`));

  // Mobile 390x844 Light & Dark screenshots with calculator open on Order stage
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await until(() => js(`window.innerWidth === 390 && document.documentElement.dataset.layout === 'mobile'`), 'mobile 390 layout', 10000);
  await delay(250);
  const mobDark = await js(`(()=>{
    const r = document.querySelector('#stage-calculator').getBoundingClientRect();
    return {
      docOverflow: document.documentElement.scrollWidth - innerWidth,
      calc: { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height },
      iw: innerWidth,
      layout: document.documentElement.dataset.layout
    };
  })()`);
  assert.ok(mobDark.docOverflow <= 0, `Mobile overflow with calculator: ${JSON.stringify(mobDark)}`);
  assert.ok(mobDark.calc.left >= 0 && mobDark.calc.right <= 391, `Mobile calc bounds wrong: ${JSON.stringify(mobDark)}`);
  await shot('03-calc-mobile-dark');
  await js(`document.querySelector('#theme-toggle').click()`);
  await delay(150);
  await shot('04-calc-mobile-light');

  // Return to desktop 1280x860 and close calculator via Escape (confirm Game Menu stays closed)
  await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
  await delay(200);
  await key('Escape', 'Escape');
  assert.equal(await js(`window.shopRouteCalc().open`), false);
  assert.equal(await js(`window.shopRouteMenu().open`), false, 'Escape closing calculator must not open Game Menu');

  // Test wrong-fruit penalty on Stage 02 (Order): wrong fruit MUST deduct 200 AND set miss.order = true (points.order = false)
  const day1Fail = await js(`window.shopRouteShift()`);
  const badFruit = ['apple', 'greenApple', 'banana', 'orange'].find(k => !day1Fail.order.items.some(it => it.product === k));
  await clickAct('pack-' + badFruit); // 800 marks, miss.order = true
  for (const item of day1Fail.order.items) {
    for (let q = 0; q < item.qty; q++) await clickAct('pack-' + item.product);
  }
  await clickAct('budget-correct');
  await clickAct('seal');
  assert.equal(await phase(), 'route');
  const afterOrder = await js(`window.shopRouteShift()`);
  assert.equal(afterOrder.stageMarks.order, 800);
  assert.equal(afterOrder.points.order, false, 'Wrong-fruit click must set points.order = false even when budget check is first attempt');
  assert.equal(await scoreNum(), 1400);

  // Pass Stage 03 Route cleanly (1/3 checks so far)
  assert.ok(await js(`document.querySelector('#calc-toggle-btn').getBoundingClientRect().height >= 44`));
  for (const n of day1Fail.map.optimal.path.slice(1)) await clickAct('node-' + n);
  await clickAct('drive');
  await until(() => js(`document.querySelector('#panel')?.dataset.phase === 'graphAudit'`), 'graphAudit fail run', 90000);

  // Stage 04: Open calculator, focus [data-audit-ans] input, type '5' via keyboard -> calculator must NOT hijack it!
  await js(`document.querySelector('#calc-toggle-btn').click()`);
  const exprBeforeType = await js(`window.shopRouteCalc().expression`);
  await js(`document.querySelector('[data-audit-ans]').focus()`);
  await key('5', 'Digit5');
  assert.equal(await js(`document.querySelector('[data-audit-ans]').value`), '5');
  assert.equal(await js(`window.shopRouteCalc().expression`), exprBeforeType, 'Calculator must never hijack Stage 04 number input');
  await js(`document.querySelector('#calc-toggle-btn').click()`); // close calculator

  // Miss graphAudit, subgraph, tree, cash, save on first attempt -> mastery = 1/8 = 13% (< 60% FAIL)
  await clickAct('check-audit');
  await js(`(()=>{const exp=${JSON.stringify(day1Fail.auditPuzzle.expected)};for(const [k,v] of Object.entries(exp)){const el=document.querySelector('[data-audit-ans="'+k+'"]');el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}))}})()`);
  await clickAct('check-audit');
  assert.equal(await phase(), 'subgraph');
  assert.ok(await js(`document.querySelector('#calc-toggle-btn').getBoundingClientRect().height >= 44`));

  await clickAct('check-subgraph');
  for (const i of day1Fail.subgraphPuzzle.expectedIds) await clickAct('sg-edge-' + i);
  await clickAct('check-subgraph');
  assert.equal(await phase(), 'tree');
  assert.ok(await js(`document.querySelector('#calc-toggle-btn').getBoundingClientRect().height >= 44`));

  await clickAct('tree');
  for (const i of findSpanningTree(day1Fail.map)) await clickAct('edge-' + i);
  await clickAct('tree');
  assert.equal(await phase(), 'ledger');
  assert.ok(await js(`document.querySelector('#calc-toggle-btn').getBoundingClientRect().height >= 44`));

  await clickAct('book-wrong');
  await clickAct('book-correct');
  await clickAct('book-wrong');
  await clickAct('book-correct');
  assert.equal(await phase(), 'result');
  assert.ok(await js(`document.querySelector('#calc-toggle-btn').getBoundingClientRect().height >= 44`));

  // Verify failed shift does NOT bank marks into #player-score or submit inflated marks to Leaderboard!
  assert.equal(await scoreNum(), 0, 'Failed shift on Result screen must report 0 banked cumulative score');
  const failResultText = await js(`document.querySelector('#panel').innerText`);
  assert.match(failResultText, /13%/);
  assert.match(failResultText, /8,000/);
  assert.ok(await js(`!document.querySelector('[data-act="next"]') && !!document.querySelector('[data-act="repeat-shift"]')`));
  await js(`document.querySelector('#game-menu-btn').click()`);
  await js(`document.querySelector('#menu-leaderboard').click()`);
  await delay(150);
  const lbAfterFail = await js(`Array.from(document.querySelectorAll('#leaderboard-dialog .lb-row')).map(r => r.innerText)`);
  for (const rowText of lbAfterFail) {
    assert.equal(/Hari 1 · [5678]\/8/.test(rowText), false, `Failed shift stages 5-8 must NEVER inflate leaderboard level: ${rowText}`);
    assert.equal(/(4,000|4,800|5,000|5,600|6,400)/.test(rowText), false, `Failed shift marks must NEVER inflate leaderboard score: ${rowText}`);
  }
  await js(`document.querySelector('#leaderboard-dialog .lb-close').click()`);

  // --- SUITE B (Part 2): REPEAT SHIFT & PASSING 8-STAGE VERIFICATION ---
  await clickAct('repeat-shift');
  assert.equal(await phase(), 'goal');
  assert.equal(await scoreNum(), 0);
  assert.equal(await js(`window.shopRouteCalc().history.length`), 0, 'Repeat shift clears calculator history cleanly');

  const d1 = await js(`window.shopRouteShift()`);
  await clickAct('goal0'); // 1000
  assert.equal(await scoreNum(), 1000);

  for (const item of d1.order.items) for (let q = 0; q < item.qty; q++) await clickAct('pack-' + item.product);
  await clickAct('budget-correct');
  await clickAct('seal'); // 2000
  assert.equal(await scoreNum(), 2000);

  for (const n of d1.map.optimal.path.slice(1)) await clickAct('node-' + n);
  await clickAct('drive'); // 3000
  await until(() => js(`document.querySelector('#panel')?.dataset.phase === 'graphAudit'`), 'graphAudit pass run', 90000);
  assert.equal(await scoreNum(), 3000);

  await js(`(()=>{const exp=${JSON.stringify(d1.auditPuzzle.expected)};for(const [k,v] of Object.entries(exp)){const el=document.querySelector('[data-audit-ans="'+k+'"]');el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}))}})()`);
  await clickAct('check-audit'); // 4000
  assert.equal(await scoreNum(), 4000);

  for (const i of d1.subgraphPuzzle.expectedIds) await clickAct('sg-edge-' + i);
  await clickAct('check-subgraph'); // 5000
  assert.equal(await scoreNum(), 5000);

  for (const i of findSpanningTree(d1.map)) await clickAct('edge-' + i);
  await clickAct('tree'); // 6000
  assert.equal(await scoreNum(), 6000);

  await clickAct('book-correct'); // 7000
  assert.equal(await scoreNum(), 7000);

  await clickAct('book-correct'); // 8000 -> Result
  assert.equal(await phase(), 'result');
  assert.equal(await scoreNum(), 8000);

  const passRes = await js(`({
    hasNext: !!document.querySelector('[data-act="next"]'),
    rows: document.querySelector('#panel').innerText
  })`);
  assert.equal(passRes.hasNext, true);
  assert.match(passRes.rows, /01 · Bajet/);
  assert.match(passRes.rows, /02 · Bungkus/);
  assert.match(passRes.rows, /03 · Laluan/);
  assert.match(passRes.rows, /04 · Audit graf/);
  assert.match(passRes.rows, /05 · Subgraf/);
  assert.match(passRes.rows, /06 · Rangkaian/);
  assert.match(passRes.rows, /07 · Aliran tunai/);
  assert.match(passRes.rows, /08 · Simpanan/);
  assert.match(passRes.rows, /8,000 \/ 8,000 \(100%\)/);
  assert.match(passRes.rows, /Semak lapan tugasan/);
  await shot('05-result-8-stages');

  await clickAct('leaderboard');
  await delay(150);
  const lbPass = await js(`document.querySelector('#leaderboard-dialog').innerText`);
  assert.match(lbPass, /score_audit_01[\s\S]*8,000|8000/);
  assert.match(lbPass, /Hari 1 · 8\/8/);
  await js(`document.querySelector('#leaderboard-dialog .lb-close').click()`);

  // Advance to Day 2 -> carriedScore MUST be 8000!
  await clickAct('next');
  assert.equal(await phase(), 'goal');
  const d2 = await js(`window.shopRouteShift()`);
  assert.equal(d2.day, 2);
  assert.equal(d2.carriedScore, 8000);
  assert.equal(await scoreNum(), 8000);

  // --- SUITE A (Part 2): ADAPTIVE PRACTICE CALCULATOR ---
  await js(`document.querySelector('#to-menu').click()`);
  await js(`document.querySelector('#adaptive-practice').click()`);
  await until(() => js(`!!document.querySelector('.adaptive-desk[open]')`), 'adaptive dialog open');
  assert.ok(await js(`document.querySelector('.adaptive-desk [data-ad="calc"]').getBoundingClientRect().height >= 44`));
  await js(`document.querySelector('.adaptive-desk [data-ad="calc"]').click()`);
  assert.equal(await js(`window.shopRouteCalc().open`), true);
  assert.ok(await js(`document.querySelector('.adaptive-desk[open]').contains(document.querySelector('#stage-calculator'))`), 'Calculator must mount inside top-layer Adaptive dialog');
  for (const k of ['1', '0', '0', '+', '1', '0', '%', '=']) await clickCalcKey(k);
  assert.equal(await js(`window.shopRouteCalc().result`), '110');

  // Escape closes Calculator first without closing Adaptive Practice; second Escape closes Adaptive Practice
  await key('Escape', 'Escape');
  assert.equal(await js(`window.shopRouteCalc().open`), false);
  assert.ok(await js(`!!document.querySelector('.adaptive-desk[open]')`), 'Adaptive Practice must stay open on first Escape');
  await key('Escape', 'Escape');
  await delay(100);
  assert.ok(await js(`!document.querySelector('.adaptive-desk[open]')`));

  assert.deepEqual(errors, [], `Console/runtime errors: ${JSON.stringify(errors)}`);
  assert.deepEqual(failedRequests, [], `Failed HTTP requests: ${JSON.stringify(failedRequests)}`);
  console.log('Calculator + Unified 8-Stage Scoring & Leaderboard E2E verification passed cleanly.');
} finally {
  ws?.close();
  browser.kill();
  server?.kill();
}
