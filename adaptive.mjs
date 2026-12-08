export function roadBetween(map, from, to) {
  return map.roads.find(r => !r.closed && (r.a === from && r.b === to || !r.oneWay && r.b === from && r.a === to));
}

export function inspectTrip(map, path, buys = {}) {
  if (path[0] !== map.start || path.slice(0, -1).includes(map.end)) return null;
  let km = 0, goods = 0;
  const collected = Object.fromEntries(Object.keys(map.order).map(f => [f, 0]));
  for (let i = 1; i < path.length; i++) {
    const road = roadBetween(map, path[i - 1], path[i]);
    if (!road) return null;
    km += road.km;
  }
  for (const [id, basket] of Object.entries(buys)) {
    if (!path.includes(id)) return null;
    for (const [fruit, qty] of Object.entries(basket)) {
      const item = map.shops[id]?.[fruit];
      if (!item || !Object.hasOwn(map.order, fruit) || !Number.isInteger(qty) || qty < 1 || qty > item.stock) return null;
      collected[fruit] += qty;
      if (collected[fruit] > map.order[fruit]) return null;
      goods += qty * item.price;
    }
  }
  const fuel = km * map.fuel, total = goods + fuel;
  return {km, goods, fuel, total, balance: map.budget - total, collected,
    complete: path.at(-1) === map.end && Object.keys(collected).every(f => collected[f] === map.order[f])};
}

function shortestWalk(map, required) {
  const bits = new Map(required.map((id, i) => [id, 1 << i]));
  const full = (1 << required.length) - 1;
  const first = {id: map.start, mask: bits.get(map.start) ?? 0, km: 0, path: [map.start]};
  const open = [first], best = new Map([[`${first.id}:${first.mask}`, 0]]);
  while (open.length) {
    open.sort((a, b) => b.km - a.km);
    const state = open.pop();
    if (state.km !== best.get(`${state.id}:${state.mask}`)) continue;
    if (state.id === map.end) return state;
    for (const {id} of map.vertices) {
      const road = roadBetween(map, state.id, id);
      if (!road) continue;
      const mask = state.mask | (bits.get(id) ?? 0), km = state.km + road.km;
      const key = `${id}:${mask}`;
      if (id === map.end && mask !== full || km >= (best.get(key) ?? Infinity)) continue;
      best.set(key, km);
      open.push({id, mask, km, path: [...state.path, id]});
    }
  }
  return null;
}

export function solve(map) {
  const fruit = Object.keys(map.order), stores = Object.keys(map.shops), walks = new Map(), plans = [];
  const buys = {};
  function allocate(f, i, left, goods) {
    if (goods > map.budget) return;
    if (f === fruit.length) {
      const required = stores.filter(id => Object.keys(buys[id] ?? {}).length), key = required.join(',');
      if (!walks.has(key)) walks.set(key, shortestWalk(map, required));
      const walk = walks.get(key);
      if (!walk) return;
      const total = goods + walk.km * map.fuel;
      if (total <= map.budget) plans.push({km: walk.km, total, goods, path: walk.path,
        buys: Object.fromEntries(required.map(id => [id, {...buys[id]}]))});
      return;
    }
    if (!left) {
      allocate(f + 1, 0, map.order[fruit[f + 1]], goods);
      return;
    }
    if (i === stores.length) return;
    const id = stores[i], kind = fruit[f], item = map.shops[id][kind];
    for (let n = 0; n <= Math.min(left, item?.stock ?? 0); n++) {
      if (n) (buys[id] ??= {})[kind] = n;
      allocate(f, i + 1, left - n, goods + n * (item?.price ?? 0));
    }
    if (buys[id]) delete buys[id][kind];
  }
  allocate(0, 0, map.order[fruit[0]], 0);
  let least = Infinity;
  return plans.sort((a, b) => a.km - b.km || a.total - b.total).filter(p => {
    if (p.total >= least) return false;
    least = p.total;
    return true;
  });
}

export function degree(map, id) {
  const touching = map.roads.filter(r => !r.closed && (r.a === id || r.b === id));
  return {total: touching.length,
    incoming: touching.filter(r => !r.oneWay || r.b === id).length,
    outgoing: touching.filter(r => !r.oneWay || r.a === id).length};
}

export function degreeSum(map) {
  const open = map.roads.filter(r => !r.closed);
  const degrees = Object.fromEntries(map.vertices.map(({id}) => [id, degree(map, id).total]));
  const sum = Object.values(degrees).reduce((acc, d) => acc + d, 0);
  return {sum, edges: open.length, valid: sum === 2 * open.length, degrees};
}

export function ledgerSummary(map, trip, buys = {}) {
  if (!trip) return null;
  let stockValue = 0;
  for (const [, items] of Object.entries(map.shops)) {
    for (const [fruit, info] of Object.entries(items)) {
      if (Object.hasOwn(map.order, fruit)) stockValue += info.stock * info.price;
    }
  }
  const cogs = trip.goods;
  const inventoryAsset = Math.max(0, stockValue - cogs);
  const netCashFlow = map.budget - trip.total;
  const emergencyReserve = Math.round(map.budget * 0.1);
  const netAfterSavings = netCashFlow - emergencyReserve;
  return {
    budget: map.budget,
    cogs,
    fuel: trip.fuel,
    totalCost: trip.total,
    stockValue,
    inventoryAsset,
    netCashFlow,
    emergencyReserve,
    netAfterSavings,
    feasible: netCashFlow >= 0
  };
}

export function induced(map, ids) {
  return map.roads.filter(r => !r.closed && ids.includes(r.a) && ids.includes(r.b)).map(r => r.id);
}

function coverage(map, roads) {
  const components = new Map(map.vertices.map(({id}) => [id, id])), ids = [];
  let km = 0;
  for (const r of roads) {
    const x = components.get(r.a), y = components.get(r.b);
    if (x === y) continue;
    for (const [id, component] of components) if (component === y) components.set(id, x);
    ids.push(r.id);
    km += r.km;
  }
  return ids.length === map.vertices.length - 1 ? {ids, km} : null;
}

export function treeWeight(map, ids) {
  const open = map.roads.filter(r => !r.closed && ids.includes(r.id));
  if (open.length !== ids.length || ids.length !== map.vertices.length - 1) return null;
  return coverage(map, open)?.km ?? null;
}

export const minimumTree = map => coverage(map, map.roads.filter(r => !r.closed).sort((a, b) => a.km - b.km));

export function reviewTrip(map, path, buys, goal, kmAnswer, totalAnswer, options = solve(map)) {
  const actual = inspectTrip(map, path, buys);
  const shortest = options[0], cheapest = options.at(-1);
  const target = goal === 'cost' ? cheapest : shortest;
  const feasible = actual?.complete && actual.balance >= 0;
  const intermediates = target?.path?.slice(1, -1) ?? [];
  const pivot = intermediates.find(id => !path.includes(id)) ?? intermediates[0] ?? map.hub;
  const pivotDegree = degree(map, pivot);
  const fuelSavedKm = actual && target ? Math.max(0, actual.km - target.km) : 0;
  const fuelSavedCents = fuelSavedKm * map.fuel;
  const costSavedCents = actual && target ? Math.max(0, actual.total - target.total) : 0;
  return {actual, shortest, cheapest, target,
    kmGap: actual ? actual.km - shortest.km : null,
    checks: {km: !!actual && actual.km === kmAnswer,
      budget: !!actual && actual.total === totalAnswer && actual.balance >= 0,
      optimal: !!feasible && actual.km === target.km && actual.total === target.total},
    tutor: {pivot, pivotDegree: pivotDegree.total, incoming: pivotDegree.incoming, outgoing: pivotDegree.outgoing, fuelSavedKm, fuelSavedCents, costSavedCents},
    ledger: ledgerSummary(map, actual, buys),
    theorem: degreeSum(map)};
}

const names = {
  grid: [[48,105],[149,105],[270,105],[378,105],[148,200],[270,200],[378,200],[578,105]],
  river: [[48,108],[158,182],[268,182],[385,182],[155,50],[270,50],[408,50],[578,108]],
  star: [[48,120],[152,62],[278,120],[419,62],[150,214],[279,218],[426,203],[578,120]],
  web: [[50,132],[157,54],[311,44],[471,60],[151,200],[310,218],[478,194],[578,134]],
};
const extras = {grid:['DE','EF','BC','CF'],river:['DE','BC','CF','DF'],star:['BE','BF','BD','CF'],web:['DE','EF','DF','CF']};
const layouts = Object.keys(names);
const thirdFruit = ['orange','mango','watermelon'];

export function direct({level, streak}, {right, wrong}) {
  const repeated = Object.entries(wrong).filter(([, n]) => n > 0).sort((a,b) => b[1] - a[1]);
  if (repeated.length) return {level: Math.max(1, level - Number(repeated[0][1] >= 3)), streak: 0, focus: repeated[0][0]};
  if (right < 6) return {level, streak: 0, focus: 'start'};
  return streak >= 1 && level < 3 ? {level:level + 1, streak:0, focus:'progress'} : {level, streak:1, focus:'progress'};
}

export function generate(seed, level = 1, focus = 'start') {
  let state = Math.imul((seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  const roll = n => Math.floor(((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2**32) * n);
  const layout = {direction:'river',km:'grid',budget:'web',optimal:'web',subgraph:'star',degree:'star',tree:'web',stock:'grid'}[focus] ?? layouts[(seed >>> 0) % layouts.length];
  const ids = level === 1 ? 'SABDH' : level === 2 ? 'SABCDEH' : 'SABCDEFH';
  const vertices = [...ids].map(id => ({id, xy: names[layout]['SABCDEFH'.indexOf(id)]}));
  const fruit = ['apple','banana',thirdFruit[roll(3)]];
  const order = Object.fromEntries(fruit.slice(0, level).map(f => [f, 2 + roll(3)]));
  const apple = order.apple, discount = 180 + roll(80), regular = 610 + roll(140);
  const shops = {A:{apple:{stock:apple + roll(3),price:regular}},D:{apple:{stock:apple + roll(3),price:discount}}};
  if (level >= 2) shops.B = {banana:{stock:order.banana + roll(3),price:240 + roll(120)}};
  if (level === 3) shops.C = {[fruit[2]]:{stock:order[fruit[2]] + roll(3),price:320 + roll(100)}};
  const roads = [];
  function add(pair, km, oneWay = false, closed = false) {
    const [a,b] = pair;
    if (![a,b].every(id => ids.includes(id)) || roads.some(r => r.a+r.b === pair || r.b+r.a === pair)) return;
    roads.push({id:roads.length,a,b,km,oneWay,closed});
  }
  const short = 2 + roll(2), tail = level === 1 ? 'B' : 'C';
  const direction = level === 3 || level === 2 && focus === 'direction';
  add('SA', short, direction);
  add('AB', 2 + roll(2), direction);
  add('BC', 2 + roll(2));
  if (level < 3) add(tail+'H', 2 + roll(3));
  add('SD', short + 1);
  add('DA', 1 + roll(2), direction);
  if (level === 1 && layout==='star') add('BD', 8 + roll(5));
  if (level === 1 && layout==='web') add('AH', 9 + roll(5));
  if (level > 1) add('AE', 5 + roll(2), true);
  if (level === 3) {
    add('EF', 4 + roll(3));
    add('CF', 3 + roll(2));
    add('FH', 3 + roll(3));
    add('CH', 2 + roll(2), false, true);
  }
  for (const pair of extras[layout]) {
    const km = 8 + roll(5), oneWay = direction && roll(2) === 0;
    if (roll(3) !== 0) add(pair, km, oneWay);
  }
  const map = {seed:seed >>> 0,level,focus,layout,vertices,roads,shops,order,start:'S',end:'H',fuel:level === 3 ? 150 : 100,
    hub:layout === 'star' ? 'B' : 'A', zone:[['S','A','D'],['S','A','B'],['A','B','D']][roll(3)], budget:Number.MAX_SAFE_INTEGER};
  // The backbone stays open; the budget admits the direct premium basket and the discount detour.
  map.budget = solve(map)[0].total + (level === 3 ? 0 : 100 + 100 * roll(4));
  return map;
}
