import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUDIO_STORAGE_KEY,
  DEFAULT_AUDIO,
  clampVolume,
  normalizeAudioSettings,
  effectiveMusicVolume,
  effectiveSfxVolume,
  audioButtonLabel
} from '../mjs/audio-settings.mjs';

test('DEFAULT_AUDIO provides balanced cozy levels and storage key', () => {
  assert.equal(AUDIO_STORAGE_KEY, 'shop-route-audio-v1');
  assert.deepEqual(DEFAULT_AUDIO, {
    muted: false,
    master: 0.8,
    music: 0.45,
    sfx: 0.75
  });
});

test('clampVolume clamps boundaries and handles invalid values safely', () => {
  assert.equal(clampVolume(-0.5, 0.5), 0);
  assert.equal(clampVolume(1.8, 0.5), 1);
  assert.equal(clampVolume(0.35, 0.5), 0.35);
  assert.equal(clampVolume(0, 0.5), 0);
  assert.equal(clampVolume(1, 0.5), 1);
  assert.equal(clampVolume(NaN, 0.42), 0.42);
  assert.equal(clampVolume('bad', 0.42), 0.42);
  assert.equal(clampVolume(null, 0.42), 0.42);
});

test('normalizeAudioSettings handles corrupt inputs and coerces fields', () => {
  assert.deepEqual(normalizeAudioSettings(null), DEFAULT_AUDIO);
  assert.deepEqual(normalizeAudioSettings('oops'), DEFAULT_AUDIO);
  assert.deepEqual(
    normalizeAudioSettings({ muted: 1, master: 2, music: -1, sfx: 0.6 }),
    { muted: true, master: 1, music: 0, sfx: 0.6 }
  );
});

test('effectiveMusicVolume and effectiveSfxVolume scale by master and zero out when muted', () => {
  const s = { muted: false, master: 0.5, music: 0.4, sfx: 0.8 };
  assert.ok(Math.abs(effectiveMusicVolume(s) - 0.2) < 1e-6);
  assert.ok(Math.abs(effectiveSfxVolume(s) - 0.4) < 1e-6);

  const muted = { ...s, muted: true };
  assert.equal(effectiveMusicVolume(muted), 0);
  assert.equal(effectiveSfxVolume(muted), 0);
});

test('audioButtonLabel returns bilingual BM and EN text and aria labels without forbidden terms', () => {
  const forbidden = /warung/i;
  for (const muted of [false, true]) {
    const bm = audioButtonLabel(muted, 'bm');
    const en = audioButtonLabel(muted, 'en');
    assert.ok(bm.text.length > 0 && bm.ariaLabel.length > 0);
    assert.ok(en.text.length > 0 && en.ariaLabel.length > 0);
    assert.notEqual(bm.text, en.text);
    assert.ok(!forbidden.test(bm.text) && !forbidden.test(bm.ariaLabel));
    assert.ok(!forbidden.test(en.text) && !forbidden.test(en.ariaLabel));
  }
  assert.equal(audioButtonLabel(false, 'bm').text, 'Bunyi');
  assert.equal(audioButtonLabel(true, 'bm').text, 'Senyap');
  assert.equal(audioButtonLabel(false, 'en').text, 'Audio');
  assert.equal(audioButtonLabel(true, 'en').text, 'Muted');
});
