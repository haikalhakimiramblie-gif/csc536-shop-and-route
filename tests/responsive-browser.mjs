// Responsive browser checks for Mobile, Tablet Portrait, Tablet Landscape, and manual Display Mode switcher. Node 22+.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const externalUrl = process.env.SHOP_ROUTE_URL;
const dir = fileURLToPath(new URL('../', import.meta.url));
const out = join(dir, 'tests', 'evidence', 'responsive');
mkdirSync(out, {recursive: true});
const profile = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'shop-route-resp-'));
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
    '--window-size=1440,950',
    'about:blank'
  ],
  {stdio: 'ignore'}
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
    } else if (m.method === 'Network.responseReceived') {
      const r = m.params.response;
      if (r.url.startsWith(url) && r.status >= 400) failedRequests.push([r.url, r.status]);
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
  const setViewport = async (width, height, mobile) => {
    const expectedAutoLayout = width <= 640 ? 'mobile' : width <= 960 ? 'tablet' : 'desktop';
    await call('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile});
    try {
      await until(() => js(`window.innerWidth === ${width} && (document.documentElement.dataset.viewMode !== 'auto' || document.documentElement.dataset.layout === '${expectedAutoLayout}')`), `viewport ${width}x${height}`, 12000);
    } catch (err) {
      const state = await js(`({iw:window.innerWidth, cw:document.documentElement.clientWidth, mode:document.documentElement.dataset.viewMode, layout:document.documentElement.dataset.layout})`);
      throw Error(`${err.message} (state=${JSON.stringify(state)})`);
    }
    await delay(150);
  };
  const shot = async name => {
    const r = await call('Page.captureScreenshot', {format: 'png'});
    writeFileSync(join(out, name + '.png'), Buffer.from(r.data, 'base64'));
  };
  const assertNoOverflow = async (label, selector = null) => {
    const info = await js(`(()=>{
      const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
      const el = ${selector ? `document.querySelector(${JSON.stringify(selector)})` : 'null'};
      const elOverflow = el ? (el.scrollWidth - el.clientWidth) : 0;
      return {docOverflow, elOverflow, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth};
    })()`);
    assert.ok(info.docOverflow <= 0, `${label}: horizontal overflow docOverflow=${info.docOverflow} (${info.scrollWidth} > ${info.innerWidth})`);
    assert.ok(info.elOverflow <= 0, `${label}: container ${selector} overflow=${info.elOverflow}`);
  };
  const assertTouchTargets = async (label, containerSelector = 'body') => {
    const bad = await js(`(()=>{
      const root = document.querySelector(${JSON.stringify(containerSelector)}) || document.body;
      const items = Array.from(root.querySelectorAll('button, input:not([type="radio"]):not([type="checkbox"]), summary'));
      const failures = [];
      for (const el of items) {
        if (el.closest('[hidden]') || el.hidden) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.height < 43.5 || r.width < 43.5) {
          failures.push({tag: el.tagName, id: el.id, act: el.dataset?.act || el.dataset?.ad || el.dataset?.d || el.dataset?.book || '', w: Math.round(r.width), h: Math.round(r.height), text: (el.textContent || '').trim().slice(0, 24)});
        }
      }
      return failures;
    })()`);
    assert.deepEqual(bad, [], `${label}: touch targets smaller than 44px: ${JSON.stringify(bad)}`);
  };

  await Promise.all(['Runtime.enable', 'Page.enable', 'Network.enable'].map(m => call(m)));
  await setViewport(1280, 840, false);
  await call('Page.navigate', {url});
  await until(async () => {
    if (errors.length) throw Error(errors.join('\n'));
    return await js('window.shopRouteScene?.().meshes > 0');
  }, '3D scene loaded', 120000);

  // 1. Display Mode Switcher & Persistence (via unified #home-settings / #game-menu)
  assert.ok(await js(`!!document.querySelector('#view-mode')`), 'Missing #view-mode toggle button');
  await js(`document.querySelector('#home-settings').click()`);
  assert.ok(await js(`!!document.querySelector('#game-menu[open]')`));
  assert.equal(await js(`document.documentElement.dataset.viewMode`), 'auto');
  assert.equal(await js(`document.documentElement.dataset.layout`), 'desktop');
  assert.match(await js(`document.querySelector('#view-mode').textContent`), /Paparan: Auto/);

  await js(`document.querySelector('#view-mode').click()`);
  assert.equal(await js(`document.documentElement.dataset.viewMode`), 'tablet');
  assert.equal(await js(`document.documentElement.dataset.layout`), 'tablet');
  assert.match(await js(`document.querySelector('#view-mode').textContent`), /Mod Tablet/);

  await js(`document.querySelector('#view-mode').click()`);
  assert.equal(await js(`document.documentElement.dataset.viewMode`), 'mobile');
  assert.equal(await js(`document.documentElement.dataset.layout`), 'mobile');
  assert.match(await js(`document.querySelector('#view-mode').textContent`), /Mod Mudah Alih/);
  await js(`document.querySelector('#lang').click()`);
  assert.match(await js(`document.querySelector('#view-mode').textContent`), /Mobile mode/);
  await js(`document.querySelector('#lang').click()`);
  await js(`document.querySelector('#menu-close').click()`);
  await delay(250);
  await shot('desktop-manual-mobile-mode');

  await js(`window.__respBeforeReload = true`);
  await call('Page.reload', {});
  await delay(500);
  await until(async () => {
    if (errors.length) throw Error('Reload errors: ' + errors.join('\n'));
    return await js(`!window.__respBeforeReload && !!document.querySelector('#view-mode')?.textContent && window.shopRouteScene?.().meshes > 0`);
  }, 'reload with persisted viewMode', 60000);
  assert.equal(await js(`document.documentElement.dataset.viewMode`), 'mobile');
  assert.equal(await js(`document.documentElement.dataset.layout`), 'mobile');

  await js(`document.querySelector('#home-settings').click()`);
  await js(`document.querySelector('#view-mode').click()`);
  await js(`document.querySelector('#menu-close').click()`);
  assert.equal(await js(`document.documentElement.dataset.viewMode`), 'auto');
  assert.equal(await js(`document.documentElement.dataset.layout`), 'desktop');

  // 2. Phone Small (360x740)
  await setViewport(360, 740, true);
  assert.equal(await js(`document.documentElement.dataset.layout`), 'mobile');
  await assertNoOverflow('360px main menu');
  await assertTouchTargets('360px main menu');

  // 3. Phone Standard (390x844)
  await setViewport(390, 844, true);
  assert.equal(await js(`document.documentElement.dataset.layout`), 'mobile');
  await assertNoOverflow('390px main menu');
  await assertTouchTargets('390px main menu');
  assert.ok(await js(`(()=>{const b=document.querySelector('.menu-board').getBoundingClientRect();return Math.abs(b.left+b.width/2-document.documentElement.clientWidth/2)<3})()`), '390px menu board centered');
  await shot('mobile-390-menu');

  // 3a. Login modal on 390px
  await js(`document.querySelector('#login').click()`);
  await delay(200);
  await assertNoOverflow('390px login dialog', '.account-dialog[open]');
  await assertTouchTargets('390px login dialog', '.account-dialog[open]');
  assert.ok(await js(`parseFloat(getComputedStyle(document.querySelector('.account-dialog input')).fontSize) >= 16`), 'login input font-size >= 16px to prevent mobile zoom');
  await js(`document.querySelector('.account-dialog .cancel').click()`);

  // 3b. Guided shift on 390px + 3D stage collapse/expand
  await js(`document.querySelector('#start-shift').click()`);
  await delay(250);
  await assertNoOverflow('390px guided goal');
  await assertTouchTargets('390px guided goal');
  await shot('mobile-390-shift');

  assert.ok(await js(`!!document.querySelector('#toggle-scene')`), 'Missing #toggle-scene toggle');
  const stageBefore = await js(`document.querySelector('#stage').getBoundingClientRect().height`);
  assert.ok(stageBefore > 120, `390px stage height should be > 120, got ${stageBefore}`);

  await js(`document.querySelector('#toggle-scene').click()`);
  await delay(200);
  const stageCollapsed = await js(`({h: document.querySelector('#stage').getBoundingClientRect().height, expanded: document.querySelector('#toggle-scene').getAttribute('aria-expanded'), choiceTop: document.querySelector('#panel [data-act="goal0"]').getBoundingClientRect().top})`);
  assert.equal(stageCollapsed.h, 0, 'Collapsed 3D stage must take 0px height');
  assert.equal(stageCollapsed.expanded, 'false');
  assert.ok(stageCollapsed.choiceTop < 844, `Primary choice should sit cleanly above fold when 3D collapsed (top=${stageCollapsed.choiceTop})`);
  await shot('mobile-390-shift-collapsed-3d');

  await js(`document.querySelector('#toggle-scene').click()`);
  await delay(250);
  const stageRestored = await js(`({h: document.querySelector('#stage').getBoundingClientRect().height, canvasW: document.querySelector('#stage canvas')?.getBoundingClientRect().width || 0, expanded: document.querySelector('#toggle-scene').getAttribute('aria-expanded')})`);
  assert.ok(stageRestored.h > 120, 'Expanded stage must restore height');
  assert.ok(stageRestored.canvasW > 200, 'Expanded WebGL canvas must re-fit width');
  assert.equal(stageRestored.expanded, 'true');

  // Advance to Order & Route on 390px
  await js(`document.querySelector('[data-act="goal0"]').click()`);
  await delay(150);
  await assertNoOverflow('390px order stage');
  await assertTouchTargets('390px order stage');
  const orderItems = await js(`window.shopRouteShift().order.items`);
  for (const item of orderItems) {
    for (let q = 0; q < item.qty; q++) await js(`document.querySelector('[data-act="pack-${item.product}"]').click()`);
  }
  await js(`document.querySelector('[data-act="budget-correct"]').click()`);
  await js(`document.querySelector('[data-act="seal"]').click()`);
  await delay(250);
  assert.equal(await js(`document.querySelector('#panel').dataset.phase`), 'route');
  await assertNoOverflow('390px route stage');
  await assertTouchTargets('390px route stage');
  await shot('mobile-390-route');

  // Return to menu for modal checks on 390px
  await js(`document.querySelector('#to-menu').click()`);
  await delay(150);

  // Fieldbook full-sheet on 390px
  await js(`document.querySelector('#home-guide').click()`);
  await delay(200);
  assert.ok(await js(`document.querySelector('#fieldbook[open]').getBoundingClientRect().width >= window.innerWidth - 1`), 'Fieldbook should open edge-to-edge on 390px');
  await assertNoOverflow('390px fieldbook', '#fieldbook[open]');
  await assertTouchTargets('390px fieldbook', '#fieldbook[open]');
  await js(`document.querySelector('#fieldbook [data-book="close"]').click()`);

  // Dispatch challenge full-sheet on 390px
  await js(`document.querySelector('#chapter-mission').click()`);
  await delay(200);
  assert.ok(await js(`document.querySelector('.dispatch-desk[open]').getBoundingClientRect().width >= window.innerWidth - 1`), 'Dispatch dialog should open edge-to-edge on 390px');
  await assertNoOverflow('390px dispatch dialog', '.dispatch-desk[open]');
  await assertTouchTargets('390px dispatch dialog', '.dispatch-desk[open]');
  await shot('mobile-390-dispatch');
  await js(`document.querySelector('.dispatch-desk [data-d="close"]').click()`);

  // Adaptive practice full-sheet on 390px
  await js(`document.querySelector('#adaptive-practice').click()`);
  await delay(200);
  assert.ok(await js(`document.querySelector('.adaptive-desk[open]').getBoundingClientRect().width >= window.innerWidth - 1`), 'Adaptive dialog should open edge-to-edge on 390px');
  await assertNoOverflow('390px adaptive dialog', '.adaptive-desk[open]');
  await assertTouchTargets('390px adaptive dialog', '.adaptive-desk[open]');
  assert.ok(await js(`parseFloat(getComputedStyle(document.querySelector('.adaptive-desk input')).fontSize) >= 16`), 'Adaptive input font-size >= 16px');
  await shot('mobile-390-adaptive');
  await js(`document.querySelector('.adaptive-desk [data-ad="close"]').click()`);

  // 4. Tablet Portrait (768x1024)
  await setViewport(768, 1024, true);
  assert.equal(await js(`document.documentElement.dataset.layout`), 'tablet');
  await assertNoOverflow('768px main menu');
  await assertTouchTargets('768px main menu');
  await shot('tablet-768-menu');

  // Adaptive dialog on 768px
  await js(`document.querySelector('#adaptive-practice').click()`);
  await delay(200);
  await assertNoOverflow('768px adaptive dialog', '.adaptive-desk[open]');
  await assertTouchTargets('768px adaptive dialog', '.adaptive-desk[open]');
  await shot('tablet-768-adaptive');
  await js(`document.querySelector('.adaptive-desk [data-ad="close"]').click()`);

  // Guided shift (route phase) on 768px — verify stacked full-width panel
  await js(`document.querySelector('#start-shift').click()`);
  await delay(250);
  const tabletPanelWidth = await js(`document.querySelector('#panel').getBoundingClientRect().width`);
  assert.ok(tabletPanelWidth > 620, `768px tablet portrait should stack panel full-width (> 620px), got ${tabletPanelWidth}`);
  await assertNoOverflow('768px route stage');
  await assertTouchTargets('768px route stage');
  await shot('tablet-768-shift');

  // 5. Tablet Landscape (1024x768)
  await setViewport(1024, 768, true);
  assert.equal(await js(`document.documentElement.dataset.layout`), 'desktop');
  await assertNoOverflow('1024px route stage');
  await assertTouchTargets('1024px route stage');
  const landscapeCols = await js(`({counter: getComputedStyle(document.querySelector('.counter')).display, stageW: document.querySelector('figure')?.getBoundingClientRect().width, panelW: document.querySelector('#panel').getBoundingClientRect().width})`);
  assert.equal(landscapeCols.counter, 'grid');
  assert.ok(landscapeCols.panelW > 420 && landscapeCols.stageW > 420, `1024px landscape split expects balanced columns: ${JSON.stringify(landscapeCols)}`);
  await shot('tablet-1024-shift');

  assert.deepEqual(errors, [], `Console/runtime errors: ${JSON.stringify(errors)}`);
  assert.deepEqual(failedRequests, [], `Failed HTTP requests: ${JSON.stringify(failedRequests)}`);
  console.log('Responsive browser verification passed across 360x740, 390x844, 768x1024, 1024x768, and manual mode switcher.');
} finally {
  ws?.close();
  browser.kill();
  server?.kill();
}
