import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NICKNAME_REGEX,
  makeAnonTag,
  formatAnonName,
  formatLevelBadge,
  validateSubmission,
  validatePrivacyUpdate,
  mergePersonalBest,
  rankEntries,
  toPublicEntry,
  projectPublicBoard,
  extractShiftProgress
} from '../mjs/leaderboard.mjs';
import { detectRemoteApi, createLeaderboardClient } from '../mjs/leaderboard-client.mjs';
import { onRequestGet, onRequestPost, onRequestPatch } from '../functions/api/leaderboard.js';

test('makeAnonTag produces deterministic 4-char uppercase hex/alnum code and formatAnonName masks bilingually', () => {
  const tagA1 = makeAnonTag('ali_juara');
  const tagA2 = makeAnonTag('ALI_JUARA');
  const tagB = makeAnonTag('siti_kilat');
  assert.match(tagA1, /^[0-9A-F]{4}$/);
  assert.equal(tagA1, tagA2);
  assert.notEqual(tagA1, tagB);
  assert.equal(formatAnonName(tagA1, 'bm'), `Pemain #${tagA1}`);
  assert.equal(formatAnonName(tagA1, 'en'), `Player #${tagA1}`);
  assert.match(formatLevelBadge(2, 4, 'bm'), /^Hari 2 · 4\/8$/);
  assert.match(formatLevelBadge(2, 4, 'en'), /^Day 2 · 4\/8$/);
});

test('validateSubmission enforces strict guest guard, nickname regex, bounds, and score cap', () => {
  assert.ok(NICKNAME_REGEX.test('Ali_01'));
  assert.equal(NICKNAME_REGEX.test('bad name!'), false);

  const guest1 = validateSubmission(
    { playerId: 'guest', displayName: 'guest', bestScore: 1000, highestDay: 1, highestStage: 1, bestAccuracy: 100 },
    { signedIn: false, isGuest: true }
  );
  assert.equal(guest1.ok, false);
  assert.equal(guest1.code, 'GUEST_FORBIDDEN');

  const guest2 = validateSubmission(
    { bestScore: 1000, highestDay: 1, highestStage: 1, bestAccuracy: 100 },
    { signedIn: true, isGuest: true, playerId: 'guest_user' }
  );
  assert.equal(guest2.ok, false);
  assert.equal(guest2.code, 'GUEST_FORBIDDEN');

  const session = { signedIn: true, isGuest: false, playerId: 'ali_01', displayName: 'Ali_01' };

  const neg = validateSubmission({ bestScore: -10, highestDay: 1, highestStage: 1, bestAccuracy: 80 }, session);
  assert.equal(neg.ok, false);

  const nanScore = validateSubmission({ bestScore: Number.NaN, highestDay: 1, highestStage: 1, bestAccuracy: 80 }, session);
  assert.equal(nanScore.ok, false);

  const infScore = validateSubmission({ bestScore: Infinity, highestDay: 1, highestStage: 1, bestAccuracy: 80 }, session);
  assert.equal(infScore.ok, false);

  const badDay = validateSubmission({ bestScore: 1000, highestDay: 0, highestStage: 1, bestAccuracy: 80 }, session);
  assert.equal(badDay.ok, false);

  const floatDay = validateSubmission({ bestScore: 1000, highestDay: 1.5, highestStage: 1, bestAccuracy: 80 }, session);
  assert.equal(floatDay.ok, false);

  const badStageLow = validateSubmission({ bestScore: 1000, highestDay: 1, highestStage: -1, bestAccuracy: 80 }, session);
  assert.equal(badStageLow.ok, false);

  const badStageHigh = validateSubmission({ bestScore: 1000, highestDay: 1, highestStage: 9, bestAccuracy: 80 }, session);
  assert.equal(badStageHigh.ok, false);

  const badAccLow = validateSubmission({ bestScore: 1000, highestDay: 1, highestStage: 1, bestAccuracy: -1 }, session);
  assert.equal(badAccLow.ok, false);

  const badAccHigh = validateSubmission({ bestScore: 1000, highestDay: 1, highestStage: 1, bestAccuracy: 101 }, session);
  assert.equal(badAccHigh.ok, false);

  const overCap = validateSubmission({ bestScore: 8001, highestDay: 1, highestStage: 8, bestAccuracy: 100 }, session);
  assert.equal(overCap.ok, false);
  assert.equal(overCap.code, 'SCORE_CAP_EXCEEDED');

  const badNick = validateSubmission(
    { playerId: 'x', displayName: '<script>', bestScore: 1000, highestDay: 1, highestStage: 1, bestAccuracy: 90 },
    { signedIn: true, isGuest: false, playerId: 'x', displayName: '<script>' }
  );
  assert.equal(badNick.ok, false);

  const valid = validateSubmission(
    { bestScore: 12000, highestDay: 2, highestStage: 6, bestAccuracy: 95, showName: false },
    session
  );
  assert.equal(valid.ok, true);
  assert.equal(valid.value.playerId, 'ali_01');
  assert.equal(valid.value.displayName, 'Ali_01');
  assert.equal(valid.value.showName, false);
  assert.equal(valid.value.anonTag, makeAnonTag('ali_01'));
});

test('validatePrivacyUpdate blocks guests and non-boolean showName', () => {
  assert.equal(validatePrivacyUpdate({ showName: false }, { signedIn: false }).code, 'GUEST_FORBIDDEN');
  assert.equal(validatePrivacyUpdate({ showName: false }, { signedIn: true, isGuest: true, playerId: 'a' }).code, 'GUEST_FORBIDDEN');
  assert.equal(validatePrivacyUpdate({ showName: 'no' }, { signedIn: true, isGuest: false, playerId: 'a' }).ok, false);
  const ok = validatePrivacyUpdate({ showName: false }, { signedIn: true, isGuest: false, playerId: 'ali_01' });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.showName, false);
});

test('mergePersonalBest is monotonic across scores/levels/accuracy and preserves earlier achievedAt when unimproved', () => {
  const base = {
    playerId: 'ali_01',
    displayName: 'Ali_01',
    anonTag: makeAnonTag('ali_01'),
    showName: true,
    bestScore: 5400,
    highestDay: 2,
    highestStage: 3,
    bestAccuracy: 90,
    achievedAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z'
  };

  // Lower retry with privacy toggle -> keep personal bests & achievedAt, update showName + updatedAt
  const retry = mergePersonalBest(base, {
    playerId: 'ali_01',
    displayName: 'Ali_01',
    showName: false,
    bestScore: 1000,
    highestDay: 1,
    highestStage: 2,
    bestAccuracy: 60,
    nowIso: '2026-12-02T10:00:00.000Z'
  });
  assert.equal(retry.bestScore, 5400);
  assert.equal(retry.highestDay, 2);
  assert.equal(retry.highestStage, 3);
  assert.equal(retry.bestAccuracy, 90);
  assert.equal(retry.achievedAt, '2026-12-01T10:00:00.000Z');
  assert.equal(retry.showName, false);
  assert.equal(retry.updatedAt, '2026-12-02T10:00:00.000Z');

  // Higher level (Day 2 stage 4 vs Day 2 stage 3) -> updates level and achievedAt
  const higherStage = mergePersonalBest(retry, {
    playerId: 'ali_01',
    displayName: 'Ali_01',
    bestScore: 5200,
    highestDay: 2,
    highestStage: 4,
    bestAccuracy: 85,
    nowIso: '2026-12-03T10:00:00.000Z'
  });
  assert.equal(higherStage.bestScore, 5400);
  assert.equal(higherStage.highestDay, 2);
  assert.equal(higherStage.highestStage, 4);
  assert.equal(higherStage.bestAccuracy, 90);
  assert.equal(higherStage.achievedAt, '2026-12-03T10:00:00.000Z');
  assert.equal(higherStage.showName, false); // unchanged when incoming omits showName
});

test('rankEntries sorts mark and level boards with exact tie-breakers', () => {
  const entries = [
    { playerId: 'p1', displayName: 'P1', anonTag: '1111', showName: true, bestScore: 6000, highestDay: 1, highestStage: 6, bestAccuracy: 100, achievedAt: '2026-12-01T08:00:00.000Z' },
    { playerId: 'p2', displayName: 'P2', anonTag: '2222', showName: true, bestScore: 4800, highestDay: 2, highestStage: 1, bestAccuracy: 82, achievedAt: '2026-12-01T07:00:00.000Z' },
    { playerId: 'p3', displayName: 'P3', anonTag: '3333', showName: true, bestScore: 6000, highestDay: 1, highestStage: 6, bestAccuracy: 100, achievedAt: '2026-12-01T07:30:00.000Z' },
    { playerId: 'p4', displayName: 'P4', anonTag: '4444', showName: true, bestScore: 6000, highestDay: 2, highestStage: 0, bestAccuracy: 90, achievedAt: '2026-12-01T09:00:00.000Z' }
  ];

  // Markah Tertinggi: bestScore DESC, highestDay DESC, highestStage DESC, bestAccuracy DESC, achievedAt ASC
  assert.deepEqual(
    rankEntries(entries, 'mark').map(e => e.playerId),
    ['p4', 'p3', 'p1', 'p2']
  );

  // Tahap Tertinggi: highestDay DESC, highestStage DESC, bestScore DESC, bestAccuracy DESC, achievedAt ASC
  assert.deepEqual(
    rankEntries(entries, 'level').map(e => e.playerId),
    ['p2', 'p4', 'p3', 'p1']
  );
});

test('toPublicEntry and projectPublicBoard never leak raw displayName when showName is false', () => {
  const hiddenEntry = {
    playerId: 'secret_user',
    displayName: 'Rahsia_Sulit',
    anonTag: makeAnonTag('secret_user'),
    showName: false,
    bestScore: 3000,
    highestDay: 1,
    highestStage: 3,
    bestAccuracy: 95,
    achievedAt: '2026-12-01T09:00:00.000Z'
  };
  const pubBm = toPublicEntry(hiddenEntry, 1, 'bm', 'secret_user');
  assert.equal(pubBm.publicName, `Pemain #${hiddenEntry.anonTag}`);
  assert.equal('displayName' in pubBm, false);
  assert.equal(JSON.stringify(pubBm).includes('Rahsia_Sulit'), false);
  assert.equal(pubBm.isSelf, true);

  const pubEn = toPublicEntry(hiddenEntry, 1, 'en', 'other_user');
  assert.equal(pubEn.publicName, `Player #${hiddenEntry.anonTag}`);
  assert.equal(pubEn.isSelf, false);

  const visibleEntry = {
    playerId: 'open_user',
    displayName: 'Terbuka_01',
    anonTag: makeAnonTag('open_user'),
    showName: true,
    bestScore: 5000,
    highestDay: 1,
    highestStage: 5,
    bestAccuracy: 100,
    achievedAt: '2026-12-01T08:00:00.000Z'
  };

  const board = projectPublicBoard([hiddenEntry, visibleEntry], {
    board: 'mark',
    lang: 'bm',
    viewerPlayerId: 'secret_user',
    limit: 1
  });
  assert.equal(board.totalPlayers, 2);
  assert.equal(board.rows.length, 1);
  assert.equal(board.rows[0].publicName, 'Terbuka_01');
  assert.equal(board.me.rank, 2);
  assert.equal(board.me.publicName, `Pemain #${hiddenEntry.anonTag}`);
  assert.equal(JSON.stringify(board).includes('Rahsia_Sulit'), false);
});

test('extractShiftProgress maps phases and stages accurately', () => {
  assert.equal(extractShiftProgress({ day: 1, phase: 'goal', book: 0 }, { earnedScoreVal: 0, accuracyVal: null }).highestStage, 0);
  assert.equal(extractShiftProgress({ day: 1, phase: 'order', book: 0 }, { earnedScoreVal: 1000, accuracyVal: 100 }).highestStage, 1);
  assert.equal(extractShiftProgress({ day: 1, phase: 'route', book: 0 }, { earnedScoreVal: 2000, accuracyVal: 100 }).highestStage, 2);
  assert.equal(extractShiftProgress({ day: 1, phase: 'graphAudit', book: 0 }, { earnedScoreVal: 3000, accuracyVal: 100 }).highestStage, 3);
  assert.equal(extractShiftProgress({ day: 1, phase: 'subgraph', book: 0 }, { earnedScoreVal: 4000, accuracyVal: 100 }).highestStage, 4);
  assert.equal(extractShiftProgress({ day: 1, phase: 'tree', book: 0 }, { earnedScoreVal: 5000, accuracyVal: 100 }).highestStage, 5);
  assert.equal(extractShiftProgress({ day: 1, phase: 'ledger', book: 0 }, { earnedScoreVal: 6000, accuracyVal: 90 }).highestStage, 6);
  assert.equal(extractShiftProgress({ day: 1, phase: 'ledger', book: 1 }, { earnedScoreVal: 7000, accuracyVal: 90 }).highestStage, 7);
  assert.equal(extractShiftProgress({ day: 1, phase: 'result', book: 1 }, { earnedScoreVal: 8000, accuracyVal: 100, shiftPassed: true }).highestStage, 8);
  assert.equal(extractShiftProgress({ day: 1, phase: 'result', book: 1 }, { earnedScoreVal: 5200, accuracyVal: 60, shiftPassed: false }).highestStage, 7);
});

function memStorage() {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v))
  };
}

test('detectRemoteApi distinguishes offline loopback, wrangler dev 8788, and Cloudflare https origins', () => {
  assert.deepEqual(detectRemoteApi({ locationObj: { protocol: 'http:', hostname: '127.0.0.1', port: '51234' } }), { useApi: false, base: '' });
  assert.deepEqual(detectRemoteApi({ locationObj: { protocol: 'http:', hostname: 'localhost', port: '8788' } }), { useApi: true, base: '' });
  assert.deepEqual(detectRemoteApi({ locationObj: { protocol: 'https:', hostname: 'shop-and-route.pages.dev', port: '' } }), { useApi: true, base: '' });
  assert.deepEqual(detectRemoteApi({ apiBase: 'https://example.pages.dev/' }), { useApi: true, base: 'https://example.pages.dev' });
});

test('createLeaderboardClient blocks guests offline, persists monotonic local ranks, and masks hidden names', async () => {
  const storage = memStorage();
  let fetchCalled = false;
  const client = createLeaderboardClient({
    storage,
    fetchImpl: async () => { fetchCalled = true; throw new Error('Should not fetch offline'); },
    locationObj: { protocol: 'http:', hostname: '127.0.0.1', port: '54321' }
  });
  assert.equal(client.mode(), 'local');

  const guestRes = await client.submitScore(
    { bestScore: 1000, highestDay: 1, highestStage: 1, bestAccuracy: 100 },
    { signedIn: false, isGuest: true }
  );
  assert.equal(guestRes.ok, false);
  assert.equal(guestRes.code, 'GUEST_FORBIDDEN');

  const guestPriv = await client.setPrivacy({ showName: false }, { signedIn: false, isGuest: true });
  assert.equal(guestPriv.ok, false);

  const ali = { signedIn: true, isGuest: false, playerId: 'ali_juara', displayName: 'Ali_Juara', showName: true, authToken: 'tok-a' };
  const siti = { signedIn: true, isGuest: false, playerId: 'siti_kilat', displayName: 'Siti_Kilat', showName: true, authToken: 'tok-s' };

  await client.submitScore({ bestScore: 6000, highestDay: 1, highestStage: 6, bestAccuracy: 100 }, ali);
  await client.submitScore({ bestScore: 4800, highestDay: 2, highestStage: 0, bestAccuracy: 82 }, siti);
  // Lower retry must not downgrade Ali
  await client.submitScore({ bestScore: 1000, highestDay: 1, highestStage: 1, bestAccuracy: 50 }, ali);

  const markBoard = await client.getBoard({ board: 'mark', lang: 'bm', viewerPlayerId: 'siti_kilat' });
  assert.equal(markBoard.rows[0].publicName, 'Ali_Juara');
  assert.equal(markBoard.rows[0].bestScore, 6000);
  assert.equal(markBoard.rows[1].publicName, 'Siti_Kilat');

  const levelBoard = await client.getBoard({ board: 'level', lang: 'en', viewerPlayerId: 'ali_juara' });
  assert.equal(levelBoard.rows[0].publicName, 'Siti_Kilat');
  assert.equal(levelBoard.rows[1].publicName, 'Ali_Juara');

  await client.setPrivacy({ showName: false }, siti);
  const masked = await client.getBoard({ board: 'level', lang: 'bm', viewerPlayerId: 'siti_kilat' });
  assert.equal(masked.rows[0].publicName, `Pemain #${makeAnonTag('siti_kilat')}`);
  assert.equal(JSON.stringify(masked).includes('Siti_Kilat'), false);
  assert.equal(fetchCalled, false);
});

test('createLeaderboardClient uses remote API online and falls back cleanly if network fails', async () => {
  const storage = memStorage();
  const requests = [];
  let failNetwork = false;
  const fakeFetch = async (url, opts) => {
    requests.push({ url, method: opts.method });
    if (failNetwork) throw new Error('offline');
    if (url.includes('/api/leaderboard?')) {
      return new Response(JSON.stringify({ board: 'mark', totalPlayers: 1, rows: [{ rank: 1, playerId: 'api_u', publicName: 'API_User', showName: true, anonTag: 'AAAA', bestScore: 5000, highestDay: 1, highestStage: 5, bestAccuracy: 95, isSelf: false }], me: null }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true, entry: { playerId: 'api_u' } }), { status: 200 });
  };

  const client = createLeaderboardClient({
    storage,
    fetchImpl: fakeFetch,
    locationObj: { protocol: 'https:', hostname: 'shop-and-route.pages.dev', port: '' }
  });
  assert.equal(client.mode(), 'api');
  const onlineBoard = await client.getBoard({ board: 'mark', lang: 'en' });
  assert.equal(onlineBoard.source, 'api');
  assert.equal(onlineBoard.rows[0].publicName, 'API_User');

  await client.submitScore({ bestScore: 3000, highestDay: 1, highestStage: 3, bestAccuracy: 100 }, { signedIn: true, isGuest: false, playerId: 'local_fallback', displayName: 'Local_Fallback', authToken: 'tok' });
  await client.setPrivacy({ showName: false }, { signedIn: true, isGuest: false, playerId: 'local_fallback', authToken: 'tok' });
  assert.deepEqual(requests.map(r => r.method), ['GET', 'POST', 'PATCH']);

  failNetwork = true;
  const fallbackBoard = await client.getBoard({ board: 'mark', lang: 'en' });
  assert.equal(fallbackBoard.source, 'local');
  assert.equal(fallbackBoard.rows[0].publicName, `Player #${makeAnonTag('local_fallback')}`);
});

function mockD1() {
  const table = new Map();
  const projectPublic = r => ({
    player_id: r.player_id,
    display_name: Number(r.show_name) === 1 ? r.display_name : null,
    anon_tag: r.anon_tag,
    show_name: r.show_name,
    best_score: r.best_score,
    highest_day: r.highest_day,
    highest_stage: r.highest_stage,
    best_accuracy: r.best_accuracy,
    achieved_at: r.achieved_at
  });
  const cmp = (board, a, b) => board === 'level'
    ? ((b.highest_day - a.highest_day) || (b.highest_stage - a.highest_stage) || (b.best_score - a.best_score) || (b.best_accuracy - a.best_accuracy) || a.achieved_at.localeCompare(b.achieved_at) || a.player_id.localeCompare(b.player_id))
    : ((b.best_score - a.best_score) || (b.highest_day - a.highest_day) || (b.highest_stage - a.highest_stage) || (b.best_accuracy - a.best_accuracy) || a.achieved_at.localeCompare(b.achieved_at) || a.player_id.localeCompare(b.player_id));

  return {
    table,
    async batch(stmts) {
      const out = [];
      for (const st of stmts) {
        if (st._isCount) out.push({ results: [await st.first()] });
        else if (st._isById) { const row = await st.first(); out.push({ results: row ? [row] : [] }); }
        else out.push(await st.all());
      }
      return out;
    },
    prepare(sql) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      const makeExec = (args = []) => ({
        _isCount: normalized.startsWith('SELECT COUNT(*) AS total'),
        _isById: normalized.includes('WHERE player_id = ?'),
        async first() {
          if (normalized.startsWith('SELECT COUNT(*) AS total FROM leaderboard_entries')) {
            return { total: table.size };
          }
          if (normalized.startsWith('SELECT COUNT(*) + 1 AS rank FROM leaderboard_entries')) {
            const isLevel = normalized.includes('WHERE highest_day > ?');
            const board = isLevel ? 'level' : 'mark';
            const pid = args[args.length - 1];
            const target = table.get(pid);
            if (!target) return { rank: 1 };
            const sorted = Array.from(table.values()).sort((a, b) => cmp(board, a, b));
            return { rank: sorted.findIndex(r => r.player_id === pid) + 1 };
          }
          if (normalized.includes('WHERE player_id = ?')) {
            const row = table.get(args[0]) || null;
            if (!row) return null;
            return normalized.startsWith('SELECT * FROM') ? row : projectPublic(row);
          }
          return null;
        },
        async all() {
          const isLevel = normalized.includes('ORDER BY highest_day DESC');
          const rows = Array.from(table.values()).sort((a, b) => cmp(isLevel ? 'level' : 'mark', a, b));
          const limit = args.length ? Number(args[0]) : rows.length;
          return { results: rows.slice(0, limit).map(projectPublic) };
        },
        async run() {
          if (normalized.startsWith('INSERT INTO leaderboard_entries')) {
            const [player_id, display_name, anon_tag, show_name, best_score, highest_day, highest_stage, best_accuracy, auth_hash, updated_at, achieved_at] = args;
            table.set(player_id, {
              player_id,
              display_name,
              anon_tag,
              show_name,
              best_score,
              highest_day,
              highest_stage,
              best_accuracy,
              auth_hash,
              updated_at,
              achieved_at
            });
            return { success: true };
          }
          if (normalized.startsWith('UPDATE leaderboard_entries SET show_name = ?, updated_at = ? WHERE player_id = ?')) {
            const [show_name, updated_at, player_id] = args;
            const row = table.get(player_id);
            if (row) {
              row.show_name = show_name;
              row.updated_at = updated_at;
            }
            return { success: true };
          }
          return { success: true };
        }
      });
      return {
        ...makeExec(),
        bind: (...args) => makeExec(args)
      };
    }
  };
}

test('Cloudflare Pages Function handlers enforce auth, guest block, privacy masking, and dual sort', async () => {
  const DB = mockD1();

  // Guest rejected
  const guestPost = await onRequestPost({
    request: new Request('https://example.pages.dev/api/leaderboard/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: 'guest', displayName: 'guest', bestScore: 1000, highestDay: 1, highestStage: 1, bestAccuracy: 100, authToken: 'token-1234567890123456' })
    }),
    env: { DB }
  });
  assert.equal(guestPost.status, 403);

  // Score cap rejected
  const capPost = await onRequestPost({
    request: new Request('https://example.pages.dev/api/leaderboard/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: 'ali', displayName: 'Ali', bestScore: 9999, highestDay: 1, highestStage: 6, bestAccuracy: 100, authToken: 'token-ali-1234567890' })
    }),
    env: { DB }
  });
  assert.equal(capPost.status, 400);

  // Valid submissions
  const resA = await onRequestPost({
    request: new Request('https://example.pages.dev/api/leaderboard/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: 'ali', displayName: 'Ali', showName: true, bestScore: 6000, highestDay: 1, highestStage: 6, bestAccuracy: 100, authToken: 'token-ali-1234567890' })
    }),
    env: { DB }
  });
  assert.equal(resA.status, 200);

  // Mismatched auth token rejected
  const badAuth = await onRequestPost({
    request: new Request('https://example.pages.dev/api/leaderboard/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: 'ali', displayName: 'Ali', bestScore: 6000, highestDay: 1, highestStage: 6, bestAccuracy: 100, authToken: 'wrong-token-00000000' })
    }),
    env: { DB }
  });
  assert.equal(badAuth.status, 401);

  const resB = await onRequestPost({
    request: new Request('https://example.pages.dev/api/leaderboard/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: 'siti', displayName: 'Siti', showName: false, bestScore: 4800, highestDay: 2, highestStage: 0, bestAccuracy: 80, authToken: 'token-siti-123456789' })
    }),
    env: { DB }
  });
  assert.equal(resB.status, 200);

  // GET level board -> Siti (#1) masked with zero raw nickname in payload
  const getLevel = await onRequestGet({
    request: new Request('https://example.pages.dev/api/leaderboard?board=level&lang=en&playerId=siti'),
    env: { DB }
  });
  assert.equal(getLevel.status, 200);
  const rawJson = await getLevel.text();
  assert.equal(rawJson.includes('Siti'), false);
  const body = JSON.parse(rawJson);
  assert.equal(body.rows[0].publicName, `Player #${makeAnonTag('siti')}`);
  assert.equal(body.rows[0].isSelf, true);
  assert.equal(body.rows[1].publicName, 'Ali');

  // PATCH privacy
  const patchRes = await onRequestPatch({
    request: new Request('https://example.pages.dev/api/leaderboard/privacy', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: 'siti', showName: true, authToken: 'token-siti-123456789' })
    }),
    env: { DB }
  });
  assert.equal(patchRes.status, 200);
  const patchData = await patchRes.json();
  assert.equal(patchData.entry.publicName, 'Siti');

  // Indexed LIMIT GET still computes exact requester rank outside top N
  const limitMark = await onRequestGet({
    request: new Request('https://example.pages.dev/api/leaderboard?board=mark&lang=en&limit=1&playerId=siti'),
    env: { DB }
  });
  assert.equal(limitMark.status, 200);
  const limitData = await limitMark.json();
  assert.equal(limitData.totalPlayers, 2);
  assert.equal(limitData.rows.length, 1);
  assert.equal(limitData.rows[0].publicName, 'Ali');
  assert.equal(limitData.me.rank, 2);
  assert.equal(limitData.me.publicName, 'Siti');

  // Oversized body rejected with HTTP 413
  const bigPost = await onRequestPost({
    request: new Request('https://example.pages.dev/api/leaderboard/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: 'ali', displayName: 'Ali', pad: 'x'.repeat(5000) })
    }),
    env: { DB }
  });
  assert.equal(bigPost.status, 413);
});

test('extractShiftProgress prevents failed-shift marks from inflating leaderboard bestScore', () => {
  const failedDay1 = extractShiftProgress(
    { day: 1, phase: 'result', book: 1, carriedScore: 0 },
    { earnedScoreVal: 0, accuracyVal: 55, shiftPassed: false }
  );
  assert.deepEqual(failedDay1, { bestScore: 0, highestDay: 1, highestStage: 7, bestAccuracy: 55 });

  const failedDay2 = extractShiftProgress(
    { day: 2, phase: 'result', book: 1, carriedScore: 7200 },
    { earnedScoreVal: 12000, accuracyVal: 60, shiftPassed: false }
  );
  assert.equal(failedDay2.bestScore, 7200);
  assert.equal(failedDay2.highestDay, 2);
  assert.equal(failedDay2.highestStage, 7);
});
