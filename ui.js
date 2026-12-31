// The interface: menu tiles, lists of settings, the driving display and the words of the garage. It draws no cars.
// It knows nothing about the game. main.js hands over what can be changed and gets told what was chosen.
import { ART, ICON, LAMP, CHEVRON } from './icons.js';

const $ = (id) => document.getElementById(id), all = (q, at = document) => [...at.querySelectorAll(q)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Which of the boxes lies in this direction? Boxes are { x, y, w, h }. Gives an index, or -1 when there is none.
export function nextBox(boxes, from, way) {
  const a = boxes[from], side = way === 'left' || way === 'right', sign = way === 'left' || way === 'up' ? -1 : 1;
  let best = -1, least = Infinity;
  boxes.forEach((b, i) => {
    if (i === from) return;
    const dx = b.x + b.w / 2 - a.x - a.w / 2, dy = b.y + b.h / 2 - a.y - a.h / 2, go = (side ? dx : dy) * sign;
    if (go < 4) return;
    // Distance between the edges across the direction: 0 when the boxes overlap
    const off = side ? Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h)) : Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
    const far = go + off * 3 + Math.abs(side ? dy : dx) * 0.2;
    if (far < least) { least = far; best = i; }
  });
  return best;
}
// Five values from 0 to 1 as points of a chart
export const star = (values, cx, cy, r) => values.map((v, i) => { const a = (i / values.length) * Math.PI * 2 - Math.PI / 2; return `${(cx + Math.cos(a) * r * v).toFixed(1)},${(cy + Math.sin(a) * r * v).toFixed(1)}`; }).join(' ');

// on: what main.js does for { drive, resume, mode, traffic, garage, leave, part, option, select }. lists: { settings, time, controls, credits } each gives { title, rows }.
export function createUI({ on, lists, device = () => 'keyboard', sound = null }) {
  const page = document.body, last = {};
  let screen = 'menu', open = null, chosen = null;
  const write = (id, v) => { if (last[id] !== v) $(id).textContent = last[id] = v; };

  /* ---------- What is selected ---------- */
  const here = () => $({ menu: 'menu', panel: 'panel', garage: 'garage' }[screen]);
  const targets = () => { const at = here(); return at ? all('.tile, .row, .plain, #partTiles button, #select, #options button', at).filter((o) => !o.disabled && o.offsetParent) : []; };
  function mark(o, focus = true) {
    if (chosen !== o) { if (chosen && o) sound?.tick(); chosen?.classList.remove('on'); chosen = o; o?.classList.add('on'); }
    if (o && focus) { o.focus({ preventScroll: true }); o.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }
  document.addEventListener('focusin', (e) => { const o = e.target.closest?.('.tile, .row, .plain, #partTiles button, #select, #options button'); if (o) mark(o, false); });
  document.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; const o = e.target.closest?.('.tile, .row'); if (o) mark(o, false); });
  function move(way) {
    if (chosen?.matches('.row') && (way === 'left' || way === 'right')) return turn(chosen, way === 'left' ? -1 : 1);
    const list = targets(), at = list.indexOf(chosen);
    if (at < 0) return mark(list[0]);
    const to = nextBox(list.map((o) => { const r = o.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }), at, way);
    if (to >= 0) mark(list[to]);
    else if (screen === 'panel') $('rows').scrollBy({ top: way === 'down' ? 80 : way === 'up' ? -80 : 0 });
  }

  /* ---------- Lists ---------- */
  const turn = (el, d) => { sound?.tick(); el.row.change(d); el.show(); };
  function list(name) {
    open = name; const { title, rows } = lists[name]();
    $('panelTitle').textContent = title;
    $('rows').replaceChildren(...rows.map((r) => {
      if (r.head) { const h = document.createElement('h3'); h.textContent = r.head; return h; }
      if (r.html) { const p = document.createElement('p'); p.innerHTML = r.html; if (r.key) p.className = 'key'; return p; }
      const el = document.createElement('div'); el.className = 'row'; el.tabIndex = 0; el.row = r; el.setAttribute('role', 'spinbutton'); el.setAttribute('aria-label', r.name);
      el.innerHTML = `<span></span><div><button tabindex="-1" aria-label="Less">${CHEVRON(true)}</button><output></output><button tabindex="-1" aria-label="More">${CHEVRON(false)}</button></div>`;
      el.firstChild.textContent = r.name;
      el.show = () => { const v = r.value(); el.querySelector('output').textContent = v; el.setAttribute('aria-valuetext', v); };
      all('button', el).forEach((b, i) => b.addEventListener('click', () => { mark(el); turn(el, i ? 1 : -1); }));
      el.show(); return el;
    }));
    go('panel'); $('rows').scrollTop = 0;
  }

  /* ---------- Screens ---------- */
  function hints() {
    const pad = device() === 'gamepad', touch = device() === 'touch' || device() === 'tilt';
    const keys = pad ? [['A', 'Select'], ['B', 'Back']] : [['Enter', 'Select'], ['Esc', screen === 'menu' ? 'Keep driving' : 'Back']];
    if (screen === 'menu' && page.dataset.phase !== 'paused') keys.pop();
    if (screen === 'garage' && !touch) keys.push([pad ? 'Right stick' : 'Mouse', 'Turn the car']);
    for (const p of all('.hint')) p.innerHTML = touch ? '' : keys.map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join('');
  }
  function go(to) {
    screen = to; page.dataset.screen = to; mark(null, false);
    if (to === 'drive') { document.activeElement?.blur?.(); return; }
    hints();
    mark(to === 'menu' ? $('go') : to === 'panel' ? (here().querySelector('.row') ?? $('back')) : here().querySelector('#options [aria-pressed=true]') ?? targets()[0]);
  }
  const back = () => { const from = open; if (screen === 'panel') { open = null; go('menu'); mark(document.querySelector(`[data-open=${from}]`) ?? $('go')); } else if (screen === 'garage') on.leave(); else if (page.dataset.phase === 'paused') on.drive(); };

  for (const [name, art] of [['garage', 'garage'], ['time', 'time'], ['settings', 'settings'], ['controls', 'controls']]) document.querySelector(`[data-open=${name}]`).insertAdjacentHTML('beforeend', ART[art]);
  document.querySelector('[data-act=traffic]').insertAdjacentHTML('beforeend', ART.traffic);
  document.querySelector('[data-act=mode]').insertAdjacentHTML('beforeend', ART.infinite);
  $('go').addEventListener('click', () => on.drive());
  for (const o of all('[data-open]')) o.addEventListener('click', () => (o.dataset.open === 'garage' ? on.garage() : list(o.dataset.open)));
  for (const o of all('[data-act]')) o.addEventListener('click', () => on[o.dataset.act]());
  $('back').addEventListener('click', back); $('leave').addEventListener('click', () => on.leave()); $('select').addEventListener('click', () => on.select());
  $('credit').addEventListener('click', (e) => { if (e.target.closest('button')) list('credits'); });
  for (const o of all('.end')) { o.innerHTML = CHEVRON(o.dataset.roll < 0); o.addEventListener('click', () => { const l = all('#options button'), at = l.findIndex((b) => b.getAttribute('aria-pressed') === 'true'); l[(at + +o.dataset.roll + l.length) % l.length]?.click(); }); }
  addEventListener('keydown', (e) => {
    if (screen === 'drive' || e.ctrlKey || e.metaKey || e.altKey) return;
    const way = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.code];
    if (way) { e.preventDefault(); move(way); }
  });

  // Browsers allow sound only after a click or a key
  for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => { if (screen !== 'drive') sound?.wake(); }, { passive: true });
  document.addEventListener('click', (e) => { if (e.target.closest?.('button')) sound?.choose(); });

  /* ---------- Driving display ---------- */
  const LIGHTS = ['abs', 'tc', 'hand', 'lights'];
  $('lamps').innerHTML = LIGHTS.map((k) => `<i>${LAMP[k]}</i>`).join('');
  const lamps = all('#lamps i'), loads = all('#tyres .load'), style = (el, key, name, v) => { if (last[key] !== v) { last[key] = v; el.style[name] = v; } };
  const flag = (el, key, name, v) => { if (last[key] !== v) { last[key] = v; el.classList.toggle(name, v); } };
  const hue = (slip) => { const k = Math.round(clamp(slip * 1.4 - 0.15, 0, 1) * 8) / 8; return `rgb(255 ${Math.round(255 - 133 * k)} ${Math.round(255 - 224 * k)})`; }; // white with grip, orange when it slides
  return {
    go, back, list, refresh() { if (open && screen === 'panel') for (const r of all('.row')) r.show(); },
    get screen() { return screen; },
    // Words from the keyboard, gamepad or phone buttons. Gives true when the interface used it.
    action(name) {
      if (screen === 'drive') return false;
      if (name === 'up' || name === 'down' || name === 'left' || name === 'right') { hints(); move(name); return true; }
      if (name === 'back' || (name === 'pause' && screen !== 'menu')) { back(); return true; }
      if (name === 'confirm') { if (chosen?.matches('.row')) turn(chosen, 1); else (chosen ?? $('go')).click(); return true; }
      return false;
    },
    // Tiles: { car, facts, credit, mode, traffic, time, best, phase, results }
    menu(m) {
      $('carName').textContent = m.car; $('carFacts').textContent = m.facts; $('credit').innerHTML = m.credit;
      const fuel = m.mode === 'fuel', tile = document.querySelector('[data-act=mode]');
      $('modeTag').textContent = fuel ? 'Fuel' : 'Infinite'; tile.querySelector('span').textContent = fuel ? 'Fuel. Fill up on the way.' : 'Infinite. Just drive.';
      if (last.mode !== m.mode) { last.mode = m.mode; tile.querySelector('svg').remove(); tile.insertAdjacentHTML('beforeend', ART[fuel ? 'fuel' : 'infinite']); $('fuelDial').toggleAttribute('hidden', !fuel); }
      document.querySelector('[data-act=traffic] span').textContent = m.traffic ? 'On' : 'Off';
      document.querySelector('[data-open=time] span').textContent = m.time; $('best').textContent = m.best; $('bestLabel').textContent = fuel ? 'Best score in Fuel' : 'Best score in Infinite';
      $('goText').textContent = m.phase === 'paused' ? 'Keep driving' : m.phase === 'over' ? 'Drive again' : 'Drive'; $('goNote').textContent = m.phase === 'over' ? 'The tank is empty.' : '';
      $('results').hidden = !m.results;
      if (m.results) { const [a, b, c, d] = m.results; $('rScore').textContent = a; $('rDist').textContent = b; $('rCars').textContent = c; $('rBest').textContent = d; }
    },
    loading(part) { $('load').hidden = part >= 1; $('load').firstChild.style.transform = `scaleX(${part})`; },
    bare(v) { page.classList.toggle('bare', v); },
    hud(s, { night, turn }) {
      write('score', s.score.toLocaleString('en')); write('passed', String(s.passed)); write('dist', (s.distance / 1000).toFixed(1) + ' km'); write('speed', String(Math.round(s.speed * 3.6)));
      write('gear', s.gear < 0 ? 'R' : s.gear === 0 ? 'N' : String(s.gear));
      const slide = Math.round(s.drift / 10) * 10; if (slide >= 30) write('drift', '+' + slide); flag($('slide'), 'slide', 'live', slide >= 30);
      style($('rev'), 'rev', 'strokeDasharray', `${(clamp(s.rpm / ((s.rpmMax || 7000) / 0.88), 0, 1) * 100).toFixed(1)} 200`);
      style($('gasBar'), 'gas', 'transform', `scaleY(${(+s.gas || 0).toFixed(2)})`); style($('brakeBar'), 'brake', 'transform', `scaleY(${(+s.brake || 0).toFixed(2)})`);
      flag(lamps[0], 'l0', 'lit', !!s.abs); flag(lamps[1], 'l1', 'lit', !!s.tc); flag(lamps[2], 'l2', 'lit', !!s.hand); flag(lamps[3], 'l3', 'lit', !!night);
      for (let i = 0; i < 4; i++) { style(loads[i], 'load' + i, 'transform', `scaleY(${clamp(s.wheels[i].load / 2, 0.04, 1).toFixed(2)})`); style(loads[i], 'slip' + i, 'fill', hue(s.wheels[i].slip)); }
      if (s.mode !== 'fuel') { if (last.station !== false) { last.station = false; $('station').hidden = true; } return; }
      write('fuel', String(Math.ceil(s.fuel))); style($('fuelArc'), 'fuelArc', 'strokeDasharray', `${Math.ceil(s.fuel)} 200`); flag($('fuelDial'), 'fuelLow', 'low', s.fuel < 25); flag($('station'), 'stationLow', 'low', s.fuel < 25);
      if (last.station !== !!s.station) { last.station = !!s.station; $('station').hidden = !s.station; }
      if (s.station) { const far = s.station.far; write('stationFar', s.filling ? 'Filling up' : far < 30 ? 'Stop at a pump' : far < 1000 ? Math.round(far / 10) * 10 + ' m' : (far / 1000).toFixed(1) + ' km'); style($('arrow'), 'arrow', 'transform', `rotate(${Math.round(turn(s.station))}deg)`); }
    },
    // parts: [{ id, name }], options: [{ id, name, picture, colour }], values: five numbers 0 to 1 for now and after
    garage({ parts, part, options, option, name, text, button, ready, now, then }) {
      const keep = chosen?.dataset.key;
      $('partTiles').innerHTML = parts.map((p) => `<button data-key="part-${p.id}" data-part="${p.id}" aria-pressed="${p.id === part}">${ICON[p.id]}${p.name}</button>`).join('');
      $('options').innerHTML = options.map((o) => `<button data-key="option-${o.id}" data-option="${o.id}" aria-pressed="${o.id === option}">${o.picture ? `<img src="${o.picture}" alt="" loading="lazy">` : ''}${o.colour ? `<u style="background:${o.colour}"></u>` : ''}<span>${o.name}</span></button>`).join('');
      for (const b of all('[data-part]')) b.addEventListener('click', () => on.part(b.dataset.part));
      for (const b of all('[data-option]')) b.addEventListener('click', () => on.option(b.dataset.option));
      $('aboutName').textContent = name; $('aboutText').textContent = text; $('select').textContent = button; $('select').disabled = !ready; $('chart').classList.toggle('same', now.every((v, i) => Math.abs(v - then[i]) < 0.005));
      const names = ['Speed', 'Acceleration', 'Grip', 'Braking', 'Off road'], ring = [1, 0.66, 0.33].map((k) => `<polygon class="net" points="${star([k, k, k, k, k], 130, 124, 78)}"/>`).join('');
      const words = names.map((n, i) => { const [x, y] = star(names.map(() => 1.2), 130, 124, 78).split(' ')[i].split(','); return `<text x="${x}" y="${+y + 5}" text-anchor="${i === 0 ? 'middle' : i < 3 ? (i === 1 ? 'middle' : 'start') : i === 3 ? 'end' : 'middle'}">${n}</text>`; }).join('');
      $('chart').querySelector('svg').innerHTML = `${ring}<polygon class="now" points="${star(now, 130, 124, 78)}"/><polygon class="then" points="${star(then, 130, 124, 78)}"/>${words}`;
      const again = keep && document.querySelector(`[data-key="${keep}"]`); if (again && screen === 'garage') mark(again);
      document.querySelector('#options [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    },
  };
}
