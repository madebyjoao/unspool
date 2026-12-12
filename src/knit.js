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
