// Opens the game in Chrome, plays it and saves pictures. node test/shots.mjs [address]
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
const base = process.argv[2] || `http://localhost:${server.address().port}/`;
await mkdir(join(root, 'shots'), { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const bad = [];
const open = async (size, query, extra = {}) => {
  const page = await (await browser.newContext({ viewport: size, ...extra })).newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && bad.push(m.text()));
  page.on('pageerror', (e) => bad.push(String(e)));
  await page.goto(base + query);
  await page.waitForFunction(() => window.__game);
  await page.evaluate(() => Promise.all([__game.carReady, __game.mapsReady]));
  await page.waitForTimeout(200);
  return page;
};
const shot = (p, n) => p.screenshot({ path: join(root, 'shots', n + '.png') });
const wide = { width: 1440, height: 810 }, tall = { width: 412, height: 732 };

await Promise.all([[wide, 'wide'], [tall, 'tall']].map(async ([size, name]) => {
  const p = await open(size, '?manual', name === 'tall' ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {});
  await p.waitForTimeout(400);
  await shot(p, name + '-start');
  await p.evaluate(() => { __game.begin(); __game.sim.x = 3.3; __game.keys.add('gas'); __game.run(3.4); });
  await p.waitForTimeout(300);
  await shot(p, name + '-drive');
  await p.evaluate(() => { const g = __game; for (let i = 0; i < 900 && !g.sim.spin; i++) g.run(1 / 60); g.run(0.2); });
  await shot(p, name + '-crash');
  await p.evaluate(() => { __game.sim.fuel = 0.5; __game.run(12); });
  await p.waitForTimeout(300);
  await shot(p, name + '-over');
}));

// Close views of the car
{
  const p = await open({ width: 900, height: 560 }, '?manual');
  await p.evaluate(() => { document.querySelector('#sheet').hidden = true; });
  for (const [name, at] of [['rear', [2.6, 2.6, 6]], ['front', [-3.4, 1.7, -5]], ['top', [0, 7.5, 6]]]) {
    await p.evaluate((at) => {
      const { THREE, scene, renderer } = __game, c = new THREE.PerspectiveCamera(38, 900 / 560, 0.1, 400);
      c.position.set(...at); c.lookAt(0, 0.5, 0);
      renderer.render(scene, c);
      document.querySelector('#view').style.visibility = 'visible';
      window.__pic = renderer.domElement.toDataURL('image/png');
    }, at);
    const { writeFile } = await import('node:fs/promises');
    await writeFile(join(root, 'shots', 'car-' + name + '.png'), Buffer.from((await p.evaluate(() => __pic)).split(',')[1], 'base64'));
  }
}

// Real time, real keys
const p = await open(wide, '');
await p.click('#go');
const x0 = await p.evaluate(() => __game.sim.x);
await p.keyboard.down('ArrowRight'); await p.waitForTimeout(350); await p.keyboard.up('ArrowRight');
const x1 = await p.evaluate(() => __game.sim.x);
await p.keyboard.down('ArrowUp'); await p.waitForTimeout(3000); await p.keyboard.up('ArrowUp');
const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t > 3000 ? r(Math.round(n / 3)) : requestAnimationFrame(f); }; f(); }));
const info = await p.evaluate(() => { const g = __game.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return { gpu: g.getParameter(e.UNMASKED_RENDERER_WEBGL), calls: __game.renderer.info.render.calls, triangles: __game.renderer.info.render.triangles, quality: __game.quality }; });
// Real cost of one frame at the size of a 1536x730 window on a 125% screen
const cost = await p.evaluate(() => {
  const { renderer, scene, camera } = __game, gl = renderer.getContext(), px = new Uint8Array(4), ms = [];
  renderer.setPixelRatio(1.25); renderer.setSize(1536, 730, false);
  for (let i = 0; i < 70; i++) { const t = performance.now(); renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 9) ms.push(performance.now() - t); }
  ms.sort((a, b) => a - b);
  return { median: +ms[30].toFixed(1), slowest5: +ms[56].toFixed(1) };
});
await p.keyboard.press('p');
const pausedAt = await p.evaluate(() => __game.sim.distance); await p.waitForTimeout(300);
const held = pausedAt === await p.evaluate(() => __game.sim.distance);
await shot(p, 'wide-pause');
await p.click('#go');
const again = await p.evaluate(() => document.body.dataset.phase);
console.log({ steered: x1 > x0 + 0.5, fps, cost, ...info, pauseHolds: held, afterPause: again, problems: bad });
await browser.close(); server.close();
