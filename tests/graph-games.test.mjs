import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIFFICULTIES,
  difficultyForDay,
  generateDegreeAuditCase,
  gradeDegreeAudit,
  generateSubgraphCase,
  gradeSubgraphCase,
  minimumSpanningTreeWeight
} from '../mjs/graph-games.mjs';
import { generateRouteMap } from '../mjs/shift-ai.mjs';

test('DIFFICULTIES and difficultyForDay map Days 1, 2, 3+ accurately', () => {
  assert.deepEqual(DIFFICULTIES, ['easy', 'medium', 'hard']);
  assert.equal(difficultyForDay(1), 'easy');
  assert.equal(difficultyForDay(2), 'medium');
  assert.equal(difficultyForDay(3), 'hard');
  assert.equal(difficultyForDay(7), 'hard');
});

test('Degree Audit generates mathematically consistent Easy, Medium, and Hard cases across 50 seeds', () => {
  for (let i = 1; i <= 50; i++) {
    const map = generateRouteMap(1000 + i * 37);

    // Easy: undirected graph, Sum d(v) = 2|E| = 18
    const easy = generateDegreeAuditCase({ map, seed: i, difficulty: 'easy' });
    assert.equal(easy.difficulty, 'easy');
    assert.equal(easy.expected.nV, 6);
    assert.equal(easy.expected.nE, 9);
    assert.equal(easy.expected.degreeSum, 18);
    assert.ok(easy.expected.hubDegree >= 2 && easy.expected.hubDegree <= 5);
    assert.equal(gradeDegreeAudit(easy, easy.expected).ok, true);
    const badAudit = gradeDegreeAudit(easy, { ...easy.expected, hubDegree: '' });
    assert.equal(badAudit.ok, false);
    assert.equal(badAudit.explanation.en.includes('The graph has'), false);
    assert.equal(gradeDegreeAudit(easy, { ...easy.expected, degreeSum: 12 }).fields.degreeSum, false);

    // Medium: directed graph with at least 1 one-way road touching hub
    const med = generateDegreeAuditCase({ map, seed: i, difficulty: 'medium' });
    assert.equal(med.difficulty, 'medium');
    assert.equal(med.expected.nE, 9);
    assert.equal(med.expected.degreeSum, 18);
    const touchingMed = med.edges.filter(e => e.a === med.hub || e.b === med.hub);
    assert.ok(touchingMed.some(e => e.oneWay), `Seed ${i}: medium hub ${med.hub} should touch >=1 one-way road`);
    assert.equal(gradeDegreeAudit(med, med.expected).ok, true);

    // Hard: directed graph + 1 closed non-bridge road; activeE = 8, degreeSum = 16
    const hard = generateDegreeAuditCase({ map, seed: i, difficulty: 'hard' });
    assert.equal(hard.difficulty, 'hard');
    assert.equal(hard.expected.activeE, 8);
    assert.equal(hard.expected.degreeSum, 16);
    assert.notEqual(hard.closedEdgeIndex, null);
    assert.equal(hard.edges[hard.closedEdgeIndex].closed, true);
    assert.equal(gradeDegreeAudit(hard, hard.expected).ok, true);
    assert.equal(gradeDegreeAudit(hard, { ...hard.expected, activeE: 9 }).ok, false);
  }
});

test('Subgraph & Min-Tree handles induced subgraphs (Easy), simple graph repair (Medium), and Kruskal MST (Hard) across 50 seeds', () => {
  for (let i = 1; i <= 50; i++) {
    const map = generateRouteMap(2000 + i * 41);

    // Easy: induced subgraph on 3-vertex zone
    const easy = generateSubgraphCase({ map, seed: i, difficulty: 'easy' });
    assert.equal(easy.mode, 'induced-subgraph');
    assert.equal(easy.zone.length, 3);
    assert.ok(easy.expectedIds.length >= 2);
    assert.equal(gradeSubgraphCase(easy, easy.expectedIds).ok, true);
    assert.equal(gradeSubgraphCase(easy, easy.expectedIds.slice(0, -1)).ok, false);

    // Medium: simple graph repair (1 self-loop + 1 parallel duplicate edge)
    const med = generateSubgraphCase({ map, seed: i, difficulty: 'medium' });
    assert.equal(med.mode, 'simple-graph-repair');
    assert.equal(med.expectedIds.length, 2);
    assert.equal(med.edges.length, 11);
    assert.equal(gradeSubgraphCase(med, med.expectedIds).ok, true);
    assert.equal(gradeSubgraphCase(med, [med.expectedIds[0]]).ok, false);

    // Hard: Minimum Spanning Tree exact optimality check
    const hard = generateSubgraphCase({ map, seed: i, difficulty: 'hard' });
    assert.equal(hard.mode, 'minimum-spanning-tree');
    const mst = minimumSpanningTreeWeight(hard.vertices, hard.edges);
    assert.equal(mst.ids.length, 5);
    assert.equal(mst.km, hard.optimalKm);
    assert.equal(gradeSubgraphCase(hard, mst.ids).ok, true);

    // Wrong edge count rejected
    const tooFew = gradeSubgraphCase(hard, mst.ids.slice(0, 4));
    assert.equal(tooFew.ok, false);
    assert.equal(tooFew.reason, 'count');

    // Cycle on 5 edges rejected
    const tri = [0, 1, 2, 3, 4];
    const hasCycle = gradeSubgraphCase(hard, tri);
    if (!hasCycle.ok) {
      assert.ok(['cycle_or_disconnected', 'not_minimum'].includes(hasCycle.reason));
    }

    // Suboptimal heavier spanning tree rejected as not_minimum
    const revSorted = hard.edges
      .map((e, idx) => ({ ...e, idx }))
      .sort((a, b) => b.km - a.km);
    const comp = new Map(hard.vertices.map(v => [v, v]));
    const heavyIds = [];
    let heavyKm = 0;
    for (const e of revSorted) {
      const ca = comp.get(e.a), cb = comp.get(e.b);
      if (ca === cb) continue;
      for (const [k, v] of comp) if (v === cb) comp.set(k, ca);
      heavyIds.push(e.idx);
      heavyKm += e.km;
    }
    if (heavyKm > hard.optimalKm) {
      const heavyRes = gradeSubgraphCase(hard, heavyIds);
      assert.equal(heavyRes.ok, false);
      assert.equal(heavyRes.reason, 'not_minimum');
    }
  }
});
