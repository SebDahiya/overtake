// Two of the player's other cars, standing on the parking places at home. They use the light models (assets/cars/*.far).
import * as THREE from './vendor/three.min.js';
import { TRAFFIC } from './cars.js';

export const GUESTS = ['fortuner', '812comp', 'purosangue', 'xuv700', '599xx']; // cars with a light model that may stand there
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

export function createDriveway(scene, world, material) {
  const places = world.home?.parking ?? [], stand = places.map(() => null); let want = '';
  // tunes: what the player changed on each car
  async function show(driving, recent, tunes = {}) {
    const ids = guests(driving, recent).slice(0, places.length), key = ids.map((id) => id + (tunes[id]?.paint ?? '')).join(); if (key === want) return; want = key;
    await Promise.all(ids.map(async (id, i) => {
      try {
        const own = tunes[id]?.paint, answer = await fetch(`assets/cars/${id}.far`); if (!answer.ok) throw new Error(answer.status);
        const g = readLight(await answer.arrayBuffer(), own && own !== 'own' ? own : TRAFFIC[id][0]); if (want !== key) return g.dispose();
        if (stand[i]) { scene.remove(stand[i]); stand[i].geometry.dispose(); }
        else world.occupy(places[i]); // the first car there makes the place solid
        const o = stand[i] = new THREE.Mesh(g, material), q = places[i]; o.castShadow = o.receiveShadow = true;
        o.position.set(q.x, world.ground(q.x, q.z), q.z); o.rotation.y = q.h; scene.add(o);
      } catch (e) { console.warn('A parked car did not load', id, e); }
    }));
  }
  return { show, stand };
}
