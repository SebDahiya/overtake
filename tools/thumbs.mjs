// Takes the small pictures of the cars for the garage, with the hall of the game itself: node tools/thumbs.mjs [ids...]
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';
const root = fileURLToPath(new URL('..', import.meta.url)), type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (q, a) => { const p = q.url.split('?')[0]; try { const f = await readFile(join(root, p === '/' ? 'index.html' : p)); a.setHeader('content-type', type[p === '/' ? '.html' : extname(p)] ?? 'application/octet-stream'); a.end(f); } catch { a.statusCode = 404; a.end(); } }).listen(0);
const browser = await launch(), page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', (e) => console.log(String(e.stack).slice(0, 500)));
await mkdir(join(root, 'assets/thumbs'), { recursive: true });
await page.goto(`http://localhost:${server.address().port}/?manual&quality=low`); await page.waitForFunction(() => window.__game);
await page.evaluate(() => __game.carReady);
for (const id of process.argv.length > 2 ? process.argv.slice(2) : await page.evaluate(() => __game.ids)) {
  const data = await page.evaluate(async (id) => { await __game.pick(id); const c = document.createElement('canvas'); c.width = 320; c.height = 180; __game.hall.enter(__game.model(), __game.sim.car, 0); __game.hall.snapshot(__game.sim.car, c, { near: 1.75 }); __game.hall.leave(); return c.toDataURL('image/webp', 0.85); }, id);
  await writeFile(join(root, `assets/thumbs/${id}.webp`), Buffer.from(data.split(',')[1], 'base64'));
}
await browser.close(); server.close(); console.log('done');
