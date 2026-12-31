// Two of the player's other cars, standing on the parking places at home. From close by they are the same models as
// the player drives. The light models (assets/cars/*.far) are for the time until those are loaded, for far away and for phones.
import * as THREE from './vendor/three.min.js';

export const GUESTS = ['fortuner', '812comp', 'purosangue', '599xx', 'punch', 'nano', 'thar', 'civic', 'ae86', 'rx7', 'datsun', 'kenmeri', 'e30', 'delta', 'p930', 'c7', 'mach1', 'challenger', 'gallardo', 'countach', 'revuelto', 'db11', 'ranger', 'bokaroo', 'lasley', 'kansai', 'howl']; // cars with a light model that may stand there
// The first two that the player is not driving. recent: ids of cars driven before, the newest first
export const guests = (driving, recent = []) => [...new Set([...recent, ...GUESTS])].filter((id) => id !== driving && GUESTS.includes(id)).slice(0, 2);

// One file: number of points and corners, then points, normals, colours, surfaces and corners
export function readLight(file, paint) {
  const [n, count] = new Uint32Array(file, 0, 2); let at = 8;
  const part = (T, k) => { const a = new T(file, at, n * k); at += Math.ceil(a.byteLength / 4) * 4; return a; };
  const p = part(Int16Array, 3), q = part(Int8Array, 3), c = part(Uint8Array, 3), s = part(Uint8Array, 1), index = new Uint16Array(file, at, count), colour = Float32Array.from(c, (v) => (v / 255) ** 2);
  if (paint) { const t = new THREE.Color(paint); for (let i = 0; i < n; i++) if (s[i] === 8) t.toArray(colour, i * 3); } // 8 is painted metal
  const g = new THREE.BufferGeometry(), put = (name, a, k) => g.setAttribute(name, new THREE.BufferAttribute(a, k));
  put('position', Float32Array.from(p, (v) => v / 4000), 3); put('normal', Float32Array.from(q, (v) => v / 127), 3); put('surface', Float32Array.from(s), 1); put('color', colour, 3);
  g.setIndex(new THREE.BufferAttribute(index, 1)); g.computeBoundingSphere(); return g;
}

const PAVED = 0.04; // the paving at home lies this much above the ground, see home.js
const NEAR = 55; // metres from the camera within which the whole model is drawn

// whole(id): loads a car as it stands parked, { model, up }, up being how much higher the body stands. Without it there are only light models.
export function createDriveway(scene, world, material, whole = null) {
  const places = world.home?.parking ?? [], stand = places.map(() => null); let want = '', done = Promise.resolve();
  // tunes: what the player changed on each car
  async function show(driving, recent, tunes = {}) {
    const ids = guests(driving, recent).slice(0, places.length), look = ids.map((id) => id + JSON.stringify(tunes[id] ?? '')), key = look.join(); if (key === want) return; want = key;
    await Promise.all(ids.map(async (id, i) => {
      const here = stand[i];
      if (here?.look === look[i]) { // it stands there already, unless the player took its model in the meantime
        if (here.full && !here.full.children.length) { here.group.remove(here.full); here.full = null; here.light.visible = true; }
        return;
      }
      try {
        const own = tunes[id]?.paint, answer = await fetch(`assets/cars/${id}.far`); if (!answer.ok) throw new Error(answer.status);
        const g = readLight(await answer.arrayBuffer(), own && own !== 'own' ? own : null); if (want !== key) return g.dispose();
        if (stand[i]) { scene.remove(stand[i].group); stand[i].light.geometry.dispose(); }
        else world.occupy(places[i]); // the first car there makes the place solid
        const light = new THREE.Mesh(g, material), group = new THREE.Group(), q = places[i]; light.castShadow = light.receiveShadow = true;
        group.position.set(q.x, world.ground(q.x, q.z) + PAVED, q.z); group.rotation.y = q.h; group.add(light); scene.add(group); stand[i] = { id, look: look[i], group, light, full: null };
      } catch (e) { console.warn('A parked car did not load', id, e); }
    }));
    if (whole && want === key) done = fill(key); // not waited for: the game may start before
  }
  async function fill(key) {
    for (const s of [...stand]) { // one after the other, that is easier on the first seconds of the game
      if (!s || s.full || want !== key) continue;
      try {
        const car = await whole(s.id); if (!car || want !== key) continue;
        s.full = new THREE.Group(); s.full.position.y = car.up; s.full.add(car.model); s.group.add(s.full); s.light.visible = false;
      } catch (e) { console.warn('A parked car stays simple', s.id, e); }
    }
  }
  function update(eye) {
    for (const s of stand) if (s?.full) { const near = s.group.position.distanceToSquared(eye) < NEAR * NEAR; s.full.visible = near; s.light.visible = !near; }
  }
  return { show, update, stand, get done() { return done; } };
}
