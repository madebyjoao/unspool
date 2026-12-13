// Balance sim: a human-like bot plays every level on Easy / Normal / Hard.
// env: RUNS (per level+difficulty, default 20), SKILL (0..1, chance to make the sensible pick, default 0.75),
//      THINK (ticks between decisions, default 8), LEVELS (e.g. 1-12 or 3,5)
import { makeLevel, DIFFS, rng, TUNE } from '../src/levels.js';
if (process.env.K) TUNE.k = +process.env.K;
if (process.env.GEN !== '1') TUNE.live = true; // GEN=1 uses the levels baked into src/levels.gen.js
import { newGame, step, tap, canTap, front, PH, TPS, reach, nextLayerOf, cloneGame } from '../src/sim.js';
import { careful } from '../src/bot.js';

const RUNS = +(process.env.RUNS || 20), SKILL = +(process.env.SKILL || 0.9), THINK = +(process.env.THINK || 8);
const lvArg = process.env.LEVELS || '1-12';
const levels = lvArg.includes('-') ? (() => { const [a, b] = lvArg.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); })() : lvArg.split(',').map(Number);

const BOT = process.env.BOT || 'plan';
export function botPlay(lv, slots, seed, skill = SKILL, bot = BOT) {
  const R = rng(seed), g = newGame(lv, slots);
  for (let t = 0; t < 60 * 60 * TPS && !g.won && !g.stuck; t++) {
    if (t % THINK === 0) (bot === 'expert' ? expert : careful)(g, R, skill);
    step(g);
  }
  return { won: g.won, secs: g.tick / TPS, left: g.board.aliveN / g.board.V };
}
// A careful player: takes spools whose colour is in the row being pulled and not already covered by a spool
// in a slot; when nothing can move, takes the spool whose colour comes up soonest. With chance 1 - skill
// a decision is a careless tap instead.
// Expert: tries each possible tap (and waiting), plays each forward with the careful player, keeps the best.
function rollout(g, R) { let t = 0; for (; t < 20000 && !g.won && !g.stuck; t++) { if (t % THINK === 0) careful(g, R, 1); step(g); } return g.won ? 1e9 - t : g.board.V - g.board.aliveN; }
function expert(g, R, skill) {
  const opts = g.cols.map((_, i) => i).filter(i => canTap(g, i)); if (!opts.length) return;
  if (R() > skill) { if (R() < 0.5) tap(g, opts[Math.floor(R() * opts.length)]); return; }
  const free = g.slots.filter(s => s.s < 0).length; if (free > 2 && g.tick % (THINK * 4)) { careful(g, R, 1); return; }
  let best = -1, bs = -1;
  for (const i of [...opts, -1]) { const c = cloneGame(g); if (i >= 0) tap(c, i); for (let k = 0; k < THINK; k++) step(c); const sc = rollout(c, R); if (sc > bs) { bs = sc; best = i; } }
  if (best >= 0) tap(g, best);
}
if (process.argv[1].endsWith("tools/sim.mjs")) {
  console.log(`RUNS=${RUNS} SKILL=${SKILL} THINK=${THINK}  wins (avg time) Easy / Normal / Hard`);
  for (const n of levels) {
    const t0 = Date.now(), lv = makeLevel(n), out = [];
    for (const [k, d] of Object.entries(DIFFS)) {
      let w = 0, secs = 0; for (let r = 0; r < RUNS; r++) { const res = botPlay(lv, d.slots, n * 1000 + r); if (res.won) { w++; secs += res.secs; } }
      out.push(`${String(w).padStart(2)}/${RUNS} (${w ? Math.round(secs / w) : '-'}s)`);
    }
    console.log(`L${String(n).padEnd(3)} ${lv.title.padEnd(15)} st ${String(lv.shape.vox.length / 4).padStart(4)} sp ${String(lv.spools.length).padStart(3)} k${lv.k} b${lv.blockers || 0} col ${lv.shape.colors.length}  ${out.join('  ')}   [${Date.now() - t0} ms]`);
  }
}
export function debugEnd(lv, slots, bot = 'expert') {
  const R = rng(1), g = newGame(lv, slots);
  for (let t = 0; t < 60 * 60 * TPS && !g.won && !g.stuck; t++) { if (t % THINK === 0) (bot === 'expert' ? expert : careful)(g, R, 1); step(g); }
  return g;
}
