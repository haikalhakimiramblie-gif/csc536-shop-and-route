/** Supported display modes: automatic breakpoint detection or explicit tablet/mobile layout. */
export const VIEW_MODES = ['auto', 'tablet', 'mobile'];

const VIEW_LABELS = {
  auto: {
    bm: { text: 'Paparan: Auto', ariaLabel: 'Mod paparan automatik mengikut saiz skrin. Klik untuk tukar ke mod tablet.' },
    en: { text: 'View: Auto', ariaLabel: 'Automatic display mode by screen size. Click to switch to tablet mode.' }
  },
  tablet: {
    bm: { text: 'Mod Tablet', ariaLabel: 'Mod tablet aktif. Klik untuk tukar ke mod mudah alih.' },
    en: { text: 'Tablet mode', ariaLabel: 'Tablet mode active. Click to switch to mobile mode.' }
  },
  mobile: {
    bm: { text: 'Mod Mudah Alih', ariaLabel: 'Mod mudah alih aktif. Klik untuk kembali ke mod automatik.' },
    en: { text: 'Mobile mode', ariaLabel: 'Mobile mode active. Click to return to automatic mode.' }
  }
};

/**
 * Normalise a persisted display mode value to a supported option.
 * @param {unknown} raw
 * @returns {'auto' | 'tablet' | 'mobile'}
 */
export function normalizeViewMode(raw) {
  return VIEW_MODES.includes(raw) ? raw : 'auto';
}

/**
 * Advance to the next display mode in the cycle: auto -> tablet -> mobile -> auto.
 * @param {unknown} current
 * @returns {'auto' | 'tablet' | 'mobile'}
 */
export function nextViewMode(current) {
  const idx = VIEW_MODES.indexOf(normalizeViewMode(current));
  return VIEW_MODES[(idx + 1) % VIEW_MODES.length];
}

/**
 * Resolve the effective layout class from the chosen mode and viewport width.
 * @param {unknown} mode
 * @param {number} width
 * @param {number} [height=800]
 * @returns {'mobile' | 'tablet' | 'desktop'}
 */
export function resolveEffectiveLayout(mode, width, height = 800) {
  const normalized = normalizeViewMode(mode);
  if (normalized === 'mobile') return 'mobile';
  if (normalized === 'tablet') return 'tablet';
  if (width <= 640) return 'mobile';
  if (width <= 960) return 'tablet';
  return height < 0 ? 'desktop' : 'desktop';
}

/**
 * Return bilingual button text and accessible label for the active display mode.
 * @param {unknown} mode
 * @param {'bm' | 'en'} lang
 * @returns {{ text: string, ariaLabel: string }}
 */
export function viewModeLabel(mode, lang) {
  const normalized = normalizeViewMode(mode);
  const locale = lang === 'en' ? 'en' : 'bm';
  return VIEW_LABELS[normalized][locale];
}

/**
 * Return bilingual button text and accessible label for toggling the 3D viewport.
 * @param {boolean} collapsed
 * @param {'bm' | 'en'} lang
 * @returns {{ text: string, ariaLabel: string }}
 */
export function sceneToggleLabel(collapsed, lang) {
  const en = lang === 'en';
  if (collapsed) {
    return en
      ? { text: 'Show 3D', ariaLabel: 'Show 3D scene viewport' }
      : { text: 'Tunjuk 3D', ariaLabel: 'Tunjukkan paparan adegan 3D' };
  }
  return en
    ? { text: 'Hide 3D', ariaLabel: 'Hide 3D scene viewport' }
    : { text: 'Sembunyi 3D', ariaLabel: 'Sembunyikan paparan adegan 3D' };
}
