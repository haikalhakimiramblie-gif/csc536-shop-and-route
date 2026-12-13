import { MAP_SKINS } from '../mjs/shift-ai.mjs?v=4';

// The renderer, camera, lights and frame clock belong to the host.
export async function makeTown({ THREE: T, load, nodes, edges, map = null, onNode, onEdge, onRouteEdge }) {
  const gltf = await load('van');
  const group = new T.Group();
  group.name = 'Pekan delivery district';
  const camera = { position: [3.4, 17, 14], target: [.45, .12, -.4], height: 14.2 };
  const ink = '#203c36', paper = '#fff5dc', teal = '#146553', ochre = '#d79a4a';
  const roadY = .096, roadW = .99;

  const cube = new T.BoxGeometry(1, 1, 1);
  const disc = new T.CylinderGeometry(1, 1, 1, 24);
  const stem = new T.CylinderGeometry(.76, 1, 1, 8);
  const cone = new T.ConeGeometry(1, 1, 7);
  const leaf = new T.IcosahedronGeometry(1, 0);
  const haloGeo = new T.RingGeometry(.37, .52, 24);
  haloGeo.rotateX(-Math.PI / 2);
  const arrowShape = new T.Shape();
  // Shape Y becomes world -Z; the chevron points along local +Z (a -> b).
  arrowShape.moveTo(-.29, .19); arrowShape.lineTo(0, -.06); arrowShape.lineTo(.29, .19);
  arrowShape.lineTo(.29, -.01); arrowShape.lineTo(0, -.28); arrowShape.lineTo(-.29, -.01); arrowShape.closePath();
  const arrowGeo = new T.ShapeGeometry(arrowShape);
  arrowGeo.rotateX(-Math.PI / 2);
  const sharedGeos = new Set([cube, disc, stem, cone, leaf, haloGeo, arrowGeo]);

  const glowMat = new T.MeshBasicMaterial({ color: 0x4ade80, toneMapped: false });
  const mats = new Map();
  function mat(color) {
    if (!mats.has(color)) mats.set(color, new T.MeshStandardMaterial({ color, roughness: .94, flatShading: true }));
    return mats.get(color);
  }

  let currentNodes = map?.nodes ?? nodes;
  let currentEdges = map?.edges ?? edges;
  let currentSkin = map?.skin ?? 'pekan';
  let currentStart = map?.start ?? (currentNodes.A ? 'A' : Object.keys(currentNodes)[0]);
  let currentEnd = map?.end ?? (currentNodes.F ? 'F' : Object.keys(currentNodes).at(-1));

  const mapGroup = new T.Group();
  group.add(mapGroup);

  let roads = [], roadGlows = [], nodeTargets = [], edgeTargets = [], markers = new Map();
  let phase = 'route', path = [currentStart], selected = [], trip = null;

  function disposeMapGroup() {
    mapGroup.traverse(obj => {
      if (obj.geometry && !sharedGeos.has(obj.geometry)) obj.geometry.dispose();
      if (obj.isInstancedMesh) obj.dispose();
      if (obj.isSprite && obj.material) {
        obj.material.map?.dispose();
        obj.material.dispose();
      }
    });
    mapGroup.clear();
  }

  function buildMap() {
    disposeMapGroup();
    roads = [];
    roadGlows = [];
    nodeTargets = [];
    edgeTargets = [];
    markers = new Map();

    const palette = MAP_SKINS[currentSkin] ?? MAP_SKINS.pekan;
    const asphalt = palette.asphalt;
    const batches = new Map(), transform = new T.Object3D();

    function mesh(name, geo, color, x, y, z, w = 1, h = 1, d = 1, yaw = 0) {
      const m = new T.Mesh(geo, mat(color));
      m.name = name; m.position.set(x, y, z); m.scale.set(w, h, d); m.rotation.y = yaw;
      m.receiveShadow = true; mapGroup.add(m); return m;
    }

    function stamp(geo, color, x, y, z, w, h, d, yaw = 0, pitch = 0, roll = 0) {
      transform.position.set(x, y, z); transform.scale.set(w, h, d);
      transform.rotation.set(pitch, yaw, roll, 'YXZ'); transform.updateMatrix();
      if (!batches.has(geo)) batches.set(geo, []);
      batches.get(geo).push([transform.matrix.clone(), new T.Color(color)]);
    }
    const box = (...args) => stamp(cube, ...args);

    function board(name, color, w, d, cut, y, depth) {
      const s = new T.Shape(), X = w / 2, Z = d / 2;
      [[-X + cut, -Z], [X - cut, -Z], [X, -Z + cut], [X, Z - cut], [X - cut, Z], [-X + cut, Z], [-X, Z - cut], [-X, -Z + cut]].forEach(([x, z], i) => i ? s.lineTo(x, z) : s.moveTo(x, z));
      s.closePath(); const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: false });
      g.rotateX(-Math.PI / 2); mesh(name, g, color, .45, y, -.4);
    }

    board('Cutaway earth', palette.earth, 16, 10.9, .74, -.51, .39);
    board('Sandstone seam', palette.seam, 16, 10.9, .74, -.12, .085);
    board('Town common', palette.grass, 16, 10.9, .74, -.035, .035);

    const cream = '#e8daba';
    function facade(x, z, width, wall, paint) {
      const wd = width, depth = 1, height = 1.36, front = z + depth / 2;
      box(cream, x, .06, z + .12, wd + .06, .12, 1.34);
      box(wall, x, .76, z, wd - .025, height, depth);
      box('#8b6253', x, 1.43, z, wd + .035, .11, 1.08);
      box(wall, x, 1.54, front, wd, .28, .13);
      box(cream, x, 1.7, front, wd + .055, .085, .17);
      box(cream, x, .94, front, wd, .075, .11);
      for (const dx of [-wd * .24, wd * .24]) {
        box(cream, x + dx, 1.19, front + .018, .33, .38, .07);
        box(paint, x + dx, 1.19, front + .06, .24, .29, .036);
        box(cream, x + dx, 1.19, front + .09, .025, .29, .026);
      }
      box(paint, x, .43, front + .012, wd * .66, .63, .055);
      for (let i = 0; i < 7; i++) box(i % 2 ? paper : paint, x + (i - 3) * wd / 7, .79, front + .16, wd / 7 + .001, .075, .39, 0, .21);
      for (const side of [-1, 1]) box(cream, x + side * (wd / 2 - .06), .42, front + .32, .072, .67, .072);
    }

    function rumah(x, z, s, roof) {
      const b = (c, dx, y, dz, w, h, d, pitch = 0) => box(c, x + dx * s, y * s, z + dz * s, w * s, h * s, d * s, 0, pitch);
      for (const dx of [-.57, .57]) for (const dz of [-.37, .65]) b('#805f48', dx, .18, dz, .095, .36, .095);
      b('#996f51', 0, .34, .13, 1.43, .11, 1.14); b('#ddbd8e', 0, .72, -.08, 1.32, .7, .87);
      for (const dx of [-.4, .4]) { b('#547974', dx, .76, .37, .3, .33, .04); b(cream, dx, .76, .398, .035, .33, .012); }
      b('#795645', 0, .66, .37, .25, .57, .035);
      for (const dx of [-.62, .62]) b(cream, dx, .68, .61, .065, .68, .065);
      for (const side of [-1, 1]) b(roof, 0, 1.23, side * .34 - .02, 1.65, .095, .83, side * .53);
      b('#d7ad7e', 0, 1.438, -.02, 1.7, .07, .1);
      for (let i = 0; i < 3; i++) b('#ac9070', 0, .05 + i * .085, .99 - i * .12, .49, .1 + i * .17, .16);
    }

    function tower(x, z, w, h, d, wall, glass) {
      box('#c7cfd6', x, .06, z, w + .18, .12, d + .18);
      box(wall, x, .12 + h / 2, z, w, h, d);
      box('#5a6672', x, .12 + h + .05, z, w + .08, .1, d + .08);
      box('#85929c', x + w * .18, .22 + h + .05, z - d * .12, w * .34, .22, d * .36);
      const floors = Math.max(2, Math.floor(h / .62));
      for (let f = 0; f < floors; f++) {
        const y = .46 + f * .58;
        box(glass, x, y, z + d / 2 + .02, w * .76, .24, .03);
        box(glass, x + w / 2 + .02, y, z, .03, .24, d * .74);
      }
      box('#f66d33', x, .32, z + d / 2 + .03, w * .36, .4, .04);
    }

    function pine(x, z, s) {
      stamp(stem, '#6d5039', x, .34 * s, z, .09 * s, .68 * s, .09 * s);
      stamp(cone, '#2f6b47', x, .84 * s, z, .64 * s, .82 * s, .64 * s);
      stamp(cone, '#3b7e53', x, 1.24 * s, z, .52 * s, .72 * s, .52 * s);
      stamp(cone, '#4b9261', x, 1.60 * s, z, .36 * s, .54 * s, .36 * s);
    }

    function palm(x, z, s, heading, lean = .085) {
      stamp(stem, '#8d7654', x, .71 * s, z, .09 * s, 1.42 * s, .09 * s, heading, 0, lean);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4 + heading, r = (i % 2 ? .33 : .29) * s;
        stamp(leaf, i % 2 ? '#547d55' : '#397154', x + Math.sin(a) * r - .05 * s, 1.43 * s, z + Math.cos(a) * r, .16 * s, .1 * s, .53 * s, a, i % 2 ? .26 : .43);
      }
    }

    function orchard(x, z, s, fruitColor = ochre) {
      stamp(stem, '#83664b', x, .36 * s, z, .1 * s, .72 * s, .1 * s);
      stamp(leaf, '#678e61', x, .94 * s, z, .54 * s, .52 * s, .48 * s, .6);
      stamp(leaf, '#779a63', x - .2 * s, 1.08 * s, z + .07 * s, .36 * s, .36 * s, .36 * s);
      for (const [dx, dy, dz] of [[.26, .9, .32], [-.22, 1.14, .33], [.35, 1.09, -.12]]) {
        stamp(leaf, fruitColor, x + dx * s, dy * s, z + dz * s, .08 * s, .08 * s, .08 * s);
      }
    }

    function roadClear(x, z, margin = 1.25) {
      for (const [vx, vz] of Object.values(currentNodes)) {
        if (Math.hypot(x - vx, z - vz) < margin) return false;
      }
      for (const { a, b } of currentEdges) {
        const [x1, z1] = currentNodes[a], [x2, z2] = currentNodes[b];
        const dx = x2 - x1, dz = z2 - z1, len2 = dx * dx + dz * dz || 1;
        const u = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / len2));
        if (Math.hypot(x - (x1 + u * dx), z - (z1 + u * dz)) < margin) return false;
      }
      return true;
    }

    if (currentSkin === 'lembah') {
      box('#4ca1b5', .6, .01, -4.65, 14.2, .05, 1.12);
      box('#d8ecef', -2.8, .036, -4.18, 3.6, .02, .11);
      box('#d8ecef', 4.1, .036, -5.05, 3.1, .02, .11);
      box('#8c6747', .45, .11, -4.65, 1.35, .12, 1.32);
      rumah(-3.1, -4.85, 1.0, '#3e6e58');
      rumah(6.95, 1.02, .96, '#84503d');
      rumah(-6.6, 1.85, .94, '#507974');
      [[-6.55, -3.3, 1.08], [-6.95, -2.2, .85], [6.9, -3.7, 1.12], [7.45, -2.5, .9], [4.75, -4.85, 1.0], [1.9, -4.8, .86], [-.25, -.75, .95]].forEach(p => { if (roadClear(p[0], p[1])) pine(...p); });
      [[-3.32, .47, .86], [-3.62, -.48, .74], [3.43, .72, .88], [3.94, 1.28, .72]].forEach(p => { if (roadClear(p[0], p[1])) orchard(...p, '#e4794a'); });
      for (const [rx, rz, rs] of [[-5.2, -4.2, .24], [2.7, -4.1, .28], [5.8, -4.3, .22]]) stamp(leaf, '#7c847e', rx, .09, rz, rs * 1.4, rs * .7, rs);
    } else if (currentSkin === 'bandar') {
      box('#b5c0c8', -2.1, .02, -4.8, 5.8, .05, 1.65);
      box('#b5c0c8', 6.95, .02, -.8, 1.85, .05, 5.2);
      tower(-3.75, -4.9, 1.25, 2.35, 1.1, '#e1e7ec', '#689eb8');
      tower(-2.15, -4.95, 1.35, 2.95, 1.15, '#cfd8df', '#5b8fa9');
      tower(-.45, -4.88, 1.2, 2.05, 1.05, '#ebdccb', '#74a8bf');
      tower(6.95, .95, 1.25, 2.25, 1.2, '#dde4ea', '#5f94ae');
      tower(5.1, -4.85, 1.45, 2.55, 1.15, '#d5dee6', '#679bb4');
      tower(-6.6, 1.75, 1.2, 1.85, 1.25, '#e8e2d5', '#689eb8');
      for (const [lx, lz] of [[-4.8, -3.7], [-1.3, -3.7], [2.9, -3.7], [5.9, -3.6], [-6.1, .2]]) {
        box('#323b42', lx, .65, lz, .07, 1.3, .07);
        box('#ffe79c', lx, 1.32, lz, .22, .11, .22);
      }
      [[-3.32, .47, .82], [-3.62, -.48, .7], [3.43, .72, .84], [3.94, 1.28, .68], [-.3, -.72, .82]].forEach(p => { if (roadClear(p[0], p[1])) orchard(...p, '#79a86b'); });
    } else if (currentSkin === 'pantai') {
      board('Ocean rim', '#2f95aa', 17.8, 12.6, 1.1, -.45, .36);
      box('#cceef2', -5.4, .01, -5.65, 4.4, .03, .14);
      box('#cceef2', 3.4, .01, -5.65, 5.2, .03, .14);
      facade(-2.4, -4.95, 1.32, '#fff5dc', '#f66d33');
      facade(-.85, -4.95, 1.25, '#dcebe3', '#1d6b59');
      rumah(6.95, 1.02, .98, '#2b869a');
      rumah(4.95, -4.85, 1.02, '#e26a3c');
      rumah(-6.65, 1.82, .95, '#2b869a');
      [[-6.53, -3.4, 1.05, .25, .17], [-6.91, -2.4, .82, 1.1, .16], [6.91, -3.8, 1.15, .45, .16], [7.48, -2.64, .84, 1.0, .18], [-.3, -.71, .86, .15, .14], [2.2, -4.85, .94, .6, .15]].forEach(p => { if (roadClear(p[0], p[1])) palm(...p); });
      [[-3.32, .47, .82], [3.43, .72, .82]].forEach(p => { if (roadClear(p[0], p[1])) orchard(...p, '#f29f3d'); });
      for (const [rx, rz, rs] of [[-4.8, -4.2, .26], [3.6, -4.1, .24], [6.4, -1.8, .28]]) stamp(leaf, '#a1988c', rx, .09, rz, rs * 1.4, rs * .7, rs);
    } else {
      facade(-3.32, -4.95, 1.23, '#d59872', '#396a61');
      facade(-2.07, -4.95, 1.23, '#efd5a4', '#b26444');
      facade(-.82, -4.95, 1.23, '#a7bbb1', '#43756a');
      facade(-6.65, 1.84, 1.34, '#edce9c', '#447b64');
      rumah(6.99, .98, .98, '#a85942');
      rumah(4.95, -4.84, 1.04, '#507974');
      [[-6.53, -3.4, 1, .2], [-6.91, -2.4, .76, 1.2], [6.91, -3.8, 1.12, .4], [7.48, -2.64, .8, 1], [-.3, -.71, .83, .1]].forEach(p => { if (roadClear(p[0], p[1])) palm(...p); });
      [[-3.32, .47, .84], [-3.62, -.48, .72], [3.43, .72, .86], [3.94, 1.28, .7], [1.96, -4.77, .66], [2.72, -4.95, .8]].forEach(p => { if (roadClear(p[0], p[1])) orchard(...p); });
    }

    function badge(text, role, x, y, z) {
      const isNode = role !== 'km';
      const cv = document.createElement('canvas'); cv.width = isNode ? 160 : 288; cv.height = 160;
      const c = cv.getContext('2d'), W = cv.width, H = cv.height;
      function cutRect(fill, margin, cut) {
        const l = margin, r = W - margin, t = margin, b = H - margin;
        c.fillStyle = fill; c.beginPath();
        [[l + cut, t], [r - cut, t], [r, t + cut], [r, b - cut], [r - cut, b], [l + cut, b], [l, b - cut], [l, t + cut]].forEach(([u, v], i) => i ? c.lineTo(u, v) : c.moveTo(u, v));
        c.closePath(); c.fill();
      }
      const fill = role === 'start' ? '#f66d33' : role === 'end' ? '#a82d20' : role === 'junction' ? teal : paper;
      const textCol = role === 'start' ? '#14110c' : isNode ? paper : ink;
      cutRect(ink, 2, isNode ? 34 : 18); cutRect(fill, 10, isNode ? 29 : 14);
      c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillStyle = textCol;
      if (isNode) {
        c.font = 'bold 115px Arial, sans-serif'; c.fillText(text, W / 2, H / 2 + 6);
      } else {
        c.font = 'bold 95px Arial, sans-serif'; const n = c.measureText(text).width;
        c.font = 'bold 56px Arial, sans-serif'; const u = c.measureText('km').width;
        const k = Math.min(1, (W - 32) / (n + 12 + u)); c.translate(W / 2, H / 2); c.scale(k, k); c.textAlign = 'left';
        const l = -(n + 12 + u) / 2; c.font = 'bold 95px Arial, sans-serif'; c.fillText(text, l, 5);
        c.font = 'bold 56px Arial, sans-serif'; c.fillText('km', l + n + 12, 15);
      }
      const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
      const m = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, toneMapped: false }));
      const h = isNode ? .84 : .53; m.scale.set(h * W / H, h, 1); m.position.set(x, y, z); m.renderOrder = isNode ? 12 : 11;
      m.name = isNode ? `Stop ${text}` : `${text} km`; mapGroup.add(m); return m;
    }

    const targets = (obj, list, key, type) => { obj.userData.pickKey = key; obj.userData.pickType = type; list.push(obj); return obj; };

    currentEdges.forEach(({ a, b, km, oneWay }, i) => {
      const [x, z] = currentNodes[a], [X, Z] = currentNodes[b], dx = X - x, dz = Z - z, L = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
      const mx = (x + X) / 2, mz = (z + Z) / 2;
      box(palette.curb, mx, .029, mz, roadW + .17, .056, L, yaw);
      const lane = targets(mesh(`${a}–${b}`, cube, asphalt, mx, .065, mz, roadW, .062, L - .75, yaw), edgeTargets, i, 'edge');
      roads.push(lane);

      const glow = new T.Mesh(cube, glowMat);
      glow.name = `Glow ${a}–${b}`;
      glow.position.set(mx, roadY + .020, mz);
      glow.scale.set(.26, .022, Math.max(.2, L - .45));
      glow.rotation.y = yaw;
      glow.renderOrder = 6;
      glow.visible = false;
      glow.raycast = () => {};
      mapGroup.add(glow);
      roadGlows.push(glow);

      for (let t = .9; t < L - .85; t += .72) {
        if (oneWay && (Math.abs(t / L - .28) < .09 || Math.abs(t / L - .72) < .09)) continue;
        box('#f6e8be', x + dx * t / L, roadY + .006, z + dz * t / L, .065, .01, .32, yaw);
      }
      if (oneWay) for (const t of [.28, .72]) {
        const arrow = mesh(`${a} → ${b}`, arrowGeo, '#ffdf8b', x + dx * t, roadY + .014, z + dz * t, 1, 1, 1, yaw);
        arrow.material = mat('#ffdf8b'); arrow.material.side = T.DoubleSide;
      }
      let nx = -dz / L, nz = dx / L; if (nz > .001 || (Math.abs(nz) < .001 && nx > 0)) { nx = -nx; nz = -nz; }
      const sx = mx + .62 * nx, sz = mz + .62 * nz;
      box(ink, sx, .21, sz, .054, .42, .054); targets(badge(String(km), 'km', sx, .53, sz), edgeTargets, i, 'edge');
    });

    for (const [id, [x, z]] of Object.entries(currentNodes)) {
      stamp(disc, palette.curb, x, .032, z, .67, .064, .67);
      const pad = targets(mesh(`Junction ${id}`, disc, asphalt, x, .081, z, .615, .052, .615), nodeTargets, id, 'node');
      const halo = new T.Mesh(haloGeo, glowMat);
      halo.position.set(x, .114, z);
      halo.visible = false;
      halo.raycast = () => {};
      mapGroup.add(halo);
      const role = id === currentStart ? 'start' : id === currentEnd ? 'end' : 'junction';
      const pin = targets(badge(id, role, x, 1.39, z - .28), nodeTargets, id, 'node');
      box(ink, x, .54, z - .28, .052, .87, .052);
      markers.set(id, { pad, pin, halo });
    }

    for (const [geo, items] of batches) {
      const m = new T.InstancedMesh(geo, mat('#ffffff'), items.length);
      items.forEach(([matrix, color], i) => { m.setMatrixAt(i, matrix); m.setColorAt(i, color); });
      m.castShadow = true; m.receiveShadow = true; mapGroup.add(m);
    }
  }

  const vehicle = gltf.scene.clone(true), scale = .34;
  const van = vehicle.getObjectByName('DeliveryVan_Root');
  if (!van) throw new Error('Delivery van asset is missing DeliveryVan_Root');
  const wheels = ['Front_L', 'Front_R', 'Rear_L', 'Rear_R'].map(k => van.getObjectByName(`Wheel_${k}`));
  const steer = ['L', 'R'].map(k => van.getObjectByName(`Steering_${k}`));
  if ([...wheels, ...steer].some(o => !o)) throw new Error('Delivery van asset is missing wheel or steering pivots');
  van.scale.setScalar(scale); vehicle.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); group.add(vehicle);

  const V = id => new T.Vector3(currentNodes[id][0], .111, currentNodes[id][1]);
  function park(towardId = null) {
    if (!currentNodes[currentStart]) return;
    van.position.copy(V(currentStart));
    let targetId = towardId && currentNodes[towardId] ? towardId : null;
    if (!targetId) {
      const legal = currentEdges.find(e => e.a === currentStart || (!e.oneWay && e.b === currentStart));
      if (legal) targetId = legal.a === currentStart ? legal.b : legal.a;
    }
    if (targetId) {
      const [sx, sz] = currentNodes[currentStart], [tx, tz] = currentNodes[targetId];
      van.rotation.y = Math.atan2(tx - sx, tz - sz);
    } else {
      van.rotation.y = 1.9;
    }
    steer.forEach(s => { s.rotation.y = 0; });
  }

  buildMap();
  park();

  const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  function setMap(nextMap) {
    if (!nextMap?.nodes || !nextMap?.edges) return;
    currentNodes = nextMap.nodes;
    currentEdges = nextMap.edges;
    currentSkin = nextMap.skin ?? 'pekan';
    currentStart = nextMap.start ?? Object.keys(currentNodes)[0];
    currentEnd = nextMap.end ?? Object.keys(currentNodes).at(-1);
    trip = null;
    path = [currentStart];
    selected = [];
    buildMap();
    park();
  }

  function setState(next = {}) {
    const palette = MAP_SKINS[currentSkin] ?? MAP_SKINS.pekan;
    const asphalt = palette.asphalt;
    const nextPhase = next.phase ?? phase, nextPath = next.path ?? path;
    if (nextPhase !== phase || !equal(nextPath, path)) {
      if (trip && (nextPhase !== phase || !equal(nextPath, trip.ids))) { trip = null; park(nextPath[1]); }
      else if (!trip && nextPath.length <= 1) park();
    }
    if (!trip && nextPhase === 'route') park(nextPath[1]);
    phase = nextPhase; path = [...nextPath]; selected = [...(next.selected ?? selected)];
    const tree = phase === 'tree', chosen = new Set(selected), activeNodes = new Set(tree ? [] : path);
    currentEdges.forEach(({ a, b, oneWay }, i) => {
      const active = tree ? chosen.has(i) : path.some((v, j) => j > 0 && ((path[j - 1] === a && v === b) || (!oneWay && path[j - 1] === b && v === a)));
      if (roads[i]) roads[i].material = mat(active ? (tree ? '#bb7730' : '#16a34a') : asphalt);
      if (roadGlows[i]) roadGlows[i].visible = !tree && active;
      if (active && tree) { activeNodes.add(a); activeNodes.add(b); }
    });
    for (const [id, { pad, pin, halo }] of markers) {
      pad.material = mat(activeNodes.has(id) ? (tree ? '#bb7730' : '#16a34a') : asphalt);
      if (halo) halo.visible = !tree && activeNodes.has(id);
      pin.scale.setScalar(!tree && id === path.at(-1) ? .94 : .84); pin.scale.z = 1;
    }
  }

  function pick(raycaster) {
    if (trip || (phase !== 'route' && phase !== 'tree')) return false;
    group.updateWorldMatrix(true, true);
    const objects = phase === 'tree' ? edgeTargets : [...nodeTargets, ...edgeTargets];
    const hits = raycaster.intersectObjects(raycaster.camera ? objects : objects.filter(o => !o.isSprite), false);
    if (!hits.length) return false;
    const { pickKey, pickType } = hits[0].object.userData;
    if (phase === 'tree') onEdge?.(pickKey);
    else if (pickType === 'edge') onRouteEdge?.(pickKey);
    else onNode?.(pickKey);
    return true;
  }

  function drive(ids, onDone) {
    trip = null; steer.forEach(s => { s.rotation.y = 0; });
    if (!ids?.length) { park(); return; }
    if (ids.some(id => !Object.hasOwn(currentNodes, id))) throw new RangeError('Unknown delivery stop');
    const stops = ids.filter((id, i) => !i || id !== ids[i - 1]);
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1], b = stops[i];
      if (!currentEdges.some(e => (e.a === a && e.b === b) || (!e.oneWay && e.b === a && e.a === b))) {
        throw new RangeError(`No permitted road from ${a} to ${b}`);
      }
    }
    const points = stops.map(V), curve = new T.CurvePath(); let startPt = points[0];
    function line(endPt) { if (startPt.distanceToSquared(endPt) > 1e-10) curve.add(new T.LineCurve3(startPt, endPt)); startPt = endPt; }
    for (let i = 1; i < points.length - 1; i++) {
      const p = points[i], before = points[i - 1].clone().sub(p), after = points[i + 1].clone().sub(p);
      const inset = Math.min(.58, before.length() * .22, after.length() * .22);
      if (before.normalize().dot(after.normalize()) > .995) { line(p); continue; }
      line(p.clone().addScaledVector(before, inset));
      const exit = p.clone().addScaledVector(after, inset); curve.add(new T.QuadraticBezierCurve3(startPt, p, exit)); startPt = exit;
    }
    line(points.at(-1)); const length = curve.getLength();
    trip = { ids: [...ids], curve, length, distance: 0, time: 0, duration: Math.max(.15, length / 3.8 + .44), onDone };
    van.position.copy(points[0]);
    if (length > 0) { const dir = curve.getPoint(.002).sub(points[0]); van.rotation.y = Math.atan2(dir.x, dir.z); }
  }

  function update(dt) {
    if (!trip || !Number.isFinite(dt) || dt <= 0) return;
    const t = trip; t.time = Math.min(t.duration, t.time + dt);
    const u = t.time / t.duration, ramp = Math.min(.16, .42 / t.duration);
    // Integrate a trapezoidal speed profile; the van stops without overshooting the destination.
    const f = u < ramp ? u * u / (2 * ramp) : u > 1 - ramp ? 1 - ramp - (1 - u) ** 2 / (2 * ramp) : u - ramp / 2;
    const frac = Math.min(1, Math.max(0, f / (1 - ramp))), d = t.length * frac;
    if (t.length > 0) {
      const at = delta => t.curve.getPoint(T.MathUtils.clamp((d + delta) / t.length, 0, 1));
      const pos = at(0), front = at(.07).sub(at(-.07)), ahead = at(.32).sub(at(.04));
      van.position.copy(pos); van.rotation.y = Math.atan2(front.x, front.z);
      const turn = ahead.lengthSq() > 1e-9 ? Math.atan2(ahead.x, ahead.z) - van.rotation.y : 0;
      for (const s of steer) s.rotation.y = T.MathUtils.clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) * 1.6, -.48, .48);
      for (const wheel of wheels) wheel.rotation.x += (d - t.distance) / (.32 * scale);
    }
    t.distance = d;
    if (t.time >= t.duration) { trip = null; steer.forEach(s => { s.rotation.y = 0; }); t.onDone?.(); }
  }

  function vanState() {
    return {
      start: currentStart,
      startPos: currentNodes[currentStart] ?? null,
      vanPos: [Math.round(van.position.x * 100) / 100, Math.round(van.position.z * 100) / 100],
      activeRoads: roadGlows.filter(g => g.visible).length,
    };
  }

  return { group, update, setMap, setState, drive, pick, vanState, camera };
}
