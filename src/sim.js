// Unspool game rules (pure, no DOM). Used by the game, the level generator and the balance sim.
//
// A shape is a set of coloured voxels ("stitches"), in layers like an onion: layer 0 is the outside skin,
// layer 1 is under it, and so on to the centre. Only the outermost layer still left can be pulled, so the
// colours inside stay a surprise until the layer above them is gone.
// Spools sit in columns; the player taps the front spool of a column and it moves into a free slot.
// Every tick each spool in a slot pulls one stitch of its colour from that layer (the one nearest its last
// stitch, so the yarn comes off in a continuous strand). Two spools of the same colour take turns: the one
// that came first pulls until it is full, the other waits. A spool leaves when its count reaches 0.
// You win when the shape is gone. You are stuck when nothing can move and no spool can be tapped.

export const TPS = 20;       // ticks per second
export const IN_T = 7;       // ticks a spool takes to fly into its slot
export const OUT_T = 8;      // ticks a full spool takes to leave
export const PH = { EMPTY: 0, IN: 1, PULL: 2, OUT: 3 };

// ------------------------------------------------------------------ board (voxels in layers)
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export function newBoard(shape) {
  const { dims, vox } = shape, [NX, NY, NZ] = dims, V = vox.length >> 2;
  const X = new Int16Array(V), Y = new Int16Array(V), Z = new Int16Array(V), C = new Uint8Array(V);
  const grid = new Int32Array(NX * NY * NZ).fill(-1);
  for (let i = 0; i < V; i++) { X[i] = vox[i * 4]; Y[i] = vox[i * 4 + 1]; Z[i] = vox[i * 4 + 2]; C[i] = vox[i * 4 + 3]; grid[(Y[i] * NZ + Z[i]) * NX + X[i]] = i; }
  const nc = shape.colors.length, at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= NX || y >= NY || z >= NZ) ? -1 : grid[(y * NZ + z) * NX + x];
  // layers: distance (in stitches) from the air outside
  const layer = new Uint8Array(V).fill(255), q = new Int32Array(V); let qh = 0, qt = 0;
  for (let i = 0; i < V; i++) if (DIRS.some(d => at(X[i] + d[0], Y[i] + d[1], Z[i] + d[2]) < 0)) { layer[i] = 0; q[qt++] = i; }
  while (qh < qt) { const i = q[qh++]; for (const d of DIRS) { const n = at(X[i] + d[0], Y[i] + d[1], Z[i] + d[2]); if (n >= 0 && layer[n] === 255) { layer[n] = layer[i] + 1; q[qt++] = n; } } }
  let nL = 0; for (let i = 0; i < V; i++) nL = Math.max(nL, layer[i] + 1);
  // a list of living stitches per (layer, colour)
  const len = new Int32Array(nL * nc), lists = [], pos = new Int32Array(V);
  for (let i = 0; i < V; i++) len[layer[i] * nc + C[i]]++;
  for (let k = 0; k < nL * nc; k++) { lists.push(new Int32Array(len[k])); len[k] = 0; }
  for (let i = 0; i < V; i++) { const k = layer[i] * nc + C[i]; pos[i] = len[k]; lists[k][len[k]++] = i; }
  const b = { dims, V, X, Y, Z, C, grid, nc, nL, layer, lists, len, pos, alive: new Uint8Array(V).fill(1), aliveN: V, colLeft: new Int32Array(nc), layerLeft: new Int32Array(nL), minL: 0 };
  for (let i = 0; i < V; i++) { b.colLeft[C[i]]++; b.layerLeft[layer[i]]++; }
  return b;
}
export function removeVox(b, i) {
  b.alive[i] = 0; b.aliveN--; b.colLeft[b.C[i]]--; b.layerLeft[b.layer[i]]--;
  const k = b.layer[i] * b.nc + b.C[i], L = b.lists[k], p = b.pos[i], last = L[--b.len[k]]; L[p] = last; b.pos[last] = p;
  while (b.minL < b.nL - 1 && !b.layerLeft[b.minL]) b.minL++;
}
// the stitch a spool of colour c pulls next (-1 = none on the outside)
export function pick(b, c, head) {
  const k = b.minL * b.nc + c, L = b.lists[k], n = b.len[k]; let best = -1, bd = 1e18;
  const hx = head >= 0 ? b.X[head] : 0, hy = head >= 0 ? b.Y[head] : 0, hz = head >= 0 ? b.Z[head] : 0;
  for (let j = 0; j < n; j++) {
    const v = L[j]; let d;
    if (head >= 0) { const dx = b.X[v] - hx, dy = b.Y[v] - hy, dz = b.Z[v] - hz; d = dx * dx + dy * dy + dz * dz; } else d = (b.Y[v] * 4096 + b.Z[v]) * 4096 + b.X[v];
    if (d < bd || (d === bd && v < best)) { best = v; bd = d; }
  }
  return best;
}
// how many stitches of colour c can be pulled right now
export const reach = (b, c) => b.len[b.minL * b.nc + c];
// the first layer (from the outside) that still has colour c (-1 = none left)
export function nextLayerOf(b, c) { for (let l = b.minL; l < b.nL; l++) if (b.len[l * b.nc + c]) return l; return -1; }
export function cloneBoard(b) {
  return { ...b, alive: b.alive.slice(), lists: b.lists.map(l => l.slice()), len: b.len.slice(), pos: b.pos.slice(), colLeft: b.colLeft.slice(), layerLeft: b.layerLeft.slice() };
}

// ------------------------------------------------------------------ game
// level: { shape, spools: [{c, need, col, hidden, link}], cols: number }
export function newGame(level, nslots) {
  const g = { board: newBoard(level.shape), spools: level.spools.map((s, id) => ({ id, c: s.c, need: s.need, left: s.need, col: s.col, hidden: !!s.hidden, link: s.link ?? -1 })),
    cols: [], slots: [], tick: 0, won: false, stuck: false, ev: [], taken: 0, order: 0 };
  for (let i = 0; i < level.cols; i++) g.cols.push([]);
  if (level.colOrder) level.colOrder.forEach((ids, i) => { g.cols[i] = ids.slice(); });
  else for (const s of g.spools) g.cols[s.col].push(s.id);
  for (const col of g.cols) if (col.length) g.spools[col[0]].hidden = false;
  for (let i = 0; i < nslots; i++) g.slots.push(emptySlot());
  return g;
}
const emptySlot = () => ({ s: -1, ph: PH.EMPTY, t: 0, head: -1, idle: 0, ord: 0, queued: false });
export const freeSlots = (g) => g.slots.reduce((n, s) => n + (s.s < 0 ? 1 : 0), 0);
export function front(g, col) { const id = g.cols[col][0]; return id === undefined ? null : g.spools[id]; }
export function canTap(g, col) {
  const f = front(g, col); if (!f || g.won) return false;
  return freeSlots(g) >= (f.link >= 0 ? 2 : 1);
}
export function tap(g, col) {
  if (!canTap(g, col)) return false;
  const ids = [g.cols[col].shift()]; const f = g.spools[ids[0]];
  if (f.link >= 0 && g.cols[col][0] === f.link) ids.push(g.cols[col].shift());
  for (const id of ids) { const k = g.slots.findIndex(s => s.s < 0); g.slots[k] = { s: id, ph: PH.IN, t: IN_T, head: -1, idle: 0, ord: ++g.order, queued: false }; g.ev.push({ t: 'tap', id, slot: k, col }); }
  const nf = front(g, col); if (nf && nf.hidden) { nf.hidden = false; g.ev.push({ t: 'reveal', id: nf.id }); }
  g.stuck = false;
  return true;
}
// power-up: send a spool in a slot to the back of its column (keeps what it pulled), so it blocks nothing
export function sendBack(g, k) {
  const sl = g.slots[k]; if (!sl || sl.s < 0 || sl.ph !== PH.PULL) return false;
  const sp = g.spools[sl.s];
  if (sp.link >= 0) { g.spools[sp.link].link = -1; sp.link = -1; }
  g.cols[sp.col].push(sp.id); g.slots[k] = emptySlot(); g.ev.push({ t: 'back', id: sp.id, slot: k }); g.stuck = false;
  return true;
}
export function cloneGame(g) {
  return { ...g, board: cloneBoard(g.board), spools: g.spools.map(s => ({ ...s })), cols: g.cols.map(c => c.slice()), slots: g.slots.map(s => ({ ...s })), ev: [] };
}
export function addSlot(g) { g.slots.push(emptySlot()); g.stuck = false; }

export function step(g) {
  if (g.won) return;
  g.tick++; let moved = false; const b = g.board;
  // same colour takes turns: only the earliest spool of each colour pulls
  const first = new Map();
  for (const sl of g.slots) if (sl.s >= 0 && sl.ph === PH.PULL) { const c = g.spools[sl.s].c, f = first.get(c); if (!f || sl.ord < f.ord) first.set(c, sl); }
  for (let k = 0; k < g.slots.length; k++) {
    const sl = g.slots[k]; if (sl.s < 0) continue; const sp = g.spools[sl.s];
    if (sl.ph === PH.IN) { moved = true; if (--sl.t <= 0) sl.ph = PH.PULL; }
    else if (sl.ph === PH.PULL) {
      sl.queued = first.get(sp.c) !== sl;
      if (sl.queued) { sl.idle++; continue; }
      const v = pick(b, sp.c, sl.head);
      if (v >= 0) { removeVox(b, v); sl.head = v; sl.idle = 0; sp.left--; g.taken++; moved = true; g.ev.push({ t: 'take', v, slot: k, id: sp.id });
        if (sp.left <= 0) { sl.ph = PH.OUT; sl.t = OUT_T; g.ev.push({ t: 'full', id: sp.id, slot: k }); } }
      else sl.idle++;
    } else if (sl.ph === PH.OUT) { moved = true; if (--sl.t <= 0) { g.slots[k] = emptySlot(); g.ev.push({ t: 'free', slot: k, id: sp.id }); } }
  }
  if (b.aliveN === 0 && g.slots.every(s => s.s < 0)) { g.won = true; g.ev.push({ t: 'won' }); return; }
  const wasStuck = g.stuck;
  g.stuck = !moved && !g.cols.some((_, i) => canTap(g, i));
  if (g.stuck && !wasStuck) g.ev.push({ t: 'stuck' });
}

