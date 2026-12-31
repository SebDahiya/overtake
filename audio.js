// All sound, made in code. The engines are worked out live in engines.js, on the audio thread.
// The other noises are written into buffers once, then looped or played.
// createSound(ctx) builds everything on any AudioContext, so test scripts can render it offline.
// The rest of the file is the one instance the game uses, with the rules for starting and falling silent.
import { ENGINES, EngineCore, TrafficCore, TRAFFIC_PARAMS, SEATS, KINDS, VOICES, realRpm } from './engines.js';

const SR = 48000, TAU = Math.PI * 2;
export const IDLE = 900, LIMIT = 7600;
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

const horn = (seconds, notes, bright) => make(seconds, 0.85, (d) => {
  for (const [hz, amp] of notes) for (let k = 1; k <= 14 && hz * k < 9000; k++) { const a = amp * bright ** (0.45 * (k - 1)) / Math.sqrt(k), w = (TAU * hz * k * (1 + 0.0004 * k)) / SR; for (let i = 0; i < d.length; i++) d[i] += Math.sin(w * i + k * k) * a; }
  for (let i = 0; i < d.length; i++) d[i] *= Math.min(1, i / 500) * Math.min(1, (d.length - i) / 2600);
});
const RECIPES = {
  white: () => sprinkle(4, 2, 5, 0.9, (d, rnd) => { for (let i = 0; i < d.length; i++) d[i] = rnd(); }),
  squeal: squealLoop,
  // Grass and sand: many small knocks on top of soft noise
  loose: () => sprinkle(4, 2, 61, 0.9, (d, rnd) => {
    const bed = ring(d.length, 1500, rnd);
    for (let i = 0; i < d.length; i++) d[i] = bed[i] * 0.05;
    for (let i = 0; i < 480; i++) burst(d, (rnd() + 1) * 2, 0.2 + 0.9 * rnd() ** 4, 0.004 + 0.012 * Math.abs(rnd()), 150, 5000, rnd, true);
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
  step: () => make(0.14, 0.9, (d, rnd) => { tone(d, 0, 130, 70, 0.45, 0.016, 0.01); burst(d, 0, 0.8, 0.014, 260, 2400, rnd); burst(d, 0.03, 0.25, 0.012, 600, 4200, rnd); }),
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
  // Pump of a petrol station: a motor with its hum, and fuel running through the hose
  pump: () => buffer(SR * 4, 1, (d) => {
    const rnd = dice(131), flow = ring(d.length, 1400, rnd), dull = ring(d.length, 260, rnd), swell = ring(d.length, 5, rnd);
    for (let i = 0; i < d.length; i++) { const t = (TAU * i) / SR; d[i] = 0.3 * Math.sin(50 * t) + 0.34 * Math.sin(100 * t + 1) + 0.12 * Math.sin(200 * t) + 0.1 * Math.sin(73.5 * t) + 0.07 * Math.sin(294 * t) + (flow[i] - 0.7 * dull[i]) * (0.3 + 0.08 * clamp(swell[i], -2, 2)); }
    for (let i = 0; i < 90; i++) burst(d, (rnd() + 1) * 2, 0.5 * Math.abs(rnd()), 0.008, 250, 1500, rnd, true); // gurgling
    level(d, 0.8);
  }),
  full: () => make(0.35, 0.9, (d, rnd) => { burst(d, 0, 1.6, 0.003, 700, 6000, rnd); tone(d, 0, 1900, 1500, 0.5, 0.008); tone(d, 0, 240, 150, 0.9, 0.02); burst(d, 0.055, 0.8, 0.003, 500, 4000, rnd); tone(d, 0.055, 180, 120, 0.5, 0.02); }),
  tick: () => make(0.09, 0.9, (d) => { tone(d, 0, 1250, 980, 0.8, 0.007, 0.01, 0.0015); tone(d, 0, 420, 380, 0.4, 0.009); }),
  choose: () => make(0.4, 0.9, (d) => { bell(d, 0, 587.3, 0.5, 0.045); bell(d, 0.055, 880, 0.6, 0.07); }),
  // Horns: two notes with many overtones. A press is one buffer, so it needs no timer.
  horn: () => horn(0.55, [[415, 1], [523, 0.8]], 0.55), hornBig: () => horn(0.9, [[185, 1], [233, 0.9], [277, 0.4]], 0.7), hornSmall: () => horn(0.32, [[660, 1]], 0.4),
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

  // The same for a number inside engines.js, which smooths by itself. A plain value costs least.
  const dial = (param, step = 0.0005) => { let last = NaN; return (v) => { if (Math.abs(v - last) <= step * Math.abs(last)) return; last = v; param.value = v; }; };

  // Everything goes through a limiter. The last curve is straight up to 0.7 and then bends, so nothing can clip.
  const bend = ctx.createWaveShaper(), curve = new Float32Array(2049);
  for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25)); }
  bend.curve = curve; bend.connect(destination);
  const half = gain(0.5, bend), squeeze = ctx.createDynamicsCompressor();
  squeeze.threshold.value = -9; squeeze.knee.value = 8; squeeze.ratio.value = 8; squeeze.attack.value = 0.002; squeeze.release.value = 0.18;
  squeeze.connect(half);
  const master = gain(1, squeeze), loops = gain(0, master), shut = filter('lowpass', 20000, 0.5, loops), outside = filter('lowshelf', 160, 0.7, shut), shots = gain(1, master), bells = gain(1, master);
  const setMaster = knob(master.gain, 0.02), setLoops = knob(loops.gain, 0.025), setShots = knob(shots.gain, 0.025), setBells = knob(bells.gain, 0.025);

  // Engine and other cars. Seen from inside, the glass and steel take the treble and the seat brings the low notes.
  const engine = gain(0, loops), felt = filter('peaking', 95, 0.7, engine), wall = filter('lowpass', 20000, 0.5, felt), wallMid = filter('peaking', 1800, 0.6, wall);
  const street = gain(1, outside), P = TRAFFIC_PARAMS.length;
  // The audio thread does the math. Old browsers and pages without https have none: there the same math runs in here.
  const fake = (names) => new Map(names.map((n) => [n, { value: 0 }]));
  let voice = null, wanted = 'porsche', setCar = null, dials = null, seats = null;
  const plug = (one, two, change) => {
    dials = { rpm: dial(one.get('rpm')), load: dial(one.get('load')), cut: dial(one.get('cut')), on: dial(one.get('on')) };
    seats = Array.from({ length: SEATS }, (_, s) => TRAFFIC_PARAMS.map((n) => dial(two.get(n + s))));
    setCar = change; change(wanted); voice = true;
  };
  const names = Array.from({ length: SEATS }, (_, s) => TRAFFIC_PARAMS.map((n) => n + s)).flat();
  function plain() {
    if (!ctx.createScriptProcessor) return;
    const n = ctx.createScriptProcessor(1024, 0, 2), m = ctx.createScriptProcessor(1024, 0, 2), core = new EngineCore(ctx.sampleRate, wanted), others = new TrafficCore(ctx.sampleRate), one = fake(['rpm', 'load', 'cut', 'on']), two = fake(names), set = new Float32Array(names.length), list = names.map((k) => two.get(k));
    n.onaudioprocess = ({ outputBuffer: o }) => { core.awake = one.get('on').value > 0; core.render(o.getChannelData(0), o.getChannelData(1), 0, o.length, one.get('rpm').value, one.get('load').value, one.get('cut').value > 0.5); };
    m.onaudioprocess = ({ outputBuffer: o }) => { for (let i = 0; i < set.length; i++) set[i] = list[i].value; const L = o.getChannelData(0), R = o.getChannelData(1); L.fill(0); R.fill(0); others.render(L, R, o.length, set); };
    n.connect(wallMid); m.connect(street); plug(one, two, (id) => core.car(id));
  }
  const ready = ctx.audioWorklet && globalThis.AudioWorkletNode ? ctx.audioWorklet.addModule(new URL('./engines.js', import.meta.url).href).then(() => {
    const how = { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] }, n = new AudioWorkletNode(ctx, 'overtake-engine', { ...how, processorOptions: { id: wanted } }), m = new AudioWorkletNode(ctx, 'overtake-traffic', how);
    n.connect(wallMid); m.connect(street); plug(n.parameters, m.parameters, (id) => n.port.postMessage(id));
  }).catch(plain) : Promise.resolve(plain());

  // Tires, wind and rain
  const squeal = [0, 1].map((rear) => { const g = gain(0, outside), f = filter('lowpass', 4200, 0.5, g), n = loop('squeal', f, rear ? 0.85 : 1.05); return { gain: knob(g.gain, 0.05), rate: knob(n.playbackRate, 0.09) }; });
  const roadGain = gain(0, outside), road = filter('lowpass', 500, 0.5, filter('highpass', 70, 0.6, roadGain)); loop('white', road, 0.83);
  const looseGain = gain(0, outside), loose = filter('lowpass', 900, 0.5, looseGain), looseLoop = loop('loose', loose);
  const hissGain = gain(0, outside); loop('white', filter('bandpass', 4300, 0.55, hissGain), 0.97);
  const windGain = gain(0, outside), wind = filter('bandpass', 350, 0.5, windGain); loop('white', wind, 0.71);
  const rainGain = gain(0, loops); loop('drops', rainGain);
  // Speed itself: air tearing at the mirrors, and a deep shake
  const tearGain = gain(0, outside), tear = filter('bandpass', 1400, 0.45, tearGain); loop('white', tear, 0.9);
  const shakeGain = gain(0, loops); loop('white', filter('lowpass', 75, 0.8, shakeGain), 0.5);
  const pumpGain = gain(0, loops); loop('pump', pumpGain);
  const scrapeGain = gain(0, shots); loop('metal', scrapeGain);

  const set = {
    engine: knob(engine.gain, 0.022), wall: knob(wall.frequency, 0.08), wallMid: knob(wallMid.gain, 0.08), felt: knob(felt.gain, 0.08), shut: knob(shut.frequency, 0.08), low: knob(outside.gain, 0.08), street: knob(street.gain, 0.1),
    tear: knob(tearGain.gain, 0.12), tearHz: knob(tear.frequency, 0.12), shake: knob(shakeGain.gain, 0.12), pump: knob(pumpGain.gain, 0.06),
    road: knob(roadGain.gain, 0.08), roadHz: knob(road.frequency, 0.1), loose: knob(looseGain.gain, 0.08), looseHz: knob(loose.frequency, 0.1), looseRate: knob(looseLoop.playbackRate, 0.15),
    hiss: knob(hissGain.gain, 0.1), wind: knob(windGain.gain, 0.12), windHz: knob(wind.frequency, 0.12), rain: knob(rainGain.gain, 0.3),
  };

  const slip = [0, 0];
  let gear = 1, dip = 0, blip = 0, clock = 0, shifting = false, pumping = false, inside = 0;
  const setId = (id) => { if (!ENGINES[id] || id === wanted) return; wanted = id; setCar?.(id); };
  function frame(s, dt = 1 / 60) {
    const on = !!s?.on;
    setLoops(on ? 1 : 0); setShots(on ? 1 : 0);
    if (!on) { dials?.on(0); return; }
    dt = clamp(num(dt, 1 / 60), 0, 0.1); clock += dt;
    if (s.car && s.car !== wanted) setId(s.car);
    const e = ENGINES[wanted], rush = clamp(num(s.rush, 0), 0, 1); inside = clamp(num(s.inside, 0), 0, 1) * (wanted === 'sf26' ? 0.2 : 1); // that one has no roof
    const rpm = clamp(num(s.rpm, IDLE), 0, 9000), speed = Math.abs(num(s.speed, 0)), rain = clamp(num(s.rain, 0), 0, 1), g = num(s.gear, 1);
    const flying = num(s.air, 0) > 0.06, down = flying ? 0 : 1, paved = s.surface ? s.surface === 'road' : s.onRoad !== false, sand = s.surface === 'sand';
    let load = clamp(num(s.load, num(s.gas, 0)), 0, 1);

    // A shift up lets go for a moment and comes back with a small push. A shift down is a tap on the gas.
    if (g !== gear) { if (g > gear && gear > 0) dip = Math.max(dip, 0.07); else if (g > 0 && g < gear) blip = 1; gear = g; }
    const cut = (num(s.shift, 0) > 0 || dip > 0) && blip < 0.3;
    if (shifting && !cut) blip = Math.max(blip, 0.25);
    shifting = cut; dip -= dt; blip *= Math.exp(-dt / 0.09);
    if (cut) load *= 0.15;
    load = Math.max(load, Math.min(0.8, blip));

    const n = clamp((rpm - IDLE) / (LIMIT - IDLE), 0, 1.1), idling = n < 0.03 && load < 0.1;
    const real = realRpm(e, rpm) * (1 + 0.07 * blip) * (idling ? 1 + 0.009 * Math.sin(clock * 5.1) + 0.006 * Math.sin(clock * 8.7) : 1);
    if (dials) { dials.rpm(Math.min(real, e.max * 1.02)); dials.load(load); dials.cut(rpm > 7450 && load > 0.5 && !cut ? 1 : 0); dials.on(1); }
    set.engine((cut ? 0.6 : 1 + 0.12 * blip) * ease(150, 650, rpm) * (1 - 0.1 * inside));
    set.wall(20000 * (1 - inside) ** 3 + 1500 * inside); set.wallMid(-7 * inside); set.felt(4.5 * inside);
    set.shut(20000 * (1 - inside) ** 3 + 950 * inside); set.low(4 * inside);

    slip[0] = clamp(num(s.slipF, 0), 0, 1); slip[1] = clamp(num(s.slipR, 0), 0, 1); const most = Math.max(slip[0], slip[1]), moving = ease(1.5, 7, speed);
    for (let i = 0; i < 2; i++) { // the rear is lower, a pushed tire sings lower, a fast one higher
      squeal[i].gain(0.3 * ease(0.1, 0.95, slip[i]) * moving * down * (paved ? 1 : 0) * (1 - 0.8 * rain));
      squeal[i].rate((i ? 0.8 : 1) * (0.88 + 0.0045 * Math.min(speed, 60) + 0.12 * slip[i] - 0.1 * load * i));
    }
    const v = Math.min(1.2, speed / 70), roll = Math.sqrt(v) * moving;
    set.road(paved ? down * roll * (0.23 + 0.03 * v + 0.2 * most + 0.05 * rush) : 0); set.roadHz(260 + 900 * v + 500 * most + 500 * rush);
    set.loose(paved ? 0 : down * ease(0.5, 14, speed) * (sand ? 0.62 : 1.1) * (0.55 + 0.45 * most + 0.5 * v)); set.looseHz(sand ? 2600 + 2600 * v : 550 + 1300 * v); set.looseRate((sand ? 1.15 : 0.7) + 0.7 * v);
    set.hiss(down * rain * roll * (paved ? 0.15 : 0.05) * (0.45 + v + 0.6 * most));
    const gust = 1 + 0.12 * Math.sin(clock * 1.3) + 0.09 * Math.sin(clock * 2.9 + 1);
    set.tear(gust * rush * rush * 0.06); set.tearHz(900 + 1500 * rush); set.shake(rush * rush * (0.3 + 0.15 * inside));
    set.wind(gust * v * v * (flying ? 0.21 : 0.13) * (1 + 0.45 * rush)); set.windHz((260 + 620 * v + 350 * rush) * (flying ? 1.25 : 1) * (0.9 + 0.1 * gust));
    set.rain(rain * (0.25 + 0.15 * v));
  }

  /* The other cars. The nearest get a seat each and keep it while they stay near. listener is the sim: x, z, h (forward is -sin h, -cos h), vx, vz. */
  const seat = Array.from({ length: SEATS }, () => ({ car: null, id: null, kind: 0, gear: 0, rpm: 800, load: 0, v: 0, was: 0, gap: 1e9, wait: 0, told: 0, open: false }));
  const best = Array(SEATS + 2).fill(null), dist = new Float64Array(SEATS + 2), TOPS5 = [7, 13, 20, 28, 44], FAR = 85;
  let hornRest = 0;
  function traffic(cars, me, dt = 1 / 60) {
    if (!seats) return;
    dt = clamp(num(dt, 1 / 60), 0, 0.1); hornRest -= dt;
    const mx = num(me?.x, 0), mz = num(me?.z, 0), mvx = num(me?.vx, 0), mvz = num(me?.vz, 0), h = num(me?.h, 0), rx = Math.cos(h), rz = -Math.sin(h);
    best.fill(null); dist.fill(FAR * FAR);
    if (cars && me) for (let i = 0; i < cars.length; i++) { // the nearest eight, in order
      const c = cars[i], dx = c.x - mx, dz = c.z - mz, d = dx * dx + dz * dz;
      let j = best.length - 1; if (!(d < dist[j])) continue;
      for (; j > 0 && d < dist[j - 1]; j--) { dist[j] = dist[j - 1]; best[j] = best[j - 1]; }
      dist[j] = d; best[j] = c;
    }
    for (let s = 0; s < SEATS; s++) { const q = seat[s]; q.open = false; for (let j = 0; j < best.length; j++) if (q.car && best[j] === q.car) { q.open = true; best[j] = null; break; } if (!q.open) { q.wait -= dt; if (q.wait <= 0) q.car = null; } else q.wait = 0.15; } // time to fade before the next car sits down
    for (let j = 0; j < SEATS; j++) if (best[j]) for (let s = 0; s < SEATS; s++) if (!seat[s].car) {
      const q = seat[s], c = (q.car = best[j]), k = KINDS.indexOf(c.type);
      q.kind = k < 0 ? 1 : k; q.v = Math.abs(num(c.v, 0)); q.was = 0; q.gear = 0; q.rpm = 0; q.load = 0.2; q.gap = 1e9; q.told = 0; q.open = true; q.wait = 0.15; break;
    }
    for (let s = 0; s < SEATS; s++) {
      const q = seat[s], c = q.car, to = seats[s];
      if (!c || !q.open) { to[4](0); to[5](0); continue; }
      const kind = KINDS[q.kind], V = VOICES[kind], v = Math.abs(num(c.v, 0)), fx = -Math.sin(c.h), fz = -Math.cos(c.h);
      const dx = c.x - mx, dz = c.z - mz, d = Math.sqrt(dx * dx + dz * dz), far = Math.sqrt(d * d + 6), dy = num(c.y, 0) - num(me.y, 0);
      // Revs: five gears, and the foot from the way the speed changes
      const heavy = kind === 'bus' || kind === 'truck' ? 0.75 : 1; while (q.gear < 4 && v > TOPS5[q.gear] * heavy * 0.82) q.gear++; while (q.gear > 0 && v < TOPS5[q.gear - 1] * heavy * 0.55) q.gear--;
      const pace = dt > 0 ? (v - q.v) / dt : 0; q.v = v; q.load += (clamp(0.25 + pace * 0.3 + v * 0.006, 0.05, 1) * (c.braking ? 0.2 : 1) - q.load) * (1 - Math.exp(-dt / 0.2));
      const turn = V.idle + (V.max - V.idle) * Math.min(1, v / (TOPS5[q.gear] * heavy)); q.rpm = q.rpm ? q.rpm + (turn - q.rpm) * (1 - Math.exp(-dt / 0.18)) : turn;
      // Doppler: how fast it comes closer. Direction: the ear on its side hears more.
      const cvx = c.loose ? num(c.vx, 0) : fx * v, cvz = c.loose ? num(c.vz, 0) : fz * v, away = ((cvx - mvx) * dx + (cvz - mvz) * dz) / far, shift = 343 / clamp(343 + away, 200, 500), side = ((dx * rx + dz * rz) / far) * 0.85;
      const edge = clamp((FAR - d) / 25, 0, 1), loud = (1.9 / (4 + far)) * edge * (Math.abs(dy) > 5 ? 0.4 : 1) * (c.loose ? 0.4 : 1), angle = (side + 1) * Math.PI / 4;
      to[0](q.kind); to[1](q.rpm * shift); to[2](q.load); to[3](Math.min(1.2, v / 25) * 0.35 * (1 + (shift - 1) * 2)); to[4](loud * Math.cos(angle)); to[5](loud * Math.sin(angle)); to[6](clamp(1.15 - d / 70, 0.2, 1));
      // Horns: the player stands in the way, or shaves past
      q.told -= dt; if (c.loose || Math.abs(dy) > 3) { q.gap = 1e9; continue; }
      const ahead = -(dx * fx + dz * fz), wide = Math.abs(dx * fz - dz * fx), half = num(c.l, 4.5) / 2 + 2.3, mine = Math.abs(mvx * fx + mvz * fz), rel = Math.hypot(cvx - mvx, cvz - mvz);
      q.was = ahead > 0 && ahead < half + 7 && wide < 1.7 && v < 2.5 && mine < 2.5 ? q.was + dt : 0; // waited behind the player
      const blocked = q.was > 1.6, shaved = q.gap < 1e9 && Math.abs(ahead) < half + 1 && wide < 2.6 && rel > 11; q.gap = d;
      if ((blocked || shaved) && q.told <= 0 && hornRest <= 0) { q.told = 5 + 3 * Math.random(); hornRest = 0.7; q.was = 0; play(kind === 'scooter' ? 'hornSmall' : heavy < 1 ? 'hornBig' : 'horn', Math.min(0.34, 0.9 * loud + 0.04), { to: street, rate: shift * (0.92 + (q.kind * 0.37 % 1) * 0.16), pan: side, rest: 0 }); }
    }
  }

  const lately = {};
  function play(name, loud, { rate = 1, to = shots, rest = 0.05, pan = 0 } = {}) {
    const t = ctx.currentTime, was = lately[name];
    if (was && t - was.t < rest && loud <= was.loud * 1.3) return; // the same event twice in a row is one sound
    lately[name] = { t, loud };
    const n = ctx.createBufferSource(), p = pan && ctx.createStereoPanner ? ctx.createStereoPanner() : null, g = gain(loud, p ?? to);
    if (p) { p.pan.value = pan; p.connect(to); }
    n.buffer = get(name); n.playbackRate.value = rate; n.connect(g); n.onended = () => { g.disconnect(); p?.disconnect(); }; n.start(t);
  }
  const vary = (by) => 1 + by * (Math.random() * 2 - 1);
  return {
    frame, traffic, ready, car: setId, master: setMaster,
    quiet() { setLoops(0); setShots(0); dials?.on(0); },
    // Filling up. full: the tank is full, so the handle clicks.
    pump(on, full = false) { if (!!on !== pumping) { pumping = !!on; set.pump(on ? 0.09 : 0); if (on) play('full', 0.1, { rate: 0.8 }); } if (full) play('full', 0.3, { rest: 0.3 }); },
    tick: () => play('tick', 0.09, { to: bells, rest: 0.03 }),
    choose: () => play('choose', 0.12, { to: bells }),
    ring(on) { setBells(on ? 1 : 0); },
    // force is in m/s where the game has it, and 0 to 1 for landings
    crash: (force = 14) => { const k = ease(4, 26, force); play('crash', 0.5 + 0.5 * k, { rate: vary(0.08) * (1.12 - 0.2 * k), rest: 0.18 }); },
    scrape(force = 6) { // one loop that is pushed open, so a long scrape is one sound
      const t = ctx.currentTime, g = scrapeGain.gain;
      g.cancelScheduledValues(t); g.setTargetAtTime(0.16 + 0.26 * clamp(force / 9, 0, 1), t, 0.012); g.setTargetAtTime(0, t + 0.09, 0.055);
    },
    thud: (k = 0.6) => play('land', 0.25 + 0.6 * clamp(k, 0, 1), { rate: vary(0.05) * (1.15 - 0.25 * clamp(k, 0, 1)), rest: 0.12 }),
    kerb: (force = 0.5) => play('kerb', 0.18 + 0.32 * clamp(force, 0, 1), { rate: vary(0.1), rest: 0.09 }),
    step: (k = 0.5) => play('step', 0.05 + 0.1 * clamp(k, 0, 1), { rate: vary(0.14), rest: 0.08 }),
    splash: () => play('splash', 0.75, { rate: vary(0.05), rest: 0.3 }),
    close: () => { play('close', 0.42, { rate: vary(0.08) }); play('chime', 0.07, { to: bells }); },
    pickup: () => play('pickup', 0.24, { to: bells }),
    over: () => play('over', 0.3, { to: bells }),
  };
}

/* ---------- The one instance of the game ---------- */
const page = globalThis.document, LOUD = 0.85;
let ctx = null, sound = null, sleep = 0, chosen = null;
export let muted = false;
const live = () => (sound && ctx.state === 'running' && !page?.hidden ? sound : null);

// Call this from a click, key or touch: browsers allow sound only then.
export function wake() {
  if (page?.hidden) return;
  if (!ctx) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    sound = createSound(ctx); if (chosen) sound.car(chosen);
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
export const car = (id) => { chosen = id; sound?.car(id); }; // the player's car, an id of cars.js. The same as state.car in frame().
export const traffic = (cars, listener, dt) => live()?.traffic(cars, listener, dt); // every frame while playing: sim.cars, sim
export const pump = (on, full) => live()?.pump(on, full);
export const tick = () => live()?.tick();
export const choose = () => live()?.choose();

// Writing the buffers takes a moment. This file starts itself again as a worker to do it,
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
export const step = (k) => live()?.step(k); // a foot on the ground, 0 slow to 1 running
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
