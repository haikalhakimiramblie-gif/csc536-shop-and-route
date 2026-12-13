// Automated Chromium E2E test for both difficulty-graded Bab 5 Graph Theory mini-games (Main Menu + Shift Stages 04 & 05).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { findSpanningTree } from '../mjs/shift-ai.mjs';

const externalUrl = process.env.SHOP_ROUTE_URL;
const dir = fileURLToPath(new URL('../', import.meta.url));
const out = join(dir, 'tests', 'evidence', 'graph-games');
mkdirSync(out, { recursive: true });
const profile = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'shop-route-gg-'));
const chrome = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find(existsSync);
assert.ok(chrome, 'Set CHROME_PATH to a Chromium executable');

const server = externalUrl
  ? null
  : spawn(process.env.PYTHON || 'python', ['-u', 'server/serve.py', '--no-browser'], {
      cwd: dir,
      stdio: ['ignore', 'pipe', 'ignore']
    });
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
  { stdio: 'ignore' }
);

let ws;
let seq = 0;
const pending = new Map();
const errors = [];

async function until(fn, label = 'condition', timeout = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const val = await fn();
    if (val) return val;
    await delay(120);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

try {
  const url =
    externalUrl ||
    (await new Promise((ok, no) => {
      server.stdout.once('data', b => ok(String(b).match(/http:\/\/127\.0\.0\.1:\d+\//)[0]));
      server.once('error', no);
    }));
  await until(() => existsSync(join(profile, 'DevToolsActivePort')), 'DevToolsActivePort');
  const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split(/\s+/)[0];
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));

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

  const call = (method, params = {}) =>
    new Promise((ok, no) => {
      pending.set(++seq, { ok, no });
      ws.send(JSON.stringify({ id: seq, method, params }));
    });
  const js = async expression => {
    const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    }
    return r.result.value;
  };
  const clickAct = id =>
    js(`(()=>{const e=document.querySelector('[data-act="${id}"]');if(!e||e.disabled)throw Error('Unavailable: ${id}');e.click();return true})()`);
  const viewport = (width, height, mobile) =>
    call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const shot = async name => {
    const r = await call('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, `${name}.png`), Buffer.from(r.data, 'base64'));
  };

  await Promise.all(['Runtime.enable', 'Page.enable', 'Network.enable'].map(m => call(m)));
  await call('Emulation.setEmulatedMedia', {
    media: '',
    features: [{ name: 'prefers-color-scheme', value: 'light' }]
  });
  await viewport(1280, 840, false);
  await call('Page.navigate', { url });
  await until(
    () => js(`window.shopRouteScene?.().meshes > 0 && !!window.shopRouteGraphGame`),
    'app loaded with graph games ready',
    120000
  );

  // 1. Standalone Game 1: Vertex & Degree Audit (Easy -> Medium -> Hard)
  await js(`document.querySelector('#game-degree-audit').click()`);
  await until(() => js(`window.shopRouteGraphGame().open`), 'degreeAudit dialog open');
  await delay(100);

  // Wrong submission test -> deducts 200 marks
  await js(`document.querySelector('.graph-game-dialog [data-gg-act="check"]').click()`);
  assert.equal(await js(`window.shopRouteGraphGame().wrong`), 1);
  assert.match(await js(`document.querySelector('.graph-game-dialog').innerText`), /800\/1000/);

  await shot('01-degree-audit-desktop-light');

  for (const diff of ['easy', 'medium', 'hard']) {
    if (diff !== 'easy') {
      await js(`document.querySelector('.graph-game-dialog [data-gg-diff="${diff}"]').click()`);
    }
    const st = await js(`window.shopRouteGraphGame()`);
    assert.equal(st.difficulty, diff);
    await js(`(()=>{const exp=${JSON.stringify(st.puzzle.expected)};for(const [k,v] of Object.entries(exp)){const el=document.querySelector('.graph-game-dialog [data-gg-ans="'+k+'"]');el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}))}})()`);
    await js(`document.querySelector('.graph-game-dialog [data-gg-act="check"]').click()`);
    assert.equal(await js(`window.shopRouteGraphGame().accepted`), true, `DegreeAudit ${diff} must pass`);
  }
  await js(`document.querySelector('.graph-game-dialog [data-gg-act="close"]').click()`);

  // 2. Standalone Game 2: Subgraph & Min-Tree (Dark Mode, Easy -> Medium -> Hard, SVG click test)
  await js(`document.querySelector('#theme-toggle').click()`);
  await js(`document.querySelector('#game-subgraph-builder').click()`);
  await until(() => js(`window.shopRouteGraphGame().open`), 'subgraph dialog open');

  for (const diff of ['easy', 'medium', 'hard']) {
    if (diff !== 'easy') {
      await js(`document.querySelector('.graph-game-dialog [data-gg-diff="${diff}"]').click()`);
    }
    const st = await js(`window.shopRouteGraphGame()`);
    assert.equal(st.difficulty, diff);
    if (diff === 'medium') {
      await shot('02-subgraph-repair-dark');
    }
    // Click directly on the SVG edge elements for the expected edges
    for (const edgeIdx of st.puzzle.expectedIds) {
      await js(`document.querySelector('.graph-game-dialog svg .gg-edge[data-gg-edge="${edgeIdx}"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
    }
    await js(`document.querySelector('.graph-game-dialog [data-gg-act="check"]').click()`);
    assert.equal(await js(`window.shopRouteGraphGame().accepted`), true, `Subgraph ${diff} must pass`);
  }
  await js(`document.querySelector('.graph-game-dialog [data-gg-act="close"]').click()`);
  await js(`document.querySelector('#theme-toggle').click()`);

  // 3. Play Main Shift Day 1 -> verify Stage 04 (graphAudit Easy) & Stage 05 (subgraph Easy) -> Day 2 (Medium)
  await js(`document.querySelector('#start-shift').click()`);
  await clickAct('goal0');
  const day1 = await js(`window.shopRouteShift()`);
  assert.equal(day1.auditPuzzle.difficulty, 'easy');
  assert.equal(day1.subgraphPuzzle.difficulty, 'easy');

  for (const item of day1.order.items) {
    for (let q = 0; q < item.qty; q++) await clickAct('pack-' + item.product);
  }
  await clickAct('budget-correct');
  await clickAct('seal');

  for (const n of day1.map.optimal.path.slice(1)) await clickAct('node-' + n);
  await clickAct('drive');
  await until(() => js(`document.querySelector('#panel')?.dataset.phase === 'graphAudit'`), 'Stage 04 graphAudit', 90000);
  await delay(150);
  await shot('03-shift-stage04-audit');

  await js(`(()=>{const exp=${JSON.stringify(day1.auditPuzzle.expected)};for(const [k,v] of Object.entries(exp)){const el=document.querySelector('[data-audit-ans="'+k+'"]');el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}))}})()`);
  await clickAct('check-audit');
  assert.equal(await js(`document.querySelector('#panel')?.dataset.phase`), 'subgraph');

  // Mobile 390x844 check on Stage 05 (subgraph)
  await viewport(390, 844, true);
  await until(() => js(`window.innerWidth === 390 && document.documentElement.dataset.layout === 'mobile'`), 'mobile 390 layout');
  await delay(150);
  assert.equal(await js(`document.documentElement.scrollWidth <= window.innerWidth`), true, 'No horizontal overflow on 390px mobile');
  for (const edgeIdx of day1.subgraphPuzzle.expectedIds) {
    await js(`document.querySelector('#panel svg .gg-edge[data-sg-svg-edge="${edgeIdx}"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
  }
  await shot('04-shift-stage05-subgraph-mobile');
  await clickAct('check-subgraph');
  assert.equal(await js(`document.querySelector('#panel')?.dataset.phase`), 'tree');

  await viewport(1280, 840, false);
  for (const idx of findSpanningTree(day1.map)) await clickAct('edge-' + idx);
  await clickAct('tree');
  await clickAct('book-correct');
  await clickAct('book-correct');
  assert.equal(await js(`document.querySelector('#panel')?.dataset.phase`), 'result');

  // Verify Day 2 scales up to Medium difficulty automatically
  await clickAct('next');
  const day2 = await js(`window.shopRouteShift()`);
  assert.equal(day2.day, 2);
  assert.equal(day2.auditPuzzle.difficulty, 'medium');
  assert.equal(day2.subgraphPuzzle.difficulty, 'medium');

  assert.deepEqual(errors, []);
  console.log('Graph Games E2E passed: Game 1 & Game 2 across Easy/Medium/Hard, Main Shift Stages 04 & 05, Day 2 difficulty scaling, and 390px mobile.');
} finally {
  ws?.close();
  browser.kill();
  server?.kill();
}
