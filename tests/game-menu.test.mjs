import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MENU_TABS,
  shouldToggleGameMenuOnEscape,
  gameMenuButtonLabel,
  fullscreenLabel
} from '../mjs/game-menu-state.mjs';

test('MENU_TABS defines menu and settings tabs in order', () => {
  assert.deepEqual(MENU_TABS, ['menu', 'settings']);
});

test('shouldToggleGameMenuOnEscape toggles cleanly and yields to other open dialogs', () => {
  assert.equal(shouldToggleGameMenuOnEscape({ activeDialogId: '', menuOpen: false }), 'open');
  assert.equal(shouldToggleGameMenuOnEscape({ activeDialogId: null, menuOpen: false }), 'open');
  assert.equal(shouldToggleGameMenuOnEscape({ activeDialogId: 'game-menu', menuOpen: true }), 'close');
  assert.equal(shouldToggleGameMenuOnEscape({ activeDialogId: '', menuOpen: true }), 'close');
  assert.equal(shouldToggleGameMenuOnEscape({ activeDialogId: 'fieldbook', menuOpen: false }), 'ignore');
  assert.equal(shouldToggleGameMenuOnEscape({ activeDialogId: 'adaptive-desk', menuOpen: false }), 'ignore');
  assert.equal(shouldToggleGameMenuOnEscape({ activeDialogId: 'dispatch-desk', menuOpen: false }), 'ignore');
  assert.equal(shouldToggleGameMenuOnEscape({ activeDialogId: 'account-dialog', menuOpen: false }), 'ignore');
});

test('gameMenuButtonLabel and fullscreenLabel return bilingual BM/EN copy without forbidden terms', () => {
  const forbidden = /warung/i;
  for (const lang of ['bm', 'en']) {
    const btn = gameMenuButtonLabel(lang);
    assert.ok(btn.text.length > 0 && btn.ariaLabel.length > 0);
    assert.ok(!forbidden.test(btn.text) && !forbidden.test(btn.ariaLabel));
    for (const fs of [false, true]) {
      const fl = fullscreenLabel(fs, lang);
      assert.ok(fl.length > 0 && !forbidden.test(fl));
    }
  }
  assert.equal(fullscreenLabel(false, 'bm'), 'Skrin penuh');
  assert.equal(fullscreenLabel(true, 'bm'), 'Keluar skrin penuh');
  assert.equal(fullscreenLabel(false, 'en'), 'Fullscreen');
  assert.equal(fullscreenLabel(true, 'en'), 'Exit fullscreen');
});
