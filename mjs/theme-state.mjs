export const THEME_STORAGE_KEY = 'shop-route-theme';
export const THEMES = ['light', 'dark'];

export function normalizeTheme(raw, prefersDark = false) {
  if (raw === 'light' || raw === 'dark') return raw;
  return prefersDark ? 'dark' : 'light';
}

export function nextTheme(current) {
  return current === 'dark' ? 'light' : 'dark';
}

export function themeButtonLabel(theme, lang = 'bm') {
  const isDark = theme === 'dark';
  if (lang === 'en') {
    return {
      text: isDark ? '☀ Light' : '☾ Dark',
      ariaLabel: isDark ? 'Switch to Light Mode' : 'Switch to Night-Shift Dark Mode',
    };
  }
  return {
    text: isDark ? '☀ Cerah' : '☾ Gelap',
    ariaLabel: isDark ? 'Tukar kepada Mod Cerah' : 'Tukar kepada Mod Gelap',
  };
}

export function metaThemeColor(theme) {
  return theme === 'dark' ? '#141210' : '#f66d33';
}

export function panelToggleLabel(collapsed, lang = 'bm') {
  if (lang === 'en') {
    return {
      text: collapsed ? '« Open Panel' : 'Hide Panel »',
      ariaLabel: collapsed ? 'Open side panel (shortcut ])' : 'Collapse side panel (shortcut ])',
    };
  }
  return {
    text: collapsed ? '« Buka Panel' : 'Tutup Panel »',
    ariaLabel: collapsed ? 'Buka panel sisi (pintasan ])' : 'Tutup panel sisi (pintasan ])',
  };
}

export function shouldTogglePanelOnKey({ key, inInput, hasOpenDialog, atHome, layout }) {
  return key === ']' && !inInput && !hasOpenDialog && !atHome && layout === 'desktop';
}

export function shiftBannerCopy({ day, skinName = '', lang = 'bm' }) {
  const num = Number(day) || 1;
  if (lang === 'en') {
    return {
      badge: '🔔 Shop open',
      title: `Day ${num} · Shift ${num}`,
      subtitle: skinName ? `Delivery route: ${skinName}` : 'Deliver fresh fruit and balance the till',
    };
  }
  return {
    badge: '🔔 Kedai dibuka',
    title: `Hari ${num} · Syif ${num}`,
    subtitle: skinName ? `Laluan penghantaran: ${skinName}` : 'Hantar buah segar dan imbang tunai kedai',
  };
}
