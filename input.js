// Keyboard, gamepad, touch and tilt, turned into one input for the car. No drawing in here.
// The math comes first and is plain functions, so it can be tested without a browser.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
const RAD = Math.PI / 180;

/* ---------- Math ---------- */
// Cuts off a dead zone, then grows from 0 again, so there is no jump at its edge. A bend above 1 is calmer near the middle.
export function curve(v, dead = 0, bend = 1) {
  const a = Math.abs(v);
  return a <= dead ? 0 : Math.sign(v) * Math.min(1, (a - dead) / (1 - dead)) ** bend;
}
// A low sensitivity makes small movements smaller. Full lock can always be reached.
export const stickSteer = (x, sensitivity = 1) => curve(clamp(x, -1, 1), 0.12, 1.7 / clamp(sensitivity, 0.5, 1.5));
export const trigger = (v) => curve(clamp(v || 0, 0, 1), 0.06, 1.15);
// How far a finger must move for full lock, in pixels
export const dragReach = (width, sensitivity = 1) => clamp(width * 0.2, 60, 130) / clamp(sensitivity, 0.5, 1.5);
export const dragSteer = (dx, reach) => curve(clamp(dx / reach, -1, 1), 0.05, 1.25);
// When the finger goes past full lock the middle follows it, so steering back works at once
export const dragAnchor = (anchor, x, reach) => clamp(anchor, x - reach, x + reach);
// How far the phone is turned like a steering wheel, in degrees, right is positive. Works flat, upright and in both landscapes.
export function tiltAngle(beta, gamma, screen = 0) {
  const b = beta * RAD, g = gamma * RAD, s = screen * RAD;
  const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b); // where up is, seen from the phone
  return Math.asin(clamp(-(x * Math.cos(s) - y * Math.sin(s)), -1, 1)) / RAD;
}
export const tiltSteer = (angle, middle = 0, sensitivity = 1) => curve(clamp((wrap(angle - middle) * clamp(sensitivity, 0.5, 1.5)) / 28, -1, 1), 0.06, 1.25);
// Keys are a Set in the order they were pressed. With both directions held, the newest one counts.
export function keySteer(keys) {
  let steer = 0;
  for (const k of keys) if (k === 'left') steer = -1; else if (k === 'right') steer = 1;
  return steer;
}
// Strength of both motors of a gamepad, 0 to 1, and how long
export function rumble(sim, events, out = {}) {
  let strong = 0, weak = 0, ms = 0;
  for (const e of events) {
    if (e.type === 'crash') { strong = Math.max(strong, clamp(e.force / 22, 0.45, 1)); weak = Math.max(weak, 0.7); ms = 320; }
    else if (e.type === 'scrape') { weak = Math.max(weak, 0.5); ms = Math.max(ms, 120); }
    else if (e.type === 'land') { strong = Math.max(strong, clamp(e.force, 0.2, 0.9)); ms = Math.max(ms, 180); }
    else if (e.type === 'kerb') { strong = Math.max(strong, 0.3 * (e.force ?? 0.5) + 0.1); ms = Math.max(ms, 80); }
  }
  if (!ms && !sim.air) {
    strong = 0.35 * (sim.rough || 0);
    weak = Math.max(sim.abs ? 0.45 : 0, 0.35 * Math.max(sim.slipR || 0, sim.slipF || 0), 0.15 * (sim.rough || 0));
    if (strong < 0.05 && weak < 0.05) strong = weak = 0; else ms = 120;
  }
  out.strong = strong; out.weak = weak; out.ms = ms;
  return out;
}

/* ---------- Devices ---------- */
const DRIVE = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'hand', ShiftLeft: 'run', ShiftRight: 'run' };
const ACTIONS = { KeyM: 'sound', KeyP: 'pause', Escape: 'pause', KeyT: 'time', KeyR: 'reset', KeyC: 'camera', KeyN: 'traffic', KeyH: 'display', KeyF: 'door', KeyE: 'door' };
const RUNNING_ONLY = new Set(['reset', 'camera', 'traffic', 'display', 'door']);
// Standard gamepad: A or right shoulder is the handbrake, in a menu A confirms
const BUTTONS = { 1: 'door', 2: 'reset', 3: 'camera', 8: 'time', 9: 'pause', 12: 'sound', 13: 'display' };
const MENU = { 1: 'back', 12: 'up', 13: 'down', 14: 'left', 15: 'right' }; // the same buttons in a menu
const A = 0, SHOULDER = 5, LT = 6, RT = 7, PAD_LEFT = 14, PAD_RIGHT = 15;

export function createInput({ canvas, pedals = {}, coarse = false, settings = {}, win = globalThis } = {}) {
  const doc = win.document, nav = win.navigator ?? {}, keys = new Set(), held = new Map(), listeners = [];
  const out = { steer: 0, gas: 0, brake: 0, hand: false, analog: false }, feet = { x: 0, y: 0, run: false, jump: false }, buzz = { strong: 0, weak: 0, ms: 0 };
  const base = coarse ? 'touch' : 'keyboard', touches = new Map(), foot = { gas: false, brake: false };
  let device = base, running = false; // running: the car is being driven, so keys must not press buttons on the page
  const act = (name) => { for (const fn of listeners) fn(name); };

  /* Keyboard: the same action may be held by two keys, so it ends when the last one is let go */
  win.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(text|search|email|number)$/.test(e.target?.type ?? '')) return;
    const name = ACTIONS[e.code];
    if (name) { if (!e.repeat && (running || !RUNNING_ONLY.has(name))) { device = 'keyboard'; act(name); } return; }
    if (!running) { if (e.code === 'Enter' && !e.repeat && (!doc || !doc.activeElement?.matches?.('button, a'))) act('confirm'); return; }
    const drive = DRIVE[e.code];
    if (!drive) return;
    e.preventDefault(); device = 'keyboard';
    if (held.has(e.code)) return;
    held.set(e.code, drive); keys.delete(drive); keys.add(drive); // newest last
  });
  win.addEventListener('keyup', (e) => {
    if (e.key === 'Meta') { held.clear(); keys.clear(); return; } // browsers forget to report keys let go while Meta is down
    const drive = held.get(e.code) ?? DRIVE[e.code];
    if (!drive) return;
    held.delete(e.code);
    for (const other of held.values()) if (other === drive) return;
    keys.delete(drive);
  });

  /* Touch: the first finger steers. Both pedals together pull the handbrake. */
  canvas?.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !running) return;
    touches.set(e.pointerId, { from: e.clientX, x: e.clientX, side: e.clientX < win.innerWidth / 2 ? -1 : 1 });
    if (device !== 'tilt') device = 'touch';
  });
  win.addEventListener('pointermove', (e) => { const t = touches.get(e.pointerId); if (t) t.x = e.clientX; });
  for (const n of ['pointerup', 'pointercancel']) win.addEventListener(n, (e) => touches.delete(e.pointerId));
  for (const id of ['gas', 'brake']) {
    const b = pedals[id], set = (v) => { foot[id] = v; b.classList.toggle('on', v); };
    if (!b) continue;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (e.pointerType !== 'mouse' && device !== 'tilt') device = 'touch'; set(true); });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => set(false));
  }
  win.addEventListener('contextmenu', (e) => e.preventDefault());

  /* Tilt */
  let tilt = 'off', angle = 0, middle = null, heard = 0, wakeTilt = null; // off, on, refused, missing
  const now = () => win.performance?.now() ?? Date.now();
  const screenAngle = () => win.screen?.orientation?.angle ?? win.orientation ?? 0;
  const onTilt = (e) => {
    if (e.beta == null || e.gamma == null) return;
    angle = tiltAngle(e.beta, e.gamma, screenAngle()); heard = now();
    middle ??= angle; wakeTilt?.();
  };
  const turned = () => { middle = null; }; // another way up: the next reading is the new middle
  win.screen?.orientation?.addEventListener?.('change', turned);
  win.addEventListener('orientationchange', turned);
  function stopTilt(why) { win.removeEventListener('deviceorientation', onTilt); tilt = why; settings.tilt = false; if (device === 'tilt') device = base; return false; }
  // Call this straight from a tap: iPhones only ask for permission then. When it gives false, touch steering stays.
  async function enableTilt() {
    const D = win.DeviceOrientationEvent;
    if (!D) return stopTilt('missing');
    if (D.requestPermission) { try { if ((await D.requestPermission()) !== 'granted') return stopTilt('refused'); } catch { return stopTilt('refused'); } }
    middle = null; heard = 0;
    win.addEventListener('deviceorientation', onTilt);
    const works = await new Promise((done) => { const t = setTimeout(() => done(false), 1200); wakeTilt = () => { clearTimeout(t); done(true); }; });
    wakeTilt = null;
    if (!works) return stopTilt('missing');
    tilt = 'on'; settings.tilt = true; device = 'tilt';
    return true;
  }

  /* Gamepad: read again every frame, also in menus, so its buttons work there too */
  const down = [], stale = [];
  let pad = null, padSteer = 0, padDigital = 0, padGas = 0, padBrake = 0, padHand = false, looping = false, stick = '', again = 0;
  function clearPad() { padSteer = padDigital = padGas = padBrake = 0; padHand = false; }
  function lostPad() {
    pad = null; clearPad(); down.length = stale.length = 0;
    if (device !== 'gamepad') return;
    device = base;
    if (running) act('pause');
  }
  function poll() {
    if (!nav.getGamepads) return;
    let found = null;
    for (const g of nav.getGamepads()) {
      if (!g || !g.connected) continue;
      if (!found || g.index === pad?.index) found = g;
      if (g.index !== pad?.index && g.buttons.some((b) => b.pressed)) { found = g; break; } // the one in use wins
    }
    if (!found) { if (pad) lostPad(); return; }
    if (pad && found.index !== pad.index) down.length = stale.length = 0;
    pad = found;
    const on = (i) => { const b = pad.buttons[i]; return !!b && (b.pressed || b.value > 0.5); };
    let used = Math.abs(pad.axes[0] || 0) > 0.25;
    for (let i = 0; i < pad.buttons.length; i++) {
      const v = on(i), first = v && !down[i];
      down[i] = v;
      if (!v) stale[i] = false;
      used ||= v;
      if (!first) continue;
      device = 'gamepad';
      if (i === A && !running) { stale[A] = true; act('confirm'); } // and do not start with the handbrake on
      else if (!running && MENU[i]) act(MENU[i]);
      else if (BUTTONS[i] && (running || !RUNNING_ONLY.has(BUTTONS[i]))) act(BUTTONS[i]);
    }
    if (used) device = 'gamepad';
    // The left stick moves through menus: one step for each push, and more while it is held
    const sx = pad.axes[0] || 0, sy = pad.axes[1] || 0, way = running || Math.max(Math.abs(sx), Math.abs(sy)) < 0.55 ? '' : Math.abs(sx) > Math.abs(sy) ? (sx < 0 ? 'left' : 'right') : sy < 0 ? 'up' : 'down';
    if (way !== stick) { stick = way; again = now() + 420; if (way) act(way); } else if (way && now() > again) { again = now() + 140; act(way); }
    const live = (i) => on(i) && !stale[i];
    padSteer = stickSteer(pad.axes[0] || 0, settings.sensitivity);
    padDigital = (live(PAD_RIGHT) ? 1 : 0) - (live(PAD_LEFT) ? 1 : 0);
    padGas = trigger(pad.buttons[RT]?.value); padBrake = trigger(pad.buttons[LT]?.value);
    padHand = live(A) || live(SHOULDER);
  }
  function loop() { if (!pad) { looping = false; return; } poll(); win.requestAnimationFrame(loop); }
  win.addEventListener('gamepadconnected', () => { poll(); if (!looping && win.requestAnimationFrame) { looping = true; win.requestAnimationFrame(loop); } });
  win.addEventListener('gamepaddisconnected', (e) => { if (!pad || e.gamepad?.index === pad.index) lostPad(); });

  /* Together */
  function release() {
    running = false;
    keys.clear(); held.clear(); touches.clear(); clearPad();
    for (let i = 0; i < down.length; i++) stale[i] = down[i];
    for (const id of ['gas', 'brake']) { foot[id] = false; pedals[id]?.classList.remove('on'); }
    out.steer = out.gas = out.brake = 0; out.hand = out.analog = false;
    if (buzz.ms) { buzz.ms = 0; try { pad?.vibrationActuator?.reset?.()?.catch?.(() => {}); } catch {} }
  }
  win.addEventListener('blur', release);
  doc?.addEventListener?.('visibilitychange', () => doc.hidden && release());

  function touchSteer() {
    if (settings.touch === 'sides') { let s = 0; for (const t of touches.values()) s += t.side; return clamp(s, -1, 1); }
    for (const t of touches.values()) {
      const reach = dragReach(win.innerWidth, settings.sensitivity);
      t.from = dragAnchor(t.from, t.x, reach);
      return dragSteer(t.x - t.from, reach);
    }
    return 0;
  }
  // walking: the player is on foot. Then the answer is { x, y, run, jump }, and x and y say where to go, seen from the camera
  function read(sim, walking = false) {
    running = !sim || sim.phase === 'playing'; // first, because poll may pause the game and release() ends the run of the keys
    poll();
    if (sim && settings.sensitivity) sim.sensitivity = clamp(settings.sensitivity, 0.5, 1.5);
    if (tilt === 'on' && !settings.tilt) stopTilt('off');
    const key = keySteer(keys), finger = touchSteer(), both = foot.gas && foot.brake;
    out.analog = false;
    if (key) out.steer = key;
    else if (padDigital) out.steer = padDigital;
    else if (padSteer) { out.steer = padSteer; out.analog = true; }
    else if (touches.size) { out.steer = finger; out.analog = settings.touch !== 'sides'; }
    else if (tilt === 'on' && middle !== null && now() - heard < 1000) { out.steer = tiltSteer(angle, middle, settings.sensitivity); out.analog = true; }
    else { out.steer = 0; out.analog = device === 'gamepad' || (device === 'touch' && settings.touch !== 'sides'); }
    out.hand = keys.has('hand') || padHand || both;
    out.brake = Math.max(keys.has('brake') || (foot.brake && !both) ? 1 : 0, padBrake);
    out.gas = Math.max(keys.has('gas') || foot.gas ? 1 : 0, padGas);
    if ((device === 'touch' || device === 'tilt') && coarse && !out.brake && (sim?.speed ?? 0) < 24 && !walking) out.gas = 1; // phones cruise by themselves
    if (walking) {
      const up = -curve(clamp(pad?.axes[1] || 0, -1, 1), 0.15, 1.3);
      feet.x = out.steer; feet.y = clamp((keys.has('gas') || foot.gas ? 1 : 0) - (keys.has('brake') || foot.brake ? 1 : 0) + up, -1, 1);
      feet.run = keys.has('run') || padGas > 0.4 || (foot.gas && Math.abs(finger) < 0.6); feet.jump = keys.has('hand') || padHand; return feet;
    }
    return out;
  }
  let quietUntil = 0;
  function vibrate(sim, events = []) { // call before the events are taken out of the list
    if (settings.vibration === false) return;
    const t = now(), big = events.length > 0;
    if (t < quietUntil && !big) return;
    const r = rumble(sim, events, buzz);
    if (!r.ms) return;
    if (device === 'gamepad') {
      quietUntil = t + (big ? r.ms : 90);
      try { pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: r.ms, strongMagnitude: r.strong, weakMagnitude: r.weak })?.catch?.(() => {}); } catch {}
    } else if (device !== 'keyboard' && big && r.strong > 0.4) { quietUntil = t + 150; nav.vibrate?.(Math.round(r.ms * 0.25)); }
  }
  return {
    keys, read, poll, release, enableTilt, vibrate,
    calibrate() { middle = null; if (tilt === 'on' && now() - heard < 1000) middle = angle; },
    onAction(fn) { listeners.push(fn); },
    get device() { return device; },
    get tilt() { return tilt; },
    get lookX() { return pad?.axes[2] || 0; }, // right stick, turns the car in the garage
  };
}
