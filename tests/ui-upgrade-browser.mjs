// Browser verification for Light/Dark Mode, 3D theme sync, right-side collapsible drawer, sticky footer, pill stepper, and screenshots. Node 22+.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {findSpanningTree} from '../mjs/shift-ai.mjs';

const externalUrl = process.env.SHOP_ROUTE_URL;
const dir = fileURLToPath(new URL('../', import.meta.url));
const out = join(dir, 'tests', 'evidence', 'ui-upgrade');
mkdirSync(out, {recursive: true});
const profile = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'shop-route-ui-upgrade-'));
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
  const clickAct = id => js(`(()=>{const e=document.querySelector('[data-act="${id}"]');if(!e||e.disabled)throw Error('Unavailable: ${id}');e.click();return true})()`);
  const shot = async name => {
    const r = await call('Page.captureScreenshot', {format: 'png'});
    writeFileSync(join(out, name + '.png'), Buffer.from(r.data, 'base64'));
  };

  await Promise.all(['Runtime.enable', 'Page.enable'].map(m => call(m)));
  await call('Emulation.setDeviceMetricsOverride', {width: 1280, height: 840, deviceScaleFactor: 1, mobile: false});
  await call('Page.navigate', {url});
  await until(async () => {
    if (errors.length) throw Error(errors.join('\n'));
    return await js('window.shopRouteScene?.().meshes > 0 && !!window.shopRouteTheme');
  }, '3D scene & theme controller loaded', 120000);

  // 1. Verify initial OS theme detection + 1-click toggle, persistence & 3D sky sync
  const initialTheme = await js(`document.documentElement.dataset.theme`);
  assert.ok(initialTheme === 'dark' || initialTheme === 'light', `Unexpected initial theme: ${initialTheme}`);
  if (initialTheme === 'dark') {
    await js(`document.querySelector('#theme-toggle').click()`);
    await delay(100);
    assert.equal(await js(`document.documentElement.dataset.theme`), 'light');
  }
  await js(`document.querySelector('#theme-toggle').click()`);
  await delay(150);
  const darkMenu = await js(`(()=>{
    const cs = getComputedStyle(document.documentElement);
    return {
      theme: document.documentElement.dataset.theme,
      meta: document.querySelector('meta[name="theme-color"]').content,
      stored: localStorage.getItem('shop-route-theme'),
      worldTheme: window.shopRouteScene().theme,
      bgCanvas: getComputedStyle(document.body).backgroundColor,
      accentTeal: cs.getPropertyValue('--accent-teal').trim().toLowerCase(),
      accentTealText: cs.getPropertyValue('--accent-teal-text').trim().toLowerCase(),
      accentPrimary: cs.getPropertyValue('--accent-primary').trim().toLowerCase(),
      themeBtnBg: getComputedStyle(document.querySelector('#theme-toggle')).backgroundColor,
      langSwitchVisible: !document.querySelector('#home-lang-switch').hidden && document.querySelector('#home-lang-switch').getBoundingClientRect().height >= 44
    };
  })()`);
  assert.equal(darkMenu.theme, 'dark');
  assert.equal(darkMenu.meta, '#141210');
  assert.equal(darkMenu.stored, 'dark');
  assert.equal(darkMenu.worldTheme, 'dark');
  assert.equal(darkMenu.bgCanvas, 'rgb(20, 18, 16)');
  assert.equal(darkMenu.accentTeal, '#226b59');
  assert.equal(darkMenu.accentTealText, '#63c5a9');
  assert.equal(darkMenu.accentPrimary, '#bd5322');
  assert.equal(darkMenu.themeBtnBg, 'rgb(38, 34, 31)');
  assert.equal(darkMenu.langSwitchVisible, true, 'BM/EN switcher must be visible on Main Menu');
  await shot('01-desktop-dark-menu');

  // Verify Main Menu BM/EN language switcher toggles immediately, persists across reload, and hides in-game
  await js(`document.querySelector('#home-lang-en').click()`);
  assert.equal(await js(`document.querySelector('#home-title').textContent`), 'Main menu');
  assert.equal(await js(`localStorage.getItem('shop-route-lang')`), 'en');
  await call('Page.reload', {});
  await until(() => js('window.shopRouteScene?.().meshes > 0 && !!window.shopRouteTheme'), 'reload after EN switch', 120000);
  assert.equal(await js(`document.querySelector('#home-title').textContent`), 'Main menu');
  assert.equal(await js(`document.querySelector('#home-lang-en').getAttribute('aria-pressed')`), 'true');
  await js(`document.querySelector('#home-lang-bm').click()`);
  assert.equal(await js(`document.querySelector('#home-title').textContent`), 'Menu utama');

  // 2. Start shift -> Desktop Dark Mode Right Drawer Expanded, sticky head/foot, no h2 outline
  await js(`document.querySelector('#start-shift').click()`);
  await delay(250);
  const darkShift = await js(`({
    headH: document.querySelector('#panel .panel-head').getBoundingClientRect().height,
    footH: document.querySelector('#panel .panel-foot').getBoundingClientRect().height,
    panelW: document.querySelector('#panel').getBoundingClientRect().width,
    panelToggleVisible: getComputedStyle(document.querySelector('#panel-toggle')).display,
    h2OutlineStyle: getComputedStyle(document.querySelector('#panel h2')).outlineStyle,
    h2FocusVisible: document.querySelector('#panel h2').matches(':focus-visible'),
    homeLangHidden: document.querySelector('#home-lang-switch').hidden && document.querySelector('#home-lang-switch').getBoundingClientRect().height === 0
  })`);
  assert.ok(darkShift.panelW >= 430, `Right panel width must be >= 430px, got ${darkShift.panelW}`);
  assert.ok(darkShift.headH > 30 && darkShift.footH > 30, 'Sticky head and foot must render');
  assert.notEqual(darkShift.panelToggleVisible, 'none');
  assert.equal(darkShift.h2OutlineStyle, 'none', 'Programmatic h2 focus must not display outline box');
  assert.equal(darkShift.homeLangHidden, true, 'Main Menu language switcher must stay hidden during active gameplay');
  await shot('02-desktop-dark-shift-expanded');

  // 3. Collapse Right Panel via ']' shortcut & verify Full-Screen 3D canvas expansion + expand back
  await call('Input.dispatchKeyEvent', {type: 'keyDown', key: ']', code: 'BracketRight'});
  await call('Input.dispatchKeyEvent', {type: 'keyUp', key: ']', code: 'BracketRight'});
  await until(() => js(`document.querySelector('#panel').getBoundingClientRect().width <= 2 && document.querySelector('#stage canvas').getBoundingClientRect().width >= 1270`), 'panel collapse transition', 5000);
  const collapsed = await js(`({
    collapsed: window.shopRouteTheme().panelCollapsed,
    expandedAttr: document.querySelector('#panel-toggle').getAttribute('aria-expanded'),
    panelW: document.querySelector('#panel').getBoundingClientRect().width,
    canvasW: document.querySelector('#stage canvas').getBoundingClientRect().width
  })`);
  assert.equal(collapsed.collapsed, true);
  assert.equal(collapsed.expandedAttr, 'false');
  assert.ok(collapsed.panelW <= 2, `Collapsed panel should be 0px, got ${collapsed.panelW}`);
  assert.ok(collapsed.canvasW >= 1270, `3D canvas should fill ~100% viewport width when collapsed, got ${collapsed.canvasW}`);
  await shot('03-desktop-dark-shift-collapsed-3d');

  // Re-open with #panel-toggle click
  await js(`document.querySelector('#panel-toggle').click()`);
  await until(() => js(`document.querySelector('#panel').getBoundingClientRect().width >= 430`), 'panel expand transition', 5000);
  assert.equal(await js(`window.shopRouteTheme().panelCollapsed`), false);
  assert.ok(await js(`document.querySelector('#panel').getBoundingClientRect().width >= 430`));

  // 4. Advance to Route Stage 03 in Dark Mode -> inspect 2D SVG map, pill stepper checkmarks, sticky Dispatch/Undo bar
  await clickAct('goal0');
  const day1 = await js(`window.shopRouteShift()`);
  for (const item of day1.order.items) {
    for (let q = 0; q < item.qty; q++) await clickAct('pack-' + item.product);
  }
  await clickAct('budget-correct');
  await clickAct('seal');
  await delay(300);
  const firstHop = day1.map.optimal.path[1];
  await clickAct('node-' + firstHop);
  const routeCheck = await js(`({
    phase: document.querySelector('#panel').dataset.phase,
    doneCount: document.querySelectorAll('#steps li.done').length,
    activeText: document.querySelector('#steps li.active')?.textContent,
    driveTop: document.querySelector('[data-act="drive"]').getBoundingClientRect().top,
    footTop: document.querySelector('#panel .panel-foot').getBoundingClientRect().top,
    mapBg: getComputedStyle(document.querySelector('.route-2d')).backgroundColor
  })`);
  assert.equal(routeCheck.phase, 'route');
  assert.equal(routeCheck.doneCount, 2, 'Goal and Pack steps must carry .done checkmark class');
  assert.ok(routeCheck.driveTop >= routeCheck.footTop && routeCheck.driveTop < 840, 'Dispatch CTA must sit inside sticky footer');
  await shot('04-desktop-dark-route-2d-svg');

  // 5. Open Settings inside Right-Side Dock & verify inline Audio controls work cleanly
  await js(`document.querySelector('[data-dock-tab="settings"]').click()`);
  await delay(150);
  assert.equal(await js(`window.shopRouteTheme().dockTab`), 'settings');
  assert.ok(await js(`!!document.querySelector('#dock-audio-mount [data-audio-range="master"]')`));
  await shot('05-desktop-dark-right-dock-settings');

  // 6. Switch to Guide inside Right-Side Dock side-by-side with 3D town map
  await js(`document.querySelector('[data-dock-tab="guide"]').click()`);
  await delay(200);
  assert.equal(await js(`window.shopRouteTheme().dockTab`), 'guide');
  assert.ok(await js(`!!document.querySelector('.dock-guide-img')`));
  await shot('06-desktop-dark-right-dock-guide');

  // Return to Task tab, switch to Refined Light Mode for visual comparison
  await js(`document.querySelector('[data-dock-tab="task"]').click()`);
  await js(`document.querySelector('#theme-toggle').click()`);
  await delay(250);
  assert.equal(await js(`document.documentElement.dataset.theme`), 'light');
  assert.equal(await js(`window.shopRouteScene().theme`), 'light');
  await shot('07-desktop-light-shift');

  // 8. Switch back to Dark Mode & inspect Mobile 390x844
  await js(`document.querySelector('#theme-toggle').click()`);
  await call('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 1, mobile: true});
  await until(() => js(`window.innerWidth === 390 && document.documentElement.dataset.layout === 'mobile'`), 'mobile 390 dark layout', 8000);
  await delay(250);
  const mobileDark = await js(`({
    theme: document.documentElement.dataset.theme,
    overflow: document.documentElement.scrollWidth - innerWidth,
    badTargets: Array.from(document.querySelectorAll('button:not([hidden]), summary')).filter(el => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (r.width < 43.5 || r.height < 43.5);
    }).map(el => el.id || el.textContent.trim().slice(0, 20))
  })`);
  assert.equal(mobileDark.theme, 'dark');
  assert.ok(mobileDark.overflow <= 0, `Mobile Dark Mode horizontal overflow: ${mobileDark.overflow}`);
  assert.deepEqual(mobileDark.badTargets, [], `Mobile buttons < 44px: ${JSON.stringify(mobileDark.badTargets)}`);
  await shot('08-mobile-390-dark');

  // 9. Complete Day 1 -> click Next Shift -> verify shopOpen bell SFX & Day 2 animated banner
  await call('Emulation.setDeviceMetricsOverride', {width: 1280, height: 840, deviceScaleFactor: 1, mobile: false});
  await until(() => js(`window.innerWidth === 1280 && document.documentElement.dataset.layout === 'desktop'`), 'back to desktop layout', 8000);
  if (await js(`window.shopRouteShift().path.length > 1`)) await clickAct('undo');
  for (const n of day1.map.optimal.path.slice(1)) await clickAct('node-' + n);
  await clickAct('drive');
  await until(() => js(`document.querySelector('#panel')?.dataset.phase === 'graphAudit'`), 'graphAudit phase after drive', 90000);
  await js(`(()=>{const exp=${JSON.stringify(day1.auditPuzzle.expected)};for(const [k,v] of Object.entries(exp)){const el=document.querySelector('[data-audit-ans="'+k+'"]');el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}))}})()`);
  await clickAct('check-audit');
  await until(() => js(`document.querySelector('#panel')?.dataset.phase === 'subgraph'`), 'subgraph phase', 15000);
  for (const i of day1.subgraphPuzzle.expectedIds) await clickAct('sg-edge-' + i);
  await clickAct('check-subgraph');
  await until(() => js(`document.querySelector('#panel')?.dataset.phase === 'tree'`), 'tree phase after subgraph', 15000);
  for (const edgeIdx of findSpanningTree(day1.map)) await clickAct('edge-' + edgeIdx);
  await clickAct('tree');
  await clickAct('book-correct');
  await clickAct('book-correct');
  assert.equal(await js(`document.querySelector('#panel')?.dataset.phase`), 'result');
  await clickAct('next');
  await delay(350);
  const day2Banner = await js(`({
    day: window.shopRouteShift().day,
    sfx: window.shopRouteAudio().lastSfx,
    banner: window.shopRouteBanner()
  })`);
  assert.equal(day2Banner.day, 2);
  assert.equal(day2Banner.sfx, 'shopOpen');
  assert.equal(day2Banner.banner.visible, true);
  assert.match(day2Banner.banner.text, /Hari 2.*Syif 2/);
  await shot('09-day2-shift-banner');
  await until(() => js(`!window.shopRouteBanner().visible`), 'Day 2 banner auto-dismiss', 5000);

  assert.deepEqual(errors, []);
  console.log('UI upgrade verification passed across Light/Dark themes, collapsible right drawer, pill stepper, right-dock tabs, and 390px mobile.');
} finally {
  ws?.close();
  browser.kill();
  server?.kill();
}
