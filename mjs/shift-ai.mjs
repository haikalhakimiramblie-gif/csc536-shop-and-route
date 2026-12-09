export const SHIFT_FRUITS = {
  apple: { node: 'Item_apple_red', en: 'Red apple', bm: 'Epal merah', buy: [3, 4], margin: [3, 4] },
  greenApple: { node: 'Item_apple_green', en: 'Green apple', bm: 'Epal hijau', buy: [3, 4], margin: [3, 4] },
  banana: { node: 'Item_banana', en: 'Banana', bm: 'Pisang', buy: [2, 3], margin: [3, 4] },
  orange: { node: 'Item_orange', en: 'Orange', bm: 'Oren', buy: [2, 3], margin: [3, 4] },
};

export const MAP_SKINS = {
  pekan: {
    en: 'Traditional Town',
    bm: 'Pekan Tradisional',
    sky: 0xe2e7d6,
    grass: '#a4b991',
    earth: '#695d4a',
    seam: '#d5bf96',
    asphalt: '#465559',
    curb: '#cebc9e',
    accent: '#d79a4a',
  },
  lembah: {
    en: 'Green Valley',
    bm: 'Lembah Hijau',
    sky: 0xd9ece0,
    grass: '#6fa166',
    earth: '#475942',
    seam: '#b8c7a9',
    asphalt: '#3c4e48',
    curb: '#b8c4b0',
    accent: '#4ca1b5',
  },
  bandar: {
    en: 'Modern City',
    bm: 'Bandar Moden',
    sky: 0xdde6ee,
    grass: '#95a898',
    earth: '#414a52',
    seam: '#cfd6dc',
    asphalt: '#353f48',
    curb: '#d4dae0',
    accent: '#4a85a8',
  },
  pantai: {
    en: 'Coastal Shore',
    bm: 'Pesisir Pantai',
    sky: 0xd8eff5,
    grass: '#e6d2a2',
    earth: '#8a7052',
    seam: '#359bb0',
    asphalt: '#556166',
    curb: '#f0e4c8',
    accent: '#2c8fa3',
  },
};

export const FIXED_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];

// All 4 planar 6-vertex (A..F), 9-edge topologies keep A-B (edge 0) and forbid direct A-F.
export const MAP_TOPOLOGIES = {
  zigzag: {
    coords: [[-5.1, 2.4], [-4.0, -2.5], [-0.5, 2.2], [0.7, -2.4], [4.1, 2.3], [5.6, -2.1]],
    skeleton: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 3], [2, 4], [3, 4], [3, 5], [4, 5]],
  },
  diamond: {
    coords: [[-5.2, 0.2], [-1.8, -2.7], [-1.5, 2.7], [2.0, -2.5], [2.2, 2.6], [5.7, 0.1]],
    skeleton: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 3], [2, 4], [3, 4], [3, 5], [4, 5]],
  },
  pentagon: {
    coords: [[-5.1, 1.4], [-2.7, -2.7], [0.2, 0.4], [2.7, -2.6], [0.8, 3.0], [5.6, 0.8]],
    skeleton: [[0, 1], [0, 2], [0, 4], [1, 2], [1, 3], [2, 3], [2, 4], [3, 5], [4, 5]],
  },
  bridge: {
    coords: [[-5.1, -1.8], [-3.9, 2.7], [-0.5, -2.3], [0.7, 2.5], [4.0, -2.3], [5.6, 2.3]],
    skeleton: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 3], [2, 4], [3, 4], [3, 5], [4, 5]],
  },
};

// Interior one-way slot pairs never include edge 0 (A-B).
const ONE_WAY_SLOTS = [[1, 6], [2, 7], [3, 8], [4, 7], [2, 8]];

export function createRng(seed) {
  let state = (Math.imul((seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b) || 1) >>> 0;
  return n => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * n);
  };
}

export function freshSeed(exclude = null) {
  let s = 1;
  if (globalThis.crypto?.getRandomValues) {
    s = globalThis.crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  } else {
    s = Math.floor(Math.random() * 0xfffffffe) + 1;
  }
  return exclude !== null && s === exclude ? (s ^ 0x5bd1e995) >>> 0 || 2 : s;
}

export function generateOrder(seed) {
  const roll = createRng(seed);
  const totalQty = 4 + roll(5);
  const keys = Object.keys(SHIFT_FRUITS);
  for (let i = keys.length - 1; i > 0; i--) {
    const j = roll(i + 1);
    [keys[i], keys[j]] = [keys[j], keys[i]];
  }
  const kindCount = totalQty >= 6 ? 2 + roll(2) : 2;
  const chosen = keys.slice(0, kindCount);
  const counts = Array(kindCount).fill(1);
  for (let r = totalQty - kindCount; r > 0; r--) counts[roll(kindCount)]++;

  const items = chosen.map((product, i) => {
    const spec = SHIFT_FRUITS[product];
    const buy = spec.buy[0] + roll(spec.buy[1] - spec.buy[0] + 1);
    const unit = buy + spec.margin[0] + roll(spec.margin[1] - spec.margin[0] + 1);
    const qty = counts[i];
    return { product, qty, stocked: qty + 1, unsold: 1, buy, unit };
  });

  const rate = [1, 1.25, 1.5][roll(3)];
  const sales = items.reduce((n, x) => n + x.qty * x.unit, 0);
  const cogs = items.reduce((n, x) => n + x.qty * x.buy, 0);
  const stockPaid = items.reduce((n, x) => n + x.stocked * x.buy, 0);
  return {
    seed: seed >>> 0,
    totalQty,
    items,
    rate,
    sales,
    cogs,
    stockPaid,
    inventory: stockPaid - cogs,
    passive: 12,
    fixed: 6,
  };
}

export function mapStep(map, a, b) {
  return map.edges.find(e => (e.a === a && e.b === b) || (!e.oneWay && e.b === a && e.a === b))?.km ?? null;
}

export function hasEdgeBetween(map, a, b) {
  return map.edges.some(e => (e.a === a && e.b === b) || (e.b === a && e.a === b));
}

export function mapDistance(map, path) {
  if (!Array.isArray(path) || path.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const d = mapStep(map, path[i - 1], path[i]);
    if (d === null) return Infinity;
    total += d;
  }
  return total;
}

function collectLegalPaths(map) {
  const paths = [];
  const names = Object.keys(map.nodes);
  function visit(p, km) {
    const cur = p.at(-1);
    if (cur === map.end) {
      paths.push({ path: p, km });
      return;
    }
    for (const next of names) {
      if (p.includes(next)) continue;
      const w = mapStep(map, cur, next);
      if (w !== null) visit([...p, next], km + w);
    }
  }
  visit([map.start], 0);
  return paths.sort((a, b) => a.km - b.km || a.path.length - b.path.length);
}

export function shortestPath(map) {
  const names = Object.keys(map.nodes);
  const dist = Object.fromEntries(names.map(v => [v, v === map.start ? 0 : Infinity]));
  const prev = {};
  const open = new Set(names);
  while (open.size) {
    let cur = null;
    for (const v of open) if (cur === null || dist[v] < dist[cur]) cur = v;
    if (cur === null || dist[cur] === Infinity || cur === map.end) break;
    open.delete(cur);
    for (const next of names) {
      if (!open.has(next)) continue;
      const w = mapStep(map, cur, next);
      if (w === null) continue;
      const alt = dist[cur] + w;
      if (alt < dist[next]) {
        dist[next] = alt;
        prev[next] = cur;
      }
    }
  }
  if (dist[map.end] === Infinity) return null;
  const path = [];
  for (let at = map.end; at; at = prev[at]) path.unshift(at);
  const legal = collectLegalPaths(map);
  return { path, km: dist[map.end], legalCount: legal.length, distinctKms: new Set(legal.map(x => x.km)).size };
}

export function findSpanningTree(map) {
  const comp = new Map(Object.keys(map.nodes).map(v => [v, v]));
  const ids = [];
  map.edges.forEach((e, idx) => {
    const x = comp.get(e.a), y = comp.get(e.b);
    if (x === y) return;
    for (const [k, v] of comp) if (v === y) comp.set(k, x);
    ids.push(idx);
  });
  return ids;
}

export function isValidSpanningTree(map, ids) {
  const count = Object.keys(map.nodes).length;
  const unique = new Set(ids);
  if (!Array.isArray(ids) || ids.length !== count - 1 || unique.size !== count - 1 || ids.some(i => !map.edges[i])) {
    return false;
  }
  const seen = new Set([map.start]);
  for (let k = 0; k < count - 1; k++) {
    for (const i of ids) {
      const { a, b } = map.edges[i];
      if (seen.has(a) || seen.has(b)) {
        seen.add(a);
        seen.add(b);
      }
    }
  }
  return seen.size === count;
}

export function mapDegreeSum(map) {
  const names = Object.keys(map.nodes);
  const degrees = Object.fromEntries(names.map(v => [v, map.edges.filter(e => e.a === v || e.b === v).length]));
  const sum = Object.values(degrees).reduce((n, d) => n + d, 0);
  return { sum, edges: map.edges.length, valid: sum === 2 * map.edges.length, degrees };
}

export function compareRoute(map, path, rate = 1) {
  const actualKm = mapDistance(map, path);
  const legal = path[0] === map.start && path.at(-1) === map.end && Number.isFinite(actualKm);
  const opt = shortestPath(map);
  const isOptimal = legal && actualKm === opt.km;
  const intermediates = opt.path.slice(1, -1);
  const pivot = intermediates.find(v => !path.includes(v)) ?? intermediates[0] ?? opt.path[0];
  const pivotDegree = map.edges.filter(e => e.a === pivot || e.b === pivot).length;
  const kmGap = legal ? actualKm - opt.km : 0;
  return {
    legal,
    actualKm,
    optimalKm: opt.km,
    optimalPath: opt.path,
    isOptimal,
    kmGap,
    fuelDiff: Math.round(kmGap * rate * 100) / 100,
    pivot,
    pivotDegree,
  };
}

export function generateRouteMap(seed, prevKmKey = '', prevSkin = '', prevTopology = '') {
  const roll = createRng(seed);
  const skinKeys = Object.keys(MAP_SKINS).filter(k => k !== prevSkin);
  const skin = skinKeys[roll(skinKeys.length)];

  const topoKeys = Object.keys(MAP_TOPOLOGIES).filter(k => k !== prevTopology);
  const topology = topoKeys[roll(topoKeys.length)];
  const { coords, skeleton } = MAP_TOPOLOGIES[topology];

  const labels = FIXED_LABELS;
  const nodes = Object.fromEntries(labels.map((id, idx) => [id, coords[idx]]));
  const start = 'A';
  const end = 'F';
  const destType = roll(2) === 0 ? 'house' : 'school';

  for (let attempt = 0; attempt < 32; attempt++) {
    const slots = ONE_WAY_SLOTS[(roll(ONE_WAY_SLOTS.length) + attempt) % ONE_WAY_SLOTS.length];
    const edges = skeleton.map(([u, v], idx) => {
      const oneWay = slots.includes(idx);
      const km = 2 + roll(11);
      return { a: labels[u], b: labels[v], km, oneWay };
    });

    const kmKey = edges.map(e => e.km).join('-');
    const candidate = { id: `map-${seed >>> 0}`, version: 4, seed: seed >>> 0, skin, topology, nodes, edges, start, end, destType, kmKey };
    const opt = shortestPath(candidate);
    if (opt && opt.legalCount >= 2 && opt.distinctKms >= 2 && kmKey !== prevKmKey) {
      return { ...candidate, optimal: opt };
    }
  }

  const weights = [3, 4, 2, 5, 3, 2, 4, 3, 5];
  if (weights.join('-') === prevKmKey) weights[1] = 6;
  const edges = skeleton.map(([u, v], idx) => ({ a: labels[u], b: labels[v], km: weights[idx], oneWay: false }));
  const map = { id: `map-${seed >>> 0}`, version: 4, seed: seed >>> 0, skin, topology, nodes, edges, start, end, destType, kmKey: weights.join('-') };
  return { ...map, optimal: shortestPath(map) };
}

export function shiftLedger(order, km) {
  const fuel = Math.round(km * order.rate * 100) / 100;
  const cash = Math.round((order.sales + order.passive - order.stockPaid - order.fixed - fuel) * 100) / 100;
  const profit = Math.round((order.sales + order.passive - order.cogs - order.fixed - fuel) * 100) / 100;
  const reserve = Math.ceil((order.sales + order.passive) * 10) / 100;
  const available = Math.round((cash - reserve) * 100) / 100;
  const budgetAssigned = Math.round((order.stockPaid + order.rate * 20) * 100) / 100;
  const budgetAfterStock = Math.round((budgetAssigned - order.stockPaid) * 100) / 100;
  return {
    sales: order.sales,
    cost: order.cogs,
    stockPaid: order.stockPaid,
    inventory: order.inventory,
    passive: order.passive,
    fixed: order.fixed,
    rate: order.rate,
    fuel,
    cash,
    profit,
    reserve,
    available,
    budgetAssigned,
    budgetAfterStock,
  };
}

export function generateShift(seed, prev = null) {
  const order = generateOrder(seed);
  const map = generateRouteMap((seed ^ 0x9e3779b9) >>> 0, prev?.map?.kmKey || '', prev?.map?.skin || '', prev?.map?.topology || '');
  return { seed: seed >>> 0, order, map };
}
