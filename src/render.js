// Three.js view: the knitted shape (perspective, in its own rect), and an overlay in screen pixels for the
// slots, the spool tray, the yarn strands and the effects.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { knitGeometry, fibreNormal, symbolMaps, softDot, threadNormal } from './knit.js';
import { PH } from './sim.js';

const lum = (hex) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const _lift = new THREE.Vector3(), _sq = new THREE.Vector3();

export function createView(canvas, labelsEl) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0); renderer.autoClear = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
  const pmrem = new THREE.PMREMGenerator(renderer), envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  // ---------------------------------------------------------------- shape scene
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 500);
  scene.environment = envTex; scene.environmentIntensity = 0.55;
  scene.add(new THREE.HemisphereLight(0xfff6ee, 0x4a3f8a, 0.9));
  const key = new THREE.DirectionalLight(0xfff1e0, 2.4); key.position.set(-5, 9, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0xb9a8ff, 1.6); rim.position.set(6, 2, -8); scene.add(rim);
  const fill = new THREE.DirectionalLight(0x9fd8ff, 0.5); fill.position.set(6, -4, 6); scene.add(fill);
  const model = new THREE.Group(); scene.add(model);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: softDot(0.1), color: 0x120c40, transparent: true, opacity: 0.55, depthWrite: false }));
  scene.add(shadow);
  const knitGeo = knitGeometry(6, 0.1);

  // ---------------------------------------------------------------- overlay scene (CSS px, y down)
  const ov = new THREE.Scene(), ocam = new THREE.OrthographicCamera(0, 1, 0, -1, -3000, 3000); ocam.position.z = 1500;
  ov.environment = envTex; ov.environmentIntensity = 0.7;
  ov.add(new THREE.HemisphereLight(0xffffff, 0x6a5ab0, 1.1));
  const od = new THREE.DirectionalLight(0xffffff, 2.3); od.position.set(-0.6, 1, 1.2); ov.add(od);

  const V = { renderer, W: 1, H: 1, dpr: 1, lay: null, yaw: 0.6, pitch: 0.38, dragT: -9, sym: true, t: 0 };
  let lv = null, g = null, meshes = [], vmap = null, anims = [], spoolObjs = [], yarns = [], labels = [], dims = [1, 1, 1], off = [0, 0, 0];

  // ---------------------------------------------------------------- spool model (axis along x, length 1)
  const flangeProfile = [[0.0, 0.5], [0.36, 0.5], [0.43, 0.485], [0.46, 0.455], [0.455, 0.42], [0.43, 0.4], [0.37, 0.39], [0.0, 0.39]].map(([r, y]) => new THREE.Vector2(r, y));
  const spoolGeo = {
    flangeA: new THREE.LatheGeometry(flangeProfile, 40).rotateZ(-Math.PI / 2),
    flangeB: new THREE.LatheGeometry(flangeProfile, 40).rotateZ(Math.PI / 2),
    core: new THREE.CylinderGeometry(0.15, 0.15, 0.8, 20, 1, true).rotateZ(Math.PI / 2),
    wound: new THREE.CylinderGeometry(1, 1, 0.78, 40, 1, true).rotateZ(Math.PI / 2),
    hole: new THREE.CircleGeometry(0.06, 16),
  };
  const matCache = new Map();
  function spoolMats(hex) {
    if (matCache.has(hex)) return matCache.get(hex);
    const c = new THREE.Color(hex).offsetHSL(0, 0.1, -0.03), fl = c.clone().lerp(new THREE.Color(0xffffff), 0.1), tn = threadNormal().clone(); tn.repeat.set(1, 2.4); tn.needsUpdate = true;
    const m = {
      wound: new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.75, sheen: 0.6, sheenRoughness: 0.4, sheenColor: c.clone(), normalMap: tn, normalScale: new THREE.Vector2(0.9, 0.9) }),
      flange: new THREE.MeshPhysicalMaterial({ color: fl, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.18 }),
    };
    matCache.set(hex, m); return m;
  }
  const coreMat = new THREE.MeshStandardMaterial({ color: 0xe9d2a6, roughness: 0.6 }), holeMat = new THREE.MeshBasicMaterial({ color: 0x1a1230 });
  function makeSpool(hex) {
    const m = spoolMats(hex), grp = new THREE.Group(), spin = new THREE.Group(); grp.add(spin);
    const wound = new THREE.Mesh(spoolGeo.wound, m.wound); spin.add(wound); spin.add(new THREE.Mesh(spoolGeo.core, coreMat));
    const fa = new THREE.Mesh(spoolGeo.flangeA, m.flange), fb = new THREE.Mesh(spoolGeo.flangeB, m.flange); spin.add(fa, fb);
    grp.rotation.set(0.38, -0.52, 0.05);
    grp.userData = { spin, wound, flanges: [fa, fb], hex };
    return grp;
  }
  const hiddenHex = '#9aa0bf';

  // ---------------------------------------------------------------- yarn strand: a real 3D tube in the shape scene, so it leaves the
  // exact stitch, hides behind the shape when the stitch is on the far side, and hangs down to its spool
  const plyTex = (() => { const N = 64, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), d = x.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const s2 = Math.sin(((i + j * 1.0) / N) * Math.PI * 2 * 3), v = Math.round(255 * (0.72 + 0.28 * (0.5 + 0.5 * s2))), k = (j * N + i) * 4; d.data[k] = d.data[k + 1] = d.data[k + 2] = v; d.data[k + 3] = 255; }
    x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })();
  const yarnMats = new Map();
  const yarnMat = (hex) => { if (!yarnMats.has(hex)) yarnMats.set(hex, new THREE.MeshPhysicalMaterial({ color: hex, map: plyTex, roughness: 0.8, sheen: 0.8, sheenRoughness: 0.4, sheenColor: new THREE.Color(hex).lerp(new THREE.Color(0xffffff), 0.4) })); return yarnMats.get(hex); };
  const TN = 72, TR = 7;
  function makeYarn() {
    const geo = new THREE.BufferGeometry(), nv = TN * (TR + 1), idx = [];
    for (let i = 0; i < TN - 1; i++) for (let j = 0; j < TR; j++) { const a = i * (TR + 1) + j, b = a + TR + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3)); geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nv * 2), 2)); geo.setIndex(idx);
    const m = new THREE.Mesh(geo, yarnMat('#ffffff')); m.frustumCulled = false; m.visible = false; scene.add(m);
    m.userData = { curve: new THREE.CatmullRomCurve3(Array.from({ length: 8 }, () => new THREE.Vector3()), false, 'centripetal'), P: Array.from({ length: TN }, () => new THREE.Vector3()) };
    return m;
  }
  const _t = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Vector3();
  function setYarn(m, pts, r, hex, wiggle) {
    m.material = yarnMat(hex); const u = m.userData, cps = u.curve.points; for (let i = 0; i < pts.length; i++) cps[i].copy(pts[i]);
    for (let i = 0; i < TN; i++) u.curve.getPoint(i / (TN - 1), u.P[i]);
    const pos = m.geometry.attributes.position.array, nor = m.geometry.attributes.normal.array, uv = m.geometry.attributes.uv.array;
    let len = 0; _n.set(0, 0, 0);
    for (let i = 0; i < TN; i++) {
      const P = u.P[i], Pn = u.P[Math.min(TN - 1, i + 1)], Pp = u.P[Math.max(0, i - 1)];
      _t.subVectors(Pn, Pp).normalize();
      if (i === 0) { _n.set(0, 1, 0); if (Math.abs(_t.y) > 0.9) _n.set(1, 0, 0); }
      _n.addScaledVector(_t, -_n.dot(_t)).normalize(); _b.crossVectors(_t, _n);
      if (i > 0) len += P.distanceTo(Pp);
      // freshly freed yarn is crinkled (it was knitted a moment ago)
      const t = i / (TN - 1), cr = t > 0.12 && t < 0.4 ? wiggle * Math.sin(t * 80) * (1 - (t - 0.12) / 0.28) : 0;
      for (let j = 0; j <= TR; j++) {
        const a = j / TR * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), k = (i * (TR + 1) + j);
        _q.copy(_n).multiplyScalar(ca).addScaledVector(_b, sa);
        pos[k * 3] = P.x + _q.x * r + _n.x * cr; pos[k * 3 + 1] = P.y + _q.y * r + _n.y * cr; pos[k * 3 + 2] = P.z + _q.z * r + _n.z * cr;
        nor[k * 3] = _q.x; nor[k * 3 + 1] = _q.y; nor[k * 3 + 2] = _q.z;
        uv[k * 2] = len / (r * 9); uv[k * 2 + 1] = j / TR;
      }
    }
    m.geometry.attributes.position.needsUpdate = true; m.geometry.attributes.normal.needsUpdate = true; m.geometry.attributes.uv.needsUpdate = true; m.visible = true;
  }
  const bez = (t, a, m, b) => { const u = 1 - t; return u * u * a + 2 * u * t * m + t * t * b; };
  function yarnCurve(ax, ay, bx, by) { return { ax, ay, bx, by, mx: (ax + bx) / 2, my: (ay + by) / 2 + Math.min(80, Math.abs(bx - ax) * 0.28 + 24) }; }

  // ---------------------------------------------------------------- effects: fluff travelling up the yarn, sparkles, rings
  const dotTex = softDot(0.05), fx = [];
  const fxPool = Array.from({ length: 90 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, transparent: true, depthWrite: false, depthTest: false })); s.visible = false; s.renderOrder = 10; ov.add(s); return s; });
  let fxi = 0;
  function spawn(o) { const s = fxPool[fxi++ % fxPool.length]; s.visible = true; s.material.color.set(o.color); s.material.opacity = 1; fx.push({ s, t: 0, ...o }); }
  function fxStep(dt) {
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i]; f.t += dt; const k = f.t / f.life; if (k >= 1) { f.s.visible = false; fx.splice(i, 1); continue; }
      let x, y, sz = f.size;
      if (f.cv) { const e = k * k * (3 - 2 * k); x = bez(e, f.cv.ax, f.cv.mx, f.cv.bx); y = bez(e, f.cv.ay, f.cv.my, f.cv.by); sz *= 1 - 0.5 * k; }
      else { x = f.x + f.vx * f.t; y = f.y + f.vy * f.t + 260 * f.t * f.t * (f.grav || 0); sz *= f.grow ? 1 + k * f.grow : 1 - 0.6 * k; f.s.material.opacity = 1 - k; }
      f.s.position.set(x, -y, 400); f.s.scale.set(sz, sz, 1);
    }
  }

  // ---------------------------------------------------------------- level setup
  const m4 = new THREE.Matrix4(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _qq = new THREE.Quaternion();
  function placeVox(i, k, lift, sq) {
    const b = g.board; _p.set(b.X[i] - off[0], b.Y[i] - off[1], b.Z[i] - off[2]); if (lift) _p.add(lift);
    if (sq) _s.set(k * sq.x, k * sq.y, k * sq.z); else _s.set(k, k, k);
    m4.compose(_p, _qq, _s); meshes[vmap[i * 2]].setMatrixAt(vmap[i * 2 + 1], m4); meshes[vmap[i * 2]].instanceMatrix.needsUpdate = true;
  }
  const vlocal = (v, out) => { const b = g.board; return out.set(b.X[v] - off[0], b.Y[v] - off[1], b.Z[v] - off[2]); };
  // which way is "out of the fabric" for a stitch on the bottom rows: sideways away from the axis, and down
  function outward(v, out) { vlocal(v, out); const h = Math.hypot(out.x, out.z); if (h < 0.3) return out.set(0, -1, 0); return out.set(out.x / h * 0.75, -0.66, out.z / h * 0.75).normalize(); }
  let heads = [];
  V.setLevel = (level, game) => {
    lv = level; g = game; anims = []; heads = [];
    for (const m of meshes) { model.remove(m); m.material.dispose(); m.dispose?.(); }
    meshes = []; dims = level.shape.dims; off = [(dims[0] - 1) / 2, (dims[1] - 1) / 2, (dims[2] - 1) / 2];
    const b = g.board; vmap = new Int32Array(b.V * 2);
    for (let c = 0; c < b.nc; c++) {
      const hex = level.shape.colors[c], col = new THREE.Color(hex), dark = lum(hex) < 0.18, tx = symbolMaps(V.sym ? level.shape.syms[c] : null, dark);
      const mat = new THREE.MeshPhysicalMaterial({ color: col, map: tx.map, vertexColors: true, normalMap: fibreNormal(), normalScale: new THREE.Vector2(1, 1), roughness: 0.86,
        sheen: 1, sheenRoughness: 0.38, sheenColor: col.clone().lerp(new THREE.Color(0xffffff), dark ? 0.35 : 0.55) });
      if (tx.emissive) { mat.emissive = new THREE.Color(0xffffff); mat.emissiveMap = tx.emissive; mat.emissiveIntensity = 0.38; }
      let n = 0; for (let i = 0; i < b.V; i++) if (b.C[i] === c) n++;
      const im = new THREE.InstancedMesh(knitGeo, mat, n); let k = 0;
      for (let i = 0; i < b.V; i++) if (b.C[i] === c) { vmap[i * 2] = c; vmap[i * 2 + 1] = k++; }
      meshes.push(im); model.add(im);
    }
    for (let i = 0; i < b.V; i++) placeVox(i, b.alive[i] && b.exp[i] ? 1 : 0); // inner stitches appear when uncovered
    shadow.scale.set(dims[0] * 1.5, 1, dims[2] * 1.5); shadow.position.set(0, -off[1] - 0.75, 0);
    for (const o of spoolObjs) ov.remove(o);
    spoolObjs = level.spools.map((s, id) => { const o = makeSpool(level.shape.colors[s.c]); o.visible = false; o.userData.id = id; o.userData.init = false; ov.add(o); return o; });
    const hid = spoolMats(hiddenHex); spoolObjs.forEach(o => { o.userData.hidMat = hid; });
    for (const y of yarns) scene.remove(y); yarns = [];
    for (const f of fx) f.s.visible = false; fx.length = 0;
    labelsEl.innerHTML = ''; labels = spoolObjs.map(() => { const d = document.createElement('div'); d.className = 'lbl'; labelsEl.appendChild(d); d._t = ''; return d; });
    V.resize(true);
  };
  V.setSymbols = (on) => { V.sym = on; if (lv && g) { const keep = { yaw: V.yaw, pitch: V.pitch }; V.setLevel(lv, g); Object.assign(V, keep); } };

  // ---------------------------------------------------------------- layout (CSS px)
  const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;top:env(safe-area-inset-top);bottom:env(safe-area-inset-bottom);left:env(safe-area-inset-left);right:env(safe-area-inset-right);pointer-events:none;visibility:hidden'; document.body.appendChild(probe);
  V.layout = () => {
    const W = V.W, H = V.H, r = probe.getBoundingClientRect(), st = r.top, sb = H - r.bottom, sl = r.left, sr = W - r.right;
    const S = g ? g.slots.length : 5, C = lv ? lv.cols : 5, port = H >= W;
    const top = st + 62, bar = 70;
    let shape, slots, tray, pw;
    if (V.home) {
      shape = port ? { x: 0, y: st + 150, w: W, h: Math.max(160, H - st - 150 - sb - 240) } : { x: sl, y: st + 16, w: W * 0.5 - sl, h: H - st - sb - 24 };
      pw = { x: 0, w: W }; slots = { y: -999, h: 0, sw: 0 }; tray = { x: 0, y: -999, w: 1, h: 0 };
    } else if (port) {
      const sh = Math.max(200, Math.min(H * 0.44, H - top - 340));
      shape = { x: 0, y: top, w: W, h: sh };
      pw = { x: sl + 12, w: W - sl - sr - 24 };
      const sw = Math.min(82, (pw.w - 8 * (S - 1)) / S);
      slots = { y: top + sh + 10, h: sw * 0.84, sw };
      tray = { x: pw.x, y: slots.y + slots.h + 22, w: pw.w, h: H - sb - bar - (slots.y + slots.h + 22) - 8 };
    } else {
      const lw = Math.round(W * 0.5);
      shape = { x: sl, y: top - 12, w: lw - sl, h: H - top + 12 - sb - 6 };
      pw = { x: lw + 8, w: W - lw - sr - 18 };
      const sw = Math.min(76, (pw.w - 8 * (S - 1)) / S);
      slots = { y: st + 66, h: sw * 0.84, sw };
      tray = { x: pw.x, y: slots.y + slots.h + 20, w: pw.w, h: H - sb - bar - (slots.y + slots.h + 20) - 4 };
    }
    const gap = 8, tw = S * slots.sw + (S - 1) * gap, sx = pw.x + (pw.w - tw) / 2;
    slots.cells = []; for (let i = 0; i < S; i++) slots.cells.push({ x: sx + i * (slots.sw + gap), y: slots.y, w: slots.sw, h: slots.h });
    const colW = tray.w / C, L = Math.min(colW * 0.74, 76, (tray.h - 28) / 2.7);
    tray.cols = []; for (let i = 0; i < C; i++) tray.cols.push({ x: tray.x + i * colW, w: colW, cx: tray.x + (i + 0.5) * colW });
    tray.L = L; tray.rowH = L * 0.86;
    V.lay = { port, shape, slots, tray, top, bar, st, sb, sl, sr, pw };
    return V.lay;
  };
  V.resize = (force) => {
    const W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!force && W === V.W && H === V.H && dpr === V.dpr) return false;
    V.W = W; V.H = H; V.dpr = dpr; renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    ocam.right = W; ocam.bottom = -H; ocam.updateProjectionMatrix();
    V.layout(); V.onLayout?.(V.lay);
    return true;
  };

  // ---------------------------------------------------------------- hit testing
  V.hit = (x, y) => {
    const L = V.lay; if (!L) return null;
    for (let k = 0; k < L.slots.cells.length; k++) { const c = L.slots.cells[k]; if (x >= c.x - 4 && x <= c.x + c.w + 4 && y >= c.y - 6 && y <= c.y + c.h + 6) return { t: 'slot', k }; }
    const T = L.tray; if (y >= T.y - 10 && y <= T.y + T.h && x >= T.x && x <= T.x + T.w) return { t: 'col', i: Math.min(T.cols.length - 1, Math.floor((x - T.x) / (T.w / T.cols.length))) };
    const S = L.shape; if (x >= S.x && x <= S.x + S.w && y >= S.y && y <= S.y + S.h) return { t: 'shape' };
    return null;
  };
  V.drag = (dx, dy) => { V.yaw += dx * 0.011; V.pitch = Math.max(-0.45, Math.min(1.1, V.pitch + dy * 0.008)); V.dragT = performance.now() / 1000; };

  // ---------------------------------------------------------------- events from the sim
  const tmp = new THREE.Vector3(), sp = {};
  function stitchScreen(v, out) {
    vlocal(v, tmp); model.localToWorld(tmp); tmp.project(cam);
    out.x = (tmp.x * 0.5 + 0.5) * V.W; out.y = (-tmp.y * 0.5 + 0.5) * V.H; return out;
  }
  // the yarn's start slides from stitch to stitch over one tick, so it looks like it is unzipping the row
  const _h = new THREE.Vector3();
  function headPos(h) { const k = Math.min(1, (V.t - h.t0) * 20 * (V.speed || 1)); return _h.copy(h.prev).lerp(h.cur, k * k * (3 - 2 * k)); }
  // a point in the 3D scene under a screen pixel, at the depth of the shape
  const _r = new THREE.Vector3();
  function screenTo3D(sx, sy, depth, out) { out.set(sx / V.W * 2 - 1, 1 - sy / V.H * 2, 0.5).unproject(cam); _r.copy(out).sub(cam.position).normalize(); return out.copy(cam.position).addScaledVector(_r, depth); }
  const slotAnchor = (k) => { const c = V.lay.slots.cells[k]; return { x: c.x + c.w / 2, y: c.y + c.h * 0.42 }; };
  V.onEvent = (e) => {
    if (!g || V.home) return;
    const b = g.board;
    if (e.t === 'take') {
      const n = outward(e.v, new THREE.Vector3());
      anims.push({ v: e.v, t: 0, n });
      const h = heads[e.slot] || (heads[e.slot] = { prev: new THREE.Vector3(), cur: new THREE.Vector3(), n: new THREE.Vector3(), t0: 0, has: false });
      if (h.has) h.prev.copy(headPos(h)); else vlocal(e.v, h.prev);
      vlocal(e.v, h.cur); h.n.copy(n); h.t0 = V.t; h.has = true;
      for (const d of DIRS) { const x = b.X[e.v] + d[0], y = b.Y[e.v] + d[1], z = b.Z[e.v] + d[2]; if (x < 0 || y < 0 || z < 0 || x >= dims[0] || y >= dims[1] || z >= dims[2]) continue;
        const n = b.grid[(y * dims[2] + z) * dims[0] + x]; if (n >= 0 && b.alive[n]) anims.push({ v: n, t: 0, grow: true, tug: d }); }
    }
    if (e.t === 'full') {
      spoolObjs[e.id].userData.pop = 0;
      const a = slotAnchor(e.slot), hex = lv.shape.colors[g.spools[e.id].c];
      for (let i = 0; i < 14; i++) { const ang = i / 14 * Math.PI * 2; spawn({ x: a.x, y: a.y, vx: Math.cos(ang) * 170, vy: Math.sin(ang) * 170 - 60, grav: 1, life: 0.6, size: 13, color: i % 2 ? '#fff6c0' : hex }); }
      spawn({ x: a.x, y: a.y, vx: 0, vy: 0, life: 0.45, size: 40, grow: 2.2, color: '#ffffff' });
    }
    if (e.t === 'tap') { spoolObjs[e.id].userData.punch = 1; if (heads[e.slot]) heads[e.slot].has = false; }
    if (e.t === 'free' || e.t === 'back') { if (heads[e.slot]) heads[e.slot].has = false; }
  };

  // ---------------------------------------------------------------- frame
  V.frame = (dt, now) => {
    V.resize(); if (!lv || !g) return;
    V.t += dt;
    const L = V.lay, b = g.board, S = L.shape;
    if (now - V.dragT > 2.2) V.yaw += dt * 0.2;
    const rad = 0.5 * Math.hypot(dims[0], dims[1], dims[2]) + 0.4, aspect = S.w / S.h;
    cam.fov = 30; cam.setViewOffset(S.w, S.h, -S.x, -S.y, V.W, V.H);
    const vf = THREE.MathUtils.degToRad(cam.fov) / 2, hf = Math.atan(Math.tan(vf) * aspect), dist = rad / Math.sin(Math.min(vf, hf)) * (V.home ? 1.0 : 1.04);
    cam.position.set(Math.sin(V.yaw) * Math.cos(V.pitch) * dist, Math.sin(V.pitch) * dist, Math.cos(V.yaw) * Math.cos(V.pitch) * dist); cam.lookAt(0, -0.05 * dims[1], 0);
    model.position.y = Math.sin(V.t * 1.3) * 0.12; shadow.material.opacity = 0.5 - Math.sin(V.t * 1.3) * 0.06;
    for (let i = anims.length - 1; i >= 0; i--) { // pulled stitches shrink away, newly uncovered ones swell in
      const a = anims[i]; a.t += dt;
      if (a.grow) { const k = Math.min(1, a.t / 0.14); if (!b.alive[a.v]) { anims.splice(i, 1); continue; }
        const tug = Math.sin(k * Math.PI) * 0.08; _lift.set(-a.tug[0] * tug, -a.tug[1] * tug, -a.tug[2] * tug); placeVox(a.v, 0.94 + 0.06 * k, _lift); if (k >= 1) anims.splice(i, 1); }
      else { const k = Math.min(1, a.t / 0.14); _lift.copy(a.n).multiplyScalar(0.3 * k);
        // the stitch is drawn out of the fabric: it flattens towards the yarn and is gone
        const th = Math.max(0.05, 1 - k * 1.3), w = 1 - k * 0.5; _sq.set(Math.abs(a.n.x) > 0.5 ? th : w, Math.abs(a.n.y) > 0.5 ? th : w, Math.abs(a.n.z) > 0.5 ? th : w);
        placeVox(a.v, 1 - k * k, _lift, _sq); if (k >= 1) { placeVox(a.v, 0); anims.splice(i, 1); } }
    }
    fxStep(dt);
    if (V.home) {
      for (const o of spoolObjs) o.visible = false; for (const l of labels) l.style.display = 'none'; for (const y of yarns) y.visible = false; V.links = [];
      draw(S); return;
    }
    const T = L.tray, inSlot = new Map();
    g.slots.forEach((s, k) => { if (s.s >= 0) inSlot.set(s.s, k); });
    let yi = 0;
    for (let id = 0; id < spoolObjs.length; id++) {
      const o = spoolObjs[id], u = o.userData, spool = g.spools[id];
      let tx, ty, tl, vis = true, dim = 0, lbl = null; const k = inSlot.get(id), sl = k !== undefined ? g.slots[k] : null;
      if (sl) {
        const c = L.slots.cells[k]; tx = c.x + c.w / 2; ty = c.y + c.h * 0.5; tl = c.w * 0.8;
        if (sl.ph === PH.OUT) { u.pop = (u.pop || 0) + dt; ty -= u.pop * u.pop * 900; tl *= 1 + u.pop * 0.8; }
        lbl = sl.ph === PH.OUT ? '' : String(spool.left);
        if (sl.ph === PH.PULL && sl.idle < 2) u.spin.rotation.x -= dt * 16;
        u.wait = sl.ph === PH.PULL && sl.idle > 6;
        const h = heads[k];
        if (h && h.has && sl.ph !== PH.OUT) { if (!yarns[yi]) yarns[yi] = makeYarn(); drawYarn(yarns[yi], h, o.position.x, -o.position.y - c.h * 0.05, u.hex, u.wait); yi++; }
      } else {
        const col = g.cols[spool.col], d = col.indexOf(id);
        if (d < 0 || d > 2 || spool.left <= 0) vis = false;
        else { const cc = T.cols[spool.col]; tl = T.L * Math.pow(0.88, d); tx = cc.cx; ty = T.y + T.L * 0.42 + d * T.rowH; dim = d; lbl = spool.hidden ? '?' : String(spool.left); }
        u.wait = false;
      }
      if (!vis || (sl && sl.ph === PH.OUT && u.pop > 0.42)) { o.visible = false; labels[id].style.display = 'none'; continue; }
      if (!u.init) { o.position.set(tx, -ty, 0); u.len = tl; u.init = true; }
      const f = 1 - Math.exp(-dt * 13);
      const fly = Math.hypot(tx - o.position.x, -ty - o.position.y);
      o.position.x += (tx - o.position.x) * f; o.position.y += (-ty - o.position.y) * f; u.len += (tl - u.len) * f;
      let s = u.len; if (u.punch) { u.punch = Math.max(0, u.punch - dt * 3.5); s *= 1 + Math.sin(u.punch * Math.PI) * 0.22; }
      o.rotation.z = 0.05 + Math.min(0.5, fly / 600) * Math.sin(V.t * 20) * 0.3;
      o.scale.setScalar(s); o.position.z = sl ? 300 : 100 - dim * 20; o.visible = true;
      const fill = sl ? 0.21 + 0.19 * (1 - spool.left / spool.need) : 0.37;
      u.wound.scale.set(1, fill, fill);
      const hid = spool.hidden && !sl, mats = hid ? u.hidMat : spoolMats(u.hex);
      if (u.wound.material !== mats.wound) { u.wound.material = mats.wound; u.flanges.forEach(fl => { fl.material = mats.flange; }); }
      const el = labels[id]; el.style.display = 'block';
      const txt = lbl + '|' + (hid ? 'h' : '') + (dim ? 'd' + dim : '') + (u.wait ? 'w' : '') + (sl ? 's' : '');
      if (el._t !== txt) { el._t = txt; V.paintLabel(el, spool, lbl, hid, dim, u.wait); }
      el.style.transform = `translate(${o.position.x.toFixed(1)}px,${(-o.position.y).toFixed(1)}px) translate(-50%,-50%)`;
      el.style.fontSize = Math.round(s * 0.36) + 'px';
    }
    for (let i = yi; i < yarns.length; i++) yarns[i].visible = false;
    V.links = [];
    for (let i = 0; i < g.cols.length; i++) { const col = g.cols[i]; for (let d = 0; d < Math.min(2, col.length - 1); d++) { const a = g.spools[col[d]]; if (a.link === col[d + 1]) V.links.push({ x: T.cols[i].cx, y1: T.y + T.L * 0.42 + d * T.rowH, y2: T.y + T.L * 0.42 + (d + 1) * T.rowH }); } }
    draw(S);
  };
  const YP = Array.from({ length: 8 }, () => new THREE.Vector3()), _a = new THREE.Vector3(), _w = new THREE.Vector3(), _sd = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function drawYarn(m, h, sx, sy, hex, waiting) {
    const H = headPos(h), n = h.n, dist = cam.position.length();
    const px = 2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) / V.lay.shape.h; // world units per screen pixel near the shape
    _w.copy(H).add(model.position);
    _sd.crossVectors(n, UP); if (_sd.lengthSq() < 0.01) _sd.set(1, 0, 0); _sd.normalize();
    // the yarn hooks out of the stitch in a little loop, then falls away towards its spool
    YP[0].copy(_w).addScaledVector(n, 0.12);
    YP[1].copy(_w).addScaledVector(n, 0.34).addScaledVector(_sd, 0.3);
    YP[2].copy(_w).addScaledVector(n, 0.62).addScaledVector(_sd, -0.05);
    YP[3].copy(_w).addScaledVector(n, 1.0).addScaledVector(_sd, -0.2);
    YP[4].copy(_w).addScaledVector(n, 1.6).y -= 0.9;
    screenTo3D(sx, sy, dist, _a);
    YP[7].copy(_a); YP[6].copy(_a); YP[6].y += 24 * px; YP[6].lerp(YP[4], 0.12);
    YP[5].copy(YP[4]).lerp(YP[6], 0.5); YP[5].y -= Math.min(3, YP[4].distanceTo(YP[6]) * 0.12) + (waiting ? 0.4 : 0);
    setYarn(m, YP, Math.max(0.07, 3.2 * px), hex, waiting ? 0.02 : 0.07);
  }
  function draw(S) {
    renderer.setScissorTest(false); renderer.setViewport(0, 0, V.W, V.H); renderer.clear(true, true, true);
    renderer.render(scene, cam);
    if (!V.home) { renderer.clearDepth(); renderer.render(ov, ocam); }
  }
  V.paintLabel = () => {};
  return V;
}
