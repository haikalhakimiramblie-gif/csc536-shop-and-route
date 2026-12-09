import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VIEW_MODES,
  normalizeViewMode,
  nextViewMode,
  resolveEffectiveLayout,
  viewModeLabel,
  sceneToggleLabel
} from '../mjs/view-mode.mjs';

test('VIEW_MODES exposes auto, tablet, and mobile in cycle order', () => {
  assert.deepEqual(VIEW_MODES, ['auto', 'tablet', 'mobile']);
});

test('normalizeViewMode accepts valid modes and falls back to auto', () => {
  assert.equal(normalizeViewMode('auto'), 'auto');
  assert.equal(normalizeViewMode('tablet'), 'tablet');
  assert.equal(normalizeViewMode('mobile'), 'mobile');
  assert.equal(normalizeViewMode(null), 'auto');
  assert.equal(normalizeViewMode(undefined), 'auto');
  assert.equal(normalizeViewMode('desktop'), 'auto');
  assert.equal(normalizeViewMode(''), 'auto');
});

test('nextViewMode cycles auto -> tablet -> mobile -> auto', () => {
  assert.equal(nextViewMode('auto'), 'tablet');
  assert.equal(nextViewMode('tablet'), 'mobile');
  assert.equal(nextViewMode('mobile'), 'auto');
  assert.equal(nextViewMode('invalid'), 'tablet');
});

test('resolveEffectiveLayout handles manual overrides and auto breakpoints', () => {
  assert.equal(resolveEffectiveLayout('mobile', 1280, 840), 'mobile');
  assert.equal(resolveEffectiveLayout('tablet', 1280, 840), 'tablet');
  assert.equal(resolveEffectiveLayout('tablet', 390, 844), 'tablet');

  assert.equal(resolveEffectiveLayout('auto', 360, 740), 'mobile');
  assert.equal(resolveEffectiveLayout('auto', 390, 844), 'mobile');
  assert.equal(resolveEffectiveLayout('auto', 640, 844), 'mobile');

  assert.equal(resolveEffectiveLayout('auto', 641, 900), 'tablet');
  assert.equal(resolveEffectiveLayout('auto', 768, 1024), 'tablet');
  assert.equal(resolveEffectiveLayout('auto', 900, 1024), 'tablet');
  assert.equal(resolveEffectiveLayout('auto', 960, 720), 'tablet');

  assert.equal(resolveEffectiveLayout('auto', 961, 720), 'desktop');
  assert.equal(resolveEffectiveLayout('auto', 1024, 768), 'desktop');
  assert.equal(resolveEffectiveLayout('auto', 1280, 840), 'desktop');
});

test('viewModeLabel and sceneToggleLabel return distinct bilingual BM and EN labels without forbidden terms', () => {
  const forbidden = /warung/i;
  for (const mode of VIEW_MODES) {
    const bm = viewModeLabel(mode, 'bm');
    const en = viewModeLabel(mode, 'en');
    assert.ok(bm.text.length > 0 && bm.ariaLabel.length > 0);
    assert.ok(en.text.length > 0 && en.ariaLabel.length > 0);
    assert.notEqual(bm.text, en.text);
    assert.ok(!forbidden.test(bm.text) && !forbidden.test(bm.ariaLabel));
    assert.ok(!forbidden.test(en.text) && !forbidden.test(en.ariaLabel));
  }

  for (const collapsed of [false, true]) {
    const bm = sceneToggleLabel(collapsed, 'bm');
    const en = sceneToggleLabel(collapsed, 'en');
    assert.ok(bm.text.length > 0 && bm.ariaLabel.length > 0);
    assert.ok(en.text.length > 0 && en.ariaLabel.length > 0);
    assert.notEqual(bm.text, en.text);
    assert.ok(!forbidden.test(bm.text) && !forbidden.test(bm.ariaLabel));
    assert.ok(!forbidden.test(en.text) && !forbidden.test(en.ariaLabel));
  }
});
