// Opens the game in Chrome, drives it and saves pictures.
// node test/shots.mjs [address] [part ...]   parts: views, tall, live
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
const args = process.argv.slice(2), site = args.find((a) => a.startsWith('http')), parts = args.filter((a) => !a.startsWith('http')), on = (p) => !parts.length || parts.includes(p);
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
  s.cars = s.cars.filter((q) => Math.hypot(q.x - s.x, q.z - s.z) > 25); g.look.view = view; g.look.snap = true; s.hurt = 0; s.fuel = 90; g.look.shake = 0;
  g.keys.add('gas'); g.run(run); document.querySelector('#pops').replaceChildren();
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
if (on('tall')) {
  const p = await open({ width: 412, height: 732 }, '?manual', { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await shot(p, 'tall-start');
  await go(p, { kind: 'coast', nth: 3, at: 0.4, v: 34 }); await p.waitForTimeout(300); await shot(p, 'tall');
  await p.evaluate(() => { __game.keys.clear(); __game.sim.fuel = 0.01; __game.run(9); }); await p.waitForTimeout(300); await shot(p, 'tall-over');
}
if (on('live')) {
  const p = await open(wide, ''), read = () => p.evaluate(() => ({ x: __game.sim.x, z: __game.sim.z, h: __game.sim.h, v: __game.sim.speed, d: __game.sim.distance }));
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
