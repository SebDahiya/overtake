// How much the graphics card is asked to do, and the automatic choice. The numbers are explained in CONTRACTS.md.
export const TIERS = {
  low: { scale: 0.75, samples: 0, shadowSize: 1024, shadowRanges: 1, ao: 0, grass: 6000, detail: 0.5, rain: 1500 },
  medium: { scale: 0.8, samples: 2, shadowSize: 1024, shadowRanges: 2, ao: 0, grass: 16000, detail: 0.75, rain: 3000 },
  high: { scale: 1, samples: 2, shadowSize: 2048, shadowRanges: 2, ao: 1, grass: 26000, detail: 1, rain: 6000 },
  ultra: { scale: 1, samples: 4, shadowSize: 2048, shadowRanges: 2, ao: 2, grass: 40000, detail: 1, rain: 6000 },
};
const ORDER = Object.keys(TIERS);
const ROOM = { low: 7, medium: 7, high: 9 }; // a frame must be this quick, in milliseconds, before the next step up is tried
// Above SLOW a 60 Hz or 144 Hz screen starts to miss frames, so the picture gets smaller. Below FAST it may grow again.
const SLOW = 13.5, FAST = 9.8, WINDOW = 24, CALM = 15; // CALM: seconds between a change and growing again

// apply(settings, scale, all): all is false when only the size of the picture changes.
export function createQuality(gl, { choice = 'auto', last = 'medium', apply, save = () => {} }) {
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'), asked = [], times = [], failed = new Set();
  let tier = TIERS[choice] ? choice : TIERS[last] ? last : 'medium', trim = 1, count = 0, open = null, wait = 2, still = 0;
  const use = (all) => apply(TIERS[tier], TIERS[tier].scale * trim, all);
  const forget = () => { times.length = 0; wait = 2; };
  const usual = () => (times.length < WINDOW ? null : [...times].sort((a, b) => a - b)[Math.floor(WINDOW * 0.75)]);
  const note = (ms) => { if (wait > 0) return; times.push(ms); if (times.length > WINDOW) times.shift(); };
  return {
    get tier() { return tier; }, get choice() { return choice; }, get trim() { return trim; },
    start() { use(true); },
    choose(name) { choice = TIERS[name] ? name : 'auto'; if (TIERS[name]) tier = name; trim = 1; failed.clear(); forget(); use(true); },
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
      const ms = usual();
      if (driving && ms > SLOW && trim > 0.72) { trim *= 0.9; still = 0; forget(); use(false); } // fewer pixels at once, the rest waits for the menu
      else if (driving && ms !== null && ms < FAST && trim < 0.95 && still > CALM) { trim = Math.min(1, trim / 0.9); still = 0; forget(); use(false); }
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
