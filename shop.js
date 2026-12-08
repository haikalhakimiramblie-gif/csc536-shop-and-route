const fruitNodes = { apple: 'Item_apple_red', greenApple: 'Item_apple_green', orange: 'Item_orange', banana: 'Item_banana', mango: 'Item_mango', watermelon: 'Item_watermelon' };
const cutaway = ['Wall_Front', 'Door_Front', 'Shop_Sign_Awning', 'Wall_Left', 'Lamps_Ceiling'];

// The loader caches GLTFs. Rebind each cloned skin to its own copy of the bones.
function cloneRig(source) {
  const copy = source.clone(true), copies = new Map();
  function pair(a, b) {
    copies.set(a, b);
    a.children.forEach((child, i) => pair(child, b.children[i]));
  }
  pair(source, copy);
  source.traverse(node => {
    if (!node.isSkinnedMesh) return;
    const mesh = copies.get(node), skeleton = node.skeleton.clone();
    skeleton.bones = node.skeleton.bones.map(bone => copies.get(bone));
    mesh.bind(skeleton, node.bindMatrix);
    mesh.frustumCulled = false;
  });
  return copy;
}

function animateRig(T, gltf, actor, idleOffset) {
  const mixer = new T.AnimationMixer(actor);
  const actions = Object.fromEntries(['Idle', 'Walk', 'Reach'].map(name => {
    const clip = T.AnimationClip.findByName(gltf.animations, name);
    if (!clip) throw new Error(`Shop: ${actor.name} requires the animated GLB with ${name}`);
    return [name, mixer.clipAction(clip)];
  }));
  let current = actions.Idle;
  current.play().time = idleOffset;
  mixer.update(0);
  function play(name) {
    const next = actions[name];
    if (current === next) return;
    next.reset().setEffectiveWeight(1).play();
    current.crossFadeTo(next, 0.18, false);
    current = next;
  }
  actions.Reach.setLoop(T.LoopOnce, 1).clampWhenFinished = true;
  mixer.addEventListener('finished', ({ action }) => {
    if (action === actions.Reach && action === current) play('Idle');
  });
  return { play, update: dt => mixer.update(dt) };
}

function contactMaterial(T) {
  const side = 32, texels = new Uint8Array(side * side * 4);
  for (let i = 0; i < side * side; i++) {
    const x = 2 * ((i % side + 0.5) / side) - 1, z = 2 * ((Math.floor(i / side) + 0.5) / side) - 1;
    texels.fill(255, i * 4, i * 4 + 3);
    texels[i * 4 + 3] = 75 * Math.max(0, 1 - x*x - z*z) ** 2;
  }
  const map = new T.DataTexture(texels, side, side);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return new T.MeshBasicMaterial({ color: 0x31483c, map, transparent: true, depthWrite: false });
}

export async function makeShop({ THREE: T, load }) {
  const keys = ['shop', 'items', 'manager', 'hijab', 'female', 'male'];
  const assets = Object.fromEntries(await Promise.all(keys.map(async key => [key, await load(key)])));
  const group = new T.Group();
  group.name = 'KedaiBuah';
  const room = assets.shop.scene.clone(true);
  group.add(room);
  for (const name of cutaway) room.getObjectByName(name).visible = false;
  // The stool and deep shelf leave only 44 cm behind the till. Keep that lane for the cashier.
  room.getObjectByName('Shelf_BehindCounter').visible = false;
  room.getObjectByName('Stool_Cashier').position.z = 0.88;
  const plinth = new T.Mesh(new T.BoxGeometry(8.24, 0.16, 6.24), new T.MeshStandardMaterial({ color: 0x316657, roughness: 0.91 }));
  plinth.name = 'Shop foundation';
  plinth.position.y = -0.101;
  group.add(plinth);

  function item(name, parent, x, y, z) {
    const mesh = assets.items.scene.getObjectByName(name);
    if (!mesh) throw new Error(`Shop: missing ${name} in the item library`);
    const copy = mesh.clone();
    copy.position.set(x, y, z);
    parent.add(copy);
    return copy;
  }

  // The free strip at the end of the checkout is 29 cm deep; the scale and register are baked in.
  const order = new T.Group();
  order.name = 'Checkout order';
  order.position.set(2.75, 0.95, 2.55);
  group.add(order);
  item('Item_CrateEmpty', order, 0, 0, 0).scale.set(1.38, 0.28, 0.80);
  const fruit = Object.fromEntries(Object.entries(fruitNodes).map(([id, name]) => [id,
    Array.from({ length: 8 }, (_, i) => {
      const copy = item(name, order, (i % 4 - 1.5) * 0.155, 0.0051, (Math.floor(i / 4) - 0.5) * 0.132);
      copy.rotation.y = id === 'banana' ? Math.PI / 2 : i * 0.72;
      return copy;
    })]));
  const parcel = item('Item_DeliveryBox', group, 2.75, 0.95, 2.55);
  parcel.rotation.y = Math.PI / 2;
  parcel.scale.setScalar(0.86);
  const receipt = item('Item_Receipt', group, 2.52, 0.952, 2.62);
  receipt.rotation.x = -Math.PI / 2;

  const shade = contactMaterial(T), footprint = new T.PlaneGeometry(1.05, 0.71);
  function person(key, x, z, yaw, offset = 0) {
    const gltf = assets[key], anchor = new T.Group();
    anchor.name = `Shop_${key}`;
    anchor.position.set(x, 0, z);
    anchor.rotation.y = yaw;
    const model = key === 'hijab' ? gltf.scene.clone(true) : cloneRig(gltf.scene);
    const shadow = new T.Mesh(footprint, shade);
    shadow.name = 'Shoe contact';
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.002;
    anchor.add(model, shadow);
    group.add(anchor);
    return { anchor, motion: key === 'hijab' ? null : animateRig(T, gltf, model, offset) };
  }
  const cashier = person('manager', 3.59, 2.13, -1.39);
  person('hijab', 2.61, -0.65, -0.76);
  const customers = [person('female', 0, 0, 0, 0.59), person('male', 0, 0, 0, 1.31)];
  group.traverse(o => { if (o.isMesh && o.material !== shade) { o.castShadow = true; o.receiveShadow = true; } });

  const browse = [0.05, 1.56], pay = [1.73, 1.85];
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  let state = {}, lead, waiting, walking = false, destination = browse, facing = 2.65;
  function stand(guest, xz, yaw) {
    guest.anchor.position.set(xz[0], 0, xz[1]);
    guest.anchor.rotation.y = yaw;
  }
  function setState({ phase = state.phase ?? 'goal', product = state.product ?? 'apple', packed = state.packed ?? 0, basket = null, day = state.day ?? 1 } = {}) {
    const bag = basket ?? (packed && typeof packed === 'object' ? packed : null);
    const slotFruits = [];
    if (bag) {
      for (const [id, qty] of Object.entries(bag)) {
        for (let q = 0; q < (Math.trunc(qty) || 0) && slotFruits.length < 8; q++) slotFruits.push(id);
      }
    }
    const count = bag ? slotFruits.length : Math.min(8, Math.max(0, Math.trunc(packed) || 0));
    const ordering = phase === 'order', closing = phase === 'ledger' || phase === 'result';
    const dispatch = phase === 'route' || phase === 'tree';
    order.visible = ordering;
    parcel.visible = dispatch || (closing && count > 0);
    receipt.visible = closing;
    for (const [id, copies] of Object.entries(fruit)) {
      copies.forEach((mesh, i) => {
        mesh.visible = bag ? slotFruits[i] === id : id === product && i < count;
      });
    }
    if (day !== state.day) {
      const index = Math.abs(Math.trunc(day - 1)) % 2;
      lead = customers[index]; waiting = customers[1 - index];
      stand(lead, browse, 2.65);
      stand(waiting, [-2.16, 1.94], 2.66);
      for (const guest of customers) guest.motion.play('Idle');
      walking = false;
    }
    if (day !== state.day || phase !== state.phase) {
      destination = ordering || closing ? pay : browse;
      facing = destination === pay ? 1.40 : 2.65;
      walking = Math.hypot(lead.anchor.position.x - destination[0], lead.anchor.position.z - destination[1]) > 0.01;
      if (reduced?.matches) { stand(lead, destination, facing); walking = false; }
      lead.motion.play(walking ? 'Walk' : 'Idle');
      if (phase === 'result') waiting.motion.play('Reach');
    }
    if (ordering && (count > (state.packed || 0) || state.phase !== phase)) cashier.motion.play('Reach');
    else if (!ordering && state.phase !== phase) cashier.motion.play('Idle');
    state = { phase, product, packed: count, day };
  }
  setState();

  function update(dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    if (walking) {
      const p = lead.anchor.position, dx = destination[0] - p.x, dz = destination[1] - p.z;
      const distance = Math.hypot(dx, dz), step = 0.86 * dt;
      if (distance <= step) {
        stand(lead, destination, facing); walking = false;
        lead.motion.play(state.phase === 'order' ? 'Reach' : 'Idle');
      } else {
        p.x += dx * step / distance; p.z += dz * step / distance;
        lead.anchor.rotation.y = Math.atan2(dx, dz);
      }
    }
    cashier.motion.update(dt);
    for (const guest of customers) guest.motion.update(dt);
  }
  return { group, update, setState, camera: { position: [-5.1, 7.4, 10.8], target: [0, 1.14, -0.12], height: 7.95 } };
}
