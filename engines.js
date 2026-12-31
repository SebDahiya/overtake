// The engines: what each car has under the bonnet, and the plain math that turns it into sound.
// No sound files. This file is loaded twice: by audio.js, and inside the browser's audio thread (AudioWorklet).
// Nothing in here touches the page, so tests render every engine in Node.

/* ---------- The facts ----------
   fire: crank angles of the firings in one cycle (720 degrees). bank: which exhaust each one goes to.
   Sources, and what is a sensible guess because no source was found quickly (marked "guess"):
   porsche     992 Carrera 4S, 3.0 flat six, two turbos: newsroom.porsche.com. Red line 7500: stuttcars.com. Order 1-6-2-4-3-5: table of the 997 Turbo. Idle 750: guess.
   812comp     6.5 V12, 65 degrees, 9500 rpm: ferrari.com, evo.co.uk. Fires 65 then 55 degrees apart: enginelabs.com on this engine family. Idle 950: guess.
   599xx       Evoluzione, 6.0 V12, 740 hp at 9000: supercars.net. Limit 9300 and idle 1200 (racing cams): guess. Same 65 degree family.
   purosangue  F140IA, 6.5 V12, 65 degrees: Ferrari data sheet. Red line 8250: buildpriceoption.com. Idle 800: guess.
   sf26        2026 rules: 1.6 V6 turbo, MGU-H gone, MGU-K 350 kW: formula1.com, mercedesamgf1.com. 90 degree V, three crank pins, so 90 and 150 degrees apart,
               limit 15000: known from the rules since 2014, not found again tonight. The box changes up near 12500 in real life, so the top here is 13000. Idle 4000: guess.
   fortuner    1GD-FTV, 2.8 four, turbo diesel, order 1-3-4-2: motorreviewer.com. 4600 rpm at most: Wikipedia, Toyota GD engine. Idle 750: guess.
   The rest are families, each shared by several cars (see engine in cars.js). Their numbers are typical ones, not measured on one car.
   twin        small two, both pistons up together. three: small modern three. four: free breathing 16 valve four. six: straight six, order 1-5-3-6-2-4.
   v8          big crossed V8, order 1-8-4-3-6-5-7-2, so the two exhausts are fed unevenly: that is the burble. v10: 90 degrees with split pins, even firing.
   rotary      two rotors, one firing for each turn of the shaft and rotor: counted here as four cylinders. */
const V12 = { cylinders: 12, layout: 'V12', fire: [0, 65, 120, 185, 240, 305, 360, 425, 480, 545, 600, 665], bank: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1], order: [1, 7, 5, 11, 3, 9, 6, 12, 2, 8, 4, 10] };
const FLAT6 = { cylinders: 6, layout: 'flat 6', fire: [0, 120, 240, 360, 480, 600], bank: [0, 1, 0, 1, 0, 1], order: [1, 6, 2, 4, 3, 5] };
const V6 = { cylinders: 6, layout: 'V6', fire: [0, 90, 240, 330, 480, 570], bank: [0, 1, 0, 1, 0, 1], order: [1, 4, 2, 5, 3, 6] };
const TWIN = { cylinders: 2, layout: 'inline 2', fire: [0, 360], bank: [0, 0], order: [1, 2] };
const THREE = { cylinders: 3, layout: 'inline 3', fire: [0, 240, 480], bank: [0, 0, 0], order: [1, 3, 2] };
const SIX = { cylinders: 6, layout: 'inline 6', fire: [0, 120, 240, 360, 480, 600], bank: [0, 0, 0, 0, 0, 0], order: [1, 5, 3, 6, 2, 4] };
const V8 = { cylinders: 8, layout: 'V8', fire: [0, 90, 180, 270, 360, 450, 540, 630], bank: [0, 1, 1, 0, 1, 0, 0, 1], order: [1, 8, 4, 3, 6, 5, 7, 2] };
const V10 = { cylinders: 10, layout: 'V10', fire: [0, 72, 144, 216, 288, 360, 432, 504, 576, 648], bank: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1], order: [1, 6, 5, 10, 2, 7, 3, 8, 4, 9] };
const FOUR = { cylinders: 4, layout: 'inline 4', fire: [0, 180, 360, 540], bank: [0, 0, 0, 0], order: [1, 3, 4, 2] };
/* The sound of each. width: length of a pressure pulse in degrees. pipe: length of the two exhausts in ms there and back, echo: how much returns.
   body: resonances [Hz, Q, dB]. dark, bright: where the treble ends at rest and at full power. rasp: distortion. tones: [order, loudness at the top, crank harmonics that sing].
   rough: how uneven the cylinders are. breath: intake. knock: diesel. whistle, blow: turbo. whine: straight cut gears. pop: crackle on lifting off.
   trim, rest: gains at 0, 1/8 .. 1 of the rev range, with and without load, that make all cars equally loud; measured by tools/engine-wavs.mjs. */
export const ENGINES = {
  porsche: { ...FLAT6, fuel: 'petrol', turbo: 2, idle: 750, max: 7500, width: 34, pipe: [3.9, 4.9], echo: 0.46, body: [[210, 1.1, 5], [640, 1.4, 5], [1900, 1.2, 3]], dark: 900, bright: 5200, rasp: 1.7, sides: 0.8, rough: 0.09, breath: 0.35, breathHz: [420, 900], tones: [[3, 0.22], [4.5, 0.06], [6, 0.05]], knock: 0, whistle: 0.018, whistleHz: 7200, blow: 0.12, whine: 0, pop: 0.8 },
  '812comp': { ...V12, fuel: 'petrol', turbo: 0, idle: 950, max: 9500, width: 30, pipe: [2.5, 2.8], echo: 0.4, body: [[430, 1, 3], [1250, 1.2, 6], [3300, 1.1, 6]], dark: 1300, bright: 10500, rasp: 2, sides: 0.93, rough: 0.05, breath: 0.4, breathHz: [600, 1500], tones: [[6, 0.42], [3, 0.12], [12, 0.13]], knock: 0, whistle: 0, blow: 0, whine: 0, pop: 0.7 },
  '599xx': { ...V12, fuel: 'petrol', turbo: 0, idle: 1200, max: 9300, width: 25, pipe: [1.3, 1.45], echo: 0.5, body: [[480, 1, 3], [950, 1.3, 6], [2500, 1.3, 7]], dark: 1700, bright: 12000, rasp: 3.2, sides: 0.96, rough: 0.09, breath: 0.45, breathHz: [500, 1300], tones: [[6, 0.42], [3, 0.05], [9, 0.09], [12, 0.12]], knock: 0, whistle: 0, blow: 0, whine: 0.018, whineOrder: 9.7, pop: 1.2 },
  purosangue: { ...V12, fuel: 'petrol', turbo: 0, idle: 800, max: 8250, width: 38, pipe: [3.4, 3.7], echo: 0.36, body: [[250, 1, 4], [820, 1.2, 5], [2100, 1.1, 2]], dark: 850, bright: 6800, rasp: 1.4, sides: 0.95, rough: 0.04, breath: 0.4, breathHz: [420, 1150], tones: [[6, 0.45], [3, 0.13], [12, 0.06]], knock: 0, whistle: 0, blow: 0, whine: 0, pop: 0.45 },
  sf26: { ...V6, fuel: 'petrol', turbo: 1, idle: 4000, max: 13000, width: 42, pipe: [2.1, 2.1], echo: 0.42, body: [[380, 1, 4], [1050, 1.3, 5], [2700, 1.2, 4]], dark: 2000, bright: 9000, rasp: 2.6, sides: 1, rough: 0.05, breath: 0.2, breathHz: [500, 1100], tones: [[3, 0.55], [1.5, 0.04], [6, 0.12]], knock: 0, whistle: 0.035, whistleHz: 9500, blow: 0.16, whine: 0.05, whineOrder: 13.3, pop: 1 },
  fortuner: { ...FOUR, fuel: 'diesel', turbo: 1, idle: 750, max: 4600, width: 46, pipe: [7.6, 7.6], echo: 0.36, body: [[95, 1, 6], [290, 1.2, 4], [1300, 1.4, 2]], dark: 600, bright: 2100, rasp: 1.3, sides: 1, rough: 0.1, breath: 0.2, breathHz: [220, 420], tones: [[2, 0.24], [4, 0.08]], knock: 0.75, knockHz: [1150, 2300], whistle: 0.022, whistleHz: 5200, blow: 0.06, whine: 0, pop: 0 },
  twin: { ...TWIN, fuel: 'petrol', turbo: 0, idle: 900, max: 5500, width: 60, pipe: [5.4, 5.4], echo: 0.34, body: [[40, 0.5, 6], [520, 1.3, 4], [1500, 1.2, 2]], dark: 700, bright: 3200, rasp: 1.2, sides: 1, rough: 0.12, breath: 0.25, breathHz: [300, 650], tones: [[1, 0.42]], knock: 0.12, knockHz: [1600, 2900], whistle: 0, blow: 0, whine: 0, pop: 0.1 },
  three: { ...THREE, fuel: 'petrol', turbo: 0, idle: 850, max: 6300, width: 44, pipe: [4.7, 4.7], echo: 0.4, body: [[230, 1.1, 5], [760, 1.4, 5], [2000, 1.2, 1]], dark: 800, bright: 4600, rasp: 1.5, sides: 1, rough: 0.1, breath: 0.35, breathHz: [380, 800], tones: [[1.5, 0.32], [3, 0.08]], knock: 0, whistle: 0, blow: 0, whine: 0, pop: 0.25 },
  four: { ...FOUR, fuel: 'petrol', turbo: 0, idle: 900, max: 7800, width: 36, pipe: [3.3, 3.3], echo: 0.48, body: [[300, 1.1, 3], [900, 1.5, 7], [2600, 1.2, 5]], dark: 1100, bright: 7400, rasp: 2.2, sides: 1, rough: 0.07, breath: 0.55, breathHz: [480, 1150], tones: [[2, 0.3], [4, 0.14]], knock: 0, whistle: 0, blow: 0, whine: 0, pop: 0.8 },
  six: { ...SIX, fuel: 'petrol', turbo: 0, idle: 750, max: 7200, width: 36, pipe: [4.3, 4.3], echo: 0.5, body: [[190, 1.1, 4], [560, 1.5, 7], [1500, 1.3, 5]], dark: 850, bright: 5600, rasp: 1.8, sides: 1, rough: 0.05, breath: 0.5, breathHz: [360, 900], tones: [[3, 0.34], [6, 0.12]], knock: 0, whistle: 0, blow: 0, whine: 0, pop: 0.6 },
  v8: { ...V8, fuel: 'petrol', turbo: 0, idle: 700, max: 6200, width: 40, pipe: [6.1, 6.8], echo: 0.42, body: [[120, 1, 6], [330, 1.3, 5], [1100, 1.2, 3]], dark: 750, bright: 4200, rasp: 2.4, sides: 0.92, rough: 0.09, breath: 0.4, breathHz: [260, 620], tones: [[4, 0.3], [2, 0.05], [8, 0.06]], knock: 0, whistle: 0, blow: 0, whine: 0, pop: 1.1 },
  v10: { ...V10, fuel: 'petrol', turbo: 0, idle: 900, max: 8500, width: 30, pipe: [2.2, 2.5], echo: 0.46, body: [[340, 1.1, 4], [780, 1.4, 7], [2900, 1.2, 4]], dark: 1200, bright: 9000, rasp: 2.6, sides: 0.94, rough: 0.07, breath: 0.45, breathHz: [520, 1300], tones: [[5, 0.42], [2.5, 0.1], [10, 0.08]], knock: 0, whistle: 0, blow: 0, whine: 0, pop: 1 },
  rotary: { ...FOUR, layout: 'two rotors', fuel: 'petrol', turbo: 2, idle: 850, max: 8200, width: 26, pipe: [2.8, 2.8], echo: 0.56, body: [[290, 1.1, 7], [1700, 1.4, 6], [4200, 1.2, 5]], dark: 1500, bright: 10500, rasp: 3, sides: 1, rough: 0.16, breath: 0.3, breathHz: [600, 1400], tones: [[2, 0.26], [4, 0.16], [6, 0.1]], knock: 0, whistle: 0.028, whistleHz: 8000, blow: 0.15, whine: 0, pop: 1.3 },
};
const TRIM = {
  'porsche': [[0.300, 0.220, 0.182, 0.193, 0.210, 0.212, 0.195, 0.196, 0.183], [1.163, 0.531, 0.342, 0.358, 0.331, 0.285, 0.272, 0.297, 0.269]],
  '812comp': [[0.196, 0.153, 0.187, 0.176, 0.148, 0.154, 0.166, 0.133, 0.114], [0.784, 0.448, 0.456, 0.343, 0.309, 0.343, 0.307, 0.226, 0.192]],
  '599xx': [[0.172, 0.147, 0.125, 0.117, 0.143, 0.157, 0.126, 0.109, 0.086], [0.612, 0.392, 0.260, 0.255, 0.290, 0.228, 0.166, 0.148, 0.121]],
  'purosangue': [[0.223, 0.166, 0.185, 0.180, 0.179, 0.219, 0.162, 0.138, 0.136], [0.981, 0.556, 0.456, 0.397, 0.438, 0.397, 0.285, 0.246, 0.192]],
  'sf26': [[0.113, 0.124, 0.144, 0.155, 0.152, 0.141, 0.138, 0.134, 0.119], [0.312, 0.272, 0.266, 0.239, 0.205, 0.183, 0.180, 0.169, 0.148]],
  'fortuner': [[0.179, 0.156, 0.160, 0.122, 0.119, 0.129, 0.151, 0.161, 0.159], [0.598, 0.360, 0.246, 0.177, 0.174, 0.198, 0.227, 0.231, 0.212]],
  'twin': [[0.256, 0.230, 0.218, 0.211, 0.206, 0.198, 0.178, 0.160, 0.147], [0.814, 0.513, 0.358, 0.283, 0.240, 0.211, 0.187, 0.171, 0.161]],
  'three': [[0.277, 0.218, 0.199, 0.205, 0.196, 0.167, 0.152, 0.148, 0.139], [0.877, 0.473, 0.332, 0.285, 0.222, 0.182, 0.185, 0.191, 0.184]],
  'four': [[0.237, 0.175, 0.158, 0.175, 0.153, 0.139, 0.142, 0.136, 0.134], [0.656, 0.331, 0.248, 0.201, 0.148, 0.159, 0.184, 0.187, 0.193]],
  'six': [[0.168, 0.134, 0.102, 0.110, 0.119, 0.144, 0.116, 0.113, 0.092], [0.565, 0.282, 0.143, 0.192, 0.219, 0.229, 0.171, 0.149, 0.132]],
  'v8': [[0.190, 0.124, 0.164, 0.178, 0.140, 0.160, 0.166, 0.136, 0.145], [0.777, 0.340, 0.373, 0.320, 0.242, 0.295, 0.261, 0.222, 0.255]],
  'v10': [[0.207, 0.161, 0.126, 0.143, 0.161, 0.150, 0.121, 0.092, 0.083], [0.777, 0.413, 0.282, 0.309, 0.268, 0.220, 0.182, 0.155, 0.149]],
  'rotary': [[0.197, 0.137, 0.125, 0.143, 0.156, 0.127, 0.107, 0.108, 0.108], [0.486, 0.220, 0.153, 0.164, 0.125, 0.091, 0.106, 0.115, 0.115]],
};
for (const [id, e] of Object.entries(ENGINES)) { e.id = id; [e.trim, e.rest] = TRIM[id] ?? [Array(9).fill(1), Array(9).fill(1)]; }

// The driving gives 900 to 7500 for every car. This is the real number on that car's rev counter.
export const LOW = 900, HIGH = 7500;
export const realRpm = (e, rpm) => Math.max(0, e.idle + ((rpm - LOW) / (HIGH - LOW)) * (e.max - e.idle));
export const firingHz = (e, real) => (real / 120) * e.cylinders;

const TAU = Math.PI * 2, BLOCK = 64;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const bend = (x) => { x = clamp(x, -3, 3); return (x * (27 + x * x)) / (27 + 9 * x * x); }; // soft limit, like tanh

// A resonance of the body: peaking filter with fixed numbers, one state for each ear
class Peak {
  constructor() { this.b0 = 1; this.b1 = this.b2 = this.a1 = this.a2 = 0; this.clear(); }
  clear() { this.l1 = this.l2 = this.r1 = this.r2 = 0; }
  set(sr, hz, q, db) {
    const A = 10 ** (db / 40), w = (TAU * hz) / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al / A;
    this.b0 = (1 + al * A) / a0; this.b1 = this.a1 = (-2 * Math.cos(w)) / a0; this.b2 = (1 - al * A) / a0; this.a2 = (1 - al / A) / a0;
  }
  left(x) { const y = this.b0 * x + this.l1; this.l1 = this.b1 * x - this.a1 * y + this.l2; this.l2 = this.b2 * x - this.a2 * y; return y; }
  right(x) { const y = this.b0 * x + this.r1; this.r1 = this.b1 * x - this.a1 * y + this.r2; this.r2 = this.b2 * x - this.a2 * y; return y; }
}
// A band filter whose pitch may move without clicks. Gives the band, `low` keeps the part below.
class Band {
  constructor() { this.s1 = this.s2 = this.low = 0; this.set(48000, 1000, 1); }
  set(sr, hz, q) { const g = Math.tan((Math.PI * Math.min(hz, sr * 0.45)) / sr), k = 1 / q; this.a1 = 1 / (1 + g * (g + k)); this.a2 = g * this.a1; this.a3 = g * this.a2; this.k = k; }
  run(x) { const v3 = x - this.s2, v1 = this.a1 * this.s1 + this.a2 * v3, v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3; this.s1 = 2 * v1 - this.s1; this.s2 = 2 * v2 - this.s2; this.low = v2; return v1 * this.k; }
}

/* ---------- One engine ---------- */
// Every firing starts a pressure pulse at its exact place between two samples. The pulse is the difference of two
// fading curves, so any number of them can overlap at no extra cost. Then come pipe, distortion, body and air.
export class EngineCore {
  constructor(sr = 48000, id = 'porsche', seed = 1) {
    this.sr = sr; this.seed = seed | 0 || 1;
    this.pipe = [new Float32Array(1024), new Float32Array(1024)]; this.at = 0; // long enough for 10 ms at 96 kHz
    this.body = [new Peak(), new Peak(), new Peak()]; this.intake = new Band(); this.clack = [new Band(), new Band()]; this.air = new Band(); this.top = [new Band(), new Band()];
    this.slow = new Float64Array(2); this.fast = new Float64Array(2); this.back = new Float64Array(2); // the two banks
    this.rpm1 = this.rpm = 0; this.load1 = this.load = 0; this.phase = 0; this.next = 0; this.turns = new Float64Array(5); this.steps = new Float64Array(5); this.amps = new Float64Array(5);
    this.spool = 0; this.blow = 0; this.lift = 0; this.pulled = 0; this.clock = 0; this.crack = 0; this.kick = 0; this.hiss = 0;
    this.gain = 0; this.fade = 0; this.dcL = this.dcR = this.inL = this.inR = 0; this.want = null; this.fresh = true; this.awake = true; this.sing = 0;
    this.use(id);
  }
  dice() { let s = this.seed; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; this.seed = s; return s / 2147483648; } // -1 to 1
  car(id) { if (ENGINES[id] && id !== (this.want ?? this.e.id)) this.want = id; } // changes in silence, see block()
  use(id) {
    const e = (this.e = ENGINES[id] ?? ENGINES.porsche), sr = this.sr;
    e.body.forEach(([hz, q, db], i) => { this.body[i].set(sr, hz, q, db); this.body[i].clear(); });
    if (e.knock) e.knockHz.forEach((hz, i) => this.clack[i].set(sr, hz, 3.5));
    this.d0 = Math.min(1000, Math.round((e.pipe[0] * sr) / 1000)); this.d1 = Math.min(1000, Math.round((e.pipe[1] * sr) / 1000));
    this.pipe[0].fill(0); this.pipe[1].fill(0); this.slow.fill(0); this.fast.fill(0); this.back.fill(0);
    this.next = 0; while (this.next < e.fire.length && e.fire[this.next] / 720 <= this.phase) this.next++;
    this.fresh = true; this.spool = this.blow = this.crack = 0;
  }
  // rpm: real revs. load 0 to 1. cut: the limiter is at work.
  render(L, R, from, count, rpm, load, cut) {
    while (count > 0) { const n = Math.min(BLOCK, count); this.block(L, R, from, n, rpm, load, cut); from += n; count -= n; }
  }
  block(L, R, from, count, rpm, load, cut) {
    if (this.fade < 0.001 && (this.want || !this.awake)) { // silent: the moment to change cars, and no work while paused
      if (this.want) { this.use(this.want); this.want = null; }
      this.fresh = true; this.fade = this.gain = this.inL = this.inR = 0; for (let i = 0; i < count; i++) L[from + i] = R[from + i] = 0; return;
    }
    const e = this.e, sr = this.sr, dt = count / sr, was = this.fresh ? rpm : this.rpm;
    if (this.fresh) { this.rpm1 = this.rpm = rpm; this.load1 = this.load = load; this.fresh = false; }
    // Two lags in a row turn the 60 steps a second of the game into a smooth line
    const k = 1 - Math.exp(-dt / 0.011); this.rpm1 += (rpm - this.rpm1) * k; this.rpm += (this.rpm1 - this.rpm) * k; this.load1 += (load - this.load1) * k; this.load += (this.load1 - this.load) * k;
    const now = Math.max(60, this.rpm), n = clamp((now - e.idle) / (e.max - e.idle), 0, 1.05), pull = clamp(this.load, 0, 1), open = Math.sqrt(pull);
    // Turbo: spins up slowly. Letting go while it spins opens the valve.
    const goal = e.turbo ? pull * Math.min(1, 0.15 + 1.5 * n) : 0; this.spool += (goal - this.spool) * (1 - Math.exp(-dt / (goal > this.spool ? 0.38 : 0.55)));
    if (pull < 0.25 && this.pulled > 0.5) { this.lift = n; if (this.spool > 0.35) this.blow = this.spool; this.pulled = 0; }
    this.pulled = Math.max(pull > 0.5 ? pull : 0, this.pulled - dt * 2); this.lift *= Math.exp(-dt / 0.8); this.blow *= Math.exp(-dt / 0.16); this.clock += dt;
    // Pulses get shorter with the revs, but never shorter than the valves allow. Load makes their start harder.
    const long = Math.max(e.width / (now * 6), 0.00022) * (1.25 - 0.25 * pull), short = long * (0.5 - 0.34 * open), ks = Math.exp(-1 / (long * sr)), kf = Math.exp(-1 / (short * sr)), rs = 1 / (long * sr), rf = 1 / (short * sr);
    const peak = 1 / (((short / long) ** (short / (long - short))) * (1 - short / long)); // makes each pulse 1 high
    const step = was / 120 / sr, grow = (now - was) / 120 / sr / count, jitter = 0.03 + (e.rough + 0.05) * (1 - n) ** 2 + 0.06 * (1 - pull), power = 0.34 + 0.66 * pull;
    const gate = cut && Math.sin(this.clock * TAU * 13) > -0.1 ? 0.12 : 1, pops = e.pop * this.lift * (pull < 0.25 ? 1 : 0), popped = Math.min(0.5, pops * 1.1) * (6 / e.cylinders);
    // Filters
    const cutoff = e.dark + (e.bright - e.dark) * (0.12 + 0.88 * n) * (0.16 + 0.84 * open); this.top[0].set(sr, cutoff, 0.7); this.top[1].set(sr, cutoff, 0.7);
    this.intake.set(sr, e.breathHz[0] + (e.breathHz[1] - e.breathHz[0]) * n, 1.3); this.air.set(sr, 900 + 2600 * this.blow, 0.8);
    const breath = e.breath * open * (0.35 + 0.65 * n), grit = (0.1 + 0.32 * open) * (1 - 0.35 * n), drive = 0.5 + e.rasp * (0.25 + 0.75 * open), undrive = 1 / Math.sqrt(drive), knock = e.knock * (0.36 + 0.64 * pull) * (1 - 0.65 * n);
    const tones = e.tones.length; for (let i = 0; i < tones; i++) { this.steps[i] = e.tones[i][0] * 2 * TAU; this.amps[i] = e.tones[i][1] * n * Math.sqrt(n) * (0.35 + 0.65 * open); }
    const whine = e.whine * (0.25 + 0.75 * n) * (0.45 + 0.55 * pull), whistle = e.whistle * this.spool ** 2, whistleStep = (TAU * (e.whistleHz ?? 0) * (0.35 + 0.65 * this.spool)) / sr;
    const blowing = e.blow * this.blow * (0.75 + 0.25 * Math.sin(this.clock * 170));
    // Loudness, and the short silence in which the car is changed
    const fade = this.fade + clamp((this.want || !this.awake ? 0 : 1) - this.fade, -dt / 0.03, dt / 0.04), t = Math.min(7.999, n * 8), t0 = t | 0, on = e.trim[t0] + (e.trim[t0 + 1] - e.trim[t0]) * (t - t0), off = e.rest[t0] + (e.rest[t0 + 1] - e.rest[t0]) * (t - t0), target = off * (on / off) ** open * fade;
    this.fade = fade; const tame = Math.min(1, 0.17 / Math.max(0.01, this.gain)), swell = (target - this.gain) / count; let gain = this.gain;
    const p0 = this.pipe[0], p1 = this.pipe[1], [b0, b1, b2] = this.body, { slow, fast, back, clack, top, turns } = this, twin = e.bank[1] === 1, sides = e.sides;
    for (let i = 0; i < count; i++) {
      const inc = step + grow * i; this.phase += inc;
      for (;;) { // every firing since the last sample
        if (this.next >= e.fire.length) { if (this.phase < 1) break; this.phase -= 1; this.next = 0; for (let j = 0; j < tones; j++) turns[j] %= TAU; }
        const late = this.phase - e.fire[this.next] / 720; if (late < 0) break;
        const s = late / inc, b = e.bank[this.next], own = 1 + e.rough * (((this.next * 7 + 3) % 5) / 2 - 1); // each cylinder is a little different
        let a = power * own * (1 + jitter * this.dice()) * gate;
        if (popped > 0 && Math.abs(this.dice()) < popped * this.lift) { const hit = (0.6 + 0.9 * Math.abs(this.dice())) * tame; a += hit; this.crack = Math.max(this.crack, hit); }
        slow[b] += a * peak * Math.exp(-s * rs); fast[b] += a * peak * Math.exp(-s * rf);
        if (e.knock) this.kick += knock * (0.55 + 0.45 * Math.abs(this.dice()));
        this.next++;
      }
      const white = this.dice(); this.hiss += (white - this.hiss) * 0.45;
      const u = slow[0] - fast[0], v = slow[1] - fast[1]; slow[0] *= ks; slow[1] *= ks; fast[0] *= kf; fast[1] *= kf;
      const rush = this.hiss * grit, burst = this.crack * this.hiss * 1.6; this.crack *= 0.9945;
      // Exhaust: the open end sends the pulse back upside down, a little duller each time
      const at = this.at; this.at = (at + 1) & 1023;
      back[0] += (p0[(at - this.d0) & 1023] - back[0]) * 0.5; const o0 = u * (1 + rush) + burst - e.echo * back[0]; p0[at] = o0;
      let o1 = o0;
      if (twin) { back[1] += (p1[(at - this.d1) & 1023] - back[1]) * 0.5; o1 = (v * (1 + rush) + burst - e.echo * back[1]) * sides; p1[at] = o1; }
      let l = twin ? o0 * 0.68 + o1 * 0.36 : o0, r = twin ? o0 * 0.36 + o1 * 0.68 : o0;
      // Take the steady pressure away, then bend
      this.dcL += (l - this.dcL) * 0.0028; this.dcR += (r - this.dcR) * 0.0028;
      l = bend((l - this.dcL) * drive) * undrive; r = bend((r - this.dcR) * drive) * undrive;
      top[0].run(l); top[1].run(r); l = top[0].low; r = top[1].low;
      let mid = this.intake.run(-(u + v) * (1 + this.hiss * 0.5)) * breath;
      for (let j = 0; j < tones; j++) { turns[j] += this.steps[j] * inc; mid += Math.sin(turns[j]) * this.amps[j]; }
      l = b2.left(b1.left(b0.left(l + mid))); r = b2.right(b1.right(b0.right(r + mid)));
      if (e.knock) { const hit = this.kick * white * 1.7; this.kick *= 0.972; const c = clack[0].run(hit) + 0.6 * clack[1].run(hit); l += c; r += c * 0.85; }
      if (whine > 0) { turns[3 + (tones > 3 ? 1 : 0)] += e.whineOrder * 2 * TAU * inc; const a = turns[3 + (tones > 3 ? 1 : 0)]; const w = (Math.sin(a) + 0.4 * Math.sin(a * 1.5 + 1)) * whine; l += w; r += w; }
      if (e.turbo) { this.sing = (this.sing + whistleStep * (1 + 0.02 * this.hiss)) % TAU; const w = Math.sin(this.sing) * whistle + this.air.run(white) * blowing * 3; l += w; r += w * 0.8; }
      gain += swell;
      // Nothing below 25 Hz leaves
      const x = l * gain, y = r * gain; this.inL += (x - this.inL) * 0.0033; this.inR += (y - this.inR) * 0.0033;
      L[from + i] = x - this.inL; R[from + i] = y - this.inR;
    }
    this.gain = gain;
  }
}

/* ---------- The other cars: six small voices ---------- */
// idle, max: revs. n: cylinders. knock: diesel. soft: treble of the exhaust in Hz. loud. tyre: how loud they roll.
export const VOICES = {
  kei: { n: 3, idle: 850, max: 6500, soft: 750, knock: 0, loud: 0.8, tyre: 0.7 }, sedan: { n: 4, idle: 720, max: 5200, soft: 520, knock: 0, loud: 0.75, tyre: 1 }, hatch: { n: 4, idle: 780, max: 5700, soft: 640, knock: 0, loud: 0.8, tyre: 0.9 },
  suv: { n: 6, idle: 680, max: 5000, soft: 480, knock: 0, loud: 0.85, tyre: 1.15 }, taxi: { n: 4, idle: 750, max: 4800, soft: 560, knock: 0.12, loud: 0.75, tyre: 1 }, van: { n: 4, idle: 780, max: 4300, soft: 600, knock: 0.5, loud: 1, tyre: 1.1 },
  pickup: { n: 4, idle: 750, max: 4200, soft: 560, knock: 0.6, loud: 1.05, tyre: 1.2 }, bus: { n: 6, idle: 560, max: 2300, soft: 420, knock: 0.75, loud: 1.5, tyre: 1.5 }, truck: { n: 6, idle: 580, max: 2500, soft: 480, knock: 1, loud: 1.6, tyre: 1.6 },
  scooter: { n: 1, idle: 1700, max: 8000, soft: 1500, knock: 0, loud: 0.7, tyre: 0.3 },
};
export const KINDS = Object.keys(VOICES), VOICE_LIST = KINDS.map((k) => VOICES[k]), SEATS = 6;
export const TRAFFIC_PARAMS = ['kind', 'rpm', 'load', 'roll', 'left', 'right', 'near'];

export class TrafficCore {
  constructor(sr = 48000) {
    this.sr = sr; this.seed = 7; const make = () => new Float64Array(SEATS);
    this.phase = make(); this.slow = make(); this.fast = make(); this.f1 = make(); this.f2 = make(); this.kick = make(); this.t1 = make(); this.t2 = make(); this.l = make(); this.r = make(); this.revs = make(); this.count = new Int32Array(SEATS); this.kind = new Int32Array(SEATS).fill(-1);
  }
  // set: SEATS rows of TRAFFIC_PARAMS. Adds into L and R.
  render(L, R, count, set) {
    const sr = this.sr, wide = TRAFFIC_PARAMS.length, dt = count / sr, k = 1 - Math.exp(-dt / 0.03);
    for (let s = 0; s < SEATS; s++) {
      const o = s * wide, l1 = set[o + 4], r1 = set[o + 5]; let l = this.l[s], r = this.r[s];
      if (l1 + r1 + l + r < 1e-5) { this.l[s] = this.r[s] = 0; this.kind[s] = -1; continue; }
      const kind = clamp(Math.round(set[o]), 0, VOICE_LIST.length - 1), v = VOICE_LIST[kind], load = set[o + 2], roll = set[o + 3] * v.tyre, near = set[o + 6];
      if (kind !== this.kind[s]) { this.kind[s] = kind; this.revs[s] = set[o + 1]; }
      const was = this.revs[s]; this.revs[s] += (set[o + 1] - was) * k; const now = Math.max(100, this.revs[s]);
      const inc = (now / 120 / sr) * v.n, long = Math.max(40 / (now * 6), 0.0004), ks = Math.exp(-1 / (long * sr)), kf = Math.exp(-4 / (long * sr)), cut = 1 - Math.exp((-TAU * v.soft * (0.6 + load + now / v.max) * near) / sr), dull = 1 - Math.exp((-TAU * (500 + 1500 * near)) / sr);
      const dl = (l1 - l) * k / count, dr = (r1 - r) * k / count, loud = v.loud * (0.55 + 0.6 * load) * 1.5, knock = v.knock * (1 - 0.5 * now / v.max) * near;
      let { [s]: p } = this.phase, a = this.slow[s], b = this.fast[s], f1 = this.f1[s], f2 = this.f2[s], kick = this.kick[s], t1 = this.t1[s], t2 = this.t2[s], seed = this.seed;
      for (let i = 0; i < count; i++) {
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; const white = seed / 2147483648;
        p += inc;
        if (p >= 1) { p -= 1; const late = p / inc, c = (this.count[s] = (this.count[s] + 1) % v.n), hit = 1 + 0.12 * ((c * 3) % v.n) / v.n + 0.06 * white; a += hit * 2.1 * Math.exp(-late / (long * sr)); b += hit * 2.1 * Math.exp((-late * 4) / (long * sr)); kick += knock; }
        const x = (a - b) * (1 + 0.15 * white) + kick * white * 0.7; a *= ks; b *= kf; kick *= 0.985;
        f1 += (x - f1) * cut; f2 += (f1 - f2) * cut;
        t1 += (white - t1) * dull; t2 += (t1 - t2) * 0.03;
        this.dc ??= new Float64Array(SEATS); this.dc[s] += (f2 - this.dc[s]) * 0.004;
        const y = (f2 - this.dc[s]) * loud + (t1 - t2) * roll; l += dl; r += dr;
        L[i] += y * l; R[i] += y * r;
      }
      this.phase[s] = p; this.slow[s] = a; this.fast[s] = b; this.f1[s] = f1; this.f2[s] = f2; this.kick[s] = kick; this.t1[s] = t1; this.t2[s] = t2; this.l[s] = l; this.r[s] = r; this.seed = seed;
    }
  }
}

/* ---------- Inside the audio thread ---------- */
if (globalThis.registerProcessor) {
  const slot = (name) => ({ name, defaultValue: 0, automationRate: 'k-rate' });
  registerProcessor('overtake-engine', class extends AudioWorkletProcessor {
    static get parameterDescriptors() { return ['rpm', 'load', 'cut', 'on'].map(slot); }
    constructor(o) { super(); this.core = new EngineCore(sampleRate, o.processorOptions?.id); this.port.onmessage = (m) => this.core.car(m.data); }
    process(_, [out], p) { this.core.awake = p.on[0] > 0; this.core.render(out[0], out[1], 0, out[0].length, p.rpm[0], p.load[0], p.cut[0] > 0.5); return true; }
  });
  registerProcessor('overtake-traffic', class extends AudioWorkletProcessor {
    static get parameterDescriptors() { const all = []; for (let s = 0; s < SEATS; s++) for (const n of TRAFFIC_PARAMS) all.push(slot(n + s)); return all; }
    constructor() { super(); this.core = new TrafficCore(sampleRate); this.set = new Float32Array(SEATS * TRAFFIC_PARAMS.length); this.names = []; for (let s = 0; s < SEATS; s++) for (const n of TRAFFIC_PARAMS) this.names.push(n + s); }
    process(_, [out], p) { for (let i = 0; i < this.names.length; i++) this.set[i] = p[this.names[i]][0]; this.core.render(out[0], out[1], out[0].length, this.set); return true; }
  });
}
