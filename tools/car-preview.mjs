// Pictures of the car on its own, saved in shots/car. node tools/car-preview.mjs [names...]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
const { chromium } = createRequire(new URL('../../kivel/package.json', import.meta.url))('playwright');
const root = new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const kinds = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
const server = createServer(async (q, a) => {
  const f = join(root, new URL(q.url, 'http://x').pathname);
  try { const b = await readFile(f); a.setHeader('content-type', kinds[extname(f)] || 'text/plain'); a.end(b); }
  catch { a.statusCode = q.url.includes('favicon') ? 204 : 404; a.end(); }
}).listen(0);
const VIEWS = {
  rear: [[2.6, 2.6, 6], [0, 0.5, 0], 38, 900, 560],
  front: [[-3.4, 1.7, -5], [0, 0.5, 0], 38, 900, 560],
  side: [[6.2, 1.1, 0.2], [0, 0.6, 0], 38, 900, 420],
  paint: [[1.15, 1.35, 1.75], [0.72, 0.8, 1.45], 34, 900, 560],
  sill: [[2.2, 0.7, 0.3], [0.9, 0.35, 0], 34, 900, 560],
  wheel: [[2.05, 0.55, 1.65], [0.9, 0.35, 1.3], 34, 900, 560],
  tyre: [[1.7, 0.65, 2.5], [0.85, 0.3, 1.4], 26, 900, 560],
  lamp: [[-1.7, 1.1, -3.2], [-0.65, 0.6, -1.85], 30, 900, 560],
};
const want = process.argv.slice(2), pick = (n) => !want.length || want.includes(n), bad = [];
await mkdir(join(root, 'shots/car'), { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && bad.push(m.text()));
  page.on('pageerror', (e) => bad.push(String(e)));
  await page.goto(`http://localhost:${server.address().port}/tools/car-preview.html`);
  await page.waitForFunction(() => window.preview, null, { timeout: 30000 });
  const save = async (n) => writeFile(join(root, 'shots/car', n + '.png'), Buffer.from((await page.evaluate(() => preview.renderer.domElement.toDataURL('image/png'))).split(',')[1], 'base64'));
  for (const [n, v] of Object.entries(VIEWS)) if (pick(n)) { await page.evaluate((v) => preview.look(...v), v); await save(n); }
  if (pick('game')) { await page.evaluate(() => preview.game(1440, 810)); await save('game'); }
  if (pick('phone')) { await page.evaluate(() => preview.game(824, 1464, 1.67)); await save('phone'); }
  if (want.includes('ingame')) {
    // The real game with this file wired in, without touching main.js on disk
    const g = await browser.newPage({ viewport: { width: 1440, height: 810 } });
    g.on('console', (m) => ['error', 'warning'].includes(m.type()) && bad.push('game: ' + m.text()));
    g.on('pageerror', (e) => bad.push('game: ' + e));
    await g.route('**/main.js', async (r) => {
      let s = await readFile(join(root, 'main.js'), 'utf8');
      if (!s.includes('car-finish.js')) {
        s = "import { reflections, finishCar } from './car-finish.js';\n" + s;
        s = s.replace(/function reflections\(\) \{[\s\S]*?\n\}\nconst FINISH = \{[\s\S]*?\n\};\n/, '').replace('const wheels = [];', 'let wheels = [];')
          .replace(/const envMap = reflections\(\), made = \{\};[\s\S]*?\n  \}\);\n/, '({ wheels, tail } = finishCar(car, reflections(renderer)));\n');
      }
      await r.fulfill({ contentType: 'text/javascript', body: s });
    });
    await g.goto(`http://localhost:${server.address().port}/index.html?manual`);
    await g.waitForFunction(() => window.__game); await g.evaluate(() => __game.carReady);
    await g.evaluate(() => { __game.begin(); __game.sim.x = 3.3; __game.keys.add('gas'); __game.run(3.4); });
    await g.waitForTimeout(300);
    await g.screenshot({ path: join(root, 'shots/car/ingame.png') });
  }
  if (pick('calm')) {
    // Slide the car by a fifth of a pixel at a time and see how much the picture flickers,
    // with the noise and without it.
    const flicker = () => page.evaluate(() => {
      const p = preview, frames = [];
      for (let i = 0; i < 24; i++) {
        p.holder.position.x = i * 0.0033; p.wheels.forEach((w) => { w.rotation.x = -i * 0.3; }); p.game(1440, 810);
        frames.push(p.pixels(620, 220, 200, 260));
      }
      let sum = 0, high = 0, n = 0, clip = 0, red = 0;
      for (let k = 1; k < frames.length - 1; k++) for (let j = 0; j < frames[k].length; j += 4) {
        const d = Math.abs(frames[k][j] * 2 - frames[k - 1][j] - frames[k + 1][j]) / 2;
        if (d) { sum += d; n++; } if (d > 24) high++;
      }
      const f = frames[0]; for (let j = 0; j < f.length; j += 4) if (f[j] > 110 && f[j + 1] < f[j] * 0.6) { red++; if (f[j] > 250) clip++; }
      p.holder.position.x = 0; p.wheels.forEach((w) => { w.rotation.x = 0; });
      return { mean: +(sum / n).toFixed(2), jumps: high, redPixels: red, clippedRed: clip };
    });
    const own = await flicker();
    await page.evaluate(() => preview.plain());
    console.log({ withNoise: own, without: await flicker() });
  }
  console.log({ wheels: await page.evaluate(() => preview.names), problems: bad });
} finally { await browser.close(); server.close(); }
