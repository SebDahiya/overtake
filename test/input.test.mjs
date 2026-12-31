import test from 'node:test';
import assert from 'node:assert/strict';
import { curve, stickSteer, trigger, dragReach, dragSteer, dragAnchor, tiltAngle, tiltSteer, keySteer, rumble, createInput } from '../input.js';
const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);

/* ---------- Math ---------- */
test('curves start at 0 behind the dead zone, only rise, and reach full lock on both sides', () => {
  for (const f of [(x) => curve(x, 0.1, 1.5), (x) => stickSteer(x, 0.5), stickSteer, (x) => stickSteer(x, 1.5), (x) => dragSteer(x * 100, 100)]) {
    let last = -1;
    for (let x = -1; x <= 1.0001; x += 0.01) { const y = f(x); assert.ok(y >= last - 1e-9 && y - last < 0.08 && Math.abs(y + f(-x)) < 1e-9); last = y; }
    near(f(1), 1, 1e-6); assert.equal(f(0.04), 0);
  }
  assert.equal(stickSteer(0.11), 0); assert.ok(stickSteer(0.5, 0.5) < stickSteer(0.5) && stickSteer(0.5) < stickSteer(0.5, 1.5));
  assert.equal(trigger(0.05), 0); assert.equal(trigger(1), 1); assert.equal(trigger(undefined), 0);
});
test('a dragging finger never has to come all the way back', () => {
  const reach = dragReach(400);
  assert.ok(reach >= 60 && reach <= 130 && dragReach(400, 1.5) < reach);
  let anchor = dragAnchor(100, 400, reach); assert.equal(dragSteer(400 - anchor, reach), 1);
  assert.ok(dragSteer(400 - reach * 1.5 - anchor, reach) < -0.3);
});
test('tilt reads the same turn of the phone in every way of holding it', () => {
  near(tiltAngle(90, 0), 0); near(tiltAngle(0, 20), 20); near(tiltAngle(50, 0), 0);
  // Build the readings from a real turn: hold the phone at some lean, then turn it like a wheel
  for (const screen of [0, 90, 180, -90, 270]) for (const lean of [20, 45, 80]) for (const turn of [-40, -10, 0, 25]) {
    const r = Math.PI / 180, l = lean * r, t = turn * r, s = screen * r;
    const sx = -Math.sin(t), sy = Math.cos(t) * Math.sin(l), z = Math.cos(t) * Math.cos(l); // up, seen from the screen
    const x = sx * Math.cos(s) + sy * Math.sin(s), y = -sx * Math.sin(s) + sy * Math.cos(s); // up, seen from the phone
    near(tiltAngle(Math.asin(y) / r, Math.atan2(-x, z) / r, screen), turn, 0.01);
  }
  assert.equal(tiltSteer(11, 10), 0); assert.equal(tiltSteer(60, 10), 1); assert.equal(tiltSteer(-60, 10), -1); assert.ok(tiltSteer(22, 10) > 0.2 && tiltSteer(22, 10) < 0.5);
});
test('the newest direction key counts', () => {
  assert.equal(keySteer(new Set()), 0); assert.equal(keySteer(new Set(['gas', 'left'])), -1);
  assert.equal(keySteer(new Set(['left', 'right'])), 1); assert.equal(keySteer(new Set(['right', 'left'])), -1);
});
test('the gamepad shakes for crashes, brakes at the limit and rough ground, and rests on a road', () => {
  const calm = { air: 0, rough: 0.05, slipF: 0, slipR: 0, abs: false };
  assert.equal(rumble(calm, []).ms, 0); assert.ok(rumble(calm, [{ type: 'crash', force: 20 }]).strong > 0.8);
  assert.ok(rumble({ ...calm, abs: true }, []).weak > 0.3 && rumble({ ...calm, rough: 0.6 }, []).strong > 0.1);
  assert.equal(rumble({ ...calm, rough: 0.6, air: 1 }, []).ms, 0);
});

/* ---------- Devices, on a pretend page ---------- */
class Thing extends EventTarget {
  constructor() { super(); this.on = new Set(); this.classList = { add: (c) => this.on.add(c), remove: (c) => this.on.delete(c), toggle: (c, v) => (v ? this.on.add(c) : this.on.delete(c)) }; }
  fire(type, more = {}) { const e = new Event(type, { cancelable: true }); for (const k in more) Object.defineProperty(e, k, { value: more[k] }); this.dispatchEvent(e); return e; }
}
function page(options = {}) {
  const win = new Thing(), canvas = new Thing(), pedals = { gas: new Thing(), brake: new Thing() }, pads = [null], frames = [];
  Object.assign(win, { document: new Thing(), innerWidth: 400, performance, navigator: { getGamepads: () => pads, vibrate() {} }, screen: { orientation: Object.assign(new Thing(), { angle: 0 }) }, requestAnimationFrame: (f) => frames.push(f) });
  win.document.body = win.document.activeElement = {};
  const input = createInput({ canvas, pedals, win, ...options }), seen = [], sim = { phase: 'playing', speed: 30 };
  input.onAction((a) => seen.push(a)); input.read(sim);
  return { win, canvas, pedals, pads, frames, input, seen, sim, read: () => ({ ...input.read(sim) }), key: (code, up, more) => win.fire(up ? 'keyup' : 'keydown', { code, ...more }) };
}
const makePad = (more = {}) => ({ index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), ...more });
const press = (pad, i, v = 1) => { pad.buttons[i] = { pressed: v > 0.5, value: v }; };

test('holding two keys for one direction and letting one go keeps steering', () => {
  const p = page();
  p.key('ArrowLeft'); p.key('KeyA'); assert.equal(p.read().steer, -1);
  p.key('KeyA', true); assert.equal(p.read().steer, -1);
  p.key('ArrowRight'); assert.equal(p.read().steer, 1); p.key('ArrowRight', true); assert.equal(p.read().steer, -1);
  p.key('ArrowLeft', true); assert.equal(p.read().steer, 0); assert.equal(p.read().analog, false);
  p.input.keys.add('gas'); assert.equal(p.read().gas, 1);
});
test('keys: actions fire once, browser shortcuts are left alone, menus keep their keys', () => {
  const p = page();
  p.key('KeyC'); p.key('KeyC', false, { repeat: true }); p.key('KeyR', false, { ctrlKey: true }); p.key('KeyP');
  assert.deepEqual(p.seen, ['camera', 'pause']);
  assert.equal(p.key('Space').defaultPrevented, true); assert.equal(p.read().hand, true);
  p.input.release(); assert.equal(p.key('Space').defaultPrevented, false); p.key('KeyC'); p.key('Enter');
  assert.deepEqual(p.seen, ['camera', 'pause', 'confirm']); assert.equal(p.read().hand, false);
});
test('everything lets go on blur and when the page is hidden', () => {
  for (const hide of [(p) => p.win.fire('blur'), (p) => { p.win.document.hidden = true; p.win.document.fire('visibilitychange'); }, (p) => p.input.release()]) {
    const p = page({ coarse: false });
    p.key('ArrowUp'); p.key('KeyD'); p.pedals.brake.fire('pointerdown', { pointerType: 'touch' }); p.canvas.fire('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 50 });
    assert.ok(p.pedals.brake.on.has('on')); hide(p);
    assert.deepEqual(p.read(), { steer: 0, gas: 0, brake: 0, hand: false, analog: true }); assert.ok(!p.pedals.brake.on.has('on'));
  }
});
test('on foot the keys walk, run and jump, F asks for the door only while playing, and the stick walks too', () => {
  const p = page(), feet = () => { const { x, y, run, jump } = p.input.read(p.sim, true); return [x, +y.toFixed(2), run, jump]; };
  for (const k of ['ArrowUp', 'KeyD', 'ShiftLeft', 'Space', 'KeyF']) p.key(k); assert.deepEqual(feet(), [1, 1, true, true]); assert.deepEqual(p.seen, ['door']);
  for (const k of ['ArrowUp', 'KeyD', 'ShiftLeft', 'Space', 'KeyF']) p.key(k, true); p.key('ArrowDown'); assert.deepEqual(feet(), [0, -1, false, false]);
  p.input.release(); p.key('KeyF'); assert.deepEqual(p.seen, ['door']);
  const pad = makePad(); p.pads[0] = pad; p.win.fire('gamepadconnected', { gamepad: pad }); p.read(); pad.axes[1] = -1; press(pad, 7); assert.deepEqual(feet().slice(1, 3), [1, true]); press(pad, 1); feet(); assert.deepEqual(p.seen, ['door', 'door']);
});
test('gamepad: analog stick and triggers, buttons once per press, pause when it goes away', () => {
  const p = page(), pad = makePad(); p.pads[0] = pad; p.win.fire('gamepadconnected', { gamepad: pad });
  pad.axes[0] = 0.6; press(pad, 7, 0.5); let r = p.read();
  assert.equal(p.input.device, 'gamepad'); assert.ok(r.analog && r.steer > 0.2 && r.steer < 0.6 && r.gas > 0.3 && r.gas < 0.6);
  pad.axes[0] = 0.08; press(pad, 7, 0); press(pad, 6, 1); press(pad, 0); r = p.read(); assert.deepEqual(r, { steer: 0, gas: 0, brake: 1, hand: true, analog: true });
  press(pad, 3); p.read(); p.read(); assert.deepEqual(p.seen, ['camera']);
  press(pad, 14); assert.deepEqual([p.read().steer, p.read().analog], [-1, false]);
  p.pads[0] = null; p.win.fire('gamepaddisconnected', { gamepad: pad }); assert.deepEqual(p.seen, ['camera', 'pause']); assert.equal(p.read().brake, 0); assert.equal(p.input.device, 'keyboard');
});
test('gamepad: A confirms in a menu, also with no frames read, and does not start with the handbrake on', () => {
  const p = page(), pad = makePad(); p.pads[0] = pad; p.win.fire('gamepadconnected', { gamepad: pad });
  p.input.release(); press(pad, 0); p.frames.shift()(); assert.deepEqual(p.seen, ['confirm']);
  assert.equal(p.read().hand, false); press(pad, 0, 0); p.read(); press(pad, 0); assert.equal(p.read().hand, true); assert.deepEqual(p.seen, ['confirm']);
});
test('gamepad: Start pauses, and the pause menu then listens to the same gamepad', () => {
  const p = page(), pad = makePad(); p.pads[0] = pad; p.win.fire('gamepadconnected', { gamepad: pad });
  p.input.onAction((a) => { if (a === 'pause') p.input.release(); });
  press(pad, 9); p.read(); assert.ok(p.seen.includes('pause')); press(pad, 9, 0); // as in main.js: the phase stays 'playing', the frames of the game stop
  const from = p.seen.length, frame = () => p.frames.splice(0).forEach((f) => f());
  frame(); press(pad, 13); frame(); press(pad, 13, 0); frame(); press(pad, 0); frame(); press(pad, 0, 0); frame(); press(pad, 1); frame();
  assert.deepEqual(p.seen.slice(from), ['down', 'confirm', 'back']);
});
test('touch: drag is analog, sides are not, both pedals pull the handbrake, and phones cruise', () => {
  const p = page({ coarse: true, settings: { touch: 'drag' } });
  p.sim.speed = 10; assert.equal(p.read().gas, 1); p.sim.speed = 30; assert.equal(p.read().gas, 0);
  p.canvas.fire('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 200 }); assert.equal(p.read().steer, 0);
  p.win.fire('pointermove', { pointerId: 1, clientX: 240 }); let r = p.read(); assert.ok(r.analog && r.steer > 0.2 && r.steer < 0.7);
  p.win.fire('pointermove', { pointerId: 1, clientX: 390 }); p.read(); p.win.fire('pointermove', { pointerId: 1, clientX: 270 }); assert.ok(p.read().steer < -0.3);
  p.win.fire('pointerup', { pointerId: 1 }); assert.equal(p.read().steer, 0);
  for (const id of ['gas', 'brake']) p.pedals[id].fire('pointerdown', { pointerType: 'touch' });
  r = p.read(); assert.deepEqual([r.gas, r.brake, r.hand], [1, 0, true]);
  const q = page({ coarse: true, settings: { touch: 'sides' } }); q.canvas.fire('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 20 });
  assert.deepEqual([q.read().steer, q.read().analog], [-1, false]);
});
test('tilt: asks at once from the tap, takes the first reading as the middle, and falls back when refused', async () => {
  let asked = 0; const settings = { touch: 'drag' }, p = page({ coarse: true, settings });
  p.win.DeviceOrientationEvent = { requestPermission: () => { asked++; return Promise.resolve('granted'); } };
  const wait = p.input.enableTilt(); assert.equal(asked, 1, 'must ask before anything else, or iPhones refuse');
  await new Promise((r) => setTimeout(r, 5)); p.win.fire('deviceorientation', { beta: 40, gamma: 6 }); assert.equal(await wait, true);
  assert.equal(p.input.device, 'tilt'); assert.equal(p.read().steer, 0);
  p.win.fire('deviceorientation', { beta: 40, gamma: 45 }); assert.ok(p.read().steer > 0.5 && p.read().analog);
  p.input.calibrate(); assert.equal(p.read().steer, 0);
  p.win.screen.orientation.angle = 90; p.win.screen.orientation.fire('change'); p.win.fire('deviceorientation', { beta: 10, gamma: -50 }); assert.equal(p.read().steer, 0);
  settings.tilt = false; p.read(); assert.equal(p.input.tilt, 'off'); assert.equal(p.input.device, 'touch');
  for (const answer of [() => Promise.resolve('denied'), () => Promise.reject(new Error('no tap'))]) {
    const q = page({ coarse: true }); q.win.DeviceOrientationEvent = { requestPermission: answer };
    assert.equal(await q.input.enableTilt(), false); assert.equal(q.input.tilt, 'refused');
    q.canvas.fire('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 100 }); q.win.fire('pointermove', { pointerId: 1, clientX: 180 }); assert.equal(q.read().steer, 1);
  }
  assert.equal(await page().input.enableTilt(), false);
});
test('vibration goes to the gamepad and can be switched off', () => {
  const settings = {}, p = page({ settings }), pad = makePad(); let shakes = 0;
  pad.vibrationActuator = { playEffect: (kind, o) => { shakes++; assert.ok(kind === 'dual-rumble' && o.strongMagnitude <= 1 && o.duration > 0); return Promise.resolve(); } };
  p.pads[0] = pad; press(pad, 7); p.read(); p.input.vibrate({ air: 0 }, [{ type: 'crash', force: 12 }]); assert.equal(shakes, 1);
  settings.vibration = false; p.input.vibrate({ air: 0 }, [{ type: 'crash', force: 12 }]); assert.equal(shakes, 1);
});
