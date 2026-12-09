// Browser verification for the full-screen HUD, Escape Game Menu, and unified Settings overlay. Node 22+.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const externalUrl = process.env.SHOP_ROUTE_URL;
const dir = fileURLToPath(new URL('../', import.meta.url));
const out = join(dir, 'tests', 'evidence', 'hud');
mkdirSync(out, {recursive: true});
const profile = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'shop-route-hud-'));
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
  const esc = async () => {
    await call('Input.dispatchKeyEvent', {type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});
    await call('Input.dispatchKeyEvent', {type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});
    await delay(150);
  };
  const shot = async name => {
    const r = await call('Page.captureScreenshot', {format: 'png'});
    writeFileSync(join(out, name + '.png'), Buffer.from(r.data, 'base64'));
  };

  await Promise.all(['Runtime.enable', 'Page.enable'].map(m => call(m)));
  await call('Emulation.setDeviceMetricsOverride', {width: 1280, height: 840, deviceScaleFactor: 1, mobile: false});
  await call('Page.navigate', {url});
  await until(async () => {
    if (errors.length) throw Error(errors.join('\n'));
    return await js('window.shopRouteScene?.().meshes > 0 && !!window.shopRouteMenu');
  }, '3D scene & game menu loaded', 120000);

  // 1. Minimal header & Main Menu #home-settings verification
  const headerInfo = await js(`({
    navButtons: Array.from(document.querySelectorAll('header nav button')).map(b => b.id),
    footerDisplay: getComputedStyle(document.querySelector('body > footer')).display,
    hasHomeSettings: !!document.querySelector('.menu-board #home-settings'),
    menuH: document.querySelector('header').getBoundingClientRect().height
  })`);
  assert.deepEqual(headerInfo.navButtons, ['theme-toggle', 'game-menu-btn'], 'Header must contain only the theme toggle and unified menu button');
  assert.equal(headerInfo.footerDisplay, 'none', 'Bottom footer bar must be hidden for full-screen viewport');
  assert.equal(headerInfo.hasHomeSettings, true, 'Main menu card must have #home-settings button');
  assert.ok(headerInfo.menuH <= 64, `HUD header should stay slim (<= 64px), got ${headerInfo.menuH}`);
  await shot('desktop-menu');

  // 2. Main Menu #home-settings opens directly into Settings tab
  await js(`document.querySelector('#home-settings').click()`);
  assert.deepEqual(await js(`window.shopRouteMenu()`), {open: true, tab: 'settings', fullscreen: false});
  assert.ok(await js(`!!document.querySelector('#lang') && !!document.querySelector('#view-mode') && !!document.querySelector('#audio-btn') && !!document.querySelector('[data-audio-range="master"]')`));
  await shot('desktop-settings');

  // Esc closes Settings menu back cleanly
  await esc();
  assert.equal(await js(`window.shopRouteMenu().open`), false);

  // 3. Yield to other open dialogs (#fieldbook): Esc closes #fieldbook without opening #game-menu
  await js(`document.querySelector('#home-guide').click()`);
  assert.ok(await js(`!!document.querySelector('#fieldbook[open]')`));
  await esc();
  assert.equal(await js(`!!document.querySelector('#fieldbook[open]')`), false);
  assert.equal(await js(`window.shopRouteMenu().open`), false, 'Closing fieldbook with Esc must NOT pop open #game-menu');

  // 4. Full-screen desktop gameplay + Esc Pause Menu
  await js(`document.querySelector('#start-shift').click()`);
  await delay(250);
  const gameLayout = await js(`({
    phase: document.querySelector('#panel')?.dataset.phase,
    scrollH: document.documentElement.scrollHeight,
    innerH: window.innerHeight,
    stageH: document.querySelector('#stage').getBoundingClientRect().height
  })`);
  assert.equal(gameLayout.phase, 'goal');
  assert.ok(gameLayout.scrollH <= gameLayout.innerH + 2, `Full-screen desktop gameplay should fit within viewport (${gameLayout.scrollH} vs ${gameLayout.innerH})`);
  assert.ok(gameLayout.stageH > 500, `3D stage should fill full desktop height, got ${gameLayout.stageH}`);
  await shot('desktop-game-fullscreen');

  // Press Escape in-game -> opens Pause Menu with Resume, Settings, Fullscreen, How to play, Restart, Main menu, Login
  await esc();
  const pauseState = await js(`({
    menu: window.shopRouteMenu(),
    hasResume: !document.querySelector('#menu-resume').hidden,
    hasRestart: !document.querySelector('#restart').hidden,
    hasToMenu: !document.querySelector('#to-menu').hidden,
    hasHelp: !document.querySelector('#help').hidden,
    hasLogin: !document.querySelector('#menu-login').hidden
  })`);
  assert.equal(pauseState.menu.open, true);
  assert.equal(pauseState.menu.tab, 'menu');
  assert.equal(pauseState.hasResume, true);
  assert.equal(pauseState.hasRestart, true);
  assert.equal(pauseState.hasToMenu, true);
  assert.equal(pauseState.hasHelp, true);
  assert.equal(pauseState.hasLogin, true);
  await shot('desktop-pause-menu');

  // Resume closes menu cleanly
  await js(`document.querySelector('#menu-resume').click()`);
  assert.equal(await js(`window.shopRouteMenu().open`), false);

  // Switch to Settings via #game-menu-btn -> Settings -> Toggle 3D -> Back -> Main menu
  await js(`document.querySelector('#game-menu-btn').click()`);
  await js(`document.querySelector('#menu-tab-settings').click()`);
  assert.equal(await js(`window.shopRouteMenu().tab`), 'settings');
  await js(`document.querySelector('#settings-3d-btn').click()`);
  assert.equal(await js(`window.shopRouteViewMode().sceneCollapsed`), true);
  await js(`document.querySelector('#settings-3d-btn').click()`);
  assert.equal(await js(`window.shopRouteViewMode().sceneCollapsed`), false);
  await js(`document.querySelector('#menu-back').click()`);
  assert.equal(await js(`window.shopRouteMenu().tab`), 'menu');

  // 5. Mobile 390x844 full-screen HUD + Settings check
  await js(`document.querySelector('#menu-close').click()`);
  await call('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 1, mobile: true});
  await until(() => js(`window.innerWidth === 390 && document.documentElement.dataset.layout === 'mobile'`), 'mobile 390 layout', 8000);
  await delay(200);
  const mobileHud = await js(`({
    overflow: document.documentElement.scrollWidth - innerWidth,
    headerH: document.querySelector('header').getBoundingClientRect().height
  })`);
  assert.ok(mobileHud.overflow <= 0, `Mobile HUD overflow: ${mobileHud.overflow}`);
  assert.ok(mobileHud.headerH <= 62, `Mobile slim HUD header should be <= 62px, got ${mobileHud.headerH}`);
  await shot('mobile-390-game-hud');

  await js(`document.querySelector('#game-menu-btn').click()`);
  await js(`document.querySelector('#menu-tab-settings').click()`);
  await delay(200);
  const mobileMenu = await js(`(()=>{const d=document.querySelector('#game-menu[open]');return {w:d.getBoundingClientRect().width,sw:d.scrollWidth,cw:d.clientWidth}})()`);
  assert.ok(mobileMenu.w >= 389 && mobileMenu.sw <= mobileMenu.cw, `Mobile Settings dialog overflow/width issue: ${JSON.stringify(mobileMenu)}`);
  await shot('mobile-390-settings');
  await js(`document.querySelector('#menu-close').click()`);

  assert.deepEqual(errors, []);
  console.log('Full-screen HUD & Escape game menu verification passed across desktop and 390x844 mobile.');
} finally {
  ws?.close();
  browser.kill();
  server?.kill();
}
