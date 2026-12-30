// Measures what one frame costs at 1920x912, in about a minute. Run nothing else on the graphics card meanwhile.
// node test/cost.mjs [places] [parts]    without a word it does both
// It first measures the same picture four times and stops when the times differ too much, because then
// another program is using the graphics card or the laptop is slowing itself down. FORCE=1 goes on anyway.
// QUALITY=low, medium, high or ultra picks the setting; medium is what integrated graphics get.
// Every part is switched on and off six times in turn and timed by the graphics card itself. "saves" is the middle
// result in milliseconds and "between" leaves out the best and the worst pair. If that range crosses 0, it is noise.
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, gpuName } from '../tools/browser.mjs';
const root = fileURLToPath(new URL('..', import.meta.url)), args = process.argv.slice(2), on = (p) => !args.length || args.includes(p);
const kinds = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2' };
const server = createServer(async (q, a) => {
  const path = new URL(q.url, 'http://x').pathname;
  try { const f = join(root, path === '/' ? 'index.html' : path), b = await readFile(f); a.setHeader('content-type', kinds[extname(f)] || 'text/plain'); a.end(b); } catch { a.statusCode = 404; a.end(); }
}).listen(0);
const browser = await launch(), bad = [];
// Before our own page draws anything: what do other programs take from the graphics cards, in percent? A constant load looks steady, so times alone cannot show it.
function others() {
  if (process.platform !== 'win32') return null;
  try {
    const ask = "$n = @{}; (Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage' -SampleInterval 1 -MaxSamples 3 -ErrorAction SilentlyContinue).CounterSamples | ForEach-Object { if ($_.InstanceName -match 'pid_(\\d+)_') { $n[$matches[1]] += $_.CookedValue / 3 } }; foreach ($k in $n.Keys) { if ($n[$k] -gt 3) { '{0} {1}' -f [math]::Round($n[$k]), (Get-Process -Id $k -ErrorAction SilentlyContinue).ProcessName } }; exit 0";
    return execFileSync('powershell', ['-NoProfile', '-Command', ask], { encoding: 'utf8', timeout: 30000 }).trim().split(/\r?\n/).filter(Boolean).map((l) => ({ percent: parseInt(l), name: l.replace(/^\S+ /, '') }));
  } catch { return null; }
}
try {
  const busy = others(), taken = (busy ?? []).reduce((n, o) => n + o.percent, 0);
  console.log({ otherPrograms: busy ?? 'could not be checked' });
  if (taken > 20 && !process.env.FORCE) { process.exitCode = 1; throw new Error(`Other programs use ${taken}% of the graphics card, so the times would be wrong. Close them and try again.`); }
  const page = await (await browser.newContext({ viewport: { width: 1536, height: 730 }, deviceScaleFactor: 1.25 })).newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && bad.push(m.text().slice(0, 300)));
  page.on('pageerror', (e) => bad.push(String(e)));
  await page.addInitScript(() => { let a = 7; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; });
  await page.goto(`http://localhost:${server.address().port}/?manual&quality=${process.env.QUALITY ?? 'medium'}`); // manual: the game draws only when asked
  await page.waitForFunction(() => window.__game, null, { timeout: 20000 });
  await page.evaluate(() => Promise.all([__game.carReady, __game.mapsReady]));
  await page.evaluate((night) => {
    const g = __game, { renderer, post, scenery, sim: s, world, look } = g, gl = renderer.getContext(), timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'), px = new Uint8Array(4);
    const sort = scenery.update; let fresh = false; scenery.update = (c) => { sort(c, fresh); fresh = false; }; // sort every fifth frame, as in the real game
    if (night) { g.setTime('night'); g.sky.setWeather(1, true); }
    g.begin();
    const crowd = s.cars.slice(0, 10), PLACES = { coast: ['coast'], town: ['avenue', 'downtown'], homes: ['street', 'homes'], highway: ['highway'], hills: ['country'] };
    const middle = (a, p = 0.5) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * p)];
    const go = (name) => {
      const [kind, area] = PLACES[name], e = world.edges.filter((q) => q.kind === kind && (!area || q.area === area)).sort((a, b) => b.len - a.len || a.id - b.id)[0], at = e.len * 0.4, c = world.along(e, at);
      Object.assign(s, { x: c.x, z: c.z, h: Math.atan2(-c.tx, -c.tz), vx: c.tx * 45, vz: c.tz * 45, speed: 45, ahead: 45, gas: 1, y: world.ground(c.x, c.z) });
      s.cars = crowd; crowd.forEach((o, i) => { const way = i % 2 ? 1 : -1, p = world.along(e, Math.min(e.len - 2, at + 9 + i * 7)), k = e.half * 0.5 * way; o.x = p.x - p.tz * k; o.z = p.z + p.tx * k; o.y = world.ground(o.x, o.z); o.h = Math.atan2(-p.tx * way, -p.tz * way); });
      look.view = 0; look.snap = true; fresh = true; g.draw(0.016); look.wide = 21 * (45 / 74) ** 1.4 + 1.5;
    };
    // wall: until the picture is really finished. gpu: what the graphics card says. cpu: the time our own code took.
    const block = async (count = 36) => {
      const wall = [], cpu = [], asked = [];
      for (let i = 0; i < count; i++) {
        const q = timer && gl.createQuery(), t = performance.now();
        if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
        g.draw(0.016); const sent = performance.now();
        if (q) gl.endQuery(timer.TIME_ELAPSED_EXT);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (i > 7) { wall.push(performance.now() - t); cpu.push(sent - t); if (q) asked.push(q); } else if (q) gl.deleteQuery(q);
      }
      const gpu = [];
      for (let tries = 0; asked.length && tries < 40; tries++) {
        await new Promise((r) => setTimeout(r, 5));
        while (asked.length && gl.getQueryParameter(asked[0], gl.QUERY_RESULT_AVAILABLE)) { const q = asked.shift(); gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); }
      }
      if (timer && gl.getParameter(timer.GPU_DISJOINT_EXT)) return block(count);
      return { wall, cpu, gpu };
    };
    const full = [post.main.width, post.main.height];
    const samples = (n) => { post.main.samples = n; post.main.dispose(); }, usual = post.main.samples;
    const now = [post.main.texture.format, post.main.texture.type], format = (old) => { [post.main.texture.format, post.main.texture.type] = old ? [g.THREE.RGBAFormat, g.THREE.HalfFloatType] : now; post.main.dispose(); };
    const smooth = (n) => (post.smoothing ? post.smoothing(n) : samples(n ?? usual));
    const PARTS = {
      same: [() => {}, () => {}], // nothing changed: shows how far the numbers can be trusted
      noEdgeSmoothing: [() => samples(0), () => samples(usual)],
      smoothingInFinalPass: [() => smooth(0), () => smooth(null)],
      fourTimesSmoothing: [() => samples(4), () => samples(usual)],
      sixteenBitColour: [() => format(true), () => format(false)],
      noShadowPass: [() => { renderer.shadowMap.autoUpdate = false; }, () => { renderer.shadowMap.autoUpdate = true; }],
      noGrass: [() => { scenery.grass.visible = false; }, () => { scenery.grass.visible = true; }],
      scale85: [() => post.size(Math.round(full[0] * 0.85), Math.round(full[1] * 0.85), post.ratio), () => post.size(...full, post.ratio)],
    };
    window.__cost = {
      parts: Object.keys(PARTS), usual,
      async warm() { const end = performance.now() + 4000; while (performance.now() < end) for (const p in PLACES) { go(p); await block(12); } },
      async steady() { // spread: slowest against fastest of four equal blocks, in percent
        const ms = []; for (let k = 0; k < 4; k++) { go('town'); const b = await block(30); ms.push(middle(b.gpu.length ? b.gpu : b.wall)); }
        return { town: ms.map((v) => +v.toFixed(1)), spread: Math.round((Math.max(...ms) / Math.min(...ms) - 1) * 100) };
      },
      async place(name) {
        const a = { wall: [], cpu: [], gpu: [] };
        for (let k = 0; k < 3; k++) { go(name); const b = await block(); for (const key in a) a[key].push(...b[key]); }
        const f = (v) => +v.toFixed(1), i = renderer.info.render;
        return { wall: f(middle(a.wall)), wall90: f(middle(a.wall, 0.9)), gpu: a.gpu.length ? f(middle(a.gpu)) : null, cpu: f(middle(a.cpu)), calls: i.calls, triangles: i.triangles };
      },
      async part(name) {
        const [change, undo] = PARTS[name], pairs = [], both = { normal: [], changed: [] };
        go('town');
        for (let k = 0; k < 6; k++) { // normal first, then changed first, and so on
          const t = {};
          for (const changed of k % 2 ? [true, false] : [false, true]) { if (changed) change(); const b = await block(20); t[changed] = middle(b.gpu.length ? b.gpu : b.wall); both[changed ? 'changed' : 'normal'].push(t[changed]); if (changed) undo(); }
          pairs.push(t.false - t.true);
        }
        const f = (v) => +v.toFixed(1), sorted = [...pairs].sort((a, b) => a - b);
        return { saves: f((sorted[2] + sorted[3]) / 2), between: [f(sorted[1]), f(sorted[4])], normal: f(middle(both.normal)), changed: f(middle(both.changed)) };
      },
    };
  }, !!process.env.NIGHT);
  console.log({ gpu: await gpuName(page), size: await page.evaluate(() => [__game.post.main.width, __game.post.main.height, `${__cost.usual}x smoothing`].join(' ')) });
  await page.evaluate(() => __cost.warm());
  const check = await page.evaluate(() => __cost.steady()), steady = check.spread <= 10;
  console.log({ steady, ...check });
  if (!steady) { if (!process.env.FORCE) process.exitCode = 1; console.log('These times cannot be trusted. Close other programs that use the graphics card, such as browser tabs with video or 3D, and try again.'); }
  if (steady || process.env.FORCE) {
  if (on('places')) for (const p of ['coast', 'town', 'homes', 'highway', 'hills']) console.log(p, await page.evaluate((n) => __cost.place(n), p));
  if (on('parts')) for (const p of await page.evaluate(() => __cost.parts)) console.log(p, await page.evaluate((n) => __cost.part(n), p));
  }
  console.log({ problems: [...new Set(bad)] });
} finally { await browser.close(); server.close(); }
