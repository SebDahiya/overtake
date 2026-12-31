// How much the graphics card is asked to do, and the automatic choice. The numbers are explained in CONTRACTS.md.
export const TIERS = {
  low: { scale: 0.6, samples: 0, shadowSize: 1024, shadowRanges: 1, ao: 0, grass: 3000, detail: 0.4, rain: 1200 },
  medium: { scale: 0.8, samples: 2, shadowSize: 1024, shadowRanges: 2, ao: 0, grass: 16000, detail: 0.75, rain: 3000 },
  high: { scale: 1, samples: 2, shadowSize: 2048, shadowRanges: 2, ao: 1, grass: 26000, detail: 1, rain: 6000 },
  ultra: { scale: 1, samples: 4, shadowSize: 2048, shadowRanges: 2, ao: 2, grass: 40000, detail: 1, rain: 6000 },
};
const ORDER = Object.keys(TIERS);
const ROOM = { low: 7, medium: 7, high: 9 }; // a frame must be this quick, in milliseconds, before the next step up is tried
// Above SLOW a 60 Hz or 144 Hz screen starts to miss frames, so the picture gets smaller. Below FAST it may grow again.
const SLOW = 13.5, FAST = 9.8, WINDOW = 24, CALM = 15; // CALM: seconds between a change and growing again
// The browser and our own code need part of a frame too, so frames can come late although the card is below SLOW. When more than
// OFTEN of the last RECENT frames came later than LATE seconds and the card needs at least BUSY, the picture gets smaller as well.
// After that it only grows again below EASY, otherwise it would be late again at once.
const LATE = 0.018, OFTEN = 0.15, RECENT = 90, BUSY = 9.5, EASY = 7.8;

// apply(settings, scale, all): all is false when only the size of the picture changes.
export function createQuality(gl, { choice = 'auto', last = 'medium', apply, save = () => {} }) {
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'), asked = [], times = [], failed = new Set();
  let tier = TIERS[choice] ? choice : TIERS[last] ? last : 'medium', trim = 1, count = 0, open = null, wait = 2, still = 0, tight = false; const gaps = [];
  const use = (all) => apply(TIERS[tier], TIERS[tier].scale * trim, all);
  const forget = () => { times.length = gaps.length = 0; wait = 2; };
  const late = () => gaps.length === RECENT && gaps.filter((g) => g > LATE).length > RECENT * OFTEN;
  const usual = () => (times.length < WINDOW ? null : [...times].sort((a, b) => a - b)[Math.floor(WINDOW * 0.75)]);
  const note = (ms) => { if (wait > 0) return; times.push(ms); if (times.length > WINDOW) times.shift(); };
  return {
    get tier() { return tier; }, get choice() { return choice; }, get trim() { return trim; },
    start() { use(true); },
    choose(name) { choice = TIERS[name] ? name : 'auto'; if (TIERS[name]) tier = name; trim = 1; tight = false; failed.clear(); forget(); use(true); },
    // Around the drawing of one frame. Only every fourth one is timed.
    before() { if (choice === 'auto' && timer && !open && asked.length < 4 && count++ % 4 === 0) { open = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, open); } },
    after(gap, driving) {
      if (open) { gl.endQuery(timer.TIME_ELAPSED_EXT); asked.push(open); open = null; }
      if (choice !== 'auto' || gap > 0.1) return;
      wait -= gap; still += gap;
      if (timer) {
        const broken = gl.getParameter(timer.GPU_DISJOINT_EXT);
        while (asked.length && gl.getQueryParameter(asked[0], gl.QUERY_RESULT_AVAILABLE)) { const q = asked.shift(); if (!broken) note(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); }
      } else note(gap * 1000 - 3); // without a timer the time between frames has to do; 60 per second counts as fine
      if (!driving) gaps.length = 0; else if (wait <= 0) { gaps.push(gap); if (gaps.length > RECENT) gaps.shift(); }
      const ms = usual(), behind = ms > BUSY && late(); if (driving && behind) tight = true;
      if (driving && (ms > SLOW || behind) && trim > 0.72) { trim *= 0.9; still = 0; forget(); use(false); } // fewer pixels at once, the rest waits for the menu
      else if (driving && ms !== null && ms < (tight ? EASY : FAST) && trim < 0.95 && still > CALM) { trim = Math.min(1, trim / 0.9); still = 0; forget(); use(false); }
    },
    // Only from the menu or when a run starts: changing more than the size takes a moment.
    settle() {
      if (choice !== 'auto') return;
      const at = ORDER.indexOf(tier), ms = usual();
      if (trim < 0.8 && at > 0) { failed.add(tier); tier = ORDER[at - 1]; }
      else if (ms !== null && ms < (ROOM[tier] ?? 0) && !failed.has(ORDER[at + 1])) tier = ORDER[at + 1];
      else return;
      trim = 1; save(tier); forget(); use(true);
    },
  };
}
