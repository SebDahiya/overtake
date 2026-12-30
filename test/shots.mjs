// Opens the game in Chrome, drives it and saves pictures.
// node test/shots.mjs [address] [part ...]   parts: views, cars, traffic, tall, live, cost
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
const { chromium } = createRequire(new URL('../../kivel/package.json', import.meta.url))('playwright');
const root = new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const kinds = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2' };
const server = createServer(async (q, a) => {
  const path = new URL(q.url, 'http://x').pathname;
  try { const f = join(root, path === '/' ? 'index.html' : path); a.setHeader('content-type', kinds[extname(f)] || 'text/plain'); a.end(await readFile(f)); }
  catch { a.statusCode = 404; a.end(); }
}).listen(0);
const args = process.argv.slice(2), site = args.find((a) => a.startsWith('http')), parts = args.filter((a) => !a.startsWith('http') && !a.startsWith('only=')), on = (p) => !parts.length || parts.includes(p);
const base = site || `http://localhost:${server.address().port}/`;
await mkdir(join(root, 'shots'), { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const bad = [], out = {};
const open = async (size, query, extra = {}) => {
  const page = await (await browser.newContext({ viewport: size, ...extra })).newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && bad.push(m.text().slice(0, 900)));
  page.on('pageerror', (e) => bad.push(String(e.stack || e).slice(0, 600)));
  await page.goto(base + query);
  await page.waitForFunction(() => window.__game, null, { timeout: 20000 }).catch(() => bad.push('the game did not start'));
  if (bad.length) { console.log(bad); await browser.close(); server.close(); process.exit(1); }
  await page.evaluate(() => Promise.all([__game.carReady, __game.mapsReady]));
  await page.waitForTimeout(250);
  return page;
};
const shot = (p, n) => p.screenshot({ path: join(root, 'shots', n + '.png') });
const wide = { width: 1440, height: 810 };
// Put the car somewhere on a road of a kind and let it roll
const go = (p, o) => p.evaluate(({ kind, nth = 0, at = 0.4, v = 30, time, view = 0, run = 0.5, side = 1 }) => {
  const g = __game, s = g.sim; if (s.phase !== 'playing') g.begin();
  if (time) g.setTime(time);
  const e = g.world.edges.filter((q) => q.kind === kind)[nth], c = g.world.along(e, e.len * at), k = side * e.half * 0.5;
  s.x = c.x - c.tz * k; s.z = c.z + c.tx * k; s.h = Math.atan2(-c.tx * side, -c.tz * side); s.vx = c.tx * side * v; s.vz = c.tz * side * v; s.y = g.world.ground(s.x, s.z); s.vy = 0;
  s.cars = s.cars.filter((q) => Math.hypot(q.x - s.x, q.z - s.z) > 25); g.look.view = view; g.look.snap = true; s.hurt = 0; s.fuel = 90; g.look.shake = 0; s.cars = s.cars.filter((q) => q.type !== 'scorpio');
  g.keys.add('gas'); g.run(run); s.cars = s.cars.filter((q) => q.type !== 'scorpio'); g.draw(0.016); document.querySelector('#pops').replaceChildren();
}, o);

if (on('views')) {
  const p = await open(wide, '?manual');
  await shot(p, 'start');
  await go(p, { kind: 'coast', nth: 0, at: 0.3, v: 40 }); await p.waitForTimeout(300); await shot(p, 'coast');
  await go(p, { kind: 'street', nth: 17, at: 0.2, v: 12, run: 0.3 }); await shot(p, 'town');
  await go(p, { kind: 'country', nth: 4, at: 0.35, v: 60, time: 'noon' }); await shot(p, 'noon');
  await go(p, { kind: 'country', nth: 11, at: 0.5, v: 25, time: 'dusk', view: 1 }); await shot(p, 'dusk');
  await p.evaluate(() => { const g = __game, s = g.sim, w = g.world; g.setTime('noon'); const e = w.edges.filter((q) => q.kind === 'coast')[2], c = w.along(e, e.len * 0.5), l = Math.hypot(c.x, c.z); s.x = c.x + (c.x / l) * 42; s.z = c.z + (c.z / l) * 42; s.y = w.land(s.x, s.z); s.vx = s.vz = 0; s.h = Math.atan2(-c.x, -c.z) + 0.9; g.look.snap = true; g.keys.clear(); g.run(0.2); }); await shot(p, 'beach');
  await p.evaluate(() => { const g = __game; g.setTime('evening'); g.look.view = 0; const w = g.world, s = g.sim; let best = null; for (let i = 0; i < 4000; i++) { const x = Math.random() * 1600 - 800, z = Math.random() * 1600 - 800, h = w.land(x, z); if (!best || h > best.h) best = { x, z, h }; } s.x = best.x; s.z = best.z; s.y = best.h; s.vx = s.vz = 0; s.h = Math.atan2(s.x, s.z) + 2.6; g.look.snap = true; g.keys.clear(); g.run(0.2); }); await shot(p, 'hill');
}
// The author of the Scorpio-N asks that AI programs are not given the model, so pictures leave it out
const HIDE = ['scorpio'], hide = (p) => p.evaluate((h) => { __game.sim.cars = __game.sim.cars.filter((c) => !h.includes(c.type)); }, HIDE);
if (on('cars')) {
  const p = await open({ width: 960, height: 540 }, '?manual');
  await p.addStyleTag({ content: '.hud, #sheet, #pops, #drift { display: none !important }' });
  await p.evaluate(() => { const g = __game, s = g.sim; g.setTime('noon'); g.begin(); s.cars = []; g.run(0.05); });
  const only = args.filter((a) => a.startsWith('only=')).map((a) => a.slice(5));
  for (const id of (await p.evaluate(() => __game.ids)).filter((i) => !HIDE.includes(i) && (!only.length || only.includes(i)))) {
    await p.evaluate((i) => __game.pick(i), id);
    for (const [name, a, up, r] of [['front', 2.5, 1.3, 4.6], ['back', 0.6, 1.6, 4.6], ['side', 1.57, 0.8, 4.4]]) {
      await p.evaluate(([a, up, r]) => { const g = __game, s = g.sim, c = g.camera; s.cars = []; g.draw(0.016); const h = s.h + a; c.position.set(s.x + Math.sin(h) * r, s.y + up, s.z + Math.cos(h) * r); c.fov = 45; c.updateProjectionMatrix(); c.lookAt(s.x, s.y + 0.6, s.z); c.updateMatrixWorld(); g.post.render(g.scene, c); }, [a, up, r]);
      await shot(p, `car-${id}-${name}`);
    }
    for (const [name, view] of [['chase', 0], ['hood', 2]]) { await p.evaluate((v) => { const g = __game; g.look.view = v; g.look.snap = true; g.sim.cars = []; g.run(0.05); }, view); await shot(p, `car-${id}-${name}`); }
  }
}
if (on('traffic')) { // a queue of other cars, two of each paint
  const p = await open(wide, '?manual');
  await go(p, { kind: 'coast', nth: 0, at: 0.3, v: 5, time: 'noon', run: 0.2 });
  await p.evaluate((h) => {
    const g = __game, s = g.sim, some = s.cars.length ? s.cars : [], types = ['fortuner', 'xuv700', 'purosangue', '812comp', '599xx', 'truck', 'fortuner', 'xuv700'], e = g.world.edges.filter((q) => q.kind === 'coast')[0];
    const near = g.world.road(s.x, s.z).s; s.cars = types.map((type, i) => { const q = g.world.along(e, near + 9 + (i >> 1) * 10), k = e.half * 0.5 * (i % 2 ? 1 : -1); return { ...some[0], id: 9000 + i * 5 + (i > 5 ? 1 : 0), type, l: 4.8, x: q.x - q.tz * k, z: q.z + q.tx * k, y: q.y ?? s.y, h: Math.atan2(-q.tx, -q.tz), pitch: 0 }; });
    s.cars.forEach((c) => { c.y = g.world.ground(c.x, c.z); }); g.draw(0.016);
  }, HIDE);
  await shot(p, 'traffic');
}
if (on('tall')) {
  const p = await open({ width: 412, height: 732 }, '?manual', { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await shot(p, 'tall-start');
  await go(p, { kind: 'coast', nth: 3, at: 0.4, v: 34 }); await p.waitForTimeout(300); await shot(p, 'tall');
  await p.evaluate(() => { __game.keys.clear(); __game.sim.fuel = 0.01; __game.run(9); }); await p.waitForTimeout(300); await shot(p, 'tall-over');
}
if (on('live')) {
  const p = await open(wide, ''), read = () => p.evaluate(() => ({ x: __game.sim.x, z: __game.sim.z, h: __game.sim.h, v: __game.sim.speed, d: __game.sim.distance }));
  const named = () => p.textContent('#carName'), one = await named();
  await p.keyboard.press('ArrowRight'); await p.waitForFunction(() => __game.look.car === '812comp'); const two = await named();
  await p.click('#nextCar'); await p.click('#nextCar'); await p.click('#prevCar'); await p.waitForFunction(() => __game.look.car === '599xx'); out.picker = [one, two, await named(), await p.textContent('#carFacts')].join(' > ');
  await p.reload(); await p.waitForFunction(() => window.__game); await p.evaluate(() => Promise.all([__game.carReady, __game.mapsReady])); out.remembered = await p.evaluate(() => __game.look.car === '599xx' && __game.sim.car.id === '599xx');
  await p.click('#go'); await p.keyboard.down('ArrowUp'); await p.waitForTimeout(1800); const a = await read();
  await p.keyboard.down('ArrowRight'); await p.waitForTimeout(250); await p.keyboard.up('ArrowRight'); const b = await read();
  out.drives = a.v > 12; out.steers = b.h < a.h - 0.01;
  out.fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t > 2500 ? r(Math.round(n / 2.5)) : requestAnimationFrame(f); }; f(); }));
  await p.keyboard.up('ArrowUp'); await p.keyboard.press('p'); const c = await read(); await p.waitForTimeout(300); out.pauseHolds = c.d === (await read()).d; await shot(p, 'paused');
  // Real cost of one frame at the size of a 1536x730 window on a 125% screen
  Object.assign(out, await p.evaluate(() => {
    const g = __game, { renderer } = g, gl = renderer.getContext(), px = new Uint8Array(4), cost = {};
    const time = () => { const ms = []; for (let i = 0; i < 40; i++) { const t = performance.now(); g.draw(0.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 9) ms.push(performance.now() - t); } ms.sort((a, b) => a - b); return [+ms[15].toFixed(1), +ms[27].toFixed(1)]; };
    renderer.setPixelRatio(1.25); renderer.setSize(1536, 730, false); g.post.size(1920, 912, 1.25);
    for (const [name, kind, n] of [['coast', 'coast', 0], ['town', 'street', 17], ['hills', 'country', 4]]) {
      const e = g.world.edges.filter((q) => q.kind === kind)[n], c = g.world.along(e, e.len * 0.4), s = g.sim; s.x = c.x; s.z = c.z; s.h = Math.atan2(-c.tx, -c.tz); s.y = g.world.ground(s.x, s.z); g.look.snap = true; cost[name] = time();
    }
    return { msPerFrame: cost, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, quality: g.quality };
  }));
}
if (args.includes('cost')) { // what each part of the picture costs in town, in milliseconds
  const p = await open(wide, '?manual');
  out.cost = await p.evaluate(() => {
    const g = __game, { renderer, scene } = g, gl = renderer.getContext(), px = new Uint8Array(4); g.begin();
    renderer.setPixelRatio(1.25); renderer.setSize(1536, 730, false); g.post.size(1920, 912, 1.25);
    const e = g.world.edges.filter((q) => q.kind === 'street')[17], c = g.world.along(e, e.len * 0.4), s = g.sim; s.x = c.x; s.z = c.z; s.h = Math.atan2(-c.tx, -c.tz); s.y = g.world.ground(s.x, s.z); g.look.snap = true;
    const time = () => { const ms = []; for (let i = 0; i < 36; i++) { const t = performance.now(); g.draw(0.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 7) ms.push(performance.now() - t); } ms.sort((a, b) => a - b); return +ms[14].toFixed(1); };
    const r = { all: time() };
    g.scenery.grass.visible = false; r.noGrass = time(); g.scenery.grass.visible = true;
    renderer.shadowMap.autoUpdate = false; r.noShadowPass = time(); renderer.shadowMap.autoUpdate = true;
    const inst = scene.children.filter((o) => o.isInstancedMesh && o.count); const vis = inst.map((o) => o.count); const real = g.scenery.update; g.scenery.update = () => {}; inst.forEach((o) => { o.visible = false; }); r.noRepeated = time(); inst.forEach((o) => { o.visible = true; });
    const smp = g.post.main.samples; g.post.main.samples = 2; g.post.main.dispose(); r.smooth2 = time(); g.post.main.samples = 0; g.post.main.dispose(); r.smooth0 = time(); g.post.main.samples = smp; g.post.main.dispose();
    g.post.size(960, 456); r.quarterPixels = time(); return r;
  });
}
console.log({ ...out, problems: [...new Set(bad)] });
await browser.close(); server.close();
