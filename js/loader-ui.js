/** DOM controller for the Delivery Route & Van loading overlay. */

const ROAD_START_X = 44;
const ROAD_LEN = 332;
const NODE_THRESHOLDS = { A: 0, B: 0.33, C: 0.66, F: 0.99 };
const STALL_MS = 15000;

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

export function createLoaderUi({ tracker, getLang = () => 'bm', onContinue2d } = {}) {
  const root = document.getElementById('app-loader');
  const statusEl = document.getElementById('loader-status');
  const meterEl = document.getElementById('loader-meter');
  const fillEl = document.getElementById('loader-meter-fill');
  const percentEl = document.getElementById('loader-percent');
  const bytesEl = document.getElementById('loader-bytes');
  const roadActiveEl = document.getElementById('loader-route-active');
  const vanEl = document.getElementById('loader-van');
  const hintEl = document.getElementById('loader-hint');
  const actionsEl = document.getElementById('loader-actions');
  const retryBtn = document.getElementById('loader-retry');
  const fallbackBtn = document.getElementById('loader-fallback');
  const nodes = Array.from(document.querySelectorAll('#app-loader .loader-node[data-node]'));
  const steps = Array.from(document.querySelectorAll('#app-loader .loader-step[data-step]'));
  const i18nNodes = Array.from(document.querySelectorAll('#app-loader [data-bm][data-en]'));

  let stalled = false;
  let stallTimer = null;

  const isReducedMotion = () =>
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

  function syncLabels() {
    const lang = getLang() === 'en' ? 'en' : 'bm';
    const attr = lang === 'en' ? 'data-en' : 'data-bm';
    for (const el of i18nNodes) {
      if (el === statusEl) continue;
      const copy = el.getAttribute(attr);
      if (copy !== null) el.textContent = copy;
    }
  }

  function clearStallTimer() {
    if (stallTimer) {
      clearTimeout(stallTimer);
      stallTimer = null;
    }
  }

  function dismiss() {
    clearStallTimer();
    if (root) {
      root.classList.remove('loader-leaving');
      root.hidden = true;
      root.setAttribute('aria-busy', 'false');
    }
    document.documentElement.classList.remove('is-booting');
  }

  function render() {
    const lang = getLang() === 'en' ? 'en' : 'bm';
    const snap = tracker.snapshot(lang);
    syncLabels();

    if (statusEl) statusEl.textContent = snap.statusText;
    if (meterEl) meterEl.setAttribute('aria-valuenow', String(snap.percent));
    if (fillEl) fillEl.style.width = `${snap.percent}%`;
    if (percentEl) percentEl.textContent = `${snap.percent}%`;
    if (bytesEl) bytesEl.textContent = `${snap.megabytesText} · ${snap.loadedCount}/${snap.totalCount}`;

    if (roadActiveEl) {
      roadActiveEl.setAttribute('stroke-dashoffset', (ROAD_LEN * (1 - snap.vanProgress)).toFixed(1));
    }
    if (vanEl) {
      const vanX = ROAD_START_X + ROAD_LEN * snap.vanProgress;
      vanEl.setAttribute('transform', `translate(${vanX.toFixed(1)}, 16)`);
    }
    for (const node of nodes) {
      const id = node.getAttribute('data-node');
      const threshold = NODE_THRESHOLDS[id] ?? 1;
      node.setAttribute('data-reached', snap.vanProgress >= threshold ? 'true' : 'false');
    }
    for (const step of steps) {
      const key = step.getAttribute('data-step');
      if (key && snap.stages[key]) {
        step.setAttribute('data-state', snap.stages[key]);
      }
    }

    if (hintEl && actionsEl) {
      if (snap.failed) {
        hintEl.hidden = false;
        hintEl.textContent = lang === 'en'
          ? '3D WebGL or network assets did not finish cleanly. You can retry or play with the 2D panel.'
          : 'Aset 3D WebGL atau rangkaian tidak dapat disiapkan. Anda boleh cuba semula atau bermain dengan panel 2D.';
        actionsEl.hidden = false;
      } else if (stalled && !snap.ready) {
        hintEl.hidden = false;
        hintEl.textContent = lang === 'en'
          ? 'Still downloading 3D shop models (~18.5 MB) on a slow connection…'
          : 'Masih memuat turun model 3D kedai (~18.5 MB) pada sambungan perlahan…';
        actionsEl.hidden = false;
      } else {
        hintEl.hidden = true;
        actionsEl.hidden = true;
      }
    }
  }

  async function complete() {
    clearStallTimer();
    stalled = false;
    render();
    if (!root || root.hidden) {
      document.documentElement.classList.remove('is-booting');
      return;
    }
    if (!isReducedMotion()) {
      await delay(140);
      root.classList.add('loader-leaving');
      await delay(220);
    }
    dismiss();
  }

  function showError() {
    clearStallTimer();
    render();
  }

  function refreshLang() {
    render();
  }

  function isVisible() {
    return Boolean(root && !root.hidden);
  }

  function state() {
    const snap = tracker.snapshot(getLang());
    return {
      visible: isVisible(),
      percent: snap.percent,
      loadedBytes: snap.loadedBytes,
      totalBytes: snap.totalBytes,
      loadedCount: snap.loadedCount,
      totalCount: snap.totalCount,
      activeStage: snap.activeStage,
      ready: snap.ready,
      failed: snap.failed
    };
  }

  retryBtn?.addEventListener('click', () => window.location.reload());
  fallbackBtn?.addEventListener('click', () => {
    dismiss();
    onContinue2d?.();
  });

  if (isVisible()) {
    stallTimer = setTimeout(() => {
      stalled = true;
      render();
    }, STALL_MS);
  }

  render();

  return {
    render,
    complete,
    showError,
    dismiss,
    refreshLang,
    isVisible,
    state
  };
}
