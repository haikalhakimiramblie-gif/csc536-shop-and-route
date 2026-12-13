// Browser verification for cozy MP3 background music, volume/mute settings + persistence, and interactive SFX. Node 22+.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const externalUrl = process.env.SHOP_ROUTE_URL;
const dir = fileURLToPath(new URL('../', import.meta.url));
const profile = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'shop-route-audio-'));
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

  // 1. Verify MP3 asset served cleanly with audio/mpeg MIME header
  const mp3Res = await fetch(new URL('./assets/audio/andriih-cozy-soulful-music-599220.mp3', url));
  assert.equal(mp3Res.status, 200);
  assert.match(mp3Res.headers.get('content-type') || '', /^audio\/mpeg/i);
  const mp3Buf = await mp3Res.arrayBuffer();
  assert.ok(mp3Buf.byteLength > 1000000, 'Expected cozy MP3 file > 1 MB');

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

  await Promise.all(['Runtime.enable', 'Page.enable'].map(m => call(m)));
  await call('Emulation.setDeviceMetricsOverride', {width: 1280, height: 840, deviceScaleFactor: 1, mobile: false});
  await call('Page.navigate', {url});
  await until(async () => {
    if (errors.length) throw Error(errors.join('\n'));
    return await js('window.shopRouteScene?.().meshes > 0 && !!window.shopRouteAudio');
  }, '3D scene & audio loaded', 120000);

  // 2. Open unified Settings from Main menu -> verify #audio-btn bilingual labels & touch target size
  await js(`document.querySelector('#home-settings').click()`);
  assert.ok(await js(`!!document.querySelector('#game-menu[open]')`), 'Game menu Settings tab should open from #home-settings');
  const btnRect = await js(`(()=>{const b=document.querySelector('#audio-btn').getBoundingClientRect();return {w:b.width,h:b.height,text:document.querySelector('#audio-btn').textContent}})()`);
  assert.ok(btnRect.w >= 44 && btnRect.h >= 44, `Audio button too small: ${JSON.stringify(btnRect)}`);
  assert.equal(btnRect.text, 'Bunyi');
  await js(`document.querySelector('#lang').click()`);
  assert.equal(await js(`document.querySelector('#audio-btn').textContent`), 'Audio');
  await js(`document.querySelector('#lang').click()`);
  assert.equal(await js(`document.querySelector('#audio-btn').textContent`), 'Bunyi');

  // 2b. Verify smooth hold-and-drag sliding on range input without DOM teardown
  const dragRect = await js(`(()=>{
    const el = document.querySelector('[data-audio-range="master"]');
    el.scrollIntoView({block: 'center'});
    window.__dragSlider = el;
    const r = el.getBoundingClientRect();
    return {left: r.left, top: r.top, width: r.width, height: r.height};
  })()`);
  const cy = dragRect.top + dragRect.height / 2;
  const xStart = dragRect.left + dragRect.width * 0.2;
  const xMid = dragRect.left + dragRect.width * 0.55;
  const xEnd = dragRect.left + dragRect.width * 0.85;
  await call('Input.dispatchMouseEvent', {type: 'mousePressed', x: xStart, y: cy, button: 'left', buttons: 1, clickCount: 1});
  await call('Input.dispatchMouseEvent', {type: 'mouseMoved', x: xStart + 12, y: cy, button: 'left', buttons: 1});
  const dragStartPct = Number(await js(`document.querySelector('[data-audio-range="master"]').value`));
  await call('Input.dispatchMouseEvent', {type: 'mouseMoved', x: xMid, y: cy, button: 'left', buttons: 1});
  const dragMidPct = Number(await js(`document.querySelector('[data-audio-range="master"]').value`));
  await call('Input.dispatchMouseEvent', {type: 'mouseMoved', x: xEnd, y: cy, button: 'left', buttons: 1});
  const dragEndPct = Number(await js(`document.querySelector('[data-audio-range="master"]').value`));
  await call('Input.dispatchMouseEvent', {type: 'mouseReleased', x: xEnd, y: cy, button: 'left', buttons: 0, clickCount: 1});
  const afterDrag = await js(`({
    sameNode: document.querySelector('[data-audio-range="master"]') === window.__dragSlider,
    pctText: document.querySelector('[data-audio-pct="master"]').textContent,
    master: window.shopRouteAudio().master
  })`);
  assert.equal(afterDrag.sameNode, true, 'Slider DOM element must remain mounted while dragging');
  assert.ok(dragStartPct < dragMidPct && dragMidPct < dragEndPct, `Expected continuous increase during drag, got ${dragStartPct} -> ${dragMidPct} -> ${dragEndPct}`);
  assert.equal(afterDrag.pctText, `${dragEndPct}%`);
  assert.ok(Math.abs(afterDrag.master - dragEndPct / 100) < 1e-6);

  // 3. Change volume sliders inside Settings, verify persistence across reload
  await js(`(()=>{
    const set=(k,v)=>{const el=document.querySelector('[data-audio-range="'+k+'"]');el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))};
    set('master',50);set('music',40);set('sfx',80);
  })()`);
  const s1 = await js(`window.shopRouteAudio()`);
  assert.equal(s1.master, 0.5);
  assert.equal(s1.music, 0.4);
  assert.equal(s1.sfx, 0.8);
  assert.ok(Math.abs(s1.effectiveMusic - 0.2) < 1e-6);
  assert.ok(Math.abs(s1.effectiveSfx - 0.4) < 1e-6);
  assert.equal(s1.bgmSrc, './assets/audio/andriih-cozy-soulful-music-599220.mp3');

  // Mobile 390x844 overflow check inside #game-menu[open]
  await call('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 1, mobile: true});
  await delay(300);
  const mobileModal = await js(`(()=>{const d=document.querySelector('#game-menu[open]');return {sw:d.scrollWidth,cw:d.clientWidth,docOverflow:document.documentElement.scrollWidth-innerWidth}})()`);
  assert.ok(mobileModal.sw <= mobileModal.cw && mobileModal.docOverflow <= 0, `Mobile settings dialog overflow: ${JSON.stringify(mobileModal)}`);
  await call('Emulation.setDeviceMetricsOverride', {width: 1280, height: 840, deviceScaleFactor: 1, mobile: false});
  await delay(200);

  await js(`document.querySelector('#menu-close').click()`);
  assert.ok(await js(`!document.querySelector('#game-menu[open]')`));

  await js(`window.__beforeAudioReload = true`);
  await call('Page.reload', {});
  await delay(500);
  await until(() => js(`!window.__beforeAudioReload && !!window.shopRouteAudio && window.shopRouteScene?.().meshes > 0`), 'reload audio & 3D scene state', 90000);
  const reloaded = await js(`window.shopRouteAudio()`);
  assert.equal(reloaded.master, 0.5);
  assert.equal(reloaded.music, 0.4);
  assert.equal(reloaded.sfx, 0.8);

  // Mute & auto-unmute on Test sound
  await js(`document.querySelector('#home-settings').click()`);
  await js(`document.querySelector('[data-audio="mute"]').click()`);
  const mutedState = await js(`window.shopRouteAudio()`);
  assert.equal(mutedState.muted, true);
  assert.equal(mutedState.effectiveMusic, 0);
  assert.equal(mutedState.effectiveSfx, 0);
  assert.equal(await js(`document.querySelector('#audio-btn').textContent`), 'Senyap');
  await js(`document.querySelector('[data-audio="test"]').click()`);
  const unmutedState = await js(`window.shopRouteAudio()`);
  assert.equal(unmutedState.muted, false);
  assert.equal(unmutedState.lastSfx, 'shopOpen');
  await js(`document.querySelector('#menu-close').click()`);

  // 4. Verify interactive SFX across gameplay & continuous van moving engine -> arrival chime
  await js(`document.querySelector('#start-shift').click()`);
  assert.equal(await js(`window.shopRouteAudio().lastSfx`), 'shopOpen');

  await click('goal0');
  assert.equal(await js(`window.shopRouteAudio().lastSfx`), 'success');

  const day1 = await js(`window.shopRouteShift()`);
  await click('pack-' + day1.order.items[0].product);
  assert.equal(await js(`window.shopRouteAudio().lastSfx`), 'pack');
  await click('pack-undo');
  assert.equal(await js(`window.shopRouteAudio().lastSfx`), 'undo');

  for (const item of day1.order.items) {
    for (let q = 0; q < item.qty; q++) await click('pack-' + item.product);
  }
  assert.equal(await js(`window.shopRouteAudio().lastSfx`), 'success');
  await click('budget-correct');
  assert.equal(await js(`window.shopRouteAudio().lastSfx`), 'cashRegister');
  await click('seal');
  assert.equal(await js(`window.shopRouteAudio().lastSfx`), 'seal');

  const firstHop = day1.map.optimal.path[1];
  await click('node-' + firstHop);
  assert.equal(await js(`window.shopRouteAudio().lastSfx`), 'routeStep');
  await click('undo');
  assert.equal(await js(`window.shopRouteAudio().lastSfx`), 'undo');

  for (const n of day1.map.optimal.path.slice(1)) await click('node-' + n);
  await click('drive');
  const midDrive = await js(`({audio: window.shopRouteAudio(), phase: document.querySelector('#panel')?.dataset.phase})`);
  assert.equal(midDrive.audio.vanRunning, true, `Van engine SFX must run while van drives (${JSON.stringify(midDrive)})`);
  assert.equal(midDrive.audio.lastSfx, 'vanMove');

  await until(async () => await js(`document.querySelector('#panel')?.dataset.phase`) === 'graphAudit', 'van arrival at graphAudit stage', 90000);
  const arrived = await js(`window.shopRouteAudio()`);
  assert.equal(arrived.vanRunning, false, 'Van engine SFX must stop on arrival');
  assert.equal(arrived.lastSfx, 'vanArrive');

  assert.deepEqual(errors, []);
  console.log('Audio verification passed: cozy MP3 served (audio/mpeg), volume/mute sliders persisted, and all interactive & van SFX triggered cleanly.');
} finally {
  ws?.close();
  browser.kill();
  server?.kill();
}
