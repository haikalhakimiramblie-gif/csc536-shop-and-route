// Automated Chromium/CDP regression verification for Bug 1 (right-panel & window scroll reset) and Bug 2 (Main Menu 3D scroll/zoom hijack). Node 22+.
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
const out = join(dir, 'tests', 'evidence', 'scroll-ux');
mkdirSync(out, { recursive: true });
const profile = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'shop-route-scroll-'));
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
    `--use-angle=${process.env.CHROME_ANGLE || 'swiftshader'}`,
    '--enable-unsafe-swiftshader',
    '--window-size=1440,900',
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
  const shot = async name => {
    const r = await call('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, name + '.png'), Buffer.from(r.data, 'base64'));
  };

  await Promise.all(['Runtime.enable', 'Page.enable', 'Network.enable'].map(m => call(m)));
  await call('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 640, deviceScaleFactor: 1, mobile: false });
  await call('Page.navigate', { url });
  await until(() => {
    if (errors.length) throw Error(errors.join('\n'));
    return js(`window.shopRouteScene?.().meshes > 0 && !!window.shopRouteTheme`);
  }, '3D scene & controller loaded', 120000);

  if (await js(`document.documentElement.dataset.theme`) === 'dark') {
    await js(`document.querySelector('#theme-toggle').click()`);
    await delay(100);
  }

  // 1. Bug 2 Verification: Main Menu mouse-wheel scrolls page without zooming 3D background
  const menuMeta = await js(`({
    scenePe: getComputedStyle(document.querySelector('#home-scene')).pointerEvents,
    canvasPe: getComputedStyle(document.querySelector('#home-scene canvas')).pointerEvents,
    hitTag: document.elementFromPoint(100, 300)?.tagName,
    scene: window.shopRouteScene(),
    y0: window.scrollY,
    maxScroll: document.documentElement.scrollHeight - window.innerHeight
  })`);
  assert.equal(menuMeta.scenePe, 'none', '#home-scene must have pointer-events: none');
  assert.equal(menuMeta.canvasPe, 'none', '#home-scene canvas must have pointer-events: none');
  assert.notEqual(menuMeta.hitTag, 'CANVAS', 'Background point must not hit 3D canvas on Main Menu');
  assert.equal(menuMeta.scene.controlsEnabled, false, 'OrbitControls must be disabled on Main Menu');
  assert.equal(menuMeta.scene.zoom, 1, 'Main Menu 3D camera zoom must stay 1.0');
  assert.ok(menuMeta.maxScroll > 40, `Expected scrollable Main Menu at 1440x760, got maxScroll=${menuMeta.maxScroll}`);

  await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 100, y: 300, deltaX: 0, deltaY: 420 });
  await until(() => js(`window.scrollY > 0`), 'Main Menu wheel scroll', 4000).catch(() => false);
  const afterWheelMenu = await js(`({ scrollY: window.scrollY, scene: window.shopRouteScene() })`);
  assert.ok(afterWheelMenu.scrollY > 0, `Wheel over Main Menu background must scroll page, got scrollY=${afterWheelMenu.scrollY}`);
  assert.equal(afterWheelMenu.scene.zoom, 1, 'Scrolling Main Menu background must NOT zoom 3D camera');
  await shot('01-desktop-menu-scrolled-light');

  // 2. Enter gameplay -> verify 3D OrbitControls work, then Return to Menu resets zoom to 1.0
  await js(`document.querySelector('#start-shift').click()`);
  await delay(250);
  const inGameScene = await js(`window.shopRouteScene()`);
  assert.equal(inGameScene.controlsEnabled, true, 'OrbitControls must be enabled in gameplay');

  const stageCenter = await js(`(()=>{const r=document.querySelector('#stage canvas').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()`);
  await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: stageCenter.x, y: stageCenter.y, deltaX: 0, deltaY: -360 });
  await delay(150);
  const zoomedIn = await js(`window.shopRouteScene().zoom`);
  assert.ok(zoomedIn > 1, `In-game wheel over 3D canvas must still zoom in, got zoom=${zoomedIn}`);

  await js(`document.querySelector('#to-menu').click()`);
  await delay(200);
  const returnedMenuScene = await js(`window.shopRouteScene()`);
  assert.equal(returnedMenuScene.controlsEnabled, false);
  assert.equal(returnedMenuScene.zoom, 1, 'Returning to Main Menu must reset 3D zoom to 1.0');

  // Switch to 1440x760 and switch to Dark Mode for Stage 02/03/04 scroll tests
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 760, deviceScaleFactor: 1, mobile: false });
  await until(() => js(`window.innerHeight === 760`), '1440x760 desktop height', 5000);
  await js(`document.querySelector('#theme-toggle').click()`);
  await js(`document.querySelector('#start-shift').click()`);
  await delay(200);
  assert.equal(await js(`document.documentElement.dataset.theme`), 'dark');

  // 3. Bug 1 Verification: Right Panel scrollTop preservation across clicks
  await clickAct('goal0');
  await delay(150);
  const s1 = await js(`window.shopRouteShift()`);

  // Stage 02: Scroll down and test clicking fruit, wrong fruit, undo, last fruit, budget
  const setOrderScroll = top => js(`(()=>{const sc=document.querySelector('#panel .panel-scroll');sc.scrollTo({top:${top},behavior:'instant'});return {top:sc.scrollTop,max:sc.scrollHeight-sc.clientHeight}})()`);
  const getOrderScroll = () => js(`document.querySelector('#panel .panel-scroll').scrollTop`);

  const ordInit = await setOrderScroll(180);
  assert.ok(ordInit.top >= 150, `Expected scrollable Stage 02 panel at 1440x760, got top=${ordInit.top}, max=${ordInit.max}`);

  const packList = [];
  for (const it of s1.order.items) for (let q = 0; q < it.qty; q++) packList.push(it.product);

  // Target fruit pack click
  await clickAct('pack-' + packList[0]);
  assert.ok(Math.abs((await getOrderScroll()) - ordInit.top) <= 2, 'ScrollTop jumped on fruit click');

  // Wrong fruit click
  const wrongFruit = ['apple', 'greenApple', 'banana', 'orange'].find(k => !s1.order.items.some(it => it.product === k));
  await clickAct('pack-' + wrongFruit);
  assert.ok(Math.abs((await getOrderScroll()) - ordInit.top) <= 2, 'ScrollTop jumped on wrong fruit click');

  // Undo click
  await clickAct('pack-undo');
  assert.ok(Math.abs((await getOrderScroll()) - ordInit.top) <= 2, 'ScrollTop jumped on pack-undo click');

  // Pack all items through the final fruit (when pack buttons become disabled & budget confirmation appears)
  for (const prod of packList) {
    const before = await getOrderScroll();
    await clickAct('pack-' + prod);
    const after = await getOrderScroll();
    assert.ok(Math.abs(after - before) <= 2, `ScrollTop jumped while packing ${prod}: ${before} -> ${after}`);
  }
  await shot('02-desktop-order-scrolled-dark');

  // Wrong budget & right budget click
  const beforeBudget = await getOrderScroll();
  await clickAct('budget-cogs');
  assert.ok(Math.abs((await getOrderScroll()) - beforeBudget) <= 2, 'ScrollTop jumped on wrong budget click');
  await clickAct('budget-correct');
  assert.ok(Math.abs((await getOrderScroll()) - beforeBudget) <= 2, 'ScrollTop jumped on right budget click');

  // Phase transition MUST intentionally reset scrollTop to 0
  await clickAct('seal');
  await delay(200);
  assert.equal(await js(`document.querySelector('#panel')?.dataset.phase`), 'route');
  assert.equal(await getOrderScroll(), 0, 'Intentional phase change must reset scrollTop to 0');

  // Stage 03: Route + <details> preservation + 2D SVG click & re-click undo
  await js(`document.querySelector('#panel details summary').click()`);
  assert.equal(await js(`document.querySelector('#panel details').open`), true);
  const routeScroll0 = await setOrderScroll(220);
  assert.ok(routeScroll0.top >= 180);

  const hop1 = s1.map.optimal.path[1];
  await js(`document.querySelector('.route-2d [data-route-node="${hop1}"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
  const routeScroll1 = await js(`({top: document.querySelector('#panel .panel-scroll').scrollTop, detailsOpen: document.querySelector('#panel details').open})`);
  assert.ok(Math.abs(routeScroll1.top - routeScroll0.top) <= 2, `Route SVG click jumped scrollTop: ${routeScroll0.top} -> ${routeScroll1.top}`);
  assert.equal(routeScroll1.detailsOpen, true, '<details> must remain open after same-phase route click');

  // Undo via SVG re-click
  await js(`document.querySelector('.route-2d [data-route-node="${hop1}"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
  assert.ok(Math.abs((await getOrderScroll()) - routeScroll0.top) <= 2, 'Route SVG undo jumped scrollTop');

  // Complete route & drive -> verifies phase transition resets scrollTop to 0
  for (const n of s1.map.optimal.path.slice(1)) await clickAct('node-' + n);
  await clickAct('drive');
  await until(() => js(`document.querySelector('#panel')?.dataset.phase === 'graphAudit'`), 'graphAudit phase after drive', 90000);
  assert.equal(await getOrderScroll(), 0, 'Phase transition to graphAudit must reset scrollTop to 0');
  await js(`(()=>{const exp=${JSON.stringify(s1.auditPuzzle.expected)};for(const [k,v] of Object.entries(exp)){const el=document.querySelector('[data-audit-ans="'+k+'"]');el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}))}})()`);
  await clickAct('check-audit');
  await until(() => js(`document.querySelector('#panel')?.dataset.phase === 'subgraph'`), 'subgraph phase after graphAudit', 15000);
  const sgScroll0 = await setOrderScroll(90);
  await clickAct('sg-edge-0');
  if (sgScroll0.top > 0) {
    assert.ok(Math.abs((await getOrderScroll()) - sgScroll0.top) <= 2, 'Subgraph edge toggle jumped scrollTop');
  }
  await clickAct('sg-edge-0');
  for (const i of s1.subgraphPuzzle.expectedIds) await clickAct('sg-edge-' + i);
  await clickAct('check-subgraph');
  await until(() => js(`document.querySelector('#panel')?.dataset.phase === 'tree'`), 'tree phase after subgraph', 15000);
  assert.equal(await getOrderScroll(), 0, 'Phase transition to tree must reset scrollTop to 0');

  // Stage 04: Tree edge toggle preserves scrollTop
  const treeScroll0 = await setOrderScroll(120);
  await clickAct('edge-0');
  const treeScroll1 = await getOrderScroll();
  if (treeScroll0.top > 0) {
    assert.ok(Math.abs(treeScroll1 - treeScroll0.top) <= 2, `Tree edge click jumped scrollTop: ${treeScroll0.top} -> ${treeScroll1}`);
  }
  await clickAct('edge-0');
  for (const eIdx of findSpanningTree(s1.map)) await clickAct('edge-' + eIdx);
  await clickAct('tree');

  // Stage 05 Ledger sub-step transition (cash -> savings) resets scrollTop to 0 for the new question
  await clickAct('book-correct');
  assert.equal(await getOrderScroll(), 0);

  // Settings Dock: scroll down & toggle Theme preserves scrollTop + button focus
  await js(`document.querySelector('[data-dock-tab="settings"]').click()`);
  await delay(100);
  const setScroll0 = await setOrderScroll(140);
  if (setScroll0.top > 20) {
    await js(`(()=>{const b=document.querySelector('[data-dock-setting="theme"]');b.focus();b.click()})()`);
    const setScroll1 = await js(`({top:document.querySelector('#panel .panel-scroll').scrollTop, focused:document.activeElement?.dataset?.dockSetting})`);
    assert.ok(Math.abs(setScroll1.top - setScroll0.top) <= 2, `Settings dock toggle jumped scrollTop: ${setScroll0.top} -> ${setScroll1.top}`);
    assert.equal(setScroll1.focused, 'theme', 'Settings dock button focus should stay intact');
  }

  // 4. Mobile 390x844 Scroll & Layout Verification (window.scrollY preserved on same-phase interaction, Main Menu wheel clean)
  await js(`document.querySelector('[data-dock-tab="task"]').click()`);
  await clickAct('book-correct');
  await clickAct('next');
  await delay(200);
  await clickAct('goal0');
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await until(() => js(`window.innerWidth === 390 && document.documentElement.dataset.layout === 'mobile'`), 'mobile 390 layout', 8000);
  await delay(200);

  const s2 = await js(`window.shopRouteShift()`);
  const mobBefore = await js(`(()=>{window.scrollTo({top:360,behavior:'instant'});return window.scrollY})()`);
  await clickAct('pack-' + s2.order.items[0].product);
  await delay(80);
  const mobAfter = await js(`window.scrollY`);
  assert.ok(Math.abs(mobAfter - mobBefore) <= 2, `Mobile window.scrollY jumped on fruit click: ${mobBefore} -> ${mobAfter}`);
  const mobOverflow = await js(`document.documentElement.scrollWidth - window.innerWidth`);
  assert.ok(mobOverflow <= 0, `Mobile horizontal overflow: ${mobOverflow}`);
  await shot('03-mobile-390-scrolled-dark');

  assert.deepEqual(errors, [], `Console errors: ${JSON.stringify(errors)}`);
  assert.deepEqual(failedRequests, [], `Failed HTTP requests: ${JSON.stringify(failedRequests)}`);
  console.log('Scroll UX & Main Menu 3D Lock verification passed across desktop Light/Dark and 390px mobile.');
} finally {
  ws?.close();
  browser.kill();
  server?.kill();
}
