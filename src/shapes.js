// The knitted shapes. Each one is a voxel model: inside(p) says which cells are filled, color(p) paints them.
// p = { x, y, z (grid), cx, cy, cz (centred), layer (0 = outside skin, 1 = under it, ...) }.

// Yarn colours. Every colour also has a symbol (shown on spools and, if on, on the yarn) for colour-blind play.
export const YARN = {
  white:  { hex: '#f3efe6', sym: 'circle',  name: 'White' },
  black:  { hex: '#2c2c36', sym: 'square',  name: 'Black' },
  red:    { hex: '#e3352b', sym: 'heart',   name: 'Red' },
  green:  { hex: '#34c24e', sym: 'leaf',    name: 'Green' },
  olive:  { hex: '#6f9e25', sym: 'tri',     name: 'Olive' },
  pink:   { hex: '#ff57bd', sym: 'star',    name: 'Pink' },
  yellow: { hex: '#ffcf2e', sym: 'sun',     name: 'Yellow' },
  blue:   { hex: '#2a8fe6', sym: 'drop',    name: 'Blue' },
  orange: { hex: '#ff8a1f', sym: 'plus',    name: 'Orange' },
  brown:  { hex: '#7a4a2a', sym: 'hex',     name: 'Brown' },
  beige:  { hex: '#efc98f', sym: 'ring',    name: 'Beige' },
  cream:  { hex: '#fff3cf', sym: 'diamond', name: 'Cream' },
  purple: { hex: '#8d52e0', sym: 'moon',    name: 'Purple' },
  teal:   { hex: '#1fb3a0', sym: 'bolt',    name: 'Teal' },
};

const h3 = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function buildShape(def) {
  const [NX, NY, NZ] = def.dims, ox = (NX - 1) / 2, oy = (NY - 1) / 2, oz = (NZ - 1) / 2;
  const fill = new Uint8Array(NX * NY * NZ), idx = (x, y, z) => (y * NZ + z) * NX + x;
  const P = (x, y, z) => ({ x, y, z, cx: x - ox, cy: y - oy, cz: z - oz, dims: def.dims });
  for (let y = 0; y < NY; y++) for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) if (def.inside(P(x, y, z))) fill[idx(x, y, z)] = 1;
  // depth of every filled cell (distance to air, 6-neighbour)
  const layer = new Int16Array(NX * NY * NZ).fill(-1), q = []; const get = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= NX || y >= NY || z >= NZ) ? 0 : fill[idx(x, y, z)];
  const D = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (let y = 0; y < NY; y++) for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) if (fill[idx(x, y, z)] && D.some(d => !get(x + d[0], y + d[1], z + d[2]))) { layer[idx(x, y, z)] = 0; q.push(x, y, z); }
  for (let h = 0; h < q.length; h += 3) { const x = q[h], y = q[h + 1], z = q[h + 2], l = layer[idx(x, y, z)];
    for (const d of D) { const a = x + d[0], b = y + d[1], c = z + d[2]; if (get(a, b, c) && layer[idx(a, b, c)] < 0) { layer[idx(a, b, c)] = l + 1; q.push(a, b, c); } } }
  const names = [], vox = [];
  for (let y = 0; y < NY; y++) for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) {
    if (!fill[idx(x, y, z)]) continue;
    const p = P(x, y, z); p.layer = layer[idx(x, y, z)]; p.fill = (a, b, c) => get(a, b, c);
    const name = def.color(p); let c = names.indexOf(name); if (c < 0) { c = names.length; names.push(name); }
    vox.push(x, y, z, c);
  }
  return { dims: def.dims, vox, colors: names.map(n => YARN[n].hex), names, syms: names.map(n => YARN[n].sym) };
}

// ------------------------------------------------------------------ shapes
const DICE = { 1: [[3, 3]], 2: [[1, 1], [5, 5]], 3: [[1, 1], [3, 3], [5, 5]], 4: [[1, 1], [1, 5], [5, 1], [5, 5]], 5: [[1, 1], [1, 5], [5, 1], [5, 5], [3, 3]], 6: [[1, 1], [1, 3], [1, 5], [5, 1], [5, 3], [5, 5]] };
const pip = (n, u, v) => DICE[n].some(([a, b]) => a === u && b === v);

export const SHAPES = {
  dice: { title: 'Lucky Dice', dims: [7, 7, 7], inside: () => true,
    color: (p) => { const { x, y, z } = p; if (p.layer > 0) return p.layer === 1 ? 'red' : p.layer === 2 ? 'white' : 'yellow';
      if ((y === 6 && pip(1, x, z)) || (y === 0 && pip(6, x, z)) || (x === 6 && pip(2, y, z)) || (x === 0 && pip(5, y, z)) || (z === 6 && pip(3, x, y)) || (z === 0 && pip(4, x, y))) return 'black';
      return 'white'; } },

  melon: { title: 'Watermelon', dims: [17, 9, 5],
    inside: (p) => { const d = Math.hypot(p.x - 8, 8.4 - p.y); return d <= 8.4; },
    color: (p) => { const d = Math.hypot(p.x - 8, 8.4 - p.y);
      if (d > 6.9) return p.layer === 0 ? 'olive' : 'cream';
      if (p.layer === 0 && [[5, 6], [8, 4], [11, 6], [6, 3], [10, 3], [8, 7]].some(([a, b]) => a === p.x && b === p.y)) return 'black';
      return p.layer === 0 ? 'red' : p.layer === 1 ? 'pink' : 'red'; } },

  checker: { title: 'Checker Box', dims: [8, 8, 8], inside: () => true,
    color: (p) => p.layer === 0 ? ((p.x + p.y + p.z) % 2 ? 'white' : 'black') : p.layer === 1 ? 'green' : p.layer === 2 ? 'pink' : 'yellow' },

  planet: { title: 'Little Planet', dims: [13, 13, 13], inside: (p) => Math.hypot(p.cx, p.cy, p.cz) <= 6.3,
    color: (p) => { if (p.layer >= 4) return 'yellow'; if (p.layer >= 3) return 'red'; if (p.layer >= 1) return 'orange';
      if (Math.abs(p.cy) >= 5) return 'white';
      const n = Math.sin(p.cx * 0.9 + 1.3) + Math.sin(p.cy * 1.1 + p.cz * 0.4) + Math.sin(p.cz * 0.8 - p.cx * 0.3 + 2);
      return n > 0.55 ? 'green' : 'blue'; } },

  mushroom: { title: 'Toadstool', dims: [13, 13, 13],
    inside: (p) => (p.y >= 6 && Math.hypot(p.cx, p.y - 6, p.cz) <= 6.4) || (p.y < 6 && Math.hypot(p.cx, p.cz) <= 2.4),
    color: (p) => { if (p.y < 6) return p.layer === 0 ? 'white' : p.layer === 1 ? 'beige' : 'brown';
      if (p.y === 6 && Math.hypot(p.cx, p.cz) > 2.4) return 'brown';
      if (p.layer > 0) return p.layer === 1 ? 'cream' : p.layer === 2 ? 'pink' : 'white';
      const spots = [[0, 12, 0], [3, 10, 3], [-4, 10, 2], [2, 9, -5], [-3, 9, -4], [5, 8, -1], [-6, 7, 1], [1, 8, 5]];
      return spots.some(([a, b, c]) => Math.hypot(p.cx - a, p.y - b, p.cz - c) < 1.6) ? 'white' : 'red'; } },

  duck: { title: 'Rubber Duck', dims: [15, 13, 11],
    inside: (p) => { const { x, y, z } = p;
      if (y === 0) return Math.hypot(x - 7, z - 5) <= 7.2;
      return ((x - 6) / 5.6) ** 2 + ((y - 4.5) / 3.3) ** 2 + ((z - 5) / 4.4) ** 2 <= 1 || Math.hypot(x - 9.5, y - 9, z - 5) <= 3.1 || (x >= 12 && x <= 13 && y >= 8 && y <= 9 && z >= 4 && z <= 6) || (x <= 1 && y >= 5 && y <= 7 && Math.abs(z - 5) <= 1); },
    color: (p) => { const { x, y, z } = p; if (y === 0) return 'blue';
      if (x >= 12 && y >= 8 && y <= 9) return 'orange';
      if (p.layer === 0 && y === 10 && x === 11 && (z === 3 || z === 7)) return 'black';
      return p.layer === 0 ? 'yellow' : p.layer === 1 ? 'orange' : 'white'; } },

  cupcake: { title: 'Cupcake', dims: [13, 13, 13],
    inside: (p) => { const r = Math.hypot(p.cx, p.cz); if (p.y <= 5) return r <= 4 + p.y * 0.32; if (p.y <= 10) return r <= 6 - (p.y - 6) * 1.1; return Math.hypot(p.cx, p.y - 11.3, p.cz) <= 1.6; },
    color: (p) => { if (p.y >= 11) return 'red'; const r = Math.hypot(p.cx, p.cz);
      if (p.y <= 5) { if (p.layer > 0) return p.layer >= 3 ? 'red' : 'brown'; const a = Math.atan2(p.cz, p.cx); return Math.floor((a + Math.PI) / (Math.PI / 5)) % 2 ? 'blue' : 'white'; }
      if (p.layer === 0 && h3(p.x, p.y, p.z) < 0.14) return 'yellow';
      return p.layer === 0 ? 'pink' : p.layer === 1 ? 'white' : 'red'; } },

  berry: { title: 'Strawberry', dims: [12, 15, 12],
    inside: (p) => { const y = p.y, r = Math.hypot(p.cx, p.cz); if (y <= 11) { const t = (y + 0.5) / 12.5; return r <= 5.6 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.62 + 0.04)), 0.8); }
      if (y === 12) return r <= 4.2 && (Math.abs(p.cx) <= 1 || Math.abs(p.cz) <= 1 || r <= 2); return r <= 0.8; },
    color: (p) => { if (p.y >= 12) return 'green'; if (p.layer === 0) return ((p.x * 3 + p.y * 5 + p.z * 7) % 8 === 0) ? 'yellow' : 'red';
      return p.layer >= 4 ? 'green' : p.layer >= 2 ? 'white' : 'pink'; } },

  donut: { title: 'Sprinkle Donut', dims: [15, 6, 15],
    inside: (p) => { const r = Math.hypot(p.cx, p.cz); return Math.hypot(r - 4.6, p.cy) <= 2.55; },
    color: (p) => { if (p.layer === 0 && p.cy > -0.4) { const h = h3(p.x, p.y, p.z); return h < 0.07 ? 'yellow' : h < 0.14 ? 'blue' : h < 0.2 ? 'green' : 'pink'; }
      return p.layer === 0 ? 'beige' : p.layer === 1 ? 'cream' : 'yellow'; } },

  cactus: { title: 'Cactus Pot', dims: [11, 17, 11],
    inside: (p) => { const { y, cx, cz } = p, r = Math.hypot(cx, cz);
      if (y <= 4) return r <= 3.2 + y * 0.25; if (y === 5) return r <= 4.6;
      if (y <= 13 && r <= 1.9) return true;
      if (y >= 7 && y <= 8 && cx >= 1 && cx <= 4 && Math.abs(cz) <= 1) return true; if (y >= 7 && y <= 11 && Math.hypot(cx - 3.5, cz) <= 1.1) return true;
      if (y >= 9 && y <= 10 && cx <= -1 && cx >= -4 && Math.abs(cz) <= 1) return true; if (y >= 9 && y <= 12 && Math.hypot(cx + 3.5, cz) <= 1.1) return true;
      return y >= 14 && y <= 15 && Math.hypot(cx, cz) <= (y === 14 ? 1.5 : 0.8); },
    color: (p) => { const { y } = p; if (y <= 4) return p.layer === 0 ? 'orange' : p.layer === 1 ? 'brown' : 'black'; if (y === 5) return Math.hypot(p.cx, p.cz) > 3.6 ? 'orange' : 'brown';
      if (y >= 14) return 'pink'; return p.layer === 0 ? 'green' : p.layer === 1 ? 'olive' : 'cream'; } },

  penguin: { title: 'Penguin', dims: [11, 15, 10],
    inside: (p) => { const { x, y, z } = p; if (y === 0) return (Math.abs(x - 3.5) <= 1 || Math.abs(x - 6.5) <= 1) && z >= 6 && z <= 8;
      return ((x - 5) / 4.4) ** 2 + ((y - 7) / 6.6) ** 2 + ((z - 4.5) / 3.8) ** 2 <= 1 || (y >= 9 && y <= 10 && x >= 4 && x <= 6 && z === 9); },
    color: (p) => { const { x, y, z } = p; if (y === 0 || (z === 9 && y >= 9)) return 'orange';
      if (p.layer > 0) return p.layer === 1 ? 'white' : p.layer === 2 ? 'blue' : 'purple';
      if (y === 8 && z >= 2) return 'red';
      if (y === 11 && (x === 3 || x === 7) && z >= 6) return 'white';
      if (z >= 6 && y <= 7 && Math.abs(x - 5) <= 3) return 'white';
      return 'black'; } },

  cube: { title: 'Puzzle Cube', dims: [9, 9, 9], inside: () => true,
    color: (p) => { if (p.layer > 0) return p.layer === 1 ? 'black' : p.layer === 2 ? 'purple' : p.layer === 3 ? 'teal' : 'yellow'; const { x, y, z } = p;
      if (y === 8) return 'white'; if (y === 0) return 'yellow'; if (z === 8) return 'red'; if (z === 0) return 'orange'; if (x === 8) return 'blue'; return 'green'; } },
};
