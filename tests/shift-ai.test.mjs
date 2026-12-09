import test from 'node:test';
import assert from 'node:assert/strict';
import * as ai from '../mjs/shift-ai.mjs';

test('generateOrder produces 4 to 8 mixed fruits, covers all fruit types, and preserves Bab 10 inventory rules', () => {
  const totals = new Set();
  const seenFruits = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const order = ai.generateOrder(seed);
    assert.ok(order.totalQty >= 4 && order.totalQty <= 8, `Expected 4..8, got ${order.totalQty}`);
    totals.add(order.totalQty);
    assert.ok(order.items.length >= 2 && order.items.length <= 3);
    assert.equal(order.items.reduce((n, x) => n + x.qty, 0), order.totalQty);
    for (const item of order.items) {
      seenFruits.add(item.product);
      assert.ok(item.qty >= 1);
      assert.equal(item.stocked, item.qty + item.unsold);
      assert.ok(item.unit > item.buy);
    }
    assert.equal(order.inventory, order.stockPaid - order.cogs);
    assert.ok(order.inventory > 0);
    const l = ai.shiftLedger(order, 7);
    assert.ok(Math.abs((l.profit - l.cash) - l.inventory) < 1e-8);
    assert.equal(l.reserve, Math.ceil((l.sales + l.passive) * 10) / 100);
    assert.ok(l.budgetAfterStock > 0);
  }
  assert.deepEqual([...totals].sort((a, b) => a - b), [4, 5, 6, 7, 8]);
  assert.deepEqual([...seenFruits].sort(), ['apple', 'banana', 'greenApple', 'orange']);
});

test('generateRouteMap locks labels A-F (A->F), covers 4 skins & 4 topologies, and proves Bab 5 graph invariants', () => {
  const skins = new Set();
  const topologies = new Set();
  const kmKeys = new Set();

  for (let seed = 1; seed <= 200; seed++) {
    const m = ai.generateRouteMap(seed);
    skins.add(m.skin);
    topologies.add(m.topology);
    kmKeys.add(m.kmKey);

    assert.deepEqual(Object.keys(m.nodes), ['A', 'B', 'C', 'D', 'E', 'F']);
    assert.equal(m.start, 'A');
    assert.equal(m.end, 'F');
    assert.equal(ai.hasEdgeBetween(m, 'A', 'F'), false);
    assert.ok(ai.mapStep(m, 'A', 'B') > 0);
    assert.equal(m.edges.length, 9);
    assert.ok(m.edges.every(e => e.a !== e.b && e.km > 0 && Number.isInteger(e.km)));

    // Simple graph check (no parallel undirected edges)
    assert.equal(new Set(m.edges.map(e => [e.a, e.b].sort().join('-'))).size, 9);

    // Handshaking lemma: sum d(v) = 2|E|
    const thm = ai.mapDegreeSum(m);
    assert.equal(thm.sum, 18);
    assert.equal(thm.valid, true);

    // Spanning tree connectivity across any topology (5 edges, 6 vertices, 0 cycles)
    const span = ai.findSpanningTree(m);
    assert.equal(span.length, 5);
    assert.ok(ai.isValidSpanningTree(m, span));

    // Dijkstra shortest path matches manual distance and at least 2 distinct routes exist
    assert.ok(m.optimal && m.optimal.legalCount >= 2 && m.optimal.distinctKms >= 2);
    assert.equal(ai.mapDistance(m, m.optimal.path), m.optimal.km);

    const cmp = ai.compareRoute(m, m.optimal.path, 1.5);
    assert.equal(cmp.isOptimal, true);
    assert.equal(cmp.kmGap, 0);
  }

  assert.equal(skins.size, 4);
  assert.equal(topologies.size, 4);
  assert.ok(kmKeys.size > 150);
});

test('generateShift guarantees consecutive shifts differ in road kilometers, skins, and topologies', () => {
  let prev = ai.generateShift(101);
  for (let i = 0; i < 20; i++) {
    const next = ai.generateShift(200 + i * 17, prev);
    assert.notEqual(next.map.kmKey, prev.map.kmKey);
    assert.notEqual(next.map.skin, prev.map.skin);
    assert.notEqual(next.map.topology, prev.map.topology);
    prev = next;
  }
});
