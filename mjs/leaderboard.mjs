/** Pure competitive leaderboard ranking, personal-best merging, privacy masking, and validation logic. */

export const NICKNAME_REGEX = /^[A-Za-z0-9_]{3,24}$/;
export const LEADERBOARD_STORAGE_KEY = 'shop-route.leaderboard.v1';
export const MAX_STAGE = 8;
export const MAX_SCORE_PER_DAY = 8000;
export const LEADERBOARD_BOARDS = ['mark', 'level'];

/**
 * Derive a deterministic 4-character uppercase hex tag from a player ID.
 * Uses FNV-1a 32-bit hashing across lowercased player ID so tags never reveal raw nicknames.
 * @param {string} playerId
 * @returns {string}
 */
export function makeAnonTag(playerId) {
  const input = String(playerId || '').trim().toLowerCase() || 'player';
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return ((hash >>> 0) & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Format an anonymous player handle in the active language.
 * @param {string} tag
 * @param {'bm' | 'en'} lang
 * @returns {string}
 */
export function formatAnonName(tag, lang = 'bm') {
  const cleanTag = String(tag || '0000').toUpperCase().slice(0, 4).padStart(4, '0');
  return lang === 'en' ? `Player #${cleanTag}` : `Pemain #${cleanTag}`;
}

/**
 * Format the day & stage progression pill text bilingually.
 * @param {number} day
 * @param {number} stage
 * @param {'bm' | 'en'} lang
 * @returns {string}
 */
export function formatLevelBadge(day, stage, lang = 'bm') {
  const safeDay = Math.max(1, Math.trunc(Number(day) || 1));
  const safeStage = Math.max(0, Math.min(MAX_STAGE, Math.trunc(Number(stage) || 0)));
  return lang === 'en' ? `Day ${safeDay} · ${safeStage}/${MAX_STAGE}` : `Hari ${safeDay} · ${safeStage}/${MAX_STAGE}`;
}

function isGuestSession(session) {
  if (!session || typeof session !== 'object') return true;
  if (session.signedIn !== true) return true;
  if (session.isGuest === true) return true;
  const pid = String(session.playerId || '').trim();
  return !pid || pid.toLowerCase() === 'guest';
}

/**
 * Validate a score/level submission against guest rules, types, bounds, and max shift score cap.
 * @param {object} payload
 * @param {object} session
 * @returns {{ ok: true, value: object } | { ok: false, code: string, error: string }}
 */
export function validateSubmission(payload, session) {
  if (isGuestSession(session)) {
    return {
      ok: false,
      code: 'GUEST_FORBIDDEN',
      error: 'Guest sessions cannot submit to the leaderboard.'
    };
  }
  if (!payload || typeof payload !== 'object') {
    return { ok: false, code: 'INVALID_PAYLOAD', error: 'Submission payload is required.' };
  }

  const playerId = String(session.playerId).trim().toLowerCase();
  const displayName = String(payload.displayName ?? session.displayName ?? session.name ?? '').trim();
  if (!NICKNAME_REGEX.test(displayName)) {
    return { ok: false, code: 'INVALID_NICKNAME', error: 'Nickname must be 3-24 letters, digits, or underscores.' };
  }

  const bestScore = Number(payload.bestScore);
  const highestDay = Number(payload.highestDay);
  const highestStage = Number(payload.highestStage);
  const bestAccuracy = payload.bestAccuracy === null || payload.bestAccuracy === undefined ? 0 : Number(payload.bestAccuracy);

  if (!Number.isFinite(bestScore) || !Number.isInteger(bestScore) || bestScore < 0) {
    return { ok: false, code: 'INVALID_SCORE', error: 'Score must be a non-negative integer.' };
  }
  if (!Number.isFinite(highestDay) || !Number.isInteger(highestDay) || highestDay < 1 || highestDay > 10000) {
    return { ok: false, code: 'INVALID_DAY', error: 'Day must be an integer >= 1.' };
  }
  if (!Number.isFinite(highestStage) || !Number.isInteger(highestStage) || highestStage < 0 || highestStage > MAX_STAGE) {
    return { ok: false, code: 'INVALID_STAGE', error: `Stage must be an integer between 0 and ${MAX_STAGE}.` };
  }
  if (!Number.isFinite(bestAccuracy) || bestAccuracy < 0 || bestAccuracy > 100) {
    return { ok: false, code: 'INVALID_ACCURACY', error: 'Accuracy must be between 0 and 100.' };
  }
  if (bestScore > highestDay * MAX_SCORE_PER_DAY) {
    return {
      ok: false,
      code: 'SCORE_CAP_EXCEEDED',
      error: `Score exceeds maximum possible total (${highestDay * MAX_SCORE_PER_DAY}) for Day ${highestDay}.`
    };
  }

  let showName = true;
  if (payload.showName !== undefined) {
    if (typeof payload.showName !== 'boolean') {
      return { ok: false, code: 'INVALID_PRIVACY', error: 'showName must be a boolean.' };
    }
    showName = payload.showName;
  } else if (typeof session.showName === 'boolean') {
    showName = session.showName;
  }

  const anonTag = makeAnonTag(playerId);
  return {
    ok: true,
    value: {
      playerId,
      displayName,
      anonTag,
      showName,
      bestScore,
      highestDay,
      highestStage,
      bestAccuracy: Math.round(bestAccuracy),
      achievedAt: typeof payload.achievedAt === 'string' && payload.achievedAt ? payload.achievedAt : new Date().toISOString()
    }
  };
}

/**
 * Validate a Show/Hide Name privacy toggle request.
 * @param {object} payload
 * @param {object} session
 * @returns {{ ok: true, value: { playerId: string, showName: boolean } } | { ok: false, code: string, error: string }}
 */
export function validatePrivacyUpdate(payload, session) {
  if (isGuestSession(session)) {
    return {
      ok: false,
      code: 'GUEST_FORBIDDEN',
      error: 'Guest sessions cannot change leaderboard visibility.'
    };
  }
  if (!payload || typeof payload.showName !== 'boolean') {
    return {
      ok: false,
      code: 'INVALID_PRIVACY',
      error: 'showName must be a boolean.'
    };
  }
  return {
    ok: true,
    value: {
      playerId: String(session.playerId).trim().toLowerCase(),
      showName: payload.showName
    }
  };
}

function compareLevelDesc(aDay, aStage, bDay, bStage) {
  if (aDay !== bDay) return aDay - bDay;
  return aStage - bStage;
}

/**
 * Monotonically merge incoming progress into an existing personal-best record.
 * Never downgrades bestScore, (highestDay, highestStage), or bestAccuracy.
 * Always updates showName when explicitly provided as a boolean.
 * @param {object | null} existing
 * @param {object} incoming
 * @returns {object}
 */
export function mergePersonalBest(existing, incoming) {
  const nowIso = incoming.nowIso || incoming.updatedAt || new Date().toISOString();
  const playerId = String(incoming.playerId || existing?.playerId || '').trim().toLowerCase();
  const anonTag = existing?.anonTag || incoming.anonTag || makeAnonTag(playerId);
  const displayName = String(incoming.displayName || existing?.displayName || playerId);

  if (!existing) {
    return {
      playerId,
      displayName,
      anonTag,
      showName: typeof incoming.showName === 'boolean' ? incoming.showName : true,
      bestScore: Math.max(0, Math.trunc(Number(incoming.bestScore) || 0)),
      highestDay: Math.max(1, Math.trunc(Number(incoming.highestDay) || 1)),
      highestStage: Math.max(0, Math.min(MAX_STAGE, Math.trunc(Number(incoming.highestStage) || 0))),
      bestAccuracy: Math.max(0, Math.min(100, Math.round(Number(incoming.bestAccuracy) || 0))),
      achievedAt: incoming.achievedAt || nowIso,
      updatedAt: nowIso
    };
  }

  const inScore = Math.max(0, Math.trunc(Number(incoming.bestScore) || 0));
  const inDay = Math.max(1, Math.trunc(Number(incoming.highestDay) || 1));
  const inStage = Math.max(0, Math.min(MAX_STAGE, Math.trunc(Number(incoming.highestStage) || 0)));
  const inAcc = Math.max(0, Math.min(100, Math.round(Number(incoming.bestAccuracy) || 0)));

  const scoreImproved = inScore > existing.bestScore;
  const levelCmp = compareLevelDesc(inDay, inStage, existing.highestDay, existing.highestStage);
  const levelImproved = levelCmp > 0;
  const accImproved = inAcc > existing.bestAccuracy;
  const anyBestImproved = scoreImproved || levelImproved || accImproved;

  const nextBestScore = scoreImproved ? inScore : existing.bestScore;
  const nextHighestDay = levelImproved ? inDay : existing.highestDay;
  const nextHighestStage = levelImproved ? inStage : existing.highestStage;
  const nextBestAccuracy = accImproved ? inAcc : existing.bestAccuracy;
  const nextShowName = typeof incoming.showName === 'boolean' ? incoming.showName : Boolean(existing.showName);

  return {
    playerId,
    displayName,
    anonTag,
    showName: nextShowName,
    bestScore: nextBestScore,
    highestDay: nextHighestDay,
    highestStage: nextHighestStage,
    bestAccuracy: nextBestAccuracy,
    achievedAt: anyBestImproved ? (incoming.achievedAt || nowIso) : existing.achievedAt,
    updatedAt: nowIso
  };
}

function compareTimeAsc(aTime, bTime) {
  const aStr = String(aTime || '');
  const bStr = String(bTime || '');
  if (aStr === bStr) return 0;
  return aStr < bStr ? -1 : 1;
}

/**
 * Sort leaderboard entries cleanly for the requested board ('mark' or 'level').
 * @param {object[]} entries
 * @param {'mark' | 'level'} board
 * @returns {object[]}
 */
export function rankEntries(entries, board = 'mark') {
  const list = Array.isArray(entries) ? [...entries] : [];
  if (board === 'level') {
    list.sort((a, b) => (
      (b.highestDay - a.highestDay)
      || (b.highestStage - a.highestStage)
      || (b.bestScore - a.bestScore)
      || (b.bestAccuracy - a.bestAccuracy)
      || compareTimeAsc(a.achievedAt, b.achievedAt)
      || String(a.playerId).localeCompare(String(b.playerId))
    ));
    return list;
  }
  list.sort((a, b) => (
    (b.bestScore - a.bestScore)
    || (b.highestDay - a.highestDay)
    || (b.highestStage - a.highestStage)
    || (b.bestAccuracy - a.bestAccuracy)
    || compareTimeAsc(a.achievedAt, b.achievedAt)
    || String(a.playerId).localeCompare(String(b.playerId))
  ));
  return list;
}

/**
 * Convert an entry into a privacy-safe public display row.
 * When showName is false, raw displayName is NEVER included on the returned object.
 * @param {object} entry
 * @param {number} rank
 * @param {'bm' | 'en'} lang
 * @param {string | null} viewerPlayerId
 * @returns {object}
 */
export function toPublicEntry(entry, rank, lang = 'bm', viewerPlayerId = null) {
  const showName = Boolean(entry.showName);
  const anonTag = entry.anonTag || makeAnonTag(entry.playerId);
  const viewerKey = viewerPlayerId ? String(viewerPlayerId).trim().toLowerCase() : null;
  const entryKey = String(entry.playerId || '').trim().toLowerCase();
  const publicName = showName
    ? String(entry.displayName || formatAnonName(anonTag, lang))
    : formatAnonName(anonTag, lang);

  return {
    rank,
    playerId: entry.playerId,
    anonTag,
    showName,
    publicName,
    bestScore: Number(entry.bestScore) || 0,
    highestDay: Number(entry.highestDay) || 1,
    highestStage: Number(entry.highestStage) || 0,
    bestAccuracy: Number(entry.bestAccuracy) || 0,
    achievedAt: entry.achievedAt || null,
    isSelf: Boolean(viewerKey && viewerKey === entryKey)
  };
}

/**
 * Build a complete ranked public leaderboard response including top N rows and requester rank.
 * @param {object[]} entries
 * @param {{ board?: 'mark' | 'level', lang?: 'bm' | 'en', viewerPlayerId?: string | null, limit?: number }} options
 * @returns {{ board: 'mark' | 'level', totalPlayers: number, rows: object[], me: object | null }}
 */
export function projectPublicBoard(entries, { board = 'mark', lang = 'bm', viewerPlayerId = null, limit = 50 } = {}) {
  const safeBoard = board === 'level' ? 'level' : 'mark';
  const safeLimit = Math.max(1, Math.min(200, Math.trunc(Number(limit) || 50)));
  const sorted = rankEntries(entries, safeBoard);
  const viewerKey = viewerPlayerId ? String(viewerPlayerId).trim().toLowerCase() : null;

  const rows = [];
  let me = null;
  sorted.forEach((entry, index) => {
    const rank = index + 1;
    const pub = toPublicEntry(entry, rank, lang, viewerKey);
    if (index < safeLimit) rows.push(pub);
    if (pub.isSelf) me = pub;
  });

  return {
    board: safeBoard,
    totalPlayers: sorted.length,
    rows,
    me
  };
}

/**
 * Map active shift state into cumulative leaderboard progress metrics.
 * @param {object} state
 * @param {{ earnedScoreVal?: number, accuracyVal?: number | null, shiftPassed?: boolean }} metrics
 * @returns {{ bestScore: number, highestDay: number, highestStage: number, bestAccuracy: number }}
 */
export function extractShiftProgress(state, { earnedScoreVal = 0, accuracyVal = 0, shiftPassed = false } = {}) {
  const day = Math.max(1, Math.trunc(Number(state?.day) || 1));
  const phase = String(state?.phase || 'goal');
  let stage = 0;
  if (phase === 'order') stage = 1;
  else if (phase === 'route') stage = 2;
  else if (phase === 'graphAudit') stage = 3;
  else if (phase === 'subgraph') stage = 4;
  else if (phase === 'tree') stage = 5;
  else if (phase === 'ledger') stage = state?.book ? 7 : 6;
  else if (phase === 'result') stage = shiftPassed ? 8 : 7;

  let bestScore = Math.max(0, Math.trunc(Number(earnedScoreVal) || 0));
  if (phase === 'result' && !shiftPassed && Number.isFinite(Number(state?.carriedScore))) {
    bestScore = Math.min(bestScore, Math.max(0, Math.trunc(Number(state.carriedScore))));
  }

  return {
    bestScore,
    highestDay: day,
    highestStage: stage,
    bestAccuracy: Math.max(0, Math.min(100, Math.round(Number(accuracyVal) || 0)))
  };
}
