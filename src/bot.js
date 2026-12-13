// The "careful player" bot: used by the balance sim and by the level builder to check that tricks are fair.
// It takes a spool whose colour is on the outside and not already covered, looks two spools deep in each row
// for colours needed now, keeps the last slot for a spool that can finish now, avoids a second spool of a
// colour already pulling (it would only queue), and when nothing can move takes the colour that comes soonest.
import { tap, canTap, front, PH, reach, nextLayerOf } from './sim.js';

export function careful(g, R, skill) {
  const opts = g.cols.map((_, i) => i).filter(i => canTap(g, i)); if (!opts.length) return;
  const b = g.board, moving = g.slots.some(s => s.s >= 0 && (s.ph !== PH.PULL || s.idle < 2));
  if (R() > skill) { if (R() < 0.5) tap(g, opts[Math.floor(R() * opts.length)]); return; }
  const cover = new Array(b.nc).fill(0);
  for (const s of g.slots) if (s.s >= 0 && s.ph !== PH.OUT) cover[g.spools[s.s].c] += g.spools[s.s].left;
  const open = (c) => reach(b, c) - cover[c];
  const atFront = new Set(opts.map(i => front(g, i).c));
  const free = g.slots.filter(s => s.s < 0).length;
  let best = -1, bs = 0.5;
  for (const i of opts) {
    const f = front(g, i), o = open(f.c); let sc = o > 0 ? 1 + Math.min(o, f.left) / f.left : -0.6;
    // what the player can see behind it (3 spools deep, hidden ones unknown)
    for (let j = 1; j < 3; j++) { const id = g.cols[i][j]; if (id === undefined) break; const sp = g.spools[id]; if (sp.hidden) break;
      if (open(sp.c) > 0 && !atFront.has(sp.c)) sc += 0.9 / j; }
    if (free === 1 && moving && o < f.left) sc -= 1.2; // keep the last slot unless this one can finish now
    if (o > 0 && g.slots.some(sl => sl.s >= 0 && sl.ph !== PH.OUT && g.spools[sl.s].c === f.c && g.spools[sl.s].left > 4)) sc -= 1.6; // it would only queue
    if (sc > bs) { bs = sc; best = i; }
  }
  if (best >= 0) { tap(g, best); return; }
  if (moving) return;
  // nothing can move: take the spool whose colour shows up in the lowest row above
  let bi = opts[0], by = 1e9;
  for (const i of opts) { const l = nextLayerOf(b, front(g, i).c); if (l >= 0 && l < by) { by = l; bi = i; } }
  tap(g, bi);
}


export function botWins(lv, slots, seed, skill = 1, think = 8, newGame, step, rng) {
  const R = rng(seed), g = newGame(lv, slots);
  for (let t = 0; t < 30 * 60 * 20 && !g.won && !g.stuck; t++) { if (t % think === 0) careful(g, R, skill); step(g); }
  return g.won;
}
