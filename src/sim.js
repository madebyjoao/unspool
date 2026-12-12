// Unspool game rules (pure, no DOM). Used by the game, the level generator and the balance sim.
//
// A shape is a set of coloured voxels ("stitches"). A stitch is *exposed* when one of its 6 neighbours is empty.
// Spools sit in columns; the player taps the front spool of a column and it moves into a free slot.
// The shape unravels from the bottom: only stitches in the lowest rows (the lowest row with stitches left, plus
// WIN rows above it) can be pulled. Every tick each spool in a slot pulls one of those stitches of its colour
// (lowest row first, then the one nearest its last stitch, so the yarn comes off in a continuous strand).
// A spool leaves when its count reaches 0.
// You win when the shape is gone. You are stuck when nothing can move and no spool can be tapped.

export const TPS = 20;       // ticks per second
export const IN_T = 7;       // ticks a spool takes to fly into its slot
export const OUT_T = 8;      // ticks a full spool takes to leave
export const PH = { EMPTY: 0, IN: 1, PULL: 2, OUT: 3 };
export let WIN = 0;          // extra rows above the lowest one that can be pulled
export const setWin = (w) => { WIN = w; };

// ------------------------------------------------------------------ board (voxels + exposure)
export function newBoard(shape) {
  const { dims, vox } = shape, [NX, NY, NZ] = dims, V = vox.length >> 2;
  const X = new Int16Array(V), Y = new Int16Array(V), Z = new Int16Array(V), C = new Uint8Array(V);
  const grid = new Int32Array(NX * NY * NZ).fill(-1);
  for (let i = 0; i < V; i++) { X[i] = vox[i * 4]; Y[i] = vox[i * 4 + 1]; Z[i] = vox[i * 4 + 2]; C[i] = vox[i * 4 + 3]; grid[(Y[i] * NZ + Z[i]) * NX + X[i]] = i; }
  const nc = shape.colors.length;
  const b = { dims, V, X, Y, Z, C, grid, nc, alive: new Uint8Array(V).fill(1), exp: new Uint8Array(V), layer: new Uint8Array(V),
    expList: [], expLen: new Int32Array(nc), expPos: new Int32Array(V).fill(-1), aliveN: V, colLeft: new Int32Array(nc), rowLeft: new Int32Array(NY), minY: 0 };
  for (let c = 0; c < nc; c++) b.expList.push(new Int32Array(V));
  for (let i = 0; i < V; i++) { b.colLeft[C[i]]++; b.rowLeft[Y[i]]++; }
  while (b.minY < NY - 1 && !b.rowLeft[b.minY]) b.minY++;
  // layers: BFS from the voxels that touch air
  const q = new Int32Array(V); let qh = 0, qt = 0; b.layer.fill(255);
  for (let i = 0; i < V; i++) if (touchesAir(b, i)) { b.layer[i] = 0; q[qt++] = i; }
  while (qh < qt) { const i = q[qh++]; forN(b, i, (n) => { if (b.layer[n] === 255) { b.layer[n] = b.layer[i] + 1; q[qt++] = n; } }); }
  for (let i = 0; i < V; i++) if (b.layer[i] === 0) expose(b, i);
  return b;
}
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
function at(b, x, y, z) { const [NX, NY, NZ] = b.dims; if (x < 0 || y < 0 || z < 0 || x >= NX || y >= NY || z >= NZ) return -1; return b.grid[(y * NZ + z) * NX + x]; }
function touchesAir(b, i) { for (const d of DIRS) { const n = at(b, b.X[i] + d[0], b.Y[i] + d[1], b.Z[i] + d[2]); if (n < 0 || !b.alive[n]) return true; } return false; }
function forN(b, i, f) { for (const d of DIRS) { const n = at(b, b.X[i] + d[0], b.Y[i] + d[1], b.Z[i] + d[2]); if (n >= 0 && b.alive[n]) f(n); } }
function expose(b, i) { if (b.exp[i]) return; b.exp[i] = 1; const c = b.C[i]; b.expPos[i] = b.expLen[c]; b.expList[c][b.expLen[c]++] = i; }
export function removeVox(b, i) {
  b.alive[i] = 0; b.aliveN--; b.colLeft[b.C[i]]--; b.rowLeft[b.Y[i]]--;
  while (b.minY < b.dims[1] - 1 && !b.rowLeft[b.minY]) b.minY++;
  if (b.exp[i]) { const c = b.C[i], L = b.expList[c], p = b.expPos[i], last = L[--b.expLen[c]]; L[p] = last; b.expPos[last] = p; b.exp[i] = 0; b.expPos[i] = -1; }
  forN(b, i, (n) => expose(b, n));
}
// the stitch a spool of colour c pulls next (-1 = none it can reach)
export function pick(b, c, head) {
  const L = b.expList[c], n = b.expLen[c], top = b.minY + WIN; let best = -1, by = 1e9, bd = 1e18;
  const hx = head >= 0 ? b.X[head] : 0, hy = head >= 0 ? b.Y[head] : 0, hz = head >= 0 ? b.Z[head] : 0;
  for (let k = 0; k < n; k++) {
    const v = L[k], y = b.Y[v]; if (y > top || y > by) continue;
    let d; if (head >= 0) { const dx = b.X[v] - hx, dy = y - hy, dz = b.Z[v] - hz; d = dx * dx + dy * dy + dz * dz; } else d = b.Z[v] * 4096 + b.X[v];
    if (y < by || d < bd || (d === bd && v < best)) { best = v; by = y; bd = d; }
  }
  return best;
}
// how many stitches of colour c can be pulled right now
export function reach(b, c) { const L = b.expList[c], n = b.expLen[c], top = b.minY + WIN; let k = 0; for (let i = 0; i < n; i++) if (b.Y[L[i]] <= top) k++; return k; }
export function cloneBoard(b) {
  return { ...b, alive: b.alive.slice(), exp: b.exp.slice(), expList: b.expList.map(l => l.slice()), expLen: b.expLen.slice(), expPos: b.expPos.slice(), colLeft: b.colLeft.slice(), rowLeft: b.rowLeft.slice() };
}

// ------------------------------------------------------------------ game
// level: { shape, spools: [{c, need, col, hidden, link}], cols: number }
export function newGame(level, nslots) {
  const g = { board: newBoard(level.shape), spools: level.spools.map((s, id) => ({ id, c: s.c, need: s.need, left: s.need, col: s.col, hidden: !!s.hidden, link: s.link ?? -1 })),
    cols: [], slots: [], tick: 0, won: false, stuck: false, ev: [], taken: 0 };
  for (let i = 0; i < level.cols; i++) g.cols.push([]);
  for (const s of g.spools) g.cols[s.col].push(s.id);
  for (const col of g.cols) if (col.length) g.spools[col[0]].hidden = false;
  for (let i = 0; i < nslots; i++) g.slots.push(emptySlot());
  return g;
}
const emptySlot = () => ({ s: -1, ph: PH.EMPTY, t: 0, head: -1, idle: 0 });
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
  for (const id of ids) { const k = g.slots.findIndex(s => s.s < 0); g.slots[k] = { s: id, ph: PH.IN, t: IN_T, head: -1, idle: 0 }; g.ev.push({ t: 'tap', id, slot: k, col }); }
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
  for (let k = 0; k < g.slots.length; k++) {
    const sl = g.slots[k]; if (sl.s < 0) continue; const sp = g.spools[sl.s];
    if (sl.ph === PH.IN) { moved = true; if (--sl.t <= 0) sl.ph = PH.PULL; }
    else if (sl.ph === PH.PULL) {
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

