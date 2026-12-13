// Browser verification that scoring below 60% requires repeating the whole stage or whole shift/challenge. Node 22+.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {findSpanningTree} from '../mjs/shift-ai.mjs';

const externalUrl = process.env.SHOP_ROUTE_URL;
const dir = fileURLToPath(new URL('../', import.meta.url));
const profile = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'shop-route-pass60-'));
const chrome = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find(existsSync);
assert.ok(chrome, 'Set CHROME_PATH to a Chromium executable');

const server = externalUrl
  ? null
  : spawn(process.env.PYTHON || 'python', ['-u', 'server/serve.py', '--no-browser'], {cwd: dir, stdio: ['ignore', 'pipe', 'ignore']});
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
    `--use-angle=${process.env.CHROME_ANGLE || 'swiftshader'}`,
    '--enable-unsafe-swiftshader',
    '--window-size=1280,840',
    'about:blank'
  ],
  {stdio: 'ignore'}
);

let ws, seq = 0;
const pending = new Map();
const errors = [];

async function until(fn, label = 'condition', timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn();
    if (val) return val;
    await delay(150);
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
  await new Promise(ok => ws.addEventListener('open', ok, {once: true}));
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
    }
  };

  const call = (method, params = {}) => new Promise((ok, no) => {
    pending.set(++seq, {ok, no});
    ws.send(JSON.stringify({id: seq, method, params}));
  });
  const js = async expression => {
    const r = await call('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const click = id => js(`(()=>{const e=document.querySelector('[data-act="${id}"]');if(!e||e.disabled)throw Error('Unavailable: ${id}');e.click();return true})()`);
  const phase = () => js(`document.querySelector('#panel')?.dataset.phase`);
  const shift = () => js(`window.shopRouteShift()`);

  await Promise.all(['Runtime.enable', 'Page.enable'].map(m => call(m)));
  await call('Emulation.setDeviceMetricsOverride', {width: 1280, height: 840, deviceScaleFactor: 1, mobile: false});
  await call('Page.navigate', {url});
  await until(async () => {
    if (errors.length) throw Error(errors.join('\n'));
    return await js('window.shopRouteScene?.().meshes > 0');
  }, '3D scene loaded', 120000);

  // 1. Stage < 60% lock & whole-stage repeat (Order stage)
  await js(`document.querySelector('#start-shift').click()`);
  assert.equal(await phase(), 'goal');
  await click('goal1'); // miss first attempt on goal so overall shift mastery can stay < 60%
  await click('goal0');
  assert.equal(await phase(), 'order');

  const day1 = await shift();
  const wrongFruit = ['apple', 'greenApple', 'banana', 'orange'].find(k => !day1.order.items.some(it => it.product === k));
  await click('pack-' + wrongFruit);
  await click('pack-' + wrongFruit);
  await click('pack-' + wrongFruit);
  const lockedText = await js(`document.querySelector('#panel').innerText`);
  assert.match(lockedText, /400\/1000.*40%|40%.*400\/1000/);
  assert.ok(await js(`!!document.querySelector('[data-act="retry-stage"]') && !!document.querySelector('[data-act="repeat-shift"]')`), 'Both retry-stage and repeat-shift must appear when stage < 60%');
  assert.ok(await js(`!document.querySelector('[data-act^="pack-"]')`), 'Packing buttons must lock when stage < 60%');

  await click('retry-stage');
  assert.deepEqual(await js(`window.shopRouteShift().packed`), {});
  assert.match(await js(`document.querySelector('#panel').innerText`), /1000\/1000/);

  // 2. Complete Day 1 with 1/5 (20%) first-attempt mastery -> whole shift must repeat
  for (const item of day1.order.items) {
    for (let q = 0; q < item.qty; q++) await click('pack-' + item.product);
  }
  await click('budget-correct');
  await click('seal');
  assert.equal(await phase(), 'route');

  for (const n of day1.map.optimal.path.slice(1)) await click('node-' + n);
  await click('drive');
  await until(async () => await phase() === 'graphAudit', 'graphAudit phase', 90000);

  // Miss first attempt on graphAudit, subgraph, tree, cash, save (1/8 = 13%)
  await click('check-audit');
  await js(`(()=>{const exp=${JSON.stringify(day1.auditPuzzle.expected)};for(const [k,v] of Object.entries(exp)){const el=document.querySelector('[data-audit-ans="'+k+'"]');el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}))}})()`);
  await click('check-audit');
  assert.equal(await phase(), 'subgraph');

  await click('check-subgraph');
  for (const i of day1.subgraphPuzzle.expectedIds) await click('sg-edge-' + i);
  await click('check-subgraph');
  assert.equal(await phase(), 'tree');

  // Miss first attempt on tree, cash, save
  await click('tree'); // 0 edges -> wrong once
  for (const i of findSpanningTree(day1.map)) await click('edge-' + i);
  await click('tree');
  assert.equal(await phase(), 'ledger');

  await click('book-wrong');
  await click('book-correct');
  await click('book-wrong');
  await click('book-correct');
  assert.equal(await phase(), 'result');

  const resultState = await js(`({
    hasNext: !!document.querySelector('[data-act="next"]'),
    hasRepeatShift: !!document.querySelector('[data-act="repeat-shift"]'),
    text: document.querySelector('#panel').innerText
  })`);
  assert.equal(resultState.hasNext, false, 'Must block advancing to next shift when mastery < 60%');
  assert.equal(resultState.hasRepeatShift, true, 'Must require Repeat whole shift when mastery < 60%');
  assert.match(resultState.text, /13%/);
  assert.match(resultState.text, /60%/);

  await click('repeat-shift');
  assert.equal(await phase(), 'goal');
  const repeated = await shift();
  assert.equal(repeated.day, 1);
  assert.equal(repeated.seed, day1.seed);
  assert.deepEqual(repeated.packed, {});
  assert.deepEqual(repeated.path, ['A']);

  // 3. Dispatch Challenge < 60% (4/8 = 50%) -> must require Repeat whole challenge
  await js(`document.querySelector('#to-menu').click()`);
  await js(`document.querySelector('#chapter-mission').click()`);
  const db = id => js(`document.querySelector('.dispatch-desk [data-d="${id}"]').click()`);
  const num = (id, n) => js(`(()=>{const x=document.querySelector('[data-answer="${id}"]');x.value=${n};x.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  const pass = async (failOnce = false) => {
    if (failOnce) await db('check');
    await db('check');
    assert.ok(await js(`!!document.querySelector('.dispatch-desk [data-d="next"]')`));
    await db('next');
  };
  await db('check'); // stage 0 wrong once -> miss=true
  for (const i of [0, 1, 2, 3, 4, 5]) await db('e' + i);
  await pass(false);
  await db('check'); // stage 1 fail once
  await db('e6'); await db('e7');
  await pass(false);
  await db('check'); // stage 2 fail once
  await num('hub', 4); await num('sum', 12); await pass(false);
  await db('check'); // stage 3 fail once
  await num('inn', 1); await num('out', 1); await pass(false);
  for (const i of [0, 1, 3]) await db('e' + i); await pass(false);
  for (const i of [0, 1, 4, 5]) await db('e' + i); await pass(false);
  const labels = await js(`Array.from(document.querySelectorAll('.dispatch-desk svg text:not([fill])')).map(x=>parseFloat(x.textContent))`);
  for (const i of [1, 2, 4]) await db('n' + i); await num('km', labels[0] + labels[1] + labels[2]); await pass(false);
  for (const i of [1, 2, 3, 4]) await db('n' + i);
  const detour = labels[0] + labels[1] + labels[4] + labels[5];
  await num('km', detour); await num('rm', detour * 1.5); await pass(false);

  const dispatchEnd = await js(`({
    hasNew: !!document.querySelector('.dispatch-desk [data-d="new"]'),
    hasRepeat: !!document.querySelector('.dispatch-desk [data-d="repeat"]'),
    text: document.querySelector('.dispatch-desk').innerText
  })`);
  assert.equal(dispatchEnd.hasNew, false, 'Must block New case when Dispatch Challenge mastery is 50% (< 60%)');
  assert.equal(dispatchEnd.hasRepeat, true, 'Must require Repeat whole challenge when < 60%');
  assert.match(dispatchEnd.text, /4\/8 · 50%/);

  await db('repeat');
  assert.match(await js(`document.querySelector('.dispatch-desk .book-head').innerText`), /1\/8/);

  assert.deepEqual(errors, []);
  console.log('60% threshold browser verification passed: stage repeat, whole shift repeat, and dispatch challenge repeat enforced.');
} finally {
  ws?.close();
  browser.kill();
  server?.kill();
}
