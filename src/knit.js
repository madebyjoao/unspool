// Canvas-made textures: the knitted "V" stitch (colour + normal map), spool thread lines, colour symbols.
import * as THREE from 'three';

// symbol paths in a 100x100 box (used on spools, on the yarn and in the UI)
export const SYM = {
  circle: 'M50 18a32 32 0 1 0 0.01 0z',
  square: 'M22 22h56v56h-56z',
  heart: 'M50 84C20 62 14 46 18 34c5-14 24-17 32-4 8-13 27-10 32 4 4 12-2 28-32 50z',
  leaf: 'M20 80C20 40 44 18 84 16c-2 40-24 64-64 64zM20 80l30-30',
  tri: 'M50 16l36 64h-72z',
  star: 'M50 12l11 25 27 3-20 18 6 27-24-14-24 14 6-27-20-18 27-3z',
  sun: 'M50 30a20 20 0 1 0 0.01 0zM46 6h8v14h-8zM46 80h8v14h-8zM6 46h14v8h-14zM80 46h14v8h-14z',
  drop: 'M50 12C38 34 26 48 26 62a24 24 0 0 0 48 0c0-14-12-28-24-50z',
  plus: 'M40 14h20v26h26v20h-26v26h-20v-26h-26v-20h26z',
  hex: 'M50 12l33 19v38l-33 19-33-19v-38z',
  ring: 'M50 14a36 36 0 1 0 0.01 0zM50 32a18 18 0 1 1-0.01 0z',
  diamond: 'M50 10l32 40-32 40-32-40z',
  moon: 'M62 12a38 38 0 1 0 26 58A30 30 0 0 1 62 12z',
  bolt: 'M58 8L22 56h24l-8 36 40-52h-26z',
};
export const symSvg = (name, fill = '#fff', stroke = 'rgba(0,0,0,.55)') => `<svg viewBox="0 0 100 100"><path d="${SYM[name]}" fill="${fill}" fill-rule="evenodd" stroke="${stroke}" stroke-width="7" paint-order="stroke"/></svg>`;

function canvas(n) { const c = document.createElement('canvas'); c.width = c.height = n; return c; }

// height field of one knit stitch: two slanted lobes making a V, darker gaps around
function stitchHeight(N) {
  const h = new Float32Array(N * N);
  const lobe = (u, v, cx, ang) => { // elongated ellipse leaning by ang
    const x = u - cx, y = v - 0.5, ca = Math.cos(ang), sa = Math.sin(ang);
    const a = x * ca + y * sa, b = -x * sa + y * ca; const d = (a / 0.25) ** 2 + (b / 0.62) ** 2;
    return d < 1 ? Math.sqrt(1 - d) : 0;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, v = (j + 0.5) / N;
    let t = Math.max(lobe(u, v, 0.31, -0.42), lobe(u, v, 0.69, 0.42));
    // fibre twist on the lobes
    t *= 0.9 + 0.1 * Math.sin((u * 1.4 + v * 3.2) * 18);
    h[j * N + i] = t;
  }
  return h;
}

let base = null;
function knitBase() {
  if (base) return base;
  const N = 128, h = stitchHeight(N), nc = canvas(N), nctx = nc.getContext('2d'), nd = nctx.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const g = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
    const dx = (g(i + 1, j) - g(i - 1, j)) * 3.2, dy = (g(i, j + 1) - g(i, j - 1)) * 3.2;
    const l = Math.hypot(dx, dy, 1), k = (j * N + i) * 4;
    nd.data[k] = (-dx / l * 0.5 + 0.5) * 255; nd.data[k + 1] = (dy / l * 0.5 + 0.5) * 255; nd.data[k + 2] = (1 / l * 0.5 + 0.5) * 255; nd.data[k + 3] = 255;
  }
  nctx.putImageData(nd, 0, 0);
  const normal = new THREE.CanvasTexture(nc); normal.colorSpace = THREE.NoColorSpace; normal.anisotropy = 4;
  base = { N, h, normal };
  return base;
}

// colour map for one yarn colour (greys that multiply the material colour) with an optional symbol
export function stitchTextures(sym, dark) {
  const { N, h, normal } = knitBase(), c = canvas(N), ctx = c.getContext('2d'), d = ctx.createImageData(N, N);
  for (let k = 0; k < N * N; k++) { const t = h[k], v = Math.min(255, (0.5 + 0.56 * Math.pow(t, 0.5)) * 255); d.data[k * 4] = d.data[k * 4 + 1] = d.data[k * 4 + 2] = v; d.data[k * 4 + 3] = 255; }
  ctx.putImageData(d, 0, 0);
  let emissive = null;
  if (sym) {
    const p = new Path2D(SYM[sym]); const s = N / 100 * 0.34, o = N * 0.33;
    if (!dark) { ctx.save(); ctx.translate(o, o); ctx.scale(s, s); ctx.fillStyle = 'rgba(20,10,30,.42)'; ctx.fill(p, 'evenodd'); ctx.restore(); }
    else { const e = canvas(N), ex = e.getContext('2d'); ex.fillStyle = '#000'; ex.fillRect(0, 0, N, N); ex.translate(o, o); ex.scale(s, s); ex.fillStyle = '#fff'; ex.fill(p, 'evenodd');
      emissive = new THREE.CanvasTexture(e); emissive.colorSpace = THREE.SRGBColorSpace; }
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return { map, normal, emissive };
}

// thread lines wound around a spool
let thread = null;
export function threadTexture() {
  if (thread) return thread;
  const c = canvas(64), x = c.getContext('2d');
  for (let i = 0; i < 64; i++) { const v = 170 + 70 * Math.pow(Math.abs(Math.sin(i / 64 * Math.PI * 10)), 0.6); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, i, 64, 1); }
  thread = new THREE.CanvasTexture(c); thread.colorSpace = THREE.SRGBColorSpace; thread.wrapS = thread.wrapT = THREE.RepeatWrapping;
  return thread;
}

// ------------------------------------------------------------------ 3D knit stitch (v0.2)
// Height of a stitch at (u, v) in a cell face: two plump lobes making a V, 0 in the grooves and on the border.
const LOBES = [[0.31, -0.42], [0.69, 0.42]];
export function lobeH(u, v) {
  let t = 0, which = -1;
  for (let k = 0; k < 2; k++) {
    const [cx, ang] = LOBES[k], x = u - cx, y = 0.48 - v, ca = Math.cos(ang), sa = Math.sin(ang);
    const a = x * ca + y * sa, b = -x * sa + y * ca, d = (a / 0.235) ** 2 + (b / 0.6) ** 2;
    if (d < 1) { const h = Math.pow(1 - d, 0.42); if (h > t) { t = h; which = k; } }
  }
  const e = Math.min(u, v, 1 - u, 1 - v), edge = Math.min(1, Math.max(0, e / 0.07)); // flat at the cell border so faces meet
  return { h: t * edge * edge * (3 - 2 * edge), which };
}
// A cube of 6 knitted faces, S x S quads each. Vertex colour = soft occlusion in the grooves.
export function knitGeometry(S = 7, amp = 0.17) {
  const F = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]];
  const pos = [], uv = [], col = [], idx = [];
  for (const [n, U, Vv] of F) {
    const base = pos.length / 3;
    for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++) {
      const u = i / S, v = j / S, p = Math.pow(Math.sin(Math.PI * u) * Math.sin(Math.PI * v), 0.6), o = 0.5 + p * amp;
      for (let k = 0; k < 3; k++) pos.push(n[k] * o + U[k] * (u - 0.5) + Vv[k] * (v - 0.5));
      uv.push(u, v); const ao = 0.62 + 0.38 * p; col.push(ao, ao, ao);
    }
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const a = base + j * (S + 1) + i, b = a + 1, c = a + S + 2, d = a + S + 1; idx.push(a, b, c, a, c, d); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
// fine twisted fibres along each lobe (normal map)
let fibre = null;
export function fibreNormal() {
  if (fibre) return fibre;
  const N = 256, h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, v = 1 - (j + 0.5) / N, { h: t, which } = lobeH(u, v); if (which < 0) continue;
    const ang = LOBES[which][1], th = ang + (which ? -1.0 : 1.0), s = (u * Math.cos(th) + v * Math.sin(th)) * 30;
    h[j * N + i] = t * 3.2 + t * 0.35 * Math.sin(s * Math.PI * 2) + 0.04 * Math.sin(u * 211 + v * 97);
  }
  const c = document.createElement('canvas'); c.width = c.height = N; const ctx = c.getContext('2d'), d = ctx.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const g = (x, y) => h[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))];
    const dx = (g(i + 1, j) - g(i - 1, j)) * 3.4, dy = (g(i, j + 1) - g(i, j - 1)) * 3.4, l = Math.hypot(dx, dy, 1), k = (j * N + i) * 4;
    d.data[k] = (-dx / l * 0.5 + 0.5) * 255; d.data[k + 1] = (dy / l * 0.5 + 0.5) * 255; d.data[k + 2] = (1 / l * 0.5 + 0.5) * 255; d.data[k + 3] = 255;
  }
  ctx.putImageData(d, 0, 0);
  fibre = new THREE.CanvasTexture(c); fibre.colorSpace = THREE.NoColorSpace; fibre.anisotropy = 4;
  return fibre;
}
// white map with an optional symbol between the lobes (dark colours get it as a glow instead)
export function symbolMaps(sym, dark) {
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const ctx = c.getContext('2d'), id = ctx.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const { h } = lobeH((i + 0.5) / N, 1 - (j + 0.5) / N), v = Math.round(255 * (0.36 + 0.64 * Math.pow(Math.min(1, h * 1.25), 0.55))), k = (j * N + i) * 4; id.data[k] = id.data[k + 1] = id.data[k + 2] = v; id.data[k + 3] = 255; }
  ctx.putImageData(id, 0, 0); let emissive = null;
  if (sym) {
    const p = new Path2D(SYM[sym]), s = N / 100 * 0.3, ox = N * 0.35, oy = N * 0.08;
    if (!dark) { ctx.save(); ctx.translate(ox, oy); ctx.scale(s, s); ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(30,20,50,.55)'; ctx.stroke(p); ctx.fillStyle = '#fff'; ctx.fill(p, 'evenodd'); ctx.restore(); }
    else { const e = document.createElement('canvas'); e.width = e.height = N; const ex = e.getContext('2d'); ex.fillStyle = '#000'; ex.fillRect(0, 0, N, N); ex.translate(ox, oy); ex.scale(s, s); ex.fillStyle = '#fff'; ex.fill(p, 'evenodd');
      emissive = new THREE.CanvasTexture(e); emissive.colorSpace = THREE.SRGBColorSpace; }
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return { map, emissive };
}
// soft round dot (particles) and a soft shadow blob
export function softDot(inner = 0.0) {
  const N = 64, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), g = x.createRadialGradient(N / 2, N / 2, N * inner, N / 2, N / 2, N / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, N, N);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// grooves of thread wound round a spool (normal map, rings along the axis)
let threadN = null;
export function threadNormal() {
  if (threadN) return threadN;
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), d = x.createImageData(N, N);
  for (let j = 0; j < N; j++) { const s = Math.cos((j / N) * Math.PI * 2 * 16 + Math.sin(j * 0.3) * 0.2), ny = s * 0.55, l = Math.hypot(ny, 1);
    for (let i = 0; i < N; i++) { const k = (j * N + i) * 4, jit = Math.sin(i * 0.7 + j * 1.3) * 0.06; d.data[k] = (jit * 0.5 + 0.5) * 255; d.data[k + 1] = (ny / l * 0.5 + 0.5) * 255; d.data[k + 2] = (1 / l * 0.5 + 0.5) * 255; d.data[k + 3] = 255; } }
  x.putImageData(d, 0, 0); threadN = new THREE.CanvasTexture(c); threadN.colorSpace = THREE.NoColorSpace; threadN.wrapS = threadN.wrapT = THREE.RepeatWrapping; return threadN;
}
