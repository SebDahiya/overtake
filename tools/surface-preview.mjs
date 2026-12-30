// Pictures and checks for surface.js. The game runs with the new material wired in on the way to the browser,
// so main.js on disk is not touched.   node tools/surface-preview.mjs check|game [name]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
const { chromium } = createRequire(new URL('../../kivel/package.json', import.meta.url))('playwright');
const root = new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), out = join(root, 'shots', 'surface');
const [mode = 'check', tag = 'new'] = process.argv.slice(2);
const kinds = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2' };
const wire = (s) => {
  if (tag === 'old' || s.includes('surface.js')) return s;
  const swap = (a, b) => { if (!s.includes(a)) throw new Error('main.js changed, not found: ' + a); s = s.replace(a, b); };
  swap("import * as audio", "import { createSurfaceTexture, surfaceMaterial } from './surface.js';\nimport * as audio");
  swap("const world = new THREE.MeshLambertMaterial({ vertexColors: true });\n", "const maps = createSurfaceTexture(renderer);\nconst world = surfaceMaterial(maps);\n");
  swap("const paint = new THREE.MeshPhongMaterial({ vertexColors: true, specular: '#4a4a48', shininess: 40 });", tag.startsWith('env') ? "const paint = surfaceMaterial(maps, { envMap: reflections(), envMapIntensity: 0.5 });" : "const paint = world;");
  // Bold diagonal stripes with a white corner in every tile, to look at the joins between chunks
  if (tag === 'grid') swap('createSurfaceTexture(renderer)', `createSurfaceTexture(renderer, (() => { const n = 256, d = new Uint8Array(n * n * 48).fill(128); for (let i = 0; i < n * n * 12; i++) { const x = i % n, y = Math.floor(i / n) % n; d[i * 4 + 3] = x < 40 && y < 40 ? 250 : (x + y) % 128 < 64 ? 70 : 170; } return d; })())`);
  return s;
};
const server = createServer(async (q, a) => {
  const path = new URL(q.url, 'http://x').pathname;
  try {
    const f = join(root, path === '/' ? 'index.html' : path);
    let body = await readFile(f);
    if (path === '/main.js') body = wire(body.toString().replaceAll('\r\n', '\n'));
    a.setHeader('content-type', kinds[extname(f)] || 'text/plain'); a.end(body);
  } catch (e) { if (path === '/main.js') console.log(e.message); a.statusCode = 404; a.end(); }
}).listen(0);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const bad = [];
try {
  const page = await browser.newPage({ viewport: mode === 'check' ? { width: 1200, height: 700 } : { width: 1440, height: 810 } });
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/favicon|ReadPixels/.test(m.text() + m.location().url) && bad.push(m.text()));
  page.on('pageerror', (e) => bad.push(String(e)));
  const base = `http://localhost:${server.address().port}/`;
  if (mode === 'check') {
    await page.goto(base + 'tools/surface-preview.html');
    await page.waitForFunction(() => window.ready, null, { timeout: 20000 });
    const rows = await page.evaluate(() => check());
    console.table(rows.filter((r) => r.turn === 0));
    const wrong = rows.filter((r) => r.agree < 0.97 || r.metres < 0.85 || r.metres > 1.15);
    console.log(rows.length, 'checked,', wrong.length, 'wrong'); if (wrong.length) console.table(wrong);
    await page.evaluate(() => domes());
    await page.screenshot({ path: join(out, 'domes.png') });
  } else {
    await page.goto(base + '?manual');
    await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
    await page.evaluate(() => __game.carReady);
    await page.evaluate(() => { __game.begin(); __game.sim.x = 3.3; __game.keys.add('gas'); __game.run(3.4); });
    await page.addStyleTag({ content: '.hud,#pops,#sheet{display:none!important}' });
    await page.screenshot({ path: join(out, tag + '-drive.png') });
    const views = { road: [[1, 2.6, 7], [0, 0, -8]], house: [[-6, 4.5, -8], [-17, 2.5, -20]], trees: [[7, 3.2, -4], [16, 2, -16]], far: [[0, 7, 10], [0, 0, -60]] };
    for (const [name, [at, to]] of Object.entries(views)) {
      const url = await page.evaluate(([at, to]) => {
        const { THREE, scene, renderer } = __game, c = new THREE.PerspectiveCamera(45, 1440 / 810, 0.3, 420);
        c.position.set(...at); c.lookAt(...to); renderer.render(scene, c);
        return renderer.domElement.toDataURL('image/png');
      }, [at, to]);
      await writeFile(join(out, `${tag}-${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
    }
    // Shimmer: how much one spot of bare road flickers (0 to 255) while the road slides past, by distance
    console.log('flicker', JSON.stringify(await page.evaluate(() => {
      const { THREE, scene, camera, renderer } = __game, gl = renderer.getContext(), chunks = scene.children.filter((o) => o.visible && o.geometry?.attributes.surface && !o.userData.key);
      const out = {}, b = new Uint8Array(4), spots = [10, 20, 40, 60, 90, 130].map((d) => [d, new THREE.Vector3(0.6, 0.01, -d), []]);
      const c = new THREE.PerspectiveCamera(45, 1440 / 810, 0.3, 420); c.position.set(0, 7, 10); c.lookAt(0, 0, -60); c.updateMatrixWorld();
      for (let i = 0; i < 30; i++) {
        for (const o of chunks) o.position.z += 0.137;
        renderer.render(scene, c);
        for (const [, at, seen] of spots) { const p = at.clone().project(c); gl.readPixels(Math.round((p.x + 1) * 720), Math.round((p.y + 1) * 405), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); seen.push(b[0]); }
      }
      for (const o of chunks) o.position.z -= 30 * 0.137;
      for (const [d, , seen] of spots) { const m = seen.reduce((a, v) => a + v) / seen.length; out[d + ' m'] = +Math.sqrt(seen.reduce((a, v) => a + (v - m) ** 2, 0) / seen.length).toFixed(1); }
      return out;
    })));
    // Straight down on the join between two chunks
    const seam = await page.evaluate(() => {
      const { THREE, scene, renderer } = __game, c = new THREE.PerspectiveCamera(40, 1440 / 810, 0.3, 420);
      const z = Math.max(...scene.children.filter((o) => o.visible && o.geometry?.attributes.surface && !o.userData.key).map((o) => o.position.z).filter((z) => z < -10));
      c.position.set(-7, 30, z); c.rotation.x = -Math.PI / 2; renderer.render(scene, c);
      return renderer.domElement.toDataURL('image/png');
    });
    await writeFile(`${out}/${tag}-join.png`, Buffer.from(seam.split(',')[1], 'base64'));
    // Every kind of traffic in a row
    const url = await page.evaluate(() => {
      const { THREE, scene, renderer, sim } = __game, seen = new Set(), row = [];
      scene.traverse((o) => { if (o.isMesh && o.geometry.attributes.surface && !o.userData.key === false && !seen.has(o.userData.key)) { seen.add(o.userData.key); row.push(o); } });
      row.forEach((o, i) => { o.visible = true; o.position.set(-4.5 + (i % 4) * 3, 0, -4 - Math.floor(i / 4) * 7); o.rotation.y = 0.35; });
      const c = new THREE.PerspectiveCamera(42, 1440 / 810, 0.3, 420);
      c.position.set(-1, 4.6, 6); c.lookAt(0, 0.4, -5); renderer.render(scene, c);
      return renderer.domElement.toDataURL('image/png');
    });
    await writeFile(join(out, `${tag}-cars.png`), Buffer.from(url.split(',')[1], 'base64'));
    // Mean colour of the frame, to compare brightness
    console.log(tag, await page.evaluate(() => { __game.run(0); const g = document.createElement('canvas'); g.width = 144; g.height = 81; const x = g.getContext('2d'); x.drawImage(__game.renderer.domElement, 0, 0, 144, 81); const d = x.getImageData(0, 0, 144, 81).data, s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (const k of [0, 1, 2]) s[k] += d[i + k]; return { mean: s.map((v) => Math.round(v / 144 / 81)), triangles: __game.renderer.info.render.triangles }; }));
  }
} finally { await browser.close(); server.close(); }
console.log('problems:', bad);
