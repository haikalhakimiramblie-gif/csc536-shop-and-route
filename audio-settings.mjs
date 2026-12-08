/** Persisted audio setting key and default volume configuration. */
export const AUDIO_STORAGE_KEY = 'shop-route-audio-v1';

export const DEFAULT_AUDIO = {
  muted: false,
  master: 0.8,
  music: 0.45,
  sfx: 0.75
};

/**
 * Clamp a numeric volume factor into [0, 1], falling back cleanly on invalid values.
 * @param {unknown} value
 * @param {number} [fallback=0.5]
 * @returns {number}
 */
export function clampVolume(value, fallback = 0.5) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

/**
 * Normalise arbitrary persisted audio configuration into valid settings.
 * @param {unknown} raw
 * @returns {{ muted: boolean, master: number, music: number, sfx: number }}
 */
export function normalizeAudioSettings(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_AUDIO };
  return {
    muted: Boolean(raw.muted),
    master: clampVolume(raw.master, DEFAULT_AUDIO.master),
    music: clampVolume(raw.music, DEFAULT_AUDIO.music),
    sfx: clampVolume(raw.sfx, DEFAULT_AUDIO.sfx)
  };
}

/**
 * Compute effective background music volume in [0, 1].
 * @param {{ muted: boolean, master: number, music: number }} settings
 * @returns {number}
 */
export function effectiveMusicVolume(settings) {
  if (!settings || settings.muted) return 0;
  return clampVolume(settings.master, DEFAULT_AUDIO.master) * clampVolume(settings.music, DEFAULT_AUDIO.music);
}

/**
 * Compute effective sound effects volume in [0, 1].
 * @param {{ muted: boolean, master: number, sfx: number }} settings
 * @returns {number}
 */
export function effectiveSfxVolume(settings) {
  if (!settings || settings.muted) return 0;
  return clampVolume(settings.master, DEFAULT_AUDIO.master) * clampVolume(settings.sfx, DEFAULT_AUDIO.sfx);
}

/**
 * Return bilingual label and aria-label for the header Audio button.
 * @param {boolean} muted
 * @param {'bm' | 'en'} lang
 * @returns {{ text: string, ariaLabel: string }}
 */
export function audioButtonLabel(muted, lang) {
  const en = lang === 'en';
  if (muted) {
    return en
      ? { text: 'Muted', ariaLabel: 'Audio muted. Open sound and volume settings.' }
      : { text: 'Senyap', ariaLabel: 'Bunyi disenyapkan. Buka tetapan bunyi dan kelantangan.' };
  }
  return en
    ? { text: 'Audio', ariaLabel: 'Audio on. Open sound and volume settings.' }
    : { text: 'Bunyi', ariaLabel: 'Bunyi aktif. Buka tetapan bunyi dan kelantangan.' };
}
