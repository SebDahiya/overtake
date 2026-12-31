// Pictures of the cars standing at home, from close by: node test/parked.mjs [name] [car car]
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, gpuName } from '../tools/browser.mjs';
const root = fileURLToPath(new URL('..', import.meta.url)), type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer(async (q, a) => { const p = q.url.split('?')[0]; try { const f = await readFile(join(root, p === '/' ? 'index.html' : p)); a.setHeader('content-type', type[p === '/' ? '.html' : extname(p)] ?? 'application/octet-stream'); a.end(f); } catch { a.statusCode = 404; a.end(); } }).listen(0);
const [name = 'parked', ...cars] = process.argv.slice(2), pair = cars.length ? cars : ['purosangue', '812comp'];
const browser = await launch(), page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
page.on('pageerror', (e) => console.log(String(e.stack).slice(0, 500))); page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.text().slice(0, 500)));
await mkdir(join(root, 'shots'), { recursive: true });
await page.goto(`http://localhost:${server.address().port}/?manual&quality=medium`); await page.waitForFunction(() => window.__game, null, { timeout: 60000 });
await page.evaluate(() => Promise.all([__game.carReady, __game.mapsReady, __game.ready]));
for (const id of [...pair].reverse()) await page.evaluate((id) => __game.pick(id), id); // makes them the last cars driven
await page.evaluate(() => __game.pick('porsche'));
await page.waitForFunction((pair) => { const s = __game.driveway.stand; return s.every((c) => c?.full) && pair.every((id) => s.some((c) => c.id === id)); }, pair, { timeout: 30000 });
await page.addStyleTag({ content: 'body > *:not(canvas) { display: none !important }' });
console.log(await gpuName(page));
for (const time of ['noon', 'night']) for (let i = 0; i < 2; i++) for (const [side, a] of [['back', 0.6], ['front', 2.5]]) {
  await page.evaluate(([time, i, a]) => { const g = __game; if (g.sim.phase !== 'playing') g.begin(); g.setTime(time); g.sim.cars = []; g.run(0.05); g.draw(0.016);
    const q = g.world.home.parking[i], c = g.camera, y = g.world.ground(q.x, q.z), h = q.h + a; c.position.set(q.x + Math.sin(h) * 5, y + 1.6, q.z + Math.cos(h) * 5); c.fov = 45; c.updateProjectionMatrix(); c.lookAt(q.x, y + 0.6, q.z); c.updateMatrixWorld(); g.post.render(g.scene, c); }, [time, i, a]);
  await page.screenshot({ path: join(root, 'shots', `${name}-${pair[i]}-${time}-${side}.png`) });
}
// What the whole models cost against the light ones, seen from behind the player's car at home: medians of 80 frames each, in turn
console.log('milliseconds a frame', await page.evaluate(() => {
  const g = __game, { renderer, driveway, world } = g, gl = renderer.getContext(), px = new Uint8Array(4), q = world.home.parking[0], out = { whole: [], light: [] };
  g.setTime('noon'); renderer.setPixelRatio(1.25); renderer.setSize(1536, 730, false); g.post.size(1536, 730, 1);
  const c = g.camera; c.position.set(q.x + 4, world.ground(q.x, q.z) + 2.2, q.z + 9); c.lookAt(q.x, world.ground(q.x, q.z) + 0.6, q.z); c.updateMatrixWorld();
  const faces = {}; for (let i = 0; i < 90; i++) for (const k of ['whole', 'light']) {
    for (const s of driveway.stand) { s.full.visible = k === 'whole'; s.light.visible = k === 'light'; }
    renderer.info.reset(); const t = performance.now(); g.post.render(g.scene, c); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 9) out[k].push(performance.now() - t); faces[k] = renderer.info.render.triangles;
  }
  const mid = (a) => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(2); return { whole: mid(out.whole), light: mid(out.light), faces };
}));
await browser.close(); server.close();
