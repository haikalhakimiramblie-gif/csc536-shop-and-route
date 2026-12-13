// Automated Chromium E2E check for the Delivery Route & Van loading screen across Light/Dark & Desktop/Mobile.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const externalUrl = process.env.SHOP_ROUTE_URL;
const dir = fileURLToPath(new URL('../', import.meta.url));
const out = join(dir, 'tests', 'evidence', 'loader');
mkdirSync(out, { recursive: true });
const profile = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'shop-route-loader-'));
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
    await delay(100);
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
  const viewport = (width, height, mobile) =>
    call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const shot = async name => {
    const r = await call('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, `${name}.png`), Buffer.from(r.data, 'base64'));
  };
  const setThrottle = active =>
    call('Network.emulateNetworkConditions', active
      ? { offline: false, latency: 40, downloadThroughput: 1200000, uploadThroughput: 500000 }
      : { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

  await Promise.all(['Runtime.enable', 'Page.enable', 'Network.enable'].map(m => call(m)));
  await call('Emulation.setEmulatedMedia', {
    media: '',
    features: [{ name: 'prefers-color-scheme', value: 'light' }]
  });
  await call('Network.setCacheDisabled', { cacheDisabled: true });
  await viewport(1280, 840, false);

  // 1. Desktop Light Mode (BM default): capture active throttled loader, verify monotonicity & transition
  await setThrottle(true);
  await call('Page.navigate', { url });

  const firstSample = await until(
    () =>
      js(`(() => {
        const s = window.shopRouteLoader?.();
        return s && s.visible && s.percent >= 10 && s.percent < 95 ? s : null;
      })()`),
    'throttled loader active progress'
  );

  const svgCheck = await js(`({
    booting: document.documentElement.classList.contains('is-booting'),
    van: !!document.querySelector('#loader-van'),
    nodes: Array.from(document.querySelectorAll('#app-loader .loader-node')).map(n => n.dataset.node),
    theme: document.documentElement.dataset.theme,
    statusText: document.querySelector('#loader-status')?.textContent || ''
  })`);
  assert.equal(svgCheck.booting, true);
  assert.equal(svgCheck.van, true);
  assert.deepEqual(svgCheck.nodes, ['A', 'B', 'C', 'F']);
  assert.equal(svgCheck.theme, 'light');
  assert.match(svgCheck.statusText, /Memuatkan/);

  await shot('01-loader-desktop-light');

  const secondSample = await until(
    () =>
      js(`(() => {
        const s = window.shopRouteLoader?.();
        return s && (!s.visible || s.percent > ${firstSample.percent}) ? s : null;
      })()`),
    'monotonic loader advance'
  );
  assert.ok(secondSample.percent >= firstSample.percent);

  await setThrottle(false);
  await until(
    () =>
      js(`(() => {
        const s = window.shopRouteLoader?.();
        const sc = window.shopRouteScene?.();
        return s && !s.visible && s.ready && sc && sc.meshes > 0;
      })()`),
    'loader dismissed & 3D first frame rendered'
  );

  assert.equal(await js(`document.documentElement.classList.contains('is-booting')`), false);
  assert.equal(await js(`document.querySelector('#app-loader').hidden`), true);
  await shot('04-loaded-menu-ready');

  await js(`document.querySelector('#start-shift').click()`);
  await until(() => js(`!document.querySelector('#game').hidden`), 'game stage active');

  // 2. Desktop Dark Mode + English
  await js(`localStorage.setItem('shop-route-theme', 'dark'); localStorage.setItem('shop-route-lang', 'en');`);
  await setThrottle(true);
  await call('Page.reload', { ignoreCache: true });

  const darkSample = await until(
    () =>
      js(`(() => {
        const s = window.shopRouteLoader?.();
        return s && s.visible && s.percent >= 5 && s.percent < 95 ? s : null;
      })()`),
    'dark mode loader visible'
  );
  assert.ok(darkSample.percent >= 5);
  assert.equal(await js(`document.documentElement.dataset.theme`), 'dark');
  assert.match(await js(`document.querySelector('#loader-status').textContent`), /Loading|Preparing|Warming/i);
  await shot('02-loader-desktop-dark');

  await setThrottle(false);
  await until(
    () =>
      js(`(() => {
        const s = window.shopRouteLoader?.();
        const sc = window.shopRouteScene?.();
        return s && !s.visible && s.ready && sc && sc.meshes > 0;
      })()`),
    'dark mode finished'
  );

  // 3. Mobile 390x844
  await viewport(390, 844, true);
  await setThrottle(true);
  await call('Page.reload', { ignoreCache: true });

  await until(
    () =>
      js(`(() => {
        const s = window.shopRouteLoader?.();
        return s && s.visible && s.percent >= 5 && s.percent < 95;
      })()`),
    'mobile loader visible'
  );

  const mobileLayout = await js(`({
    docOverflow: document.documentElement.scrollWidth > window.innerWidth,
    cardRight: document.querySelector('#app-loader .loader-card').getBoundingClientRect().right,
    innerWidth: window.innerWidth
  })`);
  assert.equal(mobileLayout.docOverflow, false);
  assert.ok(mobileLayout.cardRight <= mobileLayout.innerWidth + 1);
  await shot('03-loader-mobile-390');

  await setThrottle(false);
  await until(
    () =>
      js(`(() => {
        const s = window.shopRouteLoader?.();
        const sc = window.shopRouteScene?.();
        return s && !s.visible && s.ready && sc && sc.meshes > 0;
      })()`),
    'mobile loader finished'
  );

  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify(
      {
        desktopLightCapture: firstSample.percent,
        desktopDarkCapture: darkSample.percent,
        mobileLayout,
        errors
      },
      null,
      2
    )
  );
} finally {
  ws?.close();
  browser.kill();
  server?.kill();
}
