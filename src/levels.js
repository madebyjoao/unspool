// Level list and the level generator. Every level is built from a seed and is always solvable:
// the spool order is made by unravelling the shape one spool at a time, so taking the spools in that
// order (one at a time) always clears it. Spools are then dealt into columns, keeping that order possible.
import { SHAPES, buildShape } from './shapes.js';
import { newBoard, pick, removeVox, newGame, step, tap, freeSlots, reach } from './sim.js';
import { botWins } from './bot.js';
import GEN from './levels.gen.js';

export const DIFFS = {
  easy: { name: 'Easy', slots: 6, coins: 0.75 },
  normal: { name: 'Normal', slots: 5, coins: 1 },
  hard: { name: 'Hard', slots: 4, coins: 1.5 },
};

// cap = spool size range, links/hidden = share of linked / hidden spools
const BASE = [
  { shape: 'dice', cap: [10, 24], cols: 3, k: 2, blockers: 0 },
  { shape: 'melon', cap: [12, 30], cols: 4, k: 2, blockers: 1 },
  { shape: 'checker', cap: [22, 40], cols: 4, k: 2, blockers: 2 },
  { shape: 'duck', cap: [18, 40], cols: 4, links: 0.14, tip: 'links', k: 2, blockers: 2 },
  { shape: 'donut', cap: [18, 45], cols: 5, links: 0.1, k: 3, blockers: 3 },
  { shape: 'mushroom', cap: [20, 45], cols: 5, hidden: 0.3, tip: 'hidden', k: 3, blockers: 3 },
  { shape: 'cactus', cap: [20, 50], cols: 5, links: 0.12, hidden: 0.3, k: 3, blockers: 2 },
  { shape: 'berry', cap: [30, 60], cols: 5, links: 0.12, hidden: 0.25, k: 3, blockers: 4 },
  { shape: 'planet', cap: [20, 40], cols: 5, links: 0.08, hidden: 0.15, k: 3, blockers: 3 },
  { shape: 'cupcake', cap: [20, 48], cols: 5, links: 0.1, hidden: 0.2, k: 3, blockers: 5 },
  { shape: 'penguin', cap: [24, 55], cols: 5, links: 0.15, hidden: 0.3, k: 3, blockers: 6 },
  { shape: 'cube', cap: [30, 64], cols: 5, links: 0.15, hidden: 0.35, k: 3, blockers: 6 },
];
export const LEVEL_COUNT = BASE.length;

export function levelDef(n) { // n starts at 1; after the last one the shapes come back with bigger, trickier spools
  if (n <= BASE.length) return { ...BASE[n - 1], n, seed: n * 7919 };
  const k = (n - BASE.length - 1) % (BASE.length - 1) + 1, d = BASE[k], loop = Math.floor((n - BASE.length - 1) / (BASE.length - 1)) + 1;
  const g = Math.min(1.6, 1 + 0.12 * loop);
  return { ...d, n, seed: n * 7919 + 13, cap: [Math.round(d.cap[0] * g), Math.round(d.cap[1] * g)], k: Math.min(3, (d.k || 2) + (loop > 1 ? 1 : 0)), cols: 5, links: Math.min(0.25, (d.links || 0.1) + 0.04 * loop), hidden: Math.min(0.5, (d.hidden || 0.2) + 0.06 * loop), tip: null, remix: loop, blockers: Math.min(9, (d.blockers || 3) + loop) };
}

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const TUNE = {}; // the balance sim can override level settings here
const cache = new Map();
export function makeLevel(n) {
  if (cache.has(n)) return cache.get(n);
  const def = levelDef(n), sh = SHAPES[def.shape], shape = buildShape(sh);
  // remixed loops swap the palette around so the shape feels new
  if (def.remix) { const r = rng(def.seed + 5), order = shape.colors.map((_, i) => i).sort(() => r() - 0.5); shape.colors = order.map(i => shape.colors[i]); shape.names = order.map(i => shape.names[i]); shape.syms = order.map(i => shape.syms[i]); }
  let lv = null;
  const pre = !TUNE.live && GEN[n];
  if (pre) lv = { shape, spools: pre.spools.map(([c, need, col, hidden, link]) => ({ c, need, col, hidden: !!hidden, link })), cols: pre.cols, k: pre.k, blockers: pre.blockers, colOrder: pre.colOrder };
  for (let k = TUNE.k || def.k || 2; k >= 1 && !lv; k--) for (let attempt = 0; attempt < 8 && !lv; attempt++) lv = generate({ ...def, k }, shape, def.seed + attempt * 101);
  lv.title = sh.title; lv.n = n; lv.def = def;
  cache.set(n, lv); return lv;
}

export function generate(def, shape, seed) {
  const R = rng(seed), K = def.k;
  const seq = unravel(def, shape, R, K); if (!seq) return null;
  // linked pairs: neighbours in the order with different colours
  const links = def.links || 0;
  for (let i = 2; i + 1 < seq.length; i++) if (seq[i].c !== seq[i + 1].c && R() < links) { seq[i].link = i + 1; seq[i + 1].link = i; i++; }
  // deal into columns, keeping each column in sequence order
  const cols = def.cols, len = new Array(cols).fill(0);
  for (let i = 0; i < seq.length; i++) {
    const min = Math.min(...len), opts = len.map((l, j) => l <= min + 1 ? j : -1).filter(j => j >= 0), col = opts[Math.floor(R() * opts.length)];
    seq[i].col = col; len[col]++;
    if (seq[i].link === i + 1) { seq[i + 1].col = col; len[col]++; i++; }
  }
  // hidden spools (never the first in a column)
  const seen = new Set();
  for (const s of seq) { if (!seen.has(s.col)) { seen.add(s.col); continue; } if (R() < (def.hidden || 0)) s.hidden = true; }
  const lv = { shape, spools: seq.map(s => ({ c: s.c, need: s.need, col: s.col, hidden: s.hidden, link: s.link ?? -1 })), cols, k: K };
  lv.colOrder = []; for (let c = 0; c < cols; c++) lv.colOrder.push([]); lv.spools.forEach((s, id) => lv.colOrder[s.col].push(id));
  const ok = () => [0, 1, 2].every(t => playsInOrder(lv, K + 1, seed + t)); // the order must work with one spare slot
  if (!ok()) { for (const s of lv.spools) s.link = -1; if (!ok()) return null; }
  addBlockers(lv, def, R, seed);
  return lv;
}

// Makes the spool order by playing the real rules with K slots: whenever a slot is free, a new spool is made
// for a colour in the row being pulled that the spools in the slots don't cover yet.
export function unravel(def, shape, R, K) {
  const g = newGame({ shape, spools: [], cols: 1 }, K), b = g.board, seq = [];
  for (let guard = 0; guard < 400000; guard++) {
    if (b.aliveN === 0 && g.slots.every(s => s.s < 0)) return seq;
    const free = g.slots.findIndex(s => s.s < 0);
    if (free >= 0) {
      const busy = new Set(); let pulling = false;
      for (const s of g.slots) if (s.s >= 0) { busy.add(g.spools[s.s].c); if (s.ph !== 2 || s.idle < 1) pulling = true; }
      const cand = []; let tot = 0;
      for (let c = 0; c < b.nc; c++) { const open = reach(b, c); if (open > 0 && !busy.has(c)) { const w = Math.pow(open, 1.3); cand.push([c, w]); tot += w; } }
      if (cand.length) {
        let r = R() * tot, c = cand[0][0]; for (const [cc, w] of cand) { if ((r -= w) <= 0) { c = cc; break; } }
        const rest = b.colLeft[c];
        let k = def.cap[0] + Math.floor(R() * (def.cap[1] - def.cap[0] + 1)); if (k > rest || rest - k < def.cap[0] * 0.6) k = rest;
        const lastSlot = g.slots.filter(s => s.s < 0).length === 1;
        if (lastSlot) k = Math.min(k, reach(b, c)); // the last free slot only gets a spool that can finish now
        const id = g.spools.length; g.spools.push({ id, c, need: k, left: k, col: 0, hidden: false, link: -1 });
        g.slots[free] = { s: id, ph: 1, t: 1, head: -1, idle: 0, ord: ++g.order, queued: false }; seq.push({ c, need: k });
        continue;
      } else if (!pulling) return null;
    }
    step(g);
    if (g.stuck && free < 0) return null;
  }
  return null;
}

// Tricks: move some spools that are needed late (often inner colours) towards the front of their row. To get
// past one you have to park it in a slot, without knowing when its colour will show up. Each move is kept
// only if the level can still be cleared with Hard's 4 slots.
function addBlockers(lv, def, R, seed) {
  const want = def.blockers || 0, n = lv.spools.length; let made = 0;
  for (let tries = 0; tries < want * 8 && made < want; tries++) {
    const id = Math.min(n - 1, Math.floor(n * (0.4 + 0.6 * R()))), sp = lv.spools[id];
    if (sp.link >= 0) continue;
    const col = lv.colOrder[sp.col], p = col.indexOf(id), np = Math.max(0, p - 1 - Math.floor(R() * 3));
    if (np >= p) continue;
    if (np > 0 && lv.spools[col[np - 1]].link === col[np]) continue; // don't split a linked pair
    const before = col.slice(); col.splice(p, 1); col.splice(np, 0, id);
    if ([0, 1, 2].every(t => digPlays(lv, 4, seed + 7 * t)) && (!TUNE.validate || [1, 2].every(t => botWins(lv, 5, seed + 31 * t, 1, 8, newGame, step, rng)))) { made++; lv.blockers = made; }
    else lv.colOrder[sp.col] = before;
  }
  for (const s of lv.spools) s.hidden = false; // re-mark hidden spools on the final order (never the front)
  lv.colOrder.forEach(col => col.forEach((id, i) => { if (i > 0 && R() < (def.hidden || 0)) lv.spools[id].hidden = true; }));
}
// plays the intended order, taking whatever blocks the next spool into a slot first
export function digPlays(lv, slots, seed = 1) {
  const g = newGame(lv, slots), R = rng(seed), done = new Uint8Array(lv.spools.length); let next = 0, wait = 0;
  for (let guard = 0; guard < 200000 && !g.won; guard++) {
    while (next < lv.spools.length && done[next]) next++;
    if (next < lv.spools.length && --wait <= 0) {
      const col = g.spools[next].col, f = g.cols[col][0];
      if (f !== undefined && tap(g, col)) { done[f] = 1; const fl = g.spools[f].link; if (fl >= 0) done[fl] = 1; wait = Math.floor(R() * 16); }
    }
    step(g); if (g.stuck) return false;
  }
  return g.won;
}

// checks the intended order works in the real rules: one spool (or linked pair) at a time
export function playsInOrder(lv, slots, seed = 1) {
  const g = newGame(lv, slots), R = rng(seed); let next = 0, wait = 0;
  for (let guard = 0; guard < 200000 && !g.won; guard++) {
    if (next < lv.spools.length && --wait <= 0) {
      const sp = g.spools[next]; if (g.cols[sp.col][0] !== next) return false;
      if (tap(g, sp.col)) { next += sp.link === next + 1 ? 2 : 1; wait = Math.floor(R() * 16); }
    }
    step(g); if (g.stuck) return false;
  }
  return g.won;
}
