/** Cloudflare Pages Function for /api/leaderboard (GET top 50, POST score upsert, PATCH privacy). */

import {
  makeAnonTag,
  formatAnonName,
  validateSubmission,
  validatePrivacyUpdate,
  mergePersonalBest
} from '../../mjs/leaderboard.mjs';

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store'
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

async function hashTokenHex(token) {
  const bytes = new TextEncoder().encode(String(token || ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqualHex(a, b) {
  const sA = String(a || '');
  const sB = String(b || '');
  if (sA.length === 0 || sA.length !== sB.length) return false;
  let diff = 0;
  for (let i = 0; i < sA.length; i++) {
    diff |= sA.charCodeAt(i) ^ sB.charCodeAt(i);
  }
  return diff === 0;
}

function mapSqlRowToPublic(row, rank, lang, viewerPlayerId) {
  const visible = Number(row.show_name) === 1;
  const tag = String(row.anon_tag || makeAnonTag(row.player_id));
  const viewerKey = viewerPlayerId ? String(viewerPlayerId).trim().toLowerCase() : null;
  const playerKey = String(row.player_id || '').trim().toLowerCase();
  const publicName = visible && row.display_name
    ? String(row.display_name)
    : formatAnonName(tag, lang);

  return {
    rank,
    playerId: row.player_id,
    anonTag: tag,
    showName: visible,
    publicName,
    bestScore: Number(row.best_score) || 0,
    highestDay: Number(row.highest_day) || 1,
    highestStage: Number(row.highest_stage) || 0,
    bestAccuracy: Number(row.best_accuracy) || 0,
    achievedAt: row.achieved_at || null,
    isSelf: Boolean(viewerKey && viewerKey === playerKey)
  };
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env?.DB) {
    return jsonResponse({ error: 'D1 binding DB is not configured.' }, 503);
  }
  const url = new URL(request.url);
  const board = url.searchParams.get('board') === 'level' ? 'level' : 'mark';
  const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'bm';
  const viewerPlayerId = (url.searchParams.get('playerId') || '').trim().toLowerCase() || null;
  const limit = Math.max(1, Math.min(200, Math.trunc(Number(url.searchParams.get('limit')) || 50)));

  const orderSql = board === 'level'
    ? 'highest_day DESC, highest_stage DESC, best_score DESC, best_accuracy DESC, achieved_at ASC, player_id ASC'
    : 'best_score DESC, highest_day DESC, highest_stage DESC, best_accuracy DESC, achieved_at ASC, player_id ASC';

  const sql = `
    SELECT
      player_id,
      CASE WHEN show_name = 1 THEN display_name ELSE NULL END AS display_name,
      anon_tag,
      show_name,
      best_score,
      highest_day,
      highest_stage,
      best_accuracy,
      achieved_at
    FROM leaderboard_entries
    ORDER BY ${orderSql}
  `;

  try {
    const result = await env.DB.prepare(sql).all();
    const allRows = Array.isArray(result?.results) ? result.results : [];
    const rows = [];
    let me = null;

    for (let i = 0; i < allRows.length; i++) {
      const pub = mapSqlRowToPublic(allRows[i], i + 1, lang, viewerPlayerId);
      if (i < limit) rows.push(pub);
      if (pub.isSelf) me = pub;
    }

    return jsonResponse({
      board,
      totalPlayers: allRows.length,
      rows,
      me
    });
  } catch (err) {
    console.error(JSON.stringify({ event: 'leaderboard_get_error', message: String(err?.message || err) }));
    return jsonResponse({ error: 'Failed to load leaderboard.' }, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env?.DB) {
    return jsonResponse({ error: 'D1 binding DB is not configured.' }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ code: 'INVALID_JSON', error: 'Invalid JSON request body.' }, 400);
  }

  const playerId = String(body?.playerId || '').trim().toLowerCase();
  const authToken = String(body?.authToken || '').trim();
  const isGuest = !playerId || playerId === 'guest' || body?.isGuest === true;

  const check = validateSubmission(body, {
    signedIn: !isGuest && Boolean(playerId),
    isGuest,
    playerId,
    displayName: body?.displayName,
    showName: body?.showName
  });
  if (!check.ok) {
    return jsonResponse({ code: check.code, error: check.error }, check.code === 'GUEST_FORBIDDEN' ? 403 : 400);
  }
  if (authToken.length < 16) {
    return jsonResponse({ code: 'AUTH_REQUIRED', error: 'Valid profile auth token is required.' }, 401);
  }

  const incomingAuthHash = await hashTokenHex(authToken);

  try {
    const existingRow = await env.DB.prepare(
      'SELECT * FROM leaderboard_entries WHERE player_id = ?'
    ).bind(check.value.playerId).first();

    if (existingRow && !constantTimeEqualHex(existingRow.auth_hash, incomingAuthHash)) {
      return jsonResponse({ code: 'UNAUTHORIZED', error: 'Invalid profile credentials.' }, 401);
    }

    const existing = existingRow ? {
      playerId: existingRow.player_id,
      displayName: existingRow.display_name,
      anonTag: existingRow.anon_tag,
      showName: Number(existingRow.show_name) === 1,
      bestScore: Number(existingRow.best_score) || 0,
      highestDay: Number(existingRow.highest_day) || 1,
      highestStage: Number(existingRow.highest_stage) || 0,
      bestAccuracy: Number(existingRow.best_accuracy) || 0,
      achievedAt: existingRow.achieved_at,
      updatedAt: existingRow.updated_at
    } : null;

    const nowIso = new Date().toISOString();
    const merged = mergePersonalBest(existing, { ...check.value, nowIso });

    await env.DB.prepare(`
      INSERT INTO leaderboard_entries (
        player_id, display_name, anon_tag, show_name,
        best_score, highest_day, highest_stage, best_accuracy,
        auth_hash, updated_at, achieved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(player_id) DO UPDATE SET
        display_name = excluded.display_name,
        anon_tag = excluded.anon_tag,
        show_name = excluded.show_name,
        best_score = excluded.best_score,
        highest_day = excluded.highest_day,
        highest_stage = excluded.highest_stage,
        best_accuracy = excluded.best_accuracy,
        updated_at = excluded.updated_at,
        achieved_at = excluded.achieved_at
    `).bind(
      merged.playerId,
      merged.displayName,
      merged.anonTag,
      merged.showName ? 1 : 0,
      merged.bestScore,
      merged.highestDay,
      merged.highestStage,
      merged.bestAccuracy,
      existingRow ? existingRow.auth_hash : incomingAuthHash,
      merged.updatedAt,
      merged.achievedAt
    ).run();

    console.log(JSON.stringify({
      event: 'leaderboard_submit',
      playerId: merged.playerId,
      bestScore: merged.bestScore,
      highestDay: merged.highestDay,
      highestStage: merged.highestStage
    }));

    return jsonResponse({
      ok: true,
      entry: mapSqlRowToPublic({
        player_id: merged.playerId,
        display_name: merged.showName ? merged.displayName : null,
        anon_tag: merged.anonTag,
        show_name: merged.showName ? 1 : 0,
        best_score: merged.bestScore,
        highest_day: merged.highestDay,
        highest_stage: merged.highestStage,
        best_accuracy: merged.bestAccuracy,
        achieved_at: merged.achievedAt
      }, 0, 'bm', merged.playerId)
    });
  } catch (err) {
    console.error(JSON.stringify({ event: 'leaderboard_post_error', message: String(err?.message || err) }));
    return jsonResponse({ error: 'Failed to save leaderboard score.' }, 500);
  }
}

export async function onRequestPatch(context) {
  const { request, env } = context;
  if (!env?.DB) {
    return jsonResponse({ error: 'D1 binding DB is not configured.' }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ code: 'INVALID_JSON', error: 'Invalid JSON request body.' }, 400);
  }

  const playerId = String(body?.playerId || '').trim().toLowerCase();
  const authToken = String(body?.authToken || '').trim();
  const isGuest = !playerId || playerId === 'guest' || body?.isGuest === true;

  const check = validatePrivacyUpdate(body, {
    signedIn: !isGuest && Boolean(playerId),
    isGuest,
    playerId
  });
  if (!check.ok) {
    return jsonResponse({ code: check.code, error: check.error }, check.code === 'GUEST_FORBIDDEN' ? 403 : 400);
  }
  if (authToken.length < 16) {
    return jsonResponse({ code: 'AUTH_REQUIRED', error: 'Valid profile auth token is required.' }, 401);
  }

  const incomingAuthHash = await hashTokenHex(authToken);

  try {
    const existingRow = await env.DB.prepare(
      'SELECT * FROM leaderboard_entries WHERE player_id = ?'
    ).bind(check.value.playerId).first();

    if (!existingRow) {
      return jsonResponse({ code: 'NOT_FOUND', error: 'Player has no leaderboard entry yet.' }, 404);
    }
    if (!constantTimeEqualHex(existingRow.auth_hash, incomingAuthHash)) {
      return jsonResponse({ code: 'UNAUTHORIZED', error: 'Invalid profile credentials.' }, 401);
    }

    const updatedAt = new Date().toISOString();
    await env.DB.prepare(
      'UPDATE leaderboard_entries SET show_name = ?, updated_at = ? WHERE player_id = ?'
    ).bind(check.value.showName ? 1 : 0, updatedAt, check.value.playerId).run();

    console.log(JSON.stringify({
      event: 'leaderboard_privacy',
      playerId: check.value.playerId,
      showName: check.value.showName
    }));

    return jsonResponse({
      ok: true,
      entry: mapSqlRowToPublic({
        ...existingRow,
        display_name: check.value.showName ? existingRow.display_name : null,
        show_name: check.value.showName ? 1 : 0
      }, 0, 'bm', check.value.playerId)
    });
  } catch (err) {
    console.error(JSON.stringify({ event: 'leaderboard_patch_error', message: String(err?.message || err) }));
    return jsonResponse({ error: 'Failed to update leaderboard visibility.' }, 500);
  }
}
