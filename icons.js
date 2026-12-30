// Every drawing of the interface, made for this game. Plain lines and shapes that take the colour of the text around them.
const svg = (box, body, extra = '') => `<svg viewBox="0 0 ${box}" aria-hidden="true" ${extra}>${body}</svg>`;
const line = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';

// Large pale drawings in the corner of the menu tiles, 120 by 90
export const ART = {
  garage: svg('120 90', `<path d="M8 90V34L60 8l52 26v56" ${line} stroke-width="7"/><path d="M26 48h68M26 60h68" ${line} stroke-width="5"/><path d="M38 90V78q2-9 10-10h24q8 1 10 10v12z" fill="currentColor"/>`),
  infinite: svg('120 90', `<path d="M60 50C48 30 40 24 28 24a22 22 0 0 0 0 52c12 0 20-6 32-26s20-26 32-26a22 22 0 0 1 0 52C80 76 72 70 60 50z" ${line} stroke-width="11"/>`),
  fuel: svg('120 90', `<path d="M28 90V24q0-8 8-8h32q8 0 8 8v66z" fill="currentColor"/><path d="M38 28h28v18H38z" fill="var(--tile)"/><path d="M76 54h8q8 0 8 8v10a7 7 0 0 0 14 0V38L92 24" ${line} stroke-width="7"/>`),
  time: svg('120 90', `<circle cx="44" cy="40" r="17" fill="currentColor"/><path d="M44 6v8M10 40h8M20 16l6 6M68 16l-6 6M20 64l6-6" ${line} stroke-width="6"/><path d="M52 86a16 16 0 0 1 2-32 22 22 0 0 1 42-2 17 17 0 0 1 4 34z" fill="currentColor" stroke="var(--tile)" stroke-width="5"/>`),
  traffic: svg('120 90', `<path d="M6 60q2-14 10-15l8-14q3-5 9-5h22q6 0 9 5l8 14q8 1 10 15v16H6z" fill="currentColor"/><path d="M30 34h28l6 11H24z" fill="var(--tile)"/><path d="M76 50l-6-16q2-4 7-4h18q5 0 7 4l6 12q6 1 7 12v14H88" ${line} stroke-width="6"/>`),
  settings: svg('120 90', `<path d="M20 20h80M20 48h80M20 76h80" ${line} stroke-width="7"/><circle cx="74" cy="20" r="11" fill="currentColor"/><circle cx="40" cy="48" r="11" fill="currentColor"/><circle cx="84" cy="76" r="11" fill="currentColor"/>`),
  controls: svg('120 90', `<circle cx="60" cy="50" r="36" ${line} stroke-width="9"/><circle cx="60" cy="50" r="9" fill="currentColor"/><path d="M25 46h26M69 46h26M60 60v25" ${line} stroke-width="8"/>`),
};
// Garage tiles, 48 by 48
export const ICON = {
  car: svg('48 48', `<path d="M4 31q0-7 7-8l6-8q2-3 6-3h9q4 0 6 3l5 8q3 1 3 6v4H4z" fill="currentColor"/><path d="M19 17h12l3 6H15z" fill="var(--tile)"/><circle cx="14" cy="34" r="5" fill="currentColor" stroke="var(--tile)" stroke-width="2"/><circle cx="36" cy="34" r="5" fill="currentColor" stroke="var(--tile)" stroke-width="2"/>`),
  paint: svg('48 48', `<path d="M15 20h16v20q0 3-3 3H18q-3 0-3-3z" fill="currentColor"/><path d="M17 17q1-5 6-5t6 5z" fill="currentColor"/><path d="M20 5h6v5h-6z" fill="currentColor"/><path d="M33 7h.1M38 4h.1M38 10h.1M43 7h.1" ${line} stroke-width="3.4"/>`),
  wheels: svg('48 48', `<circle cx="24" cy="24" r="18" ${line} stroke-width="6"/><path d="M24 24V9M24 24l14-5M24 24l9 12M24 24l-9 12M24 24L10 19" ${line} stroke-width="3.6"/><circle cx="24" cy="24" r="4" fill="currentColor"/>`),
  tint: svg('48 48', `<path d="M5 36L16 14q1-3 5-3h20q3 0 3 3v22z" fill="currentColor"/><path d="M20 32l12-17M29 32l9-13" stroke="var(--tile)" stroke-width="3" stroke-linecap="round"/>`),
  height: svg('48 48', `<path d="M24 6v36M24 6l-7 8M24 6l7 8M24 42l-7-8M24 42l7-8" ${line} stroke-width="4.4"/><path d="M5 24h9M34 24h9" ${line} stroke-width="4.4"/>`),
  tyres: svg('48 48', `<rect x="13" y="5" width="22" height="38" rx="8" fill="currentColor"/><path d="M13 14l11 6 11-6M13 24l11 6 11-6M13 34l11 6 11-6" fill="none" stroke="var(--tile)" stroke-width="3"/>`),
};
// Round lights of the driving display, 24 by 24
export const LAMP = {
  abs: svg('24 24', `<circle cx="12" cy="12" r="6.4" ${line} stroke-width="1.6"/><path d="M4.6 6a9.5 9.5 0 0 0 0 12M19.4 6a9.5 9.5 0 0 1 0 12" ${line} stroke-width="1.6"/><path d="M12 8.6v4M12 15.2v.1" ${line} stroke-width="2"/>`),
  tc: svg('24 24', `<path d="M7 10l1.4-3.6h7.2L17 10v4H7z" ${line} stroke-width="1.6"/><path d="M8.5 16.5q-2 1.5 0 3M15.5 16.5q-2 1.5 0 3" ${line} stroke-width="1.6"/>`),
  hand: svg('24 24', `<circle cx="12" cy="12" r="6.4" ${line} stroke-width="1.6"/><path d="M4.6 6a9.5 9.5 0 0 0 0 12M19.4 6a9.5 9.5 0 0 1 0 12" ${line} stroke-width="1.6"/><path d="M10.6 15V9h2a1.7 1.7 0 0 1 0 3.6h-2" ${line} stroke-width="1.6"/>`),
  lights: svg('24 24', `<path d="M13 6.5q7 .5 7 5.5t-7 5.5q-2-5.5 0-11z" ${line} stroke-width="1.6"/><path d="M9.5 7.5l-5 1M9 12H4M9.5 16l-5 1" ${line} stroke-width="1.6"/>`),
};
export const CHEVRON = (left) => svg('16 16', `<path d="M${left ? '10.5 2.5L5 8l5.5 5.5' : '5.5 2.5L11 8l-5.5 5.5'}" fill="none" stroke="currentColor" stroke-width="2.4"/>`);
