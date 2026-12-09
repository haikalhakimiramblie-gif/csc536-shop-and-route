import test from 'node:test';import assert from 'node:assert/strict';import * as g from '../mjs/rules.mjs';
test('routing: directed restriction and weighted shortest path, not the fewest edges',()=>{assert.equal(g.step('A','S'),null);assert.equal(g.step('S','A'),3);assert.equal(g.distance(['S','B','H']),11);assert.equal(g.best().km,7);assert.equal(g.distance(g.best().path),7)});
test('tree checks connectivity as well as number of edges',()=>{assert.equal(g.tree([0,1,2,6]),false);assert.equal(g.tree([0,1,3,6]),true);assert.equal(g.tree([0,1,3,3]),false)});
test('ledger separates stock bought, stock sold and emergency savings',()=>{const l=g.ledger(1,7);assert.equal(l.cost,12);assert.equal(l.stockPaid,18);assert.equal(l.inventory,6);assert.equal(l.cash,l.sales+l.passive-l.stockPaid-l.fixed-l.fuel);assert.equal(l.profit-l.cash,6);assert.equal(l.reserve,Math.ceil((l.sales+l.passive)*10)/100);assert.equal(l.available,l.cash-l.reserve)});
test('mastery starts at three of five checks',()=>{assert.equal(g.mastered(2),false);assert.equal(g.mastered(3),true)});
test('every usable route has a consistent ledger on all three shifts',()=>{const visit=p=>{if(p.at(-1)==='H'){for(const day of [1,2,3]){const l=g.ledger(day,g.distance(p));assert.equal(l.fuel,g.distance(p)*l.rate);assert.equal(l.profit,l.cash+l.inventory);assert.ok(Math.abs(l.available+l.reserve-l.cash)<1e-8)}return}for(const b of Object.keys(g.nodes))if(!p.includes(b)&&g.step(p.at(-1),b)!==null)visit([...p,b])};visit(['S']);assert.ok(g.ledger(2,g.distance(['S','A','B','H'])).cash<g.ledger(2,g.best().km).cash)});

test('multi-fruit combination orders calculate COGS, unsold inventory asset, and 10% reserve accurately',()=>{
  const basket1=g.comboOrder(1);
  assert.deepEqual(basket1.map(x=>[x.product,x.qty]),[['apple',3],['banana',2],['orange',1]]);
  const l1=g.comboLedger(basket1,7,1);
  assert.equal(l1.sales,37);
  assert.equal(l1.cost,15);
  assert.equal(l1.stockPaid,22);
  assert.equal(l1.inventory,7);
  assert.equal(l1.cash,37+12-22-6-7);
  assert.equal(l1.profit,37+12-15-6-7);
  assert.equal(l1.profit-l1.cash,l1.inventory);
  assert.equal(l1.reserve,Math.ceil((37+12)*10)/100);
  assert.deepEqual(g.comboOrder(2).map(x=>x.product),['apple','banana','mango']);
  assert.deepEqual(g.comboOrder(3).map(x=>x.product),['apple','banana','watermelon']);
});


