// The shape as one piece of crochet fabric instead of a pile of cubes.
// A smooth skin is built over the living stitches (surface nets on the voxel grid, then relaxed so edges and
// corners round off like a stuffed toy). Every quad of the skin is exactly one stitch (one voxel face), so it
// keeps that stitch's colour, and it is filled with a raised knit V that follows the curve of the surface.
// The skin is rebuilt whenever stitches are pulled.
import * as THREE from 'three';
import { lobeH } from './knit.js';

const S = 6;                 // grid per stitch
const AMP = 0.13;            // height of the raised V
// per face direction: [axis, sign] -> U (right) and V (up) in the face, matching the knit textures
const FACE = {
  '0+': [[0, 0, -1], [0, 1, 0]], '0-': [[0, 0, 1], [0, 1, 0]],
  '2+': [[1, 0, 0], [0, 1, 0]], '2-': [[-1, 0, 0], [0, 1, 0]],
  '1+': [[1, 0, 0], [0, 0, -1]], '1-': [[1, 0, 0], [0, 0, 1]],
};
// lobe heights for the patch grid, computed once
const HG = []; for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++) HG.push(lobeH(i / S, j / S).h);

export function createFabric(nc, materials, parent) {
  const meshes = [], cap = new Array(nc).fill(0);
  for (let c = 0; c < nc; c++) { const m = new THREE.Mesh(new THREE.BufferGeometry(), materials[c]); m.frustumCulled = false; parent.add(m); meshes.push(m); }
  const PV = (S + 1) * (S + 1), PI = S * S * 6;
  const patchIdx = []; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const a = j * (S + 1) + i, b = a + 1, c = a + S + 2, d = a + S + 1; patchIdx.push(a, b, c, a, c, d); }

  function ensure(c, quads) {
    if (quads <= cap[c]) return;
    let n = Math.max(64, cap[c] * 2); while (n < quads) n *= 2; cap[c] = n;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * PV * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * PV * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * PV * 2), 2));
    const idx = new Uint32Array(n * PI); for (let q = 0; q < n; q++) for (let k = 0; k < PI; k++) idx[q * PI + k] = patchIdx[k] + q * PV;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    meshes[c].geometry.dispose(); meshes[c].geometry = g;
  }

  // ---- surface nets on the padded grid
  let vidx = null, vx = null, vy = null, vz = null, nx = null, ny = null, nz = null, sx = null, sy = null, sz = null;
  function build(b, off) {
    const [X, Y, Z] = b.dims, PX = X + 2, PY = Y + 2, PZ = Z + 2, CX = X + 1, CY = Y + 1, CZ = Z + 1;
    const filled = (x, y, z) => { if (x < 1 || y < 1 || z < 1 || x > X || y > Y || z > Z) return 0; const v = b.grid[((y - 1) * Z + (z - 1)) * X + (x - 1)]; return v >= 0 && b.alive[v] ? 1 : 0; };
    if (!vidx || vidx.length !== CX * CY * CZ) { const n = CX * CY * CZ; vidx = new Int32Array(n); vx = new Float32Array(n); vy = new Float32Array(n); vz = new Float32Array(n); nx = new Float32Array(n); ny = new Float32Array(n); nz = new Float32Array(n); sx = new Float32Array(n); sy = new Float32Array(n); sz = new Float32Array(n); }
    vidx.fill(-1);
    const cid = (i, j, k) => (j * CZ + k) * CX + i;
    const list = [];
    for (let j = 0; j < CY; j++) for (let k = 0; k < CZ; k++) for (let i = 0; i < CX; i++) {
      let m = 0, n = 0;
      for (let c = 0; c < 8; c++) if (filled(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))) { m |= 1 << c; n++; }
      if (n === 0 || n === 8) continue;
      // average of the crossing edges' midpoints
      let ax = 0, ay = 0, az = 0, cnt = 0;
      for (let c = 0; c < 8; c++) for (let d = 0; d < 3; d++) { const c2 = c | (1 << d); if (c2 === c) continue; if (((m >> c) & 1) !== ((m >> c2) & 1)) { ax += (c & 1) + ((c2 & 1)); ay += ((c >> 1) & 1) + ((c2 >> 1) & 1); az += ((c >> 2) & 1) + ((c2 >> 2) & 1); cnt += 2; } }
      const id = cid(i, j, k); vidx[id] = list.length; list.push(id);
      vx[id] = i + ax / cnt - 1; vy[id] = j + ay / cnt - 1; vz[id] = k + az / cnt - 1;
    }
    // relax: pull every vertex towards its neighbours so corners round off (two passes)
    for (let it = 0; it < 2; it++) {
      for (const id of list) { const i = id % CX, k = Math.floor(id / CX) % CZ, j = Math.floor(id / (CX * CZ)); let ax = 0, ay = 0, az = 0, n = 0;
        for (const [di, dj, dk] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const a = i + di, bb = j + dj, c = k + dk; if (a < 0 || bb < 0 || c < 0 || a >= CX || bb >= CY || c >= CZ) continue; const o = cid(a, bb, c); if (vidx[o] < 0) continue; ax += vx[o]; ay += vy[o]; az += vz[o]; n++; }
        if (n) { const w = 0.42; sx[id] = vx[id] * (1 - w) + ax / n * w; sy[id] = vy[id] * (1 - w) + ay / n * w; sz[id] = vz[id] * (1 - w) + az / n * w; } else { sx[id] = vx[id]; sy[id] = vy[id]; sz[id] = vz[id]; } }
      for (const id of list) { vx[id] = sx[id]; vy[id] = sy[id]; vz[id] = sz[id]; }
    }
    // faces: one quad per boundary between a stitch and air
    const quads = []; const cnt = new Array(nc).fill(0);
    for (let y = 1; y <= Y; y++) for (let z = 1; z <= Z; z++) for (let x = 1; x <= X; x++) {
      if (!filled(x, y, z)) continue; const v = b.grid[((y - 1) * Z + (z - 1)) * X + (x - 1)], col = b.C[v];
      for (let a = 0; a < 3; a++) for (const sg of [1, -1]) {
        const ex = a === 0 ? sg : 0, ey = a === 1 ? sg : 0, ez = a === 2 ? sg : 0;
        if (filled(x + ex, y + ey, z + ez)) continue;
        // the 4 cells around this face: the face lies between sample (x,y,z) and its neighbour
        const base = [x - (sg < 0 ? 1 : 0) * (a === 0 ? 1 : 0), y - (sg < 0 ? 1 : 0) * (a === 1 ? 1 : 0), z - (sg < 0 ? 1 : 0) * (a === 2 ? 1 : 0)];
        const cells = [];
        const o1 = a === 0 ? 1 : 0, o2 = a === 2 ? 1 : 2; // the two other axes
        for (let p = 0; p < 2; p++) for (let q = 0; q < 2; q++) { const cc = base.slice(); cc[o1] -= p; cc[o2] -= q; cells.push(cid(cc[0], cc[1], cc[2])); }
        if (cells.some(c => vidx[c] < 0)) continue;
        quads.push({ col, a, sg, cells, cx: x - 1 + ex * 0.5, cy: y - 1 + ey * 0.5, cz: z - 1 + ez * 0.5 }); cnt[col]++;
      }
    }
    // vertex normals from the faces around them
    for (const id of list) { nx[id] = 0; ny[id] = 0; nz[id] = 0; }
    for (const q of quads) { const n = [0, 0, 0]; n[q.a] = q.sg; for (const c of q.cells) { nx[c] += n[0]; ny[c] += n[1]; nz[c] += n[2]; } }
    for (const id of list) { const l = Math.hypot(nx[id], ny[id], nz[id]) || 1; nx[id] /= l; ny[id] /= l; nz[id] /= l; }
    // write the stitch patches, grouped by colour
    for (let c = 0; c < nc; c++) ensure(c, cnt[c]);
    const fill = new Array(nc).fill(0), P = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], N = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
    const gp = [], gn = [];
    for (let k = 0; k < PV; k++) { gp.push([0, 0, 0]); gn.push([0, 0, 0]); }
    for (const q of quads) {
      const [U, Vv] = FACE[q.a + (q.sg > 0 ? '+' : '-')];
      // order corners as (0,0) (1,0) (1,1) (0,1) in the face's U,V
      for (const c of q.cells) {
        const rx = vx[c] - q.cx, ry = vy[c] - q.cy, rz = vz[c] - q.cz;
        const u = rx * U[0] + ry * U[1] + rz * U[2] > 0 ? 1 : 0, w = rx * Vv[0] + ry * Vv[1] + rz * Vv[2] > 0 ? 1 : 0, slot = w ? (u ? 2 : 3) : (u ? 1 : 0);
        P[slot][0] = vx[c] - off[0]; P[slot][1] = vy[c] - off[1]; P[slot][2] = vz[c] - off[2]; N[slot][0] = nx[c]; N[slot][1] = ny[c]; N[slot][2] = nz[c];
      }
      const g = meshes[q.col].geometry, pos = g.attributes.position.array, nor = g.attributes.normal.array, uv = g.attributes.uv.array, o = fill[q.col]++ * PV;
      for (let j = 0, k = 0; j <= S; j++) for (let i = 0; i <= S; i++, k++) {
        const u = i / S, v = j / S, a0 = (1 - u) * (1 - v), a1 = u * (1 - v), a2 = u * v, a3 = (1 - u) * v, h = HG[k] * AMP;
        let n0 = a0 * N[0][0] + a1 * N[1][0] + a2 * N[2][0] + a3 * N[3][0], n1 = a0 * N[0][1] + a1 * N[1][1] + a2 * N[2][1] + a3 * N[3][1], n2 = a0 * N[0][2] + a1 * N[1][2] + a2 * N[2][2] + a3 * N[3][2];
        const l = Math.hypot(n0, n1, n2) || 1; n0 /= l; n1 /= l; n2 /= l;
        gp[k][0] = a0 * P[0][0] + a1 * P[1][0] + a2 * P[2][0] + a3 * P[3][0] + n0 * h;
        gp[k][1] = a0 * P[0][1] + a1 * P[1][1] + a2 * P[2][1] + a3 * P[3][1] + n1 * h;
        gp[k][2] = a0 * P[0][2] + a1 * P[1][2] + a2 * P[2][2] + a3 * P[3][2] + n2 * h;
        gn[k][0] = n0; gn[k][1] = n1; gn[k][2] = n2;
      }
      // shading normals: the base normal tilted by the slope of the raised V
      for (let j = 0, k = 0; j <= S; j++) for (let i = 0; i <= S; i++, k++) {
        const kl = j * (S + 1) + Math.max(0, i - 1), kr = j * (S + 1) + Math.min(S, i + 1), kd = Math.max(0, j - 1) * (S + 1) + i, ku = Math.min(S, j + 1) * (S + 1) + i;
        const du = [gp[kr][0] - gp[kl][0], gp[kr][1] - gp[kl][1], gp[kr][2] - gp[kl][2]], dv = [gp[ku][0] - gp[kd][0], gp[ku][1] - gp[kd][1], gp[ku][2] - gp[kd][2]];
        let cx = du[1] * dv[2] - du[2] * dv[1], cy = du[2] * dv[0] - du[0] * dv[2], cz = du[0] * dv[1] - du[1] * dv[0];
        if (cx * gn[k][0] + cy * gn[k][1] + cz * gn[k][2] < 0) { cx = -cx; cy = -cy; cz = -cz; }
        const l = Math.hypot(cx, cy, cz) || 1, e = (i === 0 || j === 0 || i === S || j === S) ? 1 : 0; // borders keep the smooth normal so patches join without seams
        const fx = e ? gn[k][0] : cx / l, fy = e ? gn[k][1] : cy / l, fz = e ? gn[k][2] : cz / l;
        const p3 = (o + k) * 3; pos[p3] = gp[k][0]; pos[p3 + 1] = gp[k][1]; pos[p3 + 2] = gp[k][2]; nor[p3] = fx; nor[p3 + 1] = fy; nor[p3 + 2] = fz;
        uv[(o + k) * 2] = i / S; uv[(o + k) * 2 + 1] = j / S;
      }
    }
    for (let c = 0; c < nc; c++) { const g = meshes[c].geometry; if (!g.attributes.position) { meshes[c].visible = false; continue; } g.setDrawRange(0, fill[c] * PI); for (const at of ['position', 'normal', 'uv']) g.attributes[at].needsUpdate = true; meshes[c].visible = fill[c] > 0; }
    return quads.length;
  }
  function dispose() { for (const m of meshes) { parent.remove(m); m.geometry.dispose(); } }
  return { build, dispose, meshes };
}
