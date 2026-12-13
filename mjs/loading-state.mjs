/** Pure deterministic loading-progress tracker for 3D GLB assets, entry images, scenes, and initial WebGL frame. */

export const ASSET_EXPECTED_BYTES = Object.freeze({
  shop: 14665760,
  items: 1505376,
  van: 800296,
  male: 717428,
  female: 687672,
  manager: 535780,
  hijab: 424416,
  shopWebp: 44678,
  routeWebp: 30996
});

const ASSET_KEYS = Object.keys(ASSET_EXPECTED_BYTES);
const MODELS_WEIGHT = 85;
const SCENES_PCT = 95;
const READY_PCT = 100;

/**
 * Format loaded vs total byte counters in clean decimal megabytes (MiB-based 1024^2).
 * @param {number} loadedBytes
 * @param {number} totalBytes
 * @returns {string}
 */
export function formatMegabytes(loadedBytes, totalBytes) {
  const safeLoaded = Math.max(0, Number(loadedBytes) || 0);
  const safeTotal = Math.max(safeLoaded, Number(totalBytes) || 0, 1);
  const mb = b => (b / (1024 * 1024)).toFixed(1);
  return `${mb(safeLoaded)} / ${mb(safeTotal)} MB`;
}

function buildStatusText({ lang, activeStage, failed, ready }) {
  const isEn = lang === 'en';
  if (failed) {
    return isEn
      ? 'Unable to load 3D shop models. Retry or continue in 2D.'
      : 'Gagal memuatkan model 3D kedai. Cuba lagi atau teruskan dalam mod 2D.';
  }
  if (ready) {
    return isEn ? 'Shop & delivery map ready!' : 'Kedai & peta penghantaran sedia!';
  }
  if (activeStage === 'scenes') {
    return isEn ? 'Preparing shop & route town…' : 'Menyediakan kedai & pekan laluan…';
  }
  if (activeStage === 'render') {
    return isEn ? 'Warming up 3D WebGL view…' : 'Menyiapkan paparan WebGL 3D…';
  }
  return isEn ? 'Loading 3D shop & delivery assets…' : 'Memuatkan model 3D kedai & penghantaran…';
}

/**
 * Create a monotonic loading tracker spanning assets (0..85%), scenes (95%), and first frame (100%).
 * @param {Record<string, number>} expectedMap
 */
export function createLoadingTracker(expectedMap = ASSET_EXPECTED_BYTES) {
  const keys = Object.keys(expectedMap);
  const assets = new Map(
    keys.map(key => [
      key,
      { expected: Math.max(1, Number(expectedMap[key]) || 1), loaded: 0, done: false }
    ])
  );

  let scenesBuilt = false;
  let firstFrame = false;
  let failed = false;
  let errorReason = '';
  let maxPercent = 0;

  function ensureEntry(key, totalHint = 0) {
    if (!assets.has(key)) {
      assets.set(key, {
        expected: Math.max(1, Number(totalHint) || 1024),
        loaded: 0,
        done: false
      });
    }
    return assets.get(key);
  }

  function updateAsset(key, loaded = 0, total = 0) {
    const entry = ensureEntry(key, total);
    const safeTotal = Number(total);
    if (Number.isFinite(safeTotal) && safeTotal > 0) {
      entry.expected = Math.max(entry.expected, safeTotal);
    }
    const safeLoaded = Math.max(0, Number(loaded) || 0);
    entry.loaded = Math.min(entry.expected, Math.max(entry.loaded, safeLoaded));
    return entry;
  }

  function completeAsset(key) {
    const entry = ensureEntry(key);
    entry.loaded = entry.expected;
    entry.done = true;
    return entry;
  }

  function markScenesBuilt() {
    for (const entry of assets.values()) {
      entry.loaded = entry.expected;
      entry.done = true;
    }
    scenesBuilt = true;
    maxPercent = Math.max(maxPercent, SCENES_PCT);
  }

  function markFirstFrame() {
    markScenesBuilt();
    firstFrame = true;
    maxPercent = READY_PCT;
  }

  function markFailed(reason = '') {
    failed = true;
    errorReason = String(reason || '');
  }

  function snapshot(lang = 'bm') {
    const entries = Array.from(assets.values());
    const totalCount = entries.length || ASSET_KEYS.length;
    const loadedCount = entries.filter(e => e.done).length;
    const totalBytes = entries.reduce((sum, e) => sum + e.expected, 0);
    const loadedBytes = entries.reduce((sum, e) => sum + (e.done ? e.expected : e.loaded), 0);

    const allAssetsDone = loadedCount >= totalCount;
    const modelPct = totalBytes > 0
      ? Math.min(MODELS_WEIGHT, Math.round((loadedBytes / totalBytes) * MODELS_WEIGHT))
      : 0;

    let rawPercent = modelPct;
    if (allAssetsDone && !scenesBuilt && !firstFrame) rawPercent = Math.max(MODELS_WEIGHT, modelPct);
    if (scenesBuilt && !firstFrame) rawPercent = SCENES_PCT;
    if (firstFrame) rawPercent = READY_PCT;

    if (!failed) {
      maxPercent = Math.max(maxPercent, rawPercent);
    }
    const percent = failed ? maxPercent : (firstFrame ? READY_PCT : Math.min(99, maxPercent));

    const activeStage = firstFrame
      ? 'ready'
      : scenesBuilt
        ? 'render'
        : allAssetsDone
          ? 'scenes'
          : 'models';

    const stages = {
      models: failed && activeStage === 'models' ? 'error' : (allAssetsDone ? 'done' : 'active'),
      scenes: failed && activeStage === 'scenes' ? 'error' : (scenesBuilt ? 'done' : (allAssetsDone ? 'active' : 'pending')),
      render: failed && activeStage === 'render' ? 'error' : (firstFrame ? 'done' : (scenesBuilt ? 'active' : 'pending'))
    };

    const safeLang = lang === 'en' ? 'en' : 'bm';
    return {
      percent,
      vanProgress: Math.max(0, Math.min(1, percent / 100)),
      loadedBytes,
      totalBytes,
      loadedCount,
      totalCount,
      activeStage,
      stages,
      ready: firstFrame && !failed,
      failed,
      errorReason,
      megabytesText: formatMegabytes(loadedBytes, totalBytes),
      statusText: buildStatusText({ lang: safeLang, activeStage, failed, ready: firstFrame && !failed })
    };
  }

  return {
    updateAsset,
    completeAsset,
    markScenesBuilt,
    markFirstFrame,
    markFailed,
    snapshot
  };
}
