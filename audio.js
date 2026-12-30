// All sound, made in code. The noises are written into buffers once, then looped or played.
// createSound(ctx) builds everything on any AudioContext, so test scripts can render it offline.
// The rest of the file is the one instance the game uses, with the rules for starting and falling silent.

const SR = 48000, TAU = Math.PI * 2;
export const IDLE = 900, LIMIT = 7600;
const CYCLES = 64; // engine cycles (two turns of the crank, six firings) in one loop
// The same engine at three sizes. A small loop played fast would lose the low revs' detail, a big one would alias.
const BANDS = [4096, 2048, 1024].map((size) => ({ size, rpm: (120 * SR) / size }));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const num = (v, d) => { const n = Number(v ?? d); return Number.isFinite(n) ? n : d; };

/* ---------- Writing the noises into buffers ---------- */
function dice(seed) { // repeatable random numbers from -1 to 1
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1; };
}
function buffer(length, channels, fill) {
  const all = Array.from({ length: channels }, () => new Float32Array(Math.round(length)));
  fill(...all);
  return all;
}
// Noise without a seam: the filter runs around the loop once before anything is kept.
function ring(n, hz, rnd) {
  const a = new Float32Array(n), k = 1 - Math.exp((-TAU * hz) / SR);
  for (let i = 0; i < n; i++) a[i] = rnd();
  let v = 0, sum = 0;
  for (let i = 0; i < n; i++) v += (a[i] - v) * k;
  for (let i = 0; i < n; i++) { v += (a[i] - v) * k; a[i] = v; sum += v * v; }
  const g = 1 / Math.sqrt(sum / n || 1);
  for (let i = 0; i < n; i++) a[i] *= g;
  return a;
}
function level(d, peak) {
  let m = 0;
  for (const v of d) m = Math.max(m, Math.abs(v));
  for (let i = 0; i < d.length; i++) d[i] *= peak / (m || 1);
}
// Adds a noise burst: sharp start, exponential end, between two cut offs. `wrap` carries it over the end of a loop.
function burst(d, at, amp, fade, low, high, rnd, wrap = false) {
  const a = 1 - Math.exp((-TAU * high) / SR), b = 1 - Math.exp((-TAU * low) / SR), n = Math.round(fade * 7 * SR), s = Math.round(at * SR);
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) {
    x += (rnd() - x) * a; y += (x - y) * b;
    const j = wrap ? (s + i) % d.length : s + i;
    if (j >= d.length) break;
    d[j] += (x - y) * amp * Math.min(1, i / 24) * Math.exp(-i / (fade * SR));
  }
}
// Adds a tone that falls from one pitch to another and fades.
function tone(d, at, from, to, amp, fade, glide = fade, attack = 0.002) {
  const n = Math.round(fade * 7 * SR), s = Math.round(at * SR);
  let p = 0;
  for (let i = 0; i < n && s + i < d.length; i++) {
    const t = i / SR;
    p += (TAU * (to + (from - to) * Math.exp(-t / glide))) / SR;
    d[s + i] += Math.sin(p) * amp * Math.min(1, t / attack) * Math.exp(-t / fade);
  }
}
const bell = (d, at, hz, amp, fade) => { tone(d, at, hz, hz, amp, fade, 1, 0.006); tone(d, at, hz * 2, hz * 2, amp * 0.3, fade * 0.6, 1, 0.006); tone(d, at, hz * 3.01, hz * 3.01, amp * 0.1, fade * 0.3, 1, 0.006); };
function finish(d, peak) { // soft edges, then the wished peak
  for (let i = 0, n = 0.02 * SR; i < n; i++) d[d.length - 1 - i] *= i / n;
  level(d, peak);
}

// Six pressure pulses per cycle. The two sides of a flat six take turns and have their own exhaust,
// so they differ a little: that gives the half orders under the main note. Each side leans to its own ear.
function engineLoop(size, { soft, wide, sharp, edge, back, uneven, hiss, seed }) {
  return buffer(size * CYCLES, 2, (L, R) => {
    const vary = dice(seed), rnd = dice(seed + size), total = L.length;
    const cylinder = [0.09, -0.08, -0.04, 0.05, -0.1, 0.06];
    const pulse = new Float32Array(Math.round(size * 0.4)), spray = new Float32Array(Math.round(size * 0.16));
    const hump = (x, a) => (x / a) * Math.exp(1 - x / a);
    for (let i = 0; i < pulse.length; i++) {
      const x = i / size;
      if (i < spray.length) spray[i] = hiss * hump(x, 0.02);
      pulse[i] = soft * hump(x, wide) + sharp * (hump(x, edge) - back * hump(Math.max(0, x - 0.02), edge * 2)); // the last part is the echo from the end of the pipe
    }
    const damp = 1 - Math.exp((-TAU * 7000) / SR);
    for (let f = 0; f < CYCLES * 6; f++) { // the random numbers per firing are the same for each size, so sizes blend in step
      const side = f % 2, amp = (1 + cylinder[f % 6] + uneven * vary()) * (side ? 0.88 : 1.08);
      const start = Math.round((f / 6 + side * 0.007 + uneven * 0.02 * vary()) * size), l = amp * (side ? 0.72 : 1), r = amp * (side ? 1 : 0.72);
      let n = 0;
      for (let i = 0; i < pulse.length; i++) {
        let v = pulse[i], j = start + i;
        if (j < 0) j += total; else if (j >= total) j -= total;
        if (i < spray.length) { n += (rnd() - n) * damp; v += n * spray[i]; }
        L[j] += v * l; R[j] += v * r;
      }
    }
    for (const d of [L, R]) {
      let mean = 0;
      for (const v of d) mean += v;
      mean /= total;
      for (let i = 0; i < total; i++) d[i] = (d[i] - mean) * 0.5;
    }
  });
}
// Rubber on asphalt: two wandering notes with overtones, roughened by noise.
function squealLoop() {
  return buffer(SR * 4, 1, (d) => {
    const rnd = dice(41), n = d.length, scrub = ring(n, 2600, rnd), dull = ring(n, 500, rnd);
    for (const [hz, amp] of [[760, 1], [823, 0.6]]) {
      const drift = ring(n, 3, rnd), shake = ring(n, 90, rnd), swell = ring(n, 9, rnd);
      let mean = 0;
      for (let i = 0; i < n; i++) mean += drift[i] / n;
      for (let i = 0, p = 0; i < n; i++) {
        p += (TAU * hz * (1 + 0.022 * (drift[i] - mean))) / SR; // the drift averages out, so the phase meets itself
        const q = p + 0.45 * shake[i];
        d[i] += amp * (0.75 + 0.22 * clamp(swell[i], -2, 2)) * (Math.sin(q) + 0.5 * Math.sin(2 * q + 1) + 0.33 * Math.sin(3 * q + 2) + 0.16 * Math.sin(4 * q) + 0.1 * Math.sin(5 * q));
      }
    }
    for (let i = 0; i < n; i++) d[i] += 0.38 * (scrub[i] - 0.6 * dull[i]);
    level(d, 0.9);
  });
}
const sprinkle = (seconds, channels, seed, peak, add) => buffer(SR * seconds, channels, (...ds) => { ds.forEach((d, i) => { add(d, dice(seed + i)); level(d, peak); }); });
const make = (seconds, peak, add) => buffer(SR * seconds, 1, (d) => { add(d, dice(Math.round(seconds * 977))); finish(d, peak); });

const LOAD = { soft: 0.7, wide: 0.015, sharp: 1, edge: 0.003, back: 0.3, uneven: 0.05, hiss: 1.5, seed: 11 }, LIFT = { soft: 0.8, wide: 0.018, sharp: 0.5, edge: 0.005, back: 0.4, uneven: 0.24, hiss: 0.7, seed: 23 };
const RECIPES = {
  load0: () => engineLoop(BANDS[0].size, LOAD), load1: () => engineLoop(BANDS[1].size, LOAD), load2: () => engineLoop(BANDS[2].size, LOAD),
  lift0: () => engineLoop(BANDS[0].size, LIFT), lift1: () => engineLoop(BANDS[1].size, LIFT), lift2: () => engineLoop(BANDS[2].size, LIFT),
  white: () => sprinkle(4, 2, 5, 0.9, (d, rnd) => { for (let i = 0; i < d.length; i++) d[i] = rnd(); }),
  // Breath of the intake: noise that pulses with the firings
  breath: () => buffer(BANDS[1].size * 37, 1, (d) => {
    const n = ring(d.length, 9000, dice(7));
    for (let i = 0; i < d.length; i++) { const x = ((i * 6) / BANDS[1].size) % 1; d[i] = n[i] * 0.2 * (0.25 + 1.2 * Math.sin(Math.PI * x) ** 3); }
  }),
  squeal: squealLoop,
  // Grass and sand: many small knocks on top of soft noise
  loose: () => sprinkle(4, 2, 61, 0.9, (d, rnd) => {
    const bed = ring(d.length, 1500, rnd);
    for (let i = 0; i < d.length; i++) d[i] = bed[i] * 0.05;
    for (let i = 0; i < 480; i++) burst(d, (rnd() + 1) * 2, 0.2 + 0.9 * rnd() ** 4, 0.004 + 0.012 * Math.abs(rnd()), 150, 5000, rnd, true);
  }),
  crackle: () => sprinkle(6, 2, 71, 0.9, (d, rnd) => {
    for (let c = 0; c < 26; c++) {
      let t = (rnd() + 1) * 3;
      for (let i = 0; i < 1 + Math.abs(rnd()) * 5; i++) { burst(d, t % 6, 0.25 + 0.75 * Math.abs(rnd()), 0.006 + 0.012 * Math.abs(rnd()), 90, 1800, rnd, true); t += 0.02 + 0.05 * Math.abs(rnd()); }
    }
  }),
  drops: () => sprinkle(5, 2, 83, 0.9, (d, rnd) => {
    for (let i = 0; i < 1300; i++) burst(d, (rnd() + 1) * 2.5, 0.08 + 0.9 * Math.abs(rnd()) ** 5, 0.0012 + 0.004 * Math.abs(rnd()), 500, 5500, rnd, true);
  }),
  metal: () => buffer(SR * 3, 1, (d) => { // for scraping: noise that rings a few body panels
    const rnd = dice(91), n = ring(d.length, 5000, rnd), chatter = ring(d.length, 45, rnd);
    for (const [hz, q] of [[430, 9], [1130, 14], [1870, 18], [2950, 16]]) {
      const w = (TAU * hz) / SR, al = Math.sin(w) / (2 * q), a0 = 1 + al, b = al / a0, a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - al) / a0;
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let lap = 0; lap < 2; lap++) for (let i = 0; i < d.length; i++) {
        const x = n[i] * (0.5 + 0.5 * Math.abs(chatter[i])), y = b * (x - x2) - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x; y2 = y1; y1 = y;
        if (lap) d[i] += y * 2;
      }
    }
    for (let i = 0; i < d.length; i++) d[i] += n[i] * 0.12;
    level(d, 0.9);
  }),
  crash: () => make(1.5, 0.95, (d, rnd) => {
    tone(d, 0, 105, 42, 1.5, 0.11, 0.05); burst(d, 0, 3.2, 0.05, 80, 2600, rnd);
    for (let i = 0; i < 16; i++) burst(d, 0.01 + 0.3 * Math.abs(rnd()) ** 1.6, 0.6 + 1.4 * Math.abs(rnd()), 0.012 + 0.03 * Math.abs(rnd()), 200, 1500 + 2500 * Math.abs(rnd()), rnd);
    for (let i = 0; i < 16; i++) { const hz = 190 * 1.22 ** i * (1 + 0.06 * rnd()); tone(d, 0.004 * Math.abs(rnd()), hz * 1.02, hz, 0.34 / (1 + i * 0.12), 0.04 + 0.16 * Math.abs(rnd()), 0.05); }
    for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * 1.1);
    for (let i = 0; i < 34; i++) burst(d, 0.08 + 0.85 * Math.abs(rnd()) ** 1.5, 0.3 * Math.abs(rnd()), 0.004 + 0.01 * Math.abs(rnd()), 2200, 8000, rnd); // glass
  }),
  land: () => make(0.7, 0.9, (d, rnd) => {
    for (const [t, a] of [[0, 1], [0.055, 0.7]]) { tone(d, t, 120, 46, a, 0.07, 0.03); burst(d, t, a * 1.1, 0.03, 60, 700, rnd); burst(d, t, a * 0.25, 0.012, 900, 3000, rnd); }
    tone(d, 0.03, 340, 310, 0.12, 0.05);
  }),
  kerb: () => make(0.4, 0.9, (d, rnd) => {
    for (const [t, a] of [[0, 1], [0.012, 0.4], [0.085, 0.8], [0.099, 0.3]]) { tone(d, t, 170, 78, a, 0.025, 0.02); burst(d, t, a * 0.9, 0.012, 150, 1500, rnd); }
  }),
  splash: () => make(1.9, 0.9, (d, rnd) => {
    tone(d, 0, 90, 40, 0.5, 0.09);
    const n = ring(d.length, 7000, rnd);
    for (let i = 0, y = 0; i < d.length; i++) { // spray that gets duller as it falls
      const t = i / SR; y += (n[i] - y) * (1 - Math.exp((-TAU * (500 + 5500 * Math.exp(-t * 3.2))) / SR));
      d[i] += y * 0.42 * Math.min(1, t / 0.012) * (0.75 * Math.exp(-t * 6) + 0.4 * Math.exp(-t * 2.4));
    }
    for (let i = 0; i < 26; i++) { const hz = 380 + 700 * Math.abs(rnd()); tone(d, 0.18 + 1.1 * Math.abs(rnd()), hz, hz * 1.5, 0.09, 0.018, 0.03); } // bubbles
  }),
  close: () => make(0.75, 0.9, (d, rnd) => { // air and tires of the other car, falling in pitch as it goes by
    const n = ring(d.length, 9000, rnd);
    for (let i = 0, x = 0, y = 0, p = 0; i < d.length; i++) {
      const t = i / SR, by = Math.exp(-(((t - 0.17) / (t < 0.17 ? 0.07 : 0.17)) ** 2)), pass = 1 / (1 + Math.exp((t - 0.17) / 0.04));
      x += (n[i] - x) * (1 - Math.exp((-TAU * (700 + 1500 * pass)) / SR)); y += (x - y) * 0.03;
      p += (TAU * (118 + 52 * pass)) / SR;
      d[i] = by * ((x - y) * 0.8 + 0.22 * Math.sin(p) + 0.12 * Math.sin(2 * p) + 0.08 * Math.sin(3 * p));
    }
  }),
  chime: () => make(0.5, 0.9, (d) => { bell(d, 0, 880, 0.5, 0.08); bell(d, 0.07, 1318.5, 0.5, 0.1); }),
  pickup: () => make(1.1, 0.9, (d) => { bell(d, 0, 523.3, 0.6, 0.11); bell(d, 0.085, 784, 0.6, 0.12); bell(d, 0.17, 1046.5, 0.7, 0.2); }),
  over: () => make(2, 0.9, (d) => { [[0, 392, 0.2], [0.2, 311.1, 0.22], [0.42, 233.1, 0.38]].forEach(([t, hz, fade]) => { bell(d, t, hz, 0.6, fade); tone(d, t, hz / 2, hz / 2, 0.35, fade, 1, 0.01); }); }),
};
const raw = {}, baked = {}; // samples from the worker, and the finished buffers
function get(name) {
  if (!baked[name]) {
    const all = raw[name] ?? RECIPES[name](), b = new AudioBuffer({ length: all[0].length, numberOfChannels: all.length, sampleRate: SR });
    all.forEach((d, i) => b.copyToChannel(d, i));
    baked[name] = b; delete raw[name];
  }
  return baked[name];
}

/* ---------- The graph ---------- */
export function createSound(ctx, destination = ctx.destination) {
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filter = (type, hz, q, to, db = 0) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; f.gain.value = db; f.connect(to); return f; };
  const loop = (name, to, rate = 1) => { const n = ctx.createBufferSource(); n.buffer = get(name); n.loop = true; n.playbackRate.value = rate; n.connect(to); n.start(); return n; };
  // Moves a value smoothly, and leaves it alone when the change is too small to hear.
  const knob = (param, tau, step = 0.006) => { let last = param.value; return (v) => { if (Math.abs(v - last) <= Math.abs(last) * step + 1e-5) return; last = v; param.setTargetAtTime(v, ctx.currentTime, tau); }; };

  // Everything goes through a limiter. The last curve is straight up to 0.7 and then bends, so nothing can clip.
  const bend = ctx.createWaveShaper(), curve = new Float32Array(2049);
  for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25)); }
  bend.curve = curve; bend.connect(destination);
  const half = gain(0.5, bend), squeeze = ctx.createDynamicsCompressor();
  squeeze.threshold.value = -9; squeeze.knee.value = 8; squeeze.ratio.value = 8; squeeze.attack.value = 0.002; squeeze.release.value = 0.18;
  squeeze.connect(half);
  const master = gain(1, squeeze), loops = gain(0, master), shots = gain(1, master), bells = gain(1, master);
  const setMaster = knob(master.gain, 0.02), setLoops = knob(loops.gain, 0.025), setShots = knob(shots.gain, 0.025), setBells = knob(bells.gain, 0.025);

  // Engine: loops, load and lift side by side, then the resonances of pipes and body, which stay put while the pitch moves
  const engine = gain(0, loops);
  const body = filter('highpass', 38, 0.7, filter('peaking', 165, 0.9, filter('peaking', 350, 1.3, filter('peaking', 1150, 1, filter('highshelf', 5200, 0.7, engine, -7), 3), 4), 4));
  const openCut = filter('lowpass', 900, 0.6, body), shutCut = filter('lowpass', 600, 0.6, body);
  const loadBus = gain(0, openCut), liftBus = gain(0, shutCut);
  const revs = ctx.createConstantSource(); revs.offset.value = IDLE; revs.start(); // one value turns all engine loops, so they stay in step
  const turn = (name, rpm, to) => { const n = loop(name, to, 0), k = gain(1 / rpm); revs.connect(k); k.connect(n.playbackRate); };
  const bands = BANDS.map(({ rpm }, i) => { const a = gain(0, loadBus), b = gain(0, liftBus); turn('load' + i, rpm, a); turn('lift' + i, rpm, b); return [knob(a.gain, 0.04), knob(b.gain, 0.04)]; });
  const intakeGain = gain(0, engine), intake = filter('bandpass', 900, 0.9, intakeGain); turn('breath', BANDS[1].rpm, intake);
  const crackle = gain(0, loops); loop('crackle', crackle);

  // Tires, wind and rain
  const squeal = [0, 1].map((rear) => { const g = gain(0, loops), f = filter('lowpass', 4200, 0.5, g), n = loop('squeal', f, rear ? 0.85 : 1.05); return { gain: knob(g.gain, 0.05), rate: knob(n.playbackRate, 0.09) }; });
  const roadGain = gain(0, loops), road = filter('lowpass', 500, 0.5, filter('highpass', 70, 0.6, roadGain)); loop('white', road, 0.83);
  const looseGain = gain(0, loops), loose = filter('lowpass', 900, 0.5, looseGain), looseLoop = loop('loose', loose);
  const hissGain = gain(0, loops); loop('white', filter('bandpass', 4300, 0.55, hissGain), 0.97);
  const windGain = gain(0, loops), wind = filter('bandpass', 350, 0.5, windGain); loop('white', wind, 0.71);
  const rainGain = gain(0, loops); loop('drops', rainGain);
  const scrapeGain = gain(0, shots); loop('metal', scrapeGain);

  const set = {
    revs: knob(revs.offset, 0.025, 0.001), engine: knob(engine.gain, 0.022), load: knob(loadBus.gain, 0.035), lift: knob(liftBus.gain, 0.05), openCut: knob(openCut.frequency, 0.05), shutCut: knob(shutCut.frequency, 0.05),
    intake: knob(intakeGain.gain, 0.05), intakeHz: knob(intake.frequency, 0.05), crackle: knob(crackle.gain, 0.04),
    road: knob(roadGain.gain, 0.08), roadHz: knob(road.frequency, 0.1), loose: knob(looseGain.gain, 0.08), looseHz: knob(loose.frequency, 0.1), looseRate: knob(looseLoop.playbackRate, 0.15),
    hiss: knob(hissGain.gain, 0.1), wind: knob(windGain.gain, 0.12), windHz: knob(wind.frequency, 0.12), rain: knob(rainGain.gain, 0.3),
  };

  let gear = 1, dip = 0, blip = 0, pops = 0, pulled = 0, clock = 0, shifting = false;
  function frame(s, dt = 1 / 60) {
    const on = !!s?.on;
    setLoops(on ? 1 : 0); setShots(on ? 1 : 0);
    if (!on) return;
    dt = clamp(num(dt, 1 / 60), 0, 0.1); clock += dt;
    const rpm = clamp(num(s.rpm, IDLE), 0, 9000), speed = Math.abs(num(s.speed, 0)), rain = clamp(num(s.rain, 0), 0, 1), g = num(s.gear, 1);
    const flying = num(s.air, 0) > 0.06, down = flying ? 0 : 1, paved = s.surface ? s.surface === 'road' : s.onRoad !== false, sand = s.surface === 'sand';
    let load = clamp(num(s.load, num(s.gas, 0)), 0, 1);

    // A shift up lets go for a moment and comes back with a small push. A shift down is a tap on the gas.
    if (g !== gear) { if (g > gear && gear > 0) dip = Math.max(dip, 0.07); else if (g > 0 && g < gear) blip = 1; gear = g; }
    const cut = (num(s.shift, 0) > 0 || dip > 0) && blip < 0.3;
    if (shifting && !cut) { pops = Math.max(pops, 0.35); blip = Math.max(blip, 0.25); }
    shifting = cut; dip -= dt; blip *= Math.exp(-dt / 0.09);
    if (cut) load *= 0.15;
    load = Math.max(load, Math.min(0.8, blip));
    // Crackle: strongest just after the foot comes off at high revs
    if (!cut) { if (load < 0.2 && pulled > 0.45 && rpm > 3200) pops = 1; pulled += (load - pulled) * (1 - Math.exp(-dt / 0.12)); if (load < 0.2) pulled = Math.min(pulled, 0.45); }
    pops *= Math.exp(-dt / 0.9);

    const n = clamp((rpm - IDLE) / (LIMIT - IDLE), 0, 1.1), heard = rpm * (1 + 0.07 * blip) + (n < 0.03 ? 9 * Math.sin(clock * 5.1) + 6 * Math.sin(clock * 8.7) : 0);
    const up1 = ease(1700, 2700, rpm), up2 = ease(4000, 5600, rpm), mix = [1 - up1, up1 * (1 - up2), up2], open = load ** 0.7;
    set.revs(heard * clamp(num(s.note, 1), 0.5, 2)); // each car has its own voice
    for (let i = 0; i < 3; i++) { bands[i][0](mix[i]); bands[i][1](mix[i]); }
    set.engine((cut ? 0.55 : 1 + 0.12 * blip) * ease(150, 650, rpm) * (0.2 + 0.11 * n) * (0.62 + 0.38 * open));
    set.load(0.12 + 0.88 * open); set.lift(0.85 * (1 - 0.8 * open));
    set.openCut(650 + 900 * n + open * (900 + 4200 * n)); set.shutCut(520 + 1300 * n);
    set.intake(open * (0.1 + 0.75 * n)); set.intakeHz(700 + 1500 * n);
    set.crackle(load < 0.25 || cut ? 0.3 * pops * ease(2200, 4200, rpm) + 0.02 * ease(3000, 5000, rpm) : 0);

    const slip = [clamp(num(s.slipF, 0), 0, 1), clamp(num(s.slipR, 0), 0, 1)], most = Math.max(slip[0], slip[1]), moving = ease(1.5, 7, speed);
    for (let i = 0; i < 2; i++) { // the rear is lower, a pushed tire sings lower, a fast one higher
      squeal[i].gain(0.3 * ease(0.1, 0.95, slip[i]) * moving * down * (paved ? 1 : 0) * (1 - 0.8 * rain));
      squeal[i].rate((i ? 0.8 : 1) * (0.88 + 0.0045 * Math.min(speed, 60) + 0.12 * slip[i] - 0.1 * load * i));
    }
    const v = Math.min(1.2, speed / 70), roll = Math.sqrt(v) * moving;
    set.road(paved ? down * roll * (0.23 + 0.03 * v + 0.2 * most) : 0); set.roadHz(260 + 900 * v + 500 * most);
    set.loose(paved ? 0 : down * ease(0.5, 14, speed) * (sand ? 0.62 : 1.1) * (0.55 + 0.45 * most + 0.5 * v)); set.looseHz(sand ? 2600 + 2600 * v : 550 + 1300 * v); set.looseRate((sand ? 1.15 : 0.7) + 0.7 * v);
    set.hiss(down * rain * roll * (paved ? 0.15 : 0.05) * (0.45 + v + 0.6 * most));
    const gust = 1 + 0.12 * Math.sin(clock * 1.3) + 0.09 * Math.sin(clock * 2.9 + 1);
    set.wind(gust * v * v * (flying ? 0.21 : 0.13)); set.windHz((260 + 620 * v) * (flying ? 1.25 : 1) * (0.9 + 0.1 * gust));
    set.rain(rain * (0.25 + 0.15 * v));
  }

  const lately = {};
  function play(name, loud, { rate = 1, to = shots, rest = 0.05 } = {}) {
    const t = ctx.currentTime, was = lately[name];
    if (was && t - was.t < rest && loud <= was.loud * 1.3) return; // the same event twice in a row is one sound
    lately[name] = { t, loud };
    const n = ctx.createBufferSource(), g = gain(loud, to);
    n.buffer = get(name); n.playbackRate.value = rate; n.connect(g); n.onended = () => g.disconnect(); n.start(t);
  }
  const vary = (by) => 1 + by * (Math.random() * 2 - 1);
  return {
    frame, master: setMaster,
    quiet() { setLoops(0); setShots(0); },
    ring(on) { setBells(on ? 1 : 0); },
    // force is in m/s where the game has it, and 0 to 1 for landings
    crash: (force = 14) => { const k = ease(4, 26, force); play('crash', 0.5 + 0.5 * k, { rate: vary(0.08) * (1.12 - 0.2 * k), rest: 0.18 }); },
    scrape(force = 6) { // one loop that is pushed open, so a long scrape is one sound
      const t = ctx.currentTime, g = scrapeGain.gain;
      g.cancelScheduledValues(t); g.setTargetAtTime(0.16 + 0.26 * clamp(force / 9, 0, 1), t, 0.012); g.setTargetAtTime(0, t + 0.09, 0.055);
    },
    thud: (k = 0.6) => play('land', 0.25 + 0.6 * clamp(k, 0, 1), { rate: vary(0.05) * (1.15 - 0.25 * clamp(k, 0, 1)), rest: 0.12 }),
    kerb: (force = 0.5) => play('kerb', 0.18 + 0.32 * clamp(force, 0, 1), { rate: vary(0.1), rest: 0.09 }),
    splash: () => play('splash', 0.75, { rate: vary(0.05), rest: 0.3 }),
    close: () => { play('close', 0.42, { rate: vary(0.08) }); play('chime', 0.07, { to: bells }); },
    pickup: () => play('pickup', 0.24, { to: bells }),
    over: () => play('over', 0.3, { to: bells }),
  };
}

/* ---------- The one instance of the game ---------- */
const page = globalThis.document, LOUD = 0.85;
let ctx = null, sound = null, sleep = 0;
export let muted = false;
const live = () => (sound && ctx.state === 'running' && !page?.hidden ? sound : null);

// Call this from a click, key or touch: browsers allow sound only then.
export function wake() {
  if (page?.hidden) return;
  if (!ctx) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    sound = createSound(ctx);
    sound.master(muted ? 0 : LOUD);
  }
  clearTimeout(sleep); sound.ring(true);
  ctx.resume()?.catch?.(() => {});
}
// No frames run in a hidden tab, so the sound has to stop from here.
page?.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  clearTimeout(sleep);
  if (page.hidden) { sound.quiet(); sound.ring(false); sleep = setTimeout(() => ctx.suspend(), 250); }
  else { sound.ring(true); ctx.resume()?.catch?.(() => {}); } // the loops stay shut until the next frame that is on
});
export function toggle() { muted = !muted; sound?.master(muted ? 0 : LOUD); return muted; }
export const frame = (state, dt) => live()?.frame(state, dt);
export const quiet = () => sound?.quiet();

// Writing the buffers takes about half a second. This file starts itself again as a worker to do it,
// so neither the first picture nor the first click waits. What is not ready at the click is written then.
const WORKER = 'overtake-sound';
if (!page && globalThis.WorkerGlobalScope && globalThis.name === WORKER) {
  for (const name in RECIPES) { const all = RECIPES[name](); postMessage([name, all], all.map((d) => d.buffer)); }
  postMessage(null);
} else if (page && globalThis.Worker) {
  try {
    const w = new Worker(new URL('./audio.js', import.meta.url), { type: 'module', name: WORKER });
    w.onmessage = ({ data }) => { if (!data) w.terminate(); else if (!baked[data[0]]) raw[data[0]] = data[1]; };
    w.onerror = () => w.terminate();
  } catch { /* no worker: wake() writes them */ }
}

export const crash = (force) => live()?.crash(force);
export const scrape = (force) => live()?.scrape(force);
export const thud = (k) => live()?.thud(k);
export const kerb = (force) => live()?.kerb(force);
export const splash = () => live()?.splash();
export const close = () => live()?.close();
export const pickup = () => live()?.pickup();
export const over = () => live()?.over();

/* ---------- Older calls: speed and gas only, so the gears are guessed here ---------- */
const TOPS = [16, 27, 39, 51, 63, 78], old = { rpm: IDLE, gear: 1, shift: 0, load: 0, gas: 0, speed: 0, slipF: 0, slipR: 0, surface: 'road', onRoad: true, air: 0, rain: 0, on: false };
let oldTime = 0;
export function drive(speed, boosting, on) {
  if (!live()) return;
  const dt = clamp(ctx.currentTime - oldTime, 0, 0.1), at = (g) => (speed / TOPS[g - 1]) * LIMIT; oldTime = ctx.currentTime;
  old.shift = Math.max(0, old.shift - dt);
  if (!old.shift) {
    if (old.gear < 6 && at(old.gear) > 7100) { old.gear++; old.shift = 0.14; }
    else if (old.gear > 1 && at(old.gear - 1) < 5200) { old.gear--; old.shift = 0.1; }
  }
  old.load += ((boosting ? 1 : 0) - old.load) * (1 - Math.exp(-dt / 0.06)); old.gas = old.load;
  old.rpm += (Math.max(IDLE + (old.gear === 1 ? 2100 * old.load : 0), at(old.gear)) - old.rpm) * (1 - Math.exp(-dt / 0.05));
  old.slipF *= Math.exp(-dt / 0.15); old.slipR *= Math.exp(-dt / 0.15);
  old.speed = speed; old.on = on;
  sound.frame(old, dt);
}
export const skid = (k) => { old.slipR = Math.max(old.slipR, k); old.slipF = Math.max(old.slipF, k * 0.5); };
