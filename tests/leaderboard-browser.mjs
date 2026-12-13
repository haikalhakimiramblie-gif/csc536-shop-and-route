// Browser E2E verification for Competitive Leaderboard (Guest Lock, Dual Boards, Privacy Masking, Reload Persistence, Light/Dark & Mobile 390px). Node 22+.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { findSpanningTree } from '../mjs/shift-ai.mjs';
import { makeAnonTag } from '../mjs/leaderboard.mjs';

const externalUrl = process.env.SHOP_ROUTE_URL;
const dir = fileURLToPath(new URL('../', import.meta.url));
const out = join(dir, 'tests', 'evidence', 'leaderboard');
mkdirSync(out, { recursive: true });
const profile = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'shop-route-lb-'));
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
    '--window-size=1440,950',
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

  async function registerAccount(nick, showName = true) {
    await js(`document.querySelector('#login').click()`);
    await js(`document.querySelector('.account-dialog[open] #register').click()`);
    await js(`(()=>{
      const f = document.querySelector('.account-dialog[open] form');
      f.alias.value = ${JSON.stringify(nick)};
      f.secret.value = 'offline-lb-pass1';
      f.showName.checked = ${Boolean(showName)};
      f.requestSubmit();
    })()`);
    await until(() => js(`!document.querySelector('.account-dialog')`), `register ${nick}`);
  }

  async function loginAccount(nick) {
    await js(`document.querySelector('#login').click()`);
    await js(`(()=>{
      const f = document.querySelector('.account-dialog[open] form');
      f.alias.value = ${JSON.stringify(nick)};
      f.secret.value = 'offline-lb-pass1';
      f.requestSubmit();
    })()`);
    await until(() => js(`!document.querySelector('.account-dialog')`), `login ${nick}`);
  }

  async function completeDay1({ withIntentionalMistakes = false } = {}) {
    await js(`document.querySelector('#start-shift').click()`);
    await delay(150);
    if (withIntentionalMistakes) {
      await clickAct('goal1');
      await clickAct('goal1');
    }
    await clickAct('goal0');

    const day1 = await js(`window.shopRouteShift()`);
    if (withIntentionalMistakes) {
      const wrongFruit = ['apple', 'greenApple', 'banana', 'orange'].find(k => !day1.order.items.some(it => it.product === k));
      await clickAct('pack-' + wrongFruit);
      await clickAct('pack-' + wrongFruit);
    }
    for (const item of day1.order.items) {
      for (let q = 0; q < item.qty; q++) await clickAct('pack-' + item.product);
    }
    await clickAct('budget-correct');
    await clickAct('seal');
    await delay(150);

    if (withIntentionalMistakes) {
      const badDest = day1.map.optimal.path.at(-1);
      // Submit suboptimal or miss check twice if possible, or pick wrong adjacent node twice then correct
      const nonOptAdj = day1.map.edges
        .filter(e => e.a === 'A' && e.b !== day1.map.optimal.path[1])
        .map(e => e.b)[0] || day1.map.optimal.path[1];
      // Find any complete suboptimal path or fail drive twice using a non-optimal path, OR simpler:
      // Find a valid path from A to F longer than optimal.km via BFS
      const subPath = await js(`(()=>{
        const m = window.shopRouteShift().map;
        const optKm = m.optimal.km;
        const q = [['A']];
        while (q.length) {
          const p = q.shift();
          const last = p[p.length - 1];
          if (last === m.end) {
            let km = 0;
            for (let i = 1; i < p.length; i++) {
              const e = m.edges.find(ed => (ed.a === p[i-1] && ed.b === p[i]) || (!ed.oneWay && ed.b === p[i-1] && ed.a === p[i]));
              km += e.km;
            }
            if (km > optKm) return p;
            continue;
          }
          if (p.length >= 6) continue;
          for (const e of m.edges) {
            const nxt = e.a === last ? e.b : (!e.oneWay && e.b === last ? e.a : null);
            if (nxt && !p.includes(nxt)) q.push([...p, nxt]);
          }
        }
        return null;
      })()`);
      if (subPath) {
        for (const n of subPath.slice(1)) await clickAct('node-' + n);
        await clickAct('drive');
        await clickAct('drive');
        while (await js(`window.shopRouteShift().path.length > 1`)) await clickAct('undo');
      } else {
        await clickAct('node-' + nonOptAdj);
        await clickAct('undo');
      }
    }

    for (const n of day1.map.optimal.path.slice(1)) await clickAct('node-' + n);
    await clickAct('drive');
    await until(() => js(`document.querySelector('#panel')?.dataset.phase === 'graphAudit'`), 'graphAudit phase after drive', 90000);
    await js(`(()=>{const exp=${JSON.stringify(day1.auditPuzzle.expected)};for(const [k,v] of Object.entries(exp)){const el=document.querySelector('[data-audit-ans="'+k+'"]');el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}))}})()`);
    await clickAct('check-audit');
    await until(() => js(`document.querySelector('#panel')?.dataset.phase === 'subgraph'`), 'subgraph phase', 15000);
    for (const i of day1.subgraphPuzzle.expectedIds) await clickAct('sg-edge-' + i);
    await clickAct('check-subgraph');
    await until(() => js(`document.querySelector('#panel')?.dataset.phase === 'tree'`), 'tree phase', 15000);

    for (const edgeIdx of findSpanningTree(day1.map)) await clickAct('edge-' + edgeIdx);
    await clickAct('tree');
    await clickAct('book-correct');
    await clickAct('book-correct');
    assert.equal(await js(`document.querySelector('#panel')?.dataset.phase`), 'result');
  }

  await Promise.all(['Runtime.enable', 'Page.enable', 'Network.enable'].map(m => call(m)));
  await call('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 840, deviceScaleFactor: 1, mobile: false });
  await call('Page.navigate', { url });
  await until(async () => {
    if (errors.length) throw Error(errors.join('\n'));
    if (failedRequests.length) throw Error('HTTP errors: ' + JSON.stringify(failedRequests));
    return await js(`window.shopRouteScene?.().meshes > 0 && !!window.shopRouteLeaderboard`);
  }, '3D scene & leaderboard loaded', 120000);

  // Ensure Light Mode for first capture
  if (await js(`document.documentElement.dataset.theme`) === 'dark') {
    await js(`document.querySelector('#theme-toggle').click()`);
  }

  // 1. Guest lock verification on Main Menu + Settings + after Stage 1
  await js(`document.querySelector('#home-leaderboard').click()`);
  await delay(150);
  const guestView = await js(`({
    open: !!document.querySelector('#leaderboard-dialog[open]'),
    hasGuestBanner: !!document.querySelector('#leaderboard-dialog .lb-guest-banner'),
    hasLoginCta: !!document.querySelector('#leaderboard-dialog [data-lb="login"]'),
    hasPrivacyToggle: !!document.querySelector('#leaderboard-dialog [data-lb="privacy"]'),
    rows: document.querySelectorAll('#leaderboard-dialog .lb-row').length
  })`);
  assert.equal(guestView.open, true);
  assert.equal(guestView.hasGuestBanner, true);
  assert.equal(guestView.hasLoginCta, true);
  assert.equal(guestView.hasPrivacyToggle, false);
  assert.equal(guestView.rows, 0);

  await js(`document.querySelector('#leaderboard-dialog .lb-close').click()`);
  await js(`document.querySelector('#home-settings').click()`);
  await delay(100);
  const guestSettings = await js(`({
    privacyRowHidden: document.querySelector('#settings-privacy-row').hidden,
    privacyBtnDisabled: document.querySelector('#settings-privacy-btn').disabled
  })`);
  assert.equal(guestSettings.privacyRowHidden, true);
  assert.equal(guestSettings.privacyBtnDisabled, true);
  await js(`document.querySelector('#menu-close').click()`);

  // Pass Stage 1 as Guest -> confirm Guest does NOT get added to leaderboard
  await js(`document.querySelector('#start-shift').click()`);
  await clickAct('goal0');
  await js(`document.querySelector('#game-menu-btn').click()`);
  await js(`document.querySelector('#menu-leaderboard').click()`);
  await delay(150);
  assert.equal(await js(`document.querySelectorAll('#leaderboard-dialog .lb-row').length`), 0, 'Guest must never submit to leaderboard');

  // 2. Click Login/Register CTA from guest banner -> Register ali_juara & get perfect 8000 score on Day 1
  await js(`document.querySelector('#leaderboard-dialog [data-lb="login"]').click()`);
  await until(() => js(`!!document.querySelector('.account-dialog[open]')`), 'account modal from guest CTA');
  await js(`document.querySelector('.account-dialog[open] #register').click()`);
  assert.equal(await js(`document.querySelector('.account-dialog[open] input[name="showName"]').checked`), true);
  await js(`document.querySelector('.account-dialog[open] .cancel').click()`);

  // Go back to menu & reset clean guest shift before registering ali_juara
  await js(`document.querySelector('#to-menu').click()`);
  await registerAccount('ali_juara', true);
  await completeDay1({ withIntentionalMistakes: false });

  // Verify Result screen Leaderboard button + Right-Side Drawer Leaderboard tab
  await clickAct('leaderboard');
  await delay(150);
  const aliResultLb = await js(`({
    rows: Array.from(document.querySelectorAll('#leaderboard-dialog .lb-row')).map(r => r.innerText),
    hasPrivacyToggle: !!document.querySelector('#leaderboard-dialog [data-lb="privacy"]')
  })`);
  assert.equal(aliResultLb.hasPrivacyToggle, true);
  assert.equal(aliResultLb.rows.length, 1);
  assert.match(aliResultLb.rows[0], /ali_juara/);
  assert.match(aliResultLb.rows[0], /8,000|8000/);
  assert.match(aliResultLb.rows[0], /Hari 1 · 8\/8/);
  await js(`document.querySelector('#leaderboard-dialog .lb-close').click()`);

  // Desktop drawer tab check
  await js(`document.querySelector('[data-dock-tab="leaderboard"]').click()`);
  await delay(150);
  assert.ok(await js(`document.querySelector('#dock-leaderboard-mount .lb-row')?.innerText.includes('ali_juara')`));

  // Return to menu & logout
  await js(`document.querySelector('#to-menu').click()`);
  await js(`document.querySelector('#logout').click()`);

  // 3. Register siti_kilat, finish Day 1 with lower mark (~4800) & advance to Day 2
  await registerAccount('siti_kilat', true);
  await completeDay1({ withIntentionalMistakes: true });
  await clickAct('next');
  await delay(250);
  assert.equal(await js(`window.shopRouteShift().day`), 2);

  // Open Leaderboard via Game Menu
  await js(`document.querySelector('#game-menu-btn').click()`);
  await js(`document.querySelector('#menu-leaderboard').click()`);
  await delay(200);

  // Verify Highest Mark board: #1 ali_juara (8,000), #2 siti_kilat (< 8,000)
  const markRows = await js(`Array.from(document.querySelectorAll('#leaderboard-dialog .lb-row')).map(r => r.innerText)`);
  assert.equal(markRows.length, 2);
  assert.match(markRows[0], /#1[\s\S]*ali_juara[\s\S]*8,000|8000/);
  assert.match(markRows[1], /#2[\s\S]*siti_kilat[\s\S]*Hari 2 · 0\/8/);

  // Switch to Highest Level board: #1 siti_kilat (Hari 2 · 0/8), #2 ali_juara (Hari 1 · 8/8)
  await js(`document.querySelector('#leaderboard-dialog [data-lb-tab="level"]').click()`);
  await delay(150);
  const levelRows = await js(`Array.from(document.querySelectorAll('#leaderboard-dialog .lb-row')).map(r => r.innerText)`);
  assert.match(levelRows[0], /#1[\s\S]*siti_kilat[\s\S]*Hari 2 · 0\/8/);
  assert.match(levelRows[1], /#2[\s\S]*ali_juara[\s\S]*Hari 1 · 8\/8/);
  await shot('01-leaderboard-light-level');

  // Toggle Dark Mode & Highest Mark screenshot
  await js(`document.querySelector('#leaderboard-dialog [data-lb-tab="mark"]').click()`);
  await js(`document.querySelector('#theme-toggle').click()`);
  await delay(200);
  assert.equal(await js(`document.documentElement.dataset.theme`), 'dark');
  await shot('02-leaderboard-dark-mark');

  // 4. Toggle Hide Name for siti_kilat -> verify immediate masking & persistence across reload
  const sitiTag = makeAnonTag('siti_kilat');
  await js(`document.querySelector('#leaderboard-dialog [data-lb="privacy"]').click()`);
  await delay(150);
  const maskedText = await js(`document.querySelector('#leaderboard-dialog .lb-root').innerText`);
  assert.equal(maskedText.includes('siti_kilat'), false, 'Hidden nickname must NOT appear in rendered leaderboard');
  assert.ok(maskedText.includes(`Pemain #${sitiTag}`), `Expected Pemain #${sitiTag} in ${maskedText}`);
  await shot('03-leaderboard-hidden-name');

  // Reload page, re-login siti_kilat, confirm anonymity & Settings toggle persisted
  console.log('Checkpoint: reloading page for persistence check...');
  await js(`window.__beforeLbReload = true`);
  await call('Page.reload', {});
  await delay(500);
  try {
    await until(async () => {
      if (errors.length) throw Error('Reload errors: ' + errors.join('\n'));
      return await js(`!window.__beforeLbReload && !!window.shopRouteLeaderboard && !!document.querySelector('#login')?.onclick`);
    }, 'reload after hide name', 30000);
  } catch (e) {
    const diag = await js(`({
      before: !!window.__beforeLbReload,
      ready: document.readyState,
      href: location.href,
      lb: !!window.shopRouteLeaderboard,
      loginOnclick: !!document.querySelector('#login')?.onclick,
      bodyLen: document.body.innerHTML.length,
      res: performance.getEntriesByType('resource').map(r => [r.name.replace(location.origin, ''), r.initiatorType, r.transferSize, Math.round(r.duration)]),
      reqs: ${JSON.stringify(failedRequests.slice(-5))}
    })`);
    throw Error(`${e.message} | diag=${JSON.stringify(diag)} | errors=${JSON.stringify(errors)}`);
  }
  await loginAccount('siti_kilat');

  await js(`document.querySelector('#home-settings').click()`);
  await delay(100);
  assert.equal(await js(`document.querySelector('#settings-privacy-btn').getAttribute('aria-pressed')`), 'true');
  assert.match(await js(`document.querySelector('#settings-privacy-btn').textContent`), /Nama disembunyikan/);

  // Switch language BM -> EN and verify English masking & labels
  await js(`document.querySelector('#lang').click()`);
  await js(`document.querySelector('#menu-back').click()`);
  await delay(100);
  await js(`document.querySelector('#menu-leaderboard').click()`);
  await delay(150);
  const enText = await js(`document.querySelector('#leaderboard-dialog .lb-root').innerText`);
  assert.equal(enText.includes('siti_kilat'), false);
  assert.ok(enText.includes(`Player #${sitiTag}`));
  assert.match(enText, /Day 2 · 0\/8/);
  assert.match(enText, /Highest Mark/);

  // 5. Mobile 390x844 full-sheet modal check (no overflow, >= 44px touch targets)
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await until(() => js(`window.innerWidth === 390 && document.documentElement.dataset.layout === 'mobile'`), 'mobile 390 layout', 8000);
  await delay(200);
  const mobileCheck = await js(`(()=>{
    const d = document.querySelector('#leaderboard-dialog[open]');
    const bad = Array.from(d.querySelectorAll('button')).filter(b => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (r.width < 43.5 || r.height < 43.5);
    }).map(b => b.textContent.trim());
    return { sw: d.scrollWidth, cw: d.clientWidth, docOverflow: document.documentElement.scrollWidth - innerWidth, bad };
  })()`);
  assert.ok(mobileCheck.sw <= mobileCheck.cw && mobileCheck.docOverflow <= 0, `Mobile overflow: ${JSON.stringify(mobileCheck)}`);
  assert.deepEqual(mobileCheck.bad, [], `Buttons < 44px: ${JSON.stringify(mobileCheck.bad)}`);
  await shot('04-leaderboard-mobile-390');

  assert.deepEqual(errors, [], `Console errors: ${JSON.stringify(errors)}`);
  assert.deepEqual(failedRequests, [], `Failed HTTP requests: ${JSON.stringify(failedRequests)}`);
  console.log('Leaderboard E2E verification passed: Guest lock, dual boards (Mark vs Level), Hide Name persistence, Light/Dark themes, and 390px mobile.');
} finally {
  ws?.close();
  browser.kill();
  server?.kill();
}
