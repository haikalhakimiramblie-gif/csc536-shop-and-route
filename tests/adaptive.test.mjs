import test from 'node:test';
import assert from 'node:assert/strict';
import * as a from '../mjs/adaptive.mjs';

const demo={start:'S',end:'H',vertices:['S','A','B','C','H'].map(id=>({id})),
  roads:[{id:0,a:'S',b:'A',km:2,oneWay:true},{id:1,a:'A',b:'H',km:2},{id:2,a:'S',b:'B',km:3},{id:3,a:'B',b:'C',km:2},{id:4,a:'C',b:'H',km:2},{id:5,a:'B',b:'H',km:1,closed:true}],
  order:{apple:2},shops:{A:{apple:{stock:2,price:900}},C:{apple:{stock:2,price:200}}},fuel:100,budget:2200};

test('routing respects directed roads, closures, inventory, and the distance/cost trade-off',()=>{
  assert.equal(a.roadBetween(demo,'A','S'),undefined);
  assert.equal(a.roadBetween(demo,'B','H'),undefined);
  assert.deepEqual(a.solve(demo).map(p=>[p.km,p.total,p.path]),[[4,2200,['S','A','H']],[7,1100,['S','B','C','H']]]);
  assert.deepEqual(a.solve({...demo,budget:2000}).map(p=>p.km),[7]);
  const short=a.inspectTrip(demo,['S','A','H'],{A:{apple:2}});
  assert.deepEqual([short.km,short.goods,short.fuel,short.total,short.balance,short.complete],[4,1800,400,2200,0,true]);
  assert.equal(a.inspectTrip(demo,['S','A','H'],{A:{apple:3}}),null);
  assert.equal(a.inspectTrip(demo,['S','A','H'],{C:{apple:2}}),null);
});

test('solver allows necessary return visits without replenishing stock',()=>{
  const branch={...demo,roads:[{id:0,a:'S',b:'A',km:2},{id:1,a:'A',b:'B',km:2},{id:2,a:'A',b:'H',km:3}],shops:{B:{apple:{stock:2,price:200}}}};
  assert.deepEqual(a.solve(branch)[0].path,['S','A','B','A','H']);
  assert.equal(a.inspectTrip(branch,['S','A','B','A','H'],{B:{apple:1}}).complete,false);
});

test('graph tasks distinguish induced subgraphs from coverage and exclude closures',()=>{
  assert.deepEqual(a.degree(demo,'A'),{total:2,incoming:2,outgoing:1});
  assert.deepEqual(a.induced(demo,['S','A','H']),[0,1]);
  assert.equal(a.treeWeight(demo,[0,1,2,3]),9);
  assert.equal(a.treeWeight(demo,[0,1,2,5]),null);
  assert.equal(a.treeWeight(demo,[0,0,2,3]),null);
  assert.equal(a.minimumTree(demo).km,8);
});

test('same seed, different evidence: the director promotes, reinforces or steps down',()=>{
  const good={wrong:{},right:6};
  assert.deepEqual(a.direct({level:1,streak:1},good),{level:2,streak:0,focus:'progress'});
  assert.deepEqual(a.direct({level:3,streak:1},{wrong:{direction:3,km:1},right:6}),{level:2,streak:0,focus:'direction'});
  assert.deepEqual(a.direct({level:2,streak:1},{wrong:{budget:1},right:6}),{level:2,streak:0,focus:'budget'});
  assert.equal(a.generate(110,2,'direction').layout,'river');
  assert.notEqual(a.generate(110,2,'budget').layout,'river');
});

test('seeded maps stay solvable, connected, reproducible and require multiple shops for mixed orders',()=>{
  const layouts=new Set(), thirds=new Set();
  for(let level=1;level<=3;level++)for(let seed=0;seed<128;seed++){
    const c=a.generate(seed,level),again=a.generate(seed,level);
    assert.deepEqual(c,again);
    layouts.add(c.layout);
    Object.keys(c.shops).forEach(id=>Object.keys(c.shops[id]).forEach(f=>{if(!['apple','banana'].includes(f))thirds.add(f)}));
    assert.equal(Object.keys(c.order).length,level);
    assert.equal(new Set(c.roads.map(e=>[e.a,e.b].sort().join(''))).size,c.roads.length);
    assert.ok(c.roads.every(e=>e.a!==e.b&&e.km>0));
    assert.ok(a.minimumTree(c));
    const front=a.solve(c);
    assert.ok(front.length);
    for(const p of front){
      const trip=a.inspectTrip(c,p.path,p.buys);
      assert.ok(trip.complete&&trip.total<=c.budget);
      if(level>1)assert.ok(Object.keys(p.buys).length>1);
    }
    if(level===3){
      assert.ok(c.roads.some(r=>r.closed)&&c.roads.some(r=>r.oneWay));assert.ok(front.length>1);
      const reopened={...c,roads:c.roads.map(r=>({...r,closed:false}))};
      assert.ok(a.solve(reopened)[0].km<front[0].km);
    }
  }
  assert.equal(layouts.size,4);
  assert.equal(thirds.size,3);
});

test('reports accept tied optima and separate distance, financial review and route choice',()=>{
  const long=['S','B','C','H'];
  const r=a.reviewTrip(demo,long,{C:{apple:2}},'distance',7,1100);
  assert.deepEqual(r.checks,{km:true,budget:true,optimal:false});
  assert.equal(r.kmGap,3);
  assert.equal(a.reviewTrip(demo,long,{C:{apple:2}},'cost',7,1100).checks.optimal,true);
  const tie={...demo,roads:demo.roads.map(e=>e.id===4?{...e,km:1}:e.id===1?{...e,km:4}:e),shops:{A:{apple:{stock:2,price:200}},C:{apple:{stock:2,price:200}}}};
  assert.equal(a.reviewTrip(tie,long,{C:{apple:2}},'distance',6,1200).checks.optimal,true);
});

test('degreeSum, ledgerSummary, and tutor metadata hold across generated maps',()=>{
  for(let level=1;level<=3;level++){
    const m=a.generate(77+level,level,'progress');
    const thm=a.degreeSum(m);
    assert.equal(thm.sum,2*thm.edges);
    assert.equal(thm.valid,true);
    const front=a.solve(m), optimal=front[0], alt=front.at(-1);
    const trip=a.inspectTrip(m,alt.path,alt.buys);
    const led=a.ledgerSummary(m,trip,alt.buys);
    assert.equal(led.cogs,alt.goods);
    assert.equal(led.inventoryAsset,led.stockValue-alt.goods);
    assert.equal(led.emergencyReserve,Math.round(m.budget*0.1));
    assert.equal(led.netCashFlow,m.budget-alt.total);
    const rev=a.reviewTrip(m,alt.path,alt.buys,'distance',alt.km,alt.total,front);
    assert.equal(rev.tutor.fuelSavedKm,alt.km-optimal.km);
    assert.equal(rev.tutor.fuelSavedCents,(alt.km-optimal.km)*m.fuel);
    assert.equal(rev.theorem.sum,2*rev.theorem.edges);
    assert.ok(rev.tutor.pivotDegree>=1);
  }
});
