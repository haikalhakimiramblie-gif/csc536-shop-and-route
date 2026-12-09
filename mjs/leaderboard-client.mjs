/** Pluggable leaderboard client adapter: uses Cloudflare Pages REST API online, falls back to localStorage offline. */

import {
  LEADERBOARD_STORAGE_KEY,
  validateSubmission,
  validatePrivacyUpdate,
  mergePersonalBest,
  projectPublicBoard
} from './leaderboard.mjs';

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function readLocalEntries(storage, storageKey) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalEntries(storage, storageKey, entries) {
  if (!storage) return false;
  try {
    storage.setItem(storageKey, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}

/**
 * Determine whether remote Cloudflare Pages API endpoints should be called.
 * Avoids sending 404 requests to offline serve.py loopback unless Wrangler dev port 8788 or explicit apiBase is active.
 * @param {{ locationObj?: Location | { protocol?: string, hostname?: string, port?: string }, apiBase?: string | null }} opts
 * @returns {{ useApi: boolean, base: string }}
 */
export function detectRemoteApi({ locationObj, apiBase = null } = {}) {
  if (typeof apiBase === 'string' && apiBase.trim()) {
    return { useApi: true, base: apiBase.trim().replace(/\/+$/, '') };
  }
  const loc = locationObj ?? (typeof window !== 'undefined' ? window.location : null);
  if (!loc) return { useApi: false, base: '' };
  const protocol = String(loc.protocol || '');
  const host = String(loc.hostname || '').toLowerCase();
  const port = String(loc.port || '');
  const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
  if (isLoopback) {
    return port === '8788' ? { useApi: true, base: '' } : { useApi: false, base: '' };
  }
  if (protocol === 'https:' || protocol === 'http:') {
    return { useApi: true, base: '' };
  }
  return { useApi: false, base: '' };
}

/**
 * Create a pluggable leaderboard storage client with synchronous validation and local fallback.
 * @param {{ storage?: Storage | null, fetchImpl?: typeof fetch | null, locationObj?: object | null, apiBase?: string | null, storageKey?: string }} options
 */
export function createLeaderboardClient({
  storage = defaultStorage(),
  fetchImpl = typeof fetch === 'function' ? fetch.bind(globalThis) : null,
  locationObj = undefined,
  apiBase = null,
  storageKey = LEADERBOARD_STORAGE_KEY
} = {}) {
  const remote = detectRemoteApi({ locationObj, apiBase });

  function mode() {
    return remote.useApi && fetchImpl ? 'api' : 'local';
  }

  function upsertLocal(incoming) {
    const list = readLocalEntries(storage, storageKey);
    const idx = list.findIndex(e => String(e.playerId).toLowerCase() === String(incoming.playerId).toLowerCase());
    const merged = mergePersonalBest(idx >= 0 ? list[idx] : null, incoming);
    if (idx >= 0) list[idx] = merged;
    else list.push(merged);
    writeLocalEntries(storage, storageKey, list);
    return merged;
  }

  function patchLocalPrivacy(playerId, showName) {
    const list = readLocalEntries(storage, storageKey);
    const key = String(playerId).toLowerCase();
    const idx = list.findIndex(e => String(e.playerId).toLowerCase() === key);
    if (idx < 0) return null;
    const updated = {
      ...list[idx],
      showName: Boolean(showName),
      updatedAt: new Date().toISOString()
    };
    list[idx] = updated;
    writeLocalEntries(storage, storageKey, list);
    return updated;
  }

  async function getBoard({ board = 'mark', lang = 'bm', viewerPlayerId = null, limit = 50 } = {}) {
    const safeBoard = board === 'level' ? 'level' : 'mark';
    const safeLang = lang === 'en' ? 'en' : 'bm';
    if (mode() === 'api') {
      try {
        const params = new URLSearchParams({
          board: safeBoard,
          lang: safeLang,
          limit: String(Math.max(1, Math.min(200, Math.trunc(Number(limit) || 50))))
        });
        if (viewerPlayerId) params.set('playerId', String(viewerPlayerId).trim().toLowerCase());
        const res = await fetchImpl(`${remote.base}/api/leaderboard?${params.toString()}`, {
          method: 'GET',
          headers: { Accept: 'application/json' }
        });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.rows)) {
            return { ...data, source: 'api' };
          }
        }
      } catch {
        // Fall through cleanly to localStorage offline leaderboard.
      }
    }
    const entries = readLocalEntries(storage, storageKey);
    return {
      ...projectPublicBoard(entries, { board: safeBoard, lang: safeLang, viewerPlayerId, limit }),
      source: 'local'
    };
  }

  async function submitScore(payload, session) {
    const check = validateSubmission(payload, session);
    if (!check.ok) return check;

    const merged = upsertLocal(check.value);
    if (mode() === 'api') {
      try {
        const res = await fetchImpl(`${remote.base}/api/leaderboard/submit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify({
            playerId: check.value.playerId,
            displayName: check.value.displayName,
            showName: check.value.showName,
            bestScore: merged.bestScore,
            highestDay: merged.highestDay,
            highestStage: merged.highestStage,
            bestAccuracy: merged.bestAccuracy,
            authToken: session?.authToken || ''
          })
        });
        if (res.ok) {
          const data = await res.json();
          return { ok: true, entry: data.entry || merged, source: 'api' };
        }
        if (res.status >= 400 && res.status < 500) {
          const err = await res.json().catch(() => ({}));
          return { ok: false, code: err.code || 'API_REJECTED', error: err.error || 'Submission rejected.' };
        }
      } catch {
        // Offline / transient network error falls back cleanly to local entry.
      }
    }
    return { ok: true, entry: merged, source: 'local' };
  }

  async function setPrivacy({ showName }, session) {
    const check = validatePrivacyUpdate({ showName }, session);
    if (!check.ok) return check;

    let entry = patchLocalPrivacy(check.value.playerId, check.value.showName);
    if (!entry && session?.displayName) {
      entry = upsertLocal({
        playerId: check.value.playerId,
        displayName: session.displayName,
        showName: check.value.showName,
        bestScore: 0,
        highestDay: 1,
        highestStage: 0,
        bestAccuracy: 0
      });
    }

    if (mode() === 'api') {
      try {
        const res = await fetchImpl(`${remote.base}/api/leaderboard/privacy`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify({
            playerId: check.value.playerId,
            showName: check.value.showName,
            authToken: session?.authToken || ''
          })
        });
        if (res.ok) {
          const data = await res.json();
          return { ok: true, entry: data.entry || entry, source: 'api' };
        }
      } catch {
        // Offline fallback preserves updated local preference.
      }
    }
    return { ok: true, entry, source: 'local' };
  }

  return { mode, getBoard, submitScore, setPrivacy };
}
