import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_STORAGE_KEY,
  THEMES,
  normalizeTheme,
  nextTheme,
  themeButtonLabel,
  metaThemeColor,
  panelToggleLabel,
  shouldTogglePanelOnKey,
  shiftBannerCopy,
} from '../mjs/theme-state.mjs';

test('THEME_STORAGE_KEY and THEMES expose light and dark constants', () => {
  assert.equal(THEME_STORAGE_KEY, 'shop-route-theme');
  assert.deepEqual(THEMES, ['light', 'dark']);
});

test('normalizeTheme honors stored theme or falls back to prefersDark', () => {
  assert.equal(normalizeTheme('dark', false), 'dark');
  assert.equal(normalizeTheme('light', true), 'light');
  assert.equal(normalizeTheme(null, true), 'dark');
  assert.equal(normalizeTheme(null, false), 'light');
  assert.equal(normalizeTheme('neon', true), 'dark');
  assert.equal(normalizeTheme('invalid', false), 'light');
});

test('nextTheme flips cleanly between light and dark', () => {
  assert.equal(nextTheme('light'), 'dark');
  assert.equal(nextTheme('dark'), 'light');
  assert.equal(nextTheme('unknown'), 'dark');
});

test('themeButtonLabel returns bilingual BM/EN copy without forbidden terms', () => {
  const lightBm = themeButtonLabel('light', 'bm');
  const darkBm = themeButtonLabel('dark', 'bm');
  const lightEn = themeButtonLabel('light', 'en');
  const darkEn = themeButtonLabel('dark', 'en');
  assert.match(lightBm.text, /Gelap/);
  assert.match(darkBm.text, /Cerah/);
  assert.match(lightEn.text, /Dark/);
  assert.match(darkEn.text, /Light/);
  for (const item of [lightBm, darkBm, lightEn, darkEn]) {
    assert.ok(item.ariaLabel.length > 8);
    assert.equal(/warung/i.test(item.text + item.ariaLabel), false);
  }
});

test('metaThemeColor matches Night-Shift Dark and Light header tones', () => {
  assert.equal(metaThemeColor('dark'), '#141210');
  assert.equal(metaThemeColor('light'), '#f66d33');
});

test('panelToggleLabel returns bilingual drawer edge labels and aria descriptions', () => {
  assert.equal(panelToggleLabel(false, 'bm').text, 'Tutup Panel »');
  assert.equal(panelToggleLabel(true, 'bm').text, '« Buka Panel');
  assert.equal(panelToggleLabel(false, 'en').text, 'Hide Panel »');
  assert.equal(panelToggleLabel(true, 'en').text, '« Open Panel');
  assert.ok(panelToggleLabel(false, 'bm').ariaLabel.includes(']'));
  assert.ok(panelToggleLabel(true, 'en').ariaLabel.includes(']'));
});

test('shouldTogglePanelOnKey triggers only for ] on active desktop gameplay without open modal or input focus', () => {
  assert.equal(shouldTogglePanelOnKey({ key: ']', inInput: false, hasOpenDialog: false, atHome: false, layout: 'desktop' }), true);
  assert.equal(shouldTogglePanelOnKey({ key: ']', inInput: true, hasOpenDialog: false, atHome: false, layout: 'desktop' }), false);
  assert.equal(shouldTogglePanelOnKey({ key: ']', inInput: false, hasOpenDialog: true, atHome: false, layout: 'desktop' }), false);
  assert.equal(shouldTogglePanelOnKey({ key: ']', inInput: false, hasOpenDialog: false, atHome: true, layout: 'desktop' }), false);
  assert.equal(shouldTogglePanelOnKey({ key: ']', inInput: false, hasOpenDialog: false, atHome: false, layout: 'mobile' }), false);
  assert.equal(shouldTogglePanelOnKey({ key: ']', inInput: false, hasOpenDialog: false, atHome: false, layout: 'tablet' }), false);
  assert.equal(shouldTogglePanelOnKey({ key: 'Escape', inInput: false, hasOpenDialog: false, atHome: false, layout: 'desktop' }), false);
});

test('shiftBannerCopy builds bilingual BM/EN Day & Shift headline with bell badge and skin', () => {
  const bm = shiftBannerCopy({ day: 2, skinName: 'Bandar Moden', lang: 'bm' });
  const en = shiftBannerCopy({ day: 2, skinName: 'Modern City', lang: 'en' });
  assert.equal(bm.badge, '🔔 Kedai dibuka');
  assert.equal(bm.title, 'Hari 2 · Syif 2');
  assert.match(bm.subtitle, /Bandar Moden/);
  assert.equal(en.badge, '🔔 Shop open');
  assert.equal(en.title, 'Day 2 · Shift 2');
  assert.match(en.subtitle, /Modern City/);
  assert.equal(/warung/i.test(bm.badge + bm.title + bm.subtitle), false);
});
