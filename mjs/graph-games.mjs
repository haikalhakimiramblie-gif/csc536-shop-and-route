/** Pure Form 4 KSSM Bab 5 (Rangkaian dalam Teori Graf) mini-game generators and graders. */

import { createRng, freshSeed, generateRouteMap } from './shift-ai.mjs';

export const DIFFICULTIES = Object.freeze(['easy', 'medium', 'hard']);

export function difficultyForDay(day = 1) {
  const safeDay = Math.max(1, Math.trunc(Number(day) || 1));
  if (safeDay === 1) return 'easy';
  if (safeDay === 2) return 'medium';
  return 'hard';
}

function normalizeMap(map, seed) {
  const safeSeed = (seed >>> 0) || freshSeed();
  return map && map.nodes && Array.isArray(map.edges) ? map : generateRouteMap(safeSeed);
}

function isConnectedWithoutEdge(vertices, edges, closedIndex) {
  if (closedIndex !== null) {
    const activeEdges = edges.filter((_, idx) => idx !== closedIndex);
    const seen = new Set([vertices[0]]);
    for (let step = 0; step < vertices.length; step++) {
      for (const e of activeEdges) {
        if (seen.has(e.a) || seen.has(e.b)) {
          seen.add(e.a);
          seen.add(e.b);
        }
      }
    }
    return seen.size === vertices.length;
  }
  return true;
}

function computeDegreeStats(vertices, edges, targetHub) {
  const stats = Object.fromEntries(
    vertices.map(v => [v, { inDeg: 0, outDeg: 0, total: 0 }])
  );
  let activeE = 0;
  for (const e of edges) {
    if (e.closed) continue;
    activeE++;
    if (e.oneWay) {
      stats[e.a].outDeg++;
      stats[e.b].inDeg++;
    } else {
      stats[e.a].inDeg++;
      stats[e.a].outDeg++;
      stats[e.b].inDeg++;
      stats[e.b].outDeg++;
    }
    stats[e.a].total++;
    stats[e.b].total++;
  }
  const degreeSum = vertices.reduce((sum, v) => sum + stats[v].total, 0);
  const hubStats = stats[targetHub] || { inDeg: 0, outDeg: 0, total: 0 };
  return {
    nV: vertices.length,
    activeE,
    hubDegree: hubStats.total,
    inDeg: hubStats.inDeg,
    outDeg: hubStats.outDeg,
    degreeSum
  };
}

/**
 * Generate Game 1: Vertex & Degree Audit case scaled by difficulty (easy | medium | hard).
 */
export function generateDegreeAuditCase({ map = null, seed = null, difficulty = 'easy' } = {}) {
  const diff = DIFFICULTIES.includes(difficulty) ? difficulty : 'easy';
  const baseSeed = (seed ?? map?.seed ?? freshSeed()) >>> 0;
  const roll = createRng(baseSeed);
  const srcMap = normalizeMap(map, baseSeed);
  const vertices = Object.keys(srcMap.nodes);

  const edges = srcMap.edges.map(e => ({
    a: e.a,
    b: e.b,
    km: Number(e.km) || 2,
    oneWay: diff === 'easy' ? false : Boolean(e.oneWay),
    closed: false
  }));

  let closedEdgeIndex = null;
  if (diff === 'hard') {
    const candidates = edges
      .map((e, idx) => ({ e, idx }))
      .filter(({ idx }) => idx > 0 && isConnectedWithoutEdge(vertices, edges, idx));
    const pick = candidates.length
      ? candidates[roll(candidates.length)]
      : { idx: edges.length - 1 };
    closedEdgeIndex = pick.idx;
    edges[closedEdgeIndex].closed = true;
  }

  // Pick a meaningful interior hub (touching >=1 one-way road in medium/hard when available)
  const interior = vertices.filter(v => v !== srcMap.start && v !== srcMap.end);
  const oneWayHubs = interior.filter(v =>
    edges.some(e => !e.closed && e.oneWay && (e.a === v || e.b === v))
  );
  const activeHubs = interior.filter(v =>
    edges.some(e => !e.closed && (e.a === v || e.b === v))
  );
  const pool = diff === 'easy'
    ? activeHubs
    : (oneWayHubs.length ? oneWayHubs : activeHubs);
  const hub = pool.length ? pool[roll(pool.length)] : vertices[1] || 'B';

  // Ensure medium/hard have at least one oneWay road touching hub even on custom simple maps
  if (diff !== 'easy' && !edges.some(e => !e.closed && e.oneWay && (e.a === hub || e.b === hub))) {
    const firstTouch = edges.find(e => !e.closed && (e.a === hub || e.b === hub));
    if (firstTouch) firstTouch.oneWay = true;
  }

  const stats = computeDegreeStats(vertices, edges, hub);
  const expected = diff === 'easy'
    ? {
        nV: stats.nV,
        nE: stats.activeE,
        hubDegree: stats.hubDegree,
        degreeSum: stats.degreeSum
      }
    : diff === 'medium'
      ? {
          nE: stats.activeE,
          inDeg: stats.inDeg,
          outDeg: stats.outDeg,
          degreeSum: stats.degreeSum
        }
      : {
          activeE: stats.activeE,
          inDeg: stats.inDeg,
          outDeg: stats.outDeg,
          degreeSum: stats.degreeSum
        };

  return {
    game: 'degreeAudit',
    difficulty: diff,
    seed: baseSeed,
    skin: srcMap.skin,
    topology: srcMap.topology,
    nodes: srcMap.nodes,
    vertices,
    edges,
    closedEdgeIndex,
    hub,
    fieldOrder: Object.keys(expected),
    expected
  };
}

/**
 * Grade numeric submissions for Game 1 (Vertex & Degree Audit).
 */
export function gradeDegreeAudit(puzzle, answers = {}) {
  const fields = {};
  let allCorrect = true;
  for (const key of puzzle.fieldOrder) {
    const raw = answers?.[key];
    const validNum = raw !== '' && raw !== null && raw !== undefined && Number.isFinite(Number(raw));
    const ok = validNum && Math.trunc(Number(raw)) === Number(raw) && Number(raw) === puzzle.expected[key];
    fields[key] = ok;
    if (!ok) allCorrect = false;
  }

  const e = puzzle.expected;
  const sumText = `Σd(v) = ${e.degreeSum} = 2 × ${puzzle.difficulty === 'easy' ? e.nE : puzzle.difficulty === 'medium' ? e.nE : e.activeE}`;
  const explanation = allCorrect
    ? {
        bm: puzzle.difficulty === 'easy'
          ? `Tepat! Graf mempunyai ${e.nV} bucu, ${e.nE} tepi, d(${puzzle.hub}) = ${e.hubDegree}, dan ${sumText}.`
          : `Tepat! ${sumText}. Di bucu ${puzzle.hub}, d_in(${puzzle.hub}) = ${e.inDeg} dan d_out(${puzzle.hub}) = ${e.outDeg}.`,
        en: puzzle.difficulty === 'easy'
          ? `Exact! The graph has ${e.nV} vertices, ${e.nE} edges, d(${puzzle.hub}) = ${e.hubDegree}, and ${sumText}.`
          : `Exact! ${sumText}. At vertex ${puzzle.hub}, d_in(${puzzle.hub}) = ${e.inDeg} and d_out(${puzzle.hub}) = ${e.outDeg}.`
      }
    : {
        bm: 'Semak semula kotak bertanda merah. Kira setiap bucu dan tepi terbuka; ingat Σd(v) = 2 × bilangan tepi.',
        en: 'Recheck the highlighted boxes. Count each vertex and open edge; remember Σd(v) = 2 × edge count.'
      };
  return {
    ok: allCorrect,
    fields,
    expected: e,
    explanation
  };
}

/**
 * Compute exact Minimum Spanning Tree using Kruskal's algorithm over open edges.
 */
export function minimumSpanningTreeWeight(vertices, edges) {
  const comp = new Map(vertices.map(v => [v, v]));
  const open = edges
    .map((e, idx) => ({ ...e, idx }))
    .filter(e => !e.closed && e.a !== e.b)
    .sort((a, b) => (Number(a.km) || 0) - (Number(b.km) || 0) || a.idx - b.idx);

  const ids = [];
  let km = 0;
  for (const e of open) {
    const ca = comp.get(e.a);
    const cb = comp.get(e.b);
    if (!ca || !cb || ca === cb) continue;
    for (const [k, v] of comp) {
      if (v === cb) comp.set(k, ca);
    }
    ids.push(e.idx);
    km += Number(e.km) || 0;
  }
  return {
    ids: ids.sort((a, b) => a - b),
    km,
    connected: ids.length === vertices.length - 1
  };
}

/**
 * Generate Game 2: Subgraph & Min-Tree Builder case scaled by difficulty (easy | medium | hard).
 */
export function generateSubgraphCase({ map = null, seed = null, difficulty = 'easy' } = {}) {
  const diff = DIFFICULTIES.includes(difficulty) ? difficulty : 'easy';
  const baseSeed = (seed ?? map?.seed ?? freshSeed()) >>> 0;
  const roll = createRng(baseSeed);
  const srcMap = normalizeMap(map, baseSeed);
  const vertices = Object.keys(srcMap.nodes);

  if (diff === 'easy') {
    const edges = srcMap.edges.map(e => ({
      a: e.a,
      b: e.b,
      km: Number(e.km) || 2,
      oneWay: false,
      closed: false,
      faulty: null
    }));
    const zones = [
      ['A', 'B', 'C'],
      ['B', 'C', 'D'],
      ['C', 'D', 'E'],
      ['D', 'E', 'F']
    ];
    const validZones = zones.filter(z =>
      edges.filter(e => z.includes(e.a) && z.includes(e.b)).length >= 2
    );
    const zone = validZones.length ? validZones[roll(validZones.length)] : ['A', 'B', 'C'];
    const expectedIds = edges
      .map((e, idx) => (zone.includes(e.a) && zone.includes(e.b) ? idx : -1))
      .filter(idx => idx >= 0);

    return {
      game: 'subgraph',
      difficulty: 'easy',
      mode: 'induced-subgraph',
      seed: baseSeed,
      skin: srcMap.skin,
      topology: srcMap.topology,
      nodes: srcMap.nodes,
      vertices,
      edges,
      zone,
      expectedIds,
      optimalKm: null
    };
  }

  if (diff === 'medium') {
    const baseEdges = srcMap.edges.map(e => ({
      a: e.a,
      b: e.b,
      km: Number(e.km) || 2,
      oneWay: false,
      closed: false,
      faulty: null
    }));
    const loopV = vertices[1 + roll(Math.max(1, vertices.length - 2))] || 'C';
    const disjoint = baseEdges.filter(e => e.a !== loopV && e.b !== loopV);
    const dupPool = disjoint.length ? disjoint : baseEdges;
    const dupBase = dupPool[roll(dupPool.length)];
    const faultyLoop = { a: loopV, b: loopV, km: 1 + roll(3), oneWay: false, closed: false, faulty: 'loop' };
    const faultyParallel = { a: dupBase.b, b: dupBase.a, km: dupBase.km + 2, oneWay: false, closed: false, faulty: 'parallel' };
    const edges = [...baseEdges, faultyLoop, faultyParallel];
    const expectedIds = [baseEdges.length, baseEdges.length + 1];

    return {
      game: 'subgraph',
      difficulty: 'medium',
      mode: 'simple-graph-repair',
      seed: baseSeed,
      skin: srcMap.skin,
      topology: srcMap.topology,
      nodes: srcMap.nodes,
      vertices,
      edges,
      zone: [],
      expectedIds,
      optimalKm: null
    };
  }

  // Hard: Minimum Spanning Tree
  const edges = srcMap.edges.map(e => ({
    a: e.a,
    b: e.b,
    km: Number(e.km) || 2,
    oneWay: false,
    closed: false,
    faulty: null
  }));
  const mst = minimumSpanningTreeWeight(vertices, edges);

  return {
    game: 'subgraph',
    difficulty: 'hard',
    mode: 'minimum-spanning-tree',
    seed: baseSeed,
    skin: srcMap.skin,
    topology: srcMap.topology,
    nodes: srcMap.nodes,
    vertices,
    edges,
    zone: [],
    expectedIds: mst.ids,
    optimalKm: mst.km
  };
}

function sameIdSet(a, b) {
  const sa = new Set((a || []).map(Number));
  const sb = new Set((b || []).map(Number));
  return sa.size === sb.size && [...sa].every(x => sb.has(x));
}

function isSimpleGraphWithout(edges, removedIds) {
  const removed = new Set(removedIds);
  const pairs = new Set();
  for (let i = 0; i < edges.length; i++) {
    if (removed.has(i)) continue;
    const e = edges[i];
    if (e.a === e.b) return false;
    const key = e.a < e.b ? `${e.a}-${e.b}` : `${e.b}-${e.a}`;
    if (pairs.has(key)) return false;
    pairs.add(key);
  }
  return pairs.size === 9;
}

/**
 * Grade selected edge indices for Game 2 across induced subgraph, simple graph repair, and MST.
 */
export function gradeSubgraphCase(puzzle, selectedIds = []) {
  const cleanIds = [...new Set((selectedIds || []).map(Number))].filter(
    id => Number.isInteger(id) && id >= 0 && id < puzzle.edges.length
  );

  if (puzzle.mode === 'induced-subgraph') {
    const ok = sameIdSet(cleanIds, puzzle.expectedIds);
    return {
      ok,
      reason: ok ? 'ok' : 'mismatch',
      totalKm: null,
      optimalKm: null,
      explanation: {
        bm: ok
          ? `Tepat! Semua ${puzzle.expectedIds.length} tepi di antara bucu ${puzzle.zone.join(', ')} dipilih.`
          : `Subgraf teraruh bagi {${puzzle.zone.join(', ')}} memerlukan kesemua ${puzzle.expectedIds.length} tepi yang kedua-dua hujungnya berada dalam zon itu.`,
        en: ok
          ? `Correct! All ${puzzle.expectedIds.length} edges connecting {${puzzle.zone.join(', ')}} are selected.`
          : `The induced subgraph on {${puzzle.zone.join(', ')}} needs all ${puzzle.expectedIds.length} existing edges whose endpoints both lie inside the zone.`
      }
    };
  }

  if (puzzle.mode === 'simple-graph-repair') {
    const ok = cleanIds.length === 2 && isSimpleGraphWithout(puzzle.edges, cleanIds);
    return {
      ok,
      reason: ok ? 'ok' : 'mismatch',
      totalKm: null,
      optimalKm: null,
      explanation: {
        bm: ok
          ? 'Graf mudah dipulihkan: gelung dan tepi berbilang telah dibuang!'
          : 'Graf mudah tidak boleh mempunyai gelung (bucu ke diri sendiri) atau lebih daripada satu tepi bagi pasangan bucu yang sama.',
        en: ok
          ? 'Simple graph restored: both the self-loop and parallel edge are removed!'
          : 'A simple graph cannot contain a self-loop or more than one edge between the same pair of vertices.'
      }
    };
  }

  // Minimum spanning tree
  const needEdges = puzzle.vertices.length - 1;
  const totalKm = cleanIds.reduce((sum, idx) => sum + (Number(puzzle.edges[idx]?.km) || 0), 0);
  if (cleanIds.length !== needEdges) {
    return {
      ok: false,
      reason: 'count',
      totalKm,
      optimalKm: puzzle.optimalKm,
      explanation: {
        bm: `Pokok liputan untuk ${puzzle.vertices.length} bucu mesti mempunyai tepat ${needEdges} tepi (anda pilih ${cleanIds.length}).`,
        en: `A spanning tree on ${puzzle.vertices.length} vertices needs exactly ${needEdges} edges (you selected ${cleanIds.length}).`
      }
    };
  }

  const seen = new Set([puzzle.vertices[0]]);
  for (let step = 0; step < needEdges; step++) {
    for (const idx of cleanIds) {
      const e = puzzle.edges[idx];
      if (!e || e.a === e.b) continue;
      if (seen.has(e.a) || seen.has(e.b)) {
        seen.add(e.a);
        seen.add(e.b);
      }
    }
  }
  if (seen.size !== puzzle.vertices.length) {
    return {
      ok: false,
      reason: 'cycle_or_disconnected',
      totalKm,
      optimalKm: puzzle.optimalKm,
      explanation: {
        bm: 'Pilihan anda membentuk kitaran atau tidak menghubungkan semua 6 bucu.',
        en: 'Your selection forms a cycle or leaves at least one vertex disconnected.'
      }
    };
  }

  if (totalKm !== puzzle.optimalKm) {
    return {
      ok: false,
      reason: 'not_minimum',
      totalKm,
      optimalKm: puzzle.optimalKm,
      explanation: {
        bm: `Pokok anda sah (${totalKm} km), tetapi pokok rentangan minimum ialah ${puzzle.optimalKm} km.`,
        en: `Valid tree (${totalKm} km), but the minimum spanning tree total is ${puzzle.optimalKm} km.`
      }
    };
  }

  return {
    ok: true,
    reason: 'ok',
    totalKm,
    optimalKm: puzzle.optimalKm,
    explanation: {
      bm: `Pokok rentangan minimum tercapai pada tepat ${puzzle.optimalKm} km!`,
      en: `Minimum spanning tree achieved at exact ${puzzle.optimalKm} km!`
    }
  };
}
