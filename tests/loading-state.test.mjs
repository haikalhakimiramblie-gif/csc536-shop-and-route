import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ASSET_EXPECTED_BYTES,
  createLoadingTracker,
  formatMegabytes
} from '../mjs/loading-state.mjs';

test('ASSET_EXPECTED_BYTES includes all 7 GLBs and both entry images with exact byte sizes', () => {
  assert.deepEqual(ASSET_EXPECTED_BYTES, {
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
});

test('createLoadingTracker initializes at 0% in models stage with bilingual copy', () => {
  const tracker = createLoadingTracker();
  const s = tracker.snapshot('bm');
  assert.equal(s.percent, 0);
  assert.equal(s.vanProgress, 0);
  assert.equal(s.ready, false);
  assert.equal(s.failed, false);
  assert.equal(s.activeStage, 'models');
  assert.equal(s.loadedCount, 0);
  assert.equal(s.totalCount, 9);
  assert.ok(s.totalBytes > 19_000_000);
  assert.equal(s.stages.models, 'active');
  assert.equal(s.stages.scenes, 'pending');
  assert.equal(s.stages.render, 'pending');
  assert.match(s.statusText, /Memuatkan/i);

  const en = tracker.snapshot('en');
  assert.match(en.statusText, /Loading/i);
});

test('updateAsset computes byte-weighted 0..85% progress both with and without Content-Length total', () => {
  const tracker = createLoadingTracker();

  // Simulated transfer with missing total (e.g. compressed CDN response where total === 0)
  tracker.updateAsset('shop', 7332880, 0);
  const halfShop = tracker.snapshot('en');
  assert.ok(halfShop.percent > 25 && halfShop.percent < 40, `expected ~32%, got ${halfShop.percent}`);
  assert.ok(halfShop.loadedBytes >= 7332880);

  // Monotonicity guard: smaller loaded value never lowers percent
  tracker.updateAsset('shop', 1000000, 0);
  assert.equal(tracker.snapshot('en').percent, halfShop.percent);

  // Explicit server total updates expected asset byte budget cleanly
  tracker.updateAsset('items', 752688, 1505376);
  const afterItems = tracker.snapshot('en');
  assert.ok(afterItems.percent > halfShop.percent);
  assert.ok(afterItems.percent <= 85);
});

test('completeAsset finishes all assets at 85%, markScenesBuilt hits 95%, markFirstFrame hits 100%', () => {
  const tracker = createLoadingTracker();
  for (const key of Object.keys(ASSET_EXPECTED_BYTES)) {
    tracker.completeAsset(key);
  }
  const modelsDone = tracker.snapshot('bm');
  assert.equal(modelsDone.loadedCount, 9);
  assert.equal(modelsDone.percent, 85);
  assert.equal(modelsDone.stages.models, 'done');
  assert.equal(modelsDone.stages.scenes, 'active');
  assert.equal(modelsDone.activeStage, 'scenes');
  assert.equal(modelsDone.ready, false);

  tracker.markScenesBuilt();
  const scenesDone = tracker.snapshot('en');
  assert.equal(scenesDone.percent, 95);
  assert.equal(scenesDone.stages.scenes, 'done');
  assert.equal(scenesDone.stages.render, 'active');
  assert.equal(scenesDone.activeStage, 'render');
  assert.equal(scenesDone.ready, false);

  tracker.markFirstFrame();
  const readyState = tracker.snapshot('bm');
  assert.equal(readyState.percent, 100);
  assert.equal(readyState.vanProgress, 1);
  assert.equal(readyState.stages.render, 'done');
  assert.equal(readyState.ready, true);
  assert.equal(readyState.failed, false);
});

test('markFailed flags error state with bilingual copy and preserves loaded counts', () => {
  const tracker = createLoadingTracker();
  tracker.completeAsset('van');
  tracker.markFailed('Network timeout');
  const bm = tracker.snapshot('bm');
  const en = tracker.snapshot('en');
  assert.equal(bm.failed, true);
  assert.equal(bm.ready, false);
  assert.equal(bm.loadedCount, 1);
  assert.equal(bm.errorReason, 'Network timeout');
  assert.match(bm.statusText, /Gagal|gagal/);
  assert.match(en.statusText, /Unable|failed/i);
});

test('formatMegabytes produces readable decimal MB readout', () => {
  assert.equal(formatMegabytes(0, 19372402), '0.0 / 18.5 MB');
  assert.equal(formatMegabytes(12.4 * 1024 * 1024, 18.5 * 1024 * 1024), '12.4 / 18.5 MB');
});
