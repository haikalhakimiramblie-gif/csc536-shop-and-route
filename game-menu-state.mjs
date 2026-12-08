/** Tabs supported inside the unified Escape / Menu overlay. */
export const MENU_TABS = ['menu', 'settings'];

/**
 * Determine how pressing Escape should interact with the unified Game Menu.
 * Other open modals (fieldbook, adaptive, dispatch, account) keep native Escape handling.
 * @param {{ activeDialogId?: string | null, menuOpen?: boolean }} state
 * @returns {'open' | 'close' | 'ignore'}
 */
export function shouldToggleGameMenuOnEscape({ activeDialogId = '', menuOpen = false } = {}) {
  const id = String(activeDialogId || '').trim();
  if (id && id !== 'game-menu') return 'ignore';
  return menuOpen ? 'close' : 'open';
}

/**
 * Bilingual text and accessible label for the top-right HUD Menu toggle button.
 * @param {'bm' | 'en'} lang
 * @returns {{ text: string, ariaLabel: string }}
 */
export function gameMenuButtonLabel(lang) {
  return lang === 'en'
    ? { text: '☰ Menu', ariaLabel: 'Open game menu and settings (Esc)' }
    : { text: '☰ Menu', ariaLabel: 'Buka menu permainan dan tetapan (Esc)' };
}

/**
 * Bilingual label for Fullscreen toggle controls.
 * @param {boolean} isFullscreen
 * @param {'bm' | 'en'} lang
 * @returns {string}
 */
export function fullscreenLabel(isFullscreen, lang) {
  const en = lang === 'en';
  if (isFullscreen) return en ? 'Exit fullscreen' : 'Keluar skrin penuh';
  return en ? 'Fullscreen' : 'Skrin penuh';
}
