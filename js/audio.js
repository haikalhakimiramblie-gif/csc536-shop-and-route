import {
  AUDIO_STORAGE_KEY,
  DEFAULT_AUDIO,
  clampVolume,
  normalizeAudioSettings,
  effectiveMusicVolume,
  effectiveSfxVolume,
  audioButtonLabel
} from '../mjs/audio-settings.mjs?v=5';

function loadSettings() {
  try {
    const raw = localStorage.getItem(AUDIO_STORAGE_KEY);
    return raw ? normalizeAudioSettings(JSON.parse(raw)) : { ...DEFAULT_AUDIO };
  } catch {
    return { ...DEFAULT_AUDIO };
  }
}

function saveSettings(settings) {
  try {
    localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(settings));
  } catch {}
}

/**
 * Create the offline background-music + procedural Web Audio SFX controller
 * and its bilingual Volume Settings dialog.
 */
export function createAudioController({
  language,
  bgmUrl = './assets/audio/andriih-cozy-soulful-music-599220.mp3'
}) {
  let settings = loadSettings();
  let ctx = null;
  let sfxMaster = null;
  let unlocked = false;
  let lastSfx = null;
  let vanNodes = null;
  let sourceEl = null;

  const t = (en, bm) => (language() === 'en' ? en : bm);

  const bgm = new Audio();
  bgm.loop = true;
  bgm.preload = 'none';
  bgm.volume = effectiveMusicVolume(settings);
  let bgmAttached = false;

  function ensureBgmSource() {
    if (bgmAttached) return;
    bgmAttached = true;
    bgm.src = bgmUrl;
  }

  const dlg = document.createElement('dialog');
  dlg.id = 'audio-dialog';
  dlg.className = 'audio-dialog';
  dlg.setAttribute('aria-labelledby', 'audio-title');
  document.body.append(dlg);

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      sfxMaster = ctx.createGain();
      sfxMaster.gain.value = effectiveSfxVolume(settings);
      sfxMaster.connect(ctx.destination);
      return ctx;
    } catch {
      return null;
    }
  }

  const mountedContainers = new Set();
  const boundContainers = new WeakSet();

  function applyVolumes() {
    const mv = effectiveMusicVolume(settings);
    const sv = effectiveSfxVolume(settings);
    bgm.volume = mv;
    if (sfxMaster && ctx) {
      sfxMaster.gain.setTargetAtTime(sv, ctx.currentTime, 0.02);
    }
    if (vanNodes?.gain && ctx) {
      vanNodes.gain.gain.setTargetAtTime(sv * 0.14, ctx.currentTime, 0.04);
    }
    if (mv === 0 || document.hidden) {
      if (!bgm.paused) bgm.pause();
    } else if (unlocked && bgm.paused) {
      ensureBgmSource();
      bgm.play()?.catch(() => {});
    }
    paintButton();
    for (const el of mountedContainers) {
      if (el.isConnected) {
        if (!syncControlsIn(el)) renderControlsInto(el);
      } else {
        mountedContainers.delete(el);
      }
    }
    if (dlg.open) syncControlsIn(dlg);
  }

  function unlock() {
    unlocked = true;
    ensureContext();
    if (!document.hidden && effectiveMusicVolume(settings) > 0 && bgm.paused) {
      ensureBgmSource();
      bgm.play()?.catch(() => {});
    }
  }

  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (!bgm.paused) bgm.pause();
      if (vanNodes?.gain && ctx) vanNodes.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    } else {
      applyVolumes();
    }
  });

  function tone(freq, {
    type = 'triangle',
    startOffset = 0,
    duration = 0.12,
    gain = 0.2,
    freqEnd = null
  } = {}) {
    const audioCtx = ensureContext();
    if (!audioCtx || !sfxMaster || effectiveSfxVolume(settings) <= 0) return;
    const now = audioCtx.currentTime + startOffset;
    const osc = audioCtx.createOscillator();
    const env = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gain, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(env);
    env.connect(sfxMaster);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function play(name) {
    lastSfx = name;
    unlock();
    if (effectiveSfxVolume(settings) <= 0) return;
    switch (name) {
      case 'shopOpen':
        // Hanging brass shop-door bell chime (wooden latch click + "ding-aling!")
        tone(180, { type: 'triangle', startOffset: 0, duration: 0.035, gain: 0.08, freqEnd: 110 });
        tone(1567.98, { type: 'sine', startOffset: 0.04, duration: 0.55, gain: 0.22 });
        tone(2349.32, { type: 'sine', startOffset: 0.04, duration: 0.42, gain: 0.1 });
        tone(3135.96, { type: 'triangle', startOffset: 0.04, duration: 0.3, gain: 0.06 });
        tone(4186.01, { type: 'sine', startOffset: 0.04, duration: 0.22, gain: 0.04 });
        tone(1318.51, { type: 'sine', startOffset: 0.22, duration: 0.85, gain: 0.24 });
        tone(1975.53, { type: 'sine', startOffset: 0.22, duration: 0.58, gain: 0.1 });
        tone(2637.02, { type: 'triangle', startOffset: 0.22, duration: 0.4, gain: 0.06 });
        tone(1567.98, { type: 'sine', startOffset: 0.39, duration: 0.6, gain: 0.1 });
        break;
      case 'click':
        tone(520, { type: 'sine', duration: 0.06, gain: 0.12, freqEnd: 440 });
        break;
      case 'pack':
        tone(420, { type: 'triangle', duration: 0.09, gain: 0.18, freqEnd: 620 });
        break;
      case 'undo':
        tone(480, { type: 'triangle', duration: 0.1, gain: 0.16, freqEnd: 310 });
        break;
      case 'seal':
        tone(260, { type: 'triangle', startOffset: 0, duration: 0.08, gain: 0.18, freqEnd: 190 });
        tone(523.25, { type: 'sine', startOffset: 0.07, duration: 0.16, gain: 0.18 });
        tone(783.99, { type: 'sine', startOffset: 0.13, duration: 0.22, gain: 0.18 });
        break;
      case 'routeStep':
        tone(587.33, { type: 'triangle', duration: 0.08, gain: 0.17, freqEnd: 680 });
        break;
      case 'edgeSelect':
        tone(660, { type: 'sine', duration: 0.08, gain: 0.16, freqEnd: 740 });
        break;
      case 'edgeDeselect':
        tone(440, { type: 'sine', duration: 0.08, gain: 0.14, freqEnd: 370 });
        break;
      case 'cashRegister':
        tone(340, { type: 'square', startOffset: 0, duration: 0.04, gain: 0.07 });
        tone(1046.5, { type: 'sine', startOffset: 0.05, duration: 0.18, gain: 0.2 });
        tone(1567.98, { type: 'sine', startOffset: 0.11, duration: 0.28, gain: 0.22 });
        break;
      case 'success':
        tone(523.25, { type: 'triangle', startOffset: 0, duration: 0.14, gain: 0.18 });
        tone(659.25, { type: 'triangle', startOffset: 0.08, duration: 0.16, gain: 0.18 });
        tone(783.99, { type: 'sine', startOffset: 0.16, duration: 0.24, gain: 0.2 });
        break;
      case 'error':
        tone(210, { type: 'triangle', startOffset: 0, duration: 0.14, gain: 0.2, freqEnd: 155 });
        tone(165, { type: 'sine', startOffset: 0.08, duration: 0.16, gain: 0.16, freqEnd: 130 });
        break;
      case 'shiftComplete':
        tone(523.25, { type: 'triangle', startOffset: 0, duration: 0.14, gain: 0.19 });
        tone(659.25, { type: 'triangle', startOffset: 0.09, duration: 0.14, gain: 0.19 });
        tone(783.99, { type: 'triangle', startOffset: 0.18, duration: 0.16, gain: 0.2 });
        tone(1046.5, { type: 'sine', startOffset: 0.27, duration: 0.36, gain: 0.24 });
        break;
      case 'shiftFail':
        tone(329.63, { type: 'triangle', startOffset: 0, duration: 0.18, gain: 0.18 });
        tone(261.63, { type: 'triangle', startOffset: 0.14, duration: 0.28, gain: 0.18, freqEnd: 220 });
        break;
      case 'modalOpen':
        tone(440, { type: 'sine', duration: 0.1, gain: 0.12, freqEnd: 560 });
        break;
      case 'modalClose':
        tone(520, { type: 'sine', duration: 0.09, gain: 0.11, freqEnd: 390 });
        break;
      default:
        tone(520, { type: 'sine', duration: 0.06, gain: 0.1 });
        break;
    }
  }

  function stopVan(arrived = false) {
    if (vanNodes) {
      const { osc, lfo, gain } = vanNodes;
      vanNodes = null;
      if (ctx) {
        const now = ctx.currentTime;
        try {
          gain.gain.setTargetAtTime(0.0001, now, 0.04);
          osc.stop(now + 0.12);
          lfo.stop(now + 0.12);
        } catch {}
      }
    }
    if (arrived) {
      lastSfx = 'vanArrive';
      if (effectiveSfxVolume(settings) > 0) {
        tone(783.99, { type: 'sine', startOffset: 0, duration: 0.14, gain: 0.2 });
        tone(1046.5, { type: 'sine', startOffset: 0.09, duration: 0.28, gain: 0.22 });
      }
    }
  }

  function startVan() {
    stopVan(false);
    lastSfx = 'vanMove';
    unlock();
    const sv = effectiveSfxVolume(settings);
    const audioCtx = ensureContext();
    // Friendly van horn double beep
    if (sv > 0) {
      tone(587.33, { type: 'triangle', startOffset: 0, duration: 0.09, gain: 0.18 });
      tone(587.33, { type: 'triangle', startOffset: 0.12, duration: 0.11, gain: 0.18 });
    }
    if (!audioCtx || !sfxMaster) return;
    try {
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const lfo = audioCtx.createOscillator();
      const lfoGain = audioCtx.createGain();
      const filter = audioCtx.createBiquadFilter();
      const gain = audioCtx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(72, now);
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(11, now);
      lfoGain.gain.setValueAtTime(5, now);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(220, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(sv * 0.14, now + 0.12);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(sfxMaster);
      osc.start(now);
      lfo.start(now);
      vanNodes = { osc, lfo, gain };
    } catch {}
  }

  function setVolume(key, value) {
    if (!['master', 'music', 'sfx'].includes(key)) return;
    settings = { ...settings, [key]: clampVolume(Number(value), settings[key]) };
    if (settings[key] > 0 && settings.muted && key === 'master') {
      settings.muted = false;
    }
    saveSettings(settings);
    applyVolumes();
  }

  function toggleMute() {
    settings = { ...settings, muted: !settings.muted };
    saveSettings(settings);
    applyVolumes();
  }

  function paintButton() {
    const btn = document.querySelector('#audio-btn');
    if (!btn) return;
    const lbl = audioButtonLabel(settings.muted, language());
    btn.textContent = lbl.text;
    btn.setAttribute('aria-label', lbl.ariaLabel);
    btn.setAttribute('aria-pressed', String(settings.muted));
    btn.dataset.muted = String(settings.muted);
  }

  function controlsMarkup() {
    const pct = n => Math.round(n * 100);
    const slider = (key, label) => `
      <label class="audio-row">
        <span class="audio-row-head"><span>${label}</span><strong data-audio-pct="${key}">${pct(settings[key])}%</strong></span>
        <input type="range" min="0" max="100" step="1" value="${pct(settings[key])}" data-audio-range="${key}" aria-label="${label}">
      </label>`;
    return `
      <div class="audio-toggles">
        <button type="button" data-audio="mute" aria-pressed="${settings.muted}" class="${settings.muted ? 'primary' : ''}">
          ${settings.muted ? t('Unmute all audio', 'Nyahsenyapkan semua bunyi') : t('Mute all audio', 'Senyapkan semua bunyi')}
        </button>
        <button type="button" data-audio="test">${t('Test sound', 'Uji bunyi')}</button>
      </div>
      <div class="audio-sliders">
        ${slider('master', t('Master volume', 'Kelantangan utama'))}
        ${slider('music', t('Cozy background music', 'Muzik latar'))}
        ${slider('sfx', t('Sound effects & van', 'Kesan bunyi & van'))}
      </div>
      <p class="audio-credit"><small>${t('Track: Cozy Soulful Music (offline loop)', 'Lagu: Cozy Soulful Music (gelung luar talian)')}</small></p>`;
  }

  function syncControlsIn(container) {
    if (!container) return false;
    const muteBtn = container.querySelector('[data-audio="mute"]');
    const masterRange = container.querySelector('[data-audio-range="master"]');
    if (!muteBtn || !masterRange) return false;
    muteBtn.setAttribute('aria-pressed', String(settings.muted));
    muteBtn.classList.toggle('primary', settings.muted);
    muteBtn.textContent = settings.muted
      ? t('Unmute all audio', 'Nyahsenyapkan semua bunyi')
      : t('Mute all audio', 'Senyapkan semua bunyi');
    for (const key of ['master', 'music', 'sfx']) {
      const pctVal = Math.round(settings[key] * 100);
      const pctEl = container.querySelector(`[data-audio-pct="${key}"]`);
      if (pctEl) pctEl.textContent = `${pctVal}%`;
      const rangeEl = container.querySelector(`[data-audio-range="${key}"]`);
      if (rangeEl && Number(rangeEl.value) !== pctVal) {
        rangeEl.value = String(pctVal);
      }
    }
    return true;
  }

  function renderControlsInto(container) {
    if (!container) return;
    const focusedAttr = container.contains(document.activeElement)
      ? (document.activeElement?.dataset?.audio ? `[data-audio="${document.activeElement.dataset.audio}"]` : document.activeElement?.dataset?.audioRange ? `[data-audio-range="${document.activeElement.dataset.audioRange}"]` : null)
      : null;
    container.innerHTML = controlsMarkup();
    container.dataset.audioLang = language();
    if (focusedAttr) container.querySelector(focusedAttr)?.focus({ preventScroll: true });
  }

  function bindContainer(container) {
    if (!container || boundContainers.has(container)) return;
    boundContainers.add(container);
    container.addEventListener('input', e => {
      const key = e.target?.dataset?.audioRange;
      if (!key) return;
      const rawPct = Number(e.target.value);
      setVolume(key, rawPct / 100);
    });
    container.addEventListener('click', e => {
      const act = e.target.closest('[data-audio]')?.dataset.audio;
      if (!act) return;
      if (act === 'close') {
        play('modalClose');
        dlg.close();
        return;
      }
      if (act === 'mute') {
        toggleMute();
        if (!settings.muted) play('click');
        return;
      }
      if (act === 'test') {
        if (settings.muted) {
          settings = { ...settings, muted: false };
          saveSettings(settings);
          applyVolumes();
        }
        play('shopOpen');
      }
    });
  }

  function mountControls(container) {
    if (!container) return;
    mountedContainers.add(container);
    bindContainer(container);
    if (container.dataset.audioLang === language() && syncControlsIn(container)) return;
    renderControlsInto(container);
  }

  function renderDialog() {
    dlg.innerHTML = `
      <div class="book-head">
        <strong id="audio-title">${t('Sound & volume settings', 'Tetapan bunyi & kelantangan')}</strong>
        <button type="button" data-audio="close">${t('Close', 'Tutup')}</button>
      </div>
      <div class="book-body audio-body">
        <p class="audio-note">${t('Adjust cozy background music and interactive sound effects independently.', 'Laraskan muzik latar dan kesan bunyi interaksi secara berasingan.')}</p>
        ${controlsMarkup()}
      </div>`;
  }

  function openSettings(event) {
    sourceEl = event?.currentTarget ?? document.activeElement;
    unlock();
    play('modalOpen');
    renderDialog();
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('[data-audio="mute"]')?.focus({ preventScroll: true });
  }

  bindContainer(dlg);

  dlg.addEventListener('close', () => {
    dlg.innerHTML = '';
    sourceEl?.focus?.();
  });

  paintButton();

  return {
    play,
    startVan,
    stopVan,
    openSettings,
    mountControls,
    paintButton,
    unlock,
    setVolume,
    toggleMute,
    state() {
      return {
        ...settings,
        effectiveMusic: effectiveMusicVolume(settings),
        effectiveSfx: effectiveSfxVolume(settings),
        musicPlaying: !bgm.paused,
        vanRunning: Boolean(vanNodes),
        lastSfx,
        bgmSrc: bgmUrl,
        bgmLoaded: bgmAttached
      };
    }
  };
}
