// Three.js view: the knitted shape (perspective, in its own rect), and an overlay in screen pixels for the
// slots, the spool tray, the yarn strands and the effects.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { knitGeometry, fibreNormal, symbolMaps, softDot, threadNormal } from './knit.js';
import { PH } from './sim.js';

const lum = (hex) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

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

  // ---------------------------------------------------------------- yarn strand: a ribbon shaded round, with a twisted ply
  const yarnMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color() }, uT: { value: 0 } },
    vertexShader: 'attribute vec2 aUV; varying vec2 vUV; void main(){ vUV = aUV; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 uColor; uniform float uT; varying vec2 vUV; void main(){ float a = vUV.y; float r = sqrt(max(0.0,1.0-a*a)); float ply = 0.5+0.5*sin(vUV.x*0.9 - uT*14.0 + a*2.4); vec3 c = uColor*(0.42+0.62*r)*(0.82+0.24*ply); c += vec3(0.22)*pow(max(0.0,1.0-abs(a+0.38)*2.6),3.0); gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}',
  });
  const SEG = 30;
  function makeYarn() {
    const geo = new THREE.BufferGeometry(), pos = new Float32Array((SEG + 1) * 2 * 3), uv = new Float32Array((SEG + 1) * 2 * 2), idx = [];
    for (let i = 0; i <= SEG; i++) { uv[i * 4 + 1] = -1; uv[i * 4 + 3] = 1; if (i < SEG) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aUV', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
    const m = new THREE.Mesh(geo, yarnMat.clone()); m.frustumCulled = false; m.visible = false; m.position.z = -200; ov.add(m); return m;
  }
  const bez = (t, a, m, b) => { const u = 1 - t; return u * u * a + 2 * u * t * m + t * t * b; };
  function yarnCurve(ax, ay, bx, by) { return { ax, ay, bx, by, mx: (ax + bx) / 2, my: (ay + by) / 2 + Math.min(80, Math.abs(bx - ax) * 0.28 + 24) }; }
  function setYarn(m, cv, width, hex) {
    m.material.uniforms.uColor.value.set(hex); m.material.uniforms.uT.value = V.t;
    const pos = m.geometry.attributes.position.array, uv = m.geometry.attributes.aUV.array;
    let len = 0, px = cv.ax, py = cv.ay;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, x = bez(t, cv.ax, cv.mx, cv.bx), y = bez(t, cv.ay, cv.my, cv.by), t2 = Math.min(1, t + 0.01);
      let dx = bez(t2, cv.ax, cv.mx, cv.bx) - x, dy = bez(t2, cv.ay, cv.my, cv.by) - y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      if (t2 === t) { dx = cv.bx - cv.mx; dy = cv.by - cv.my; const l2 = Math.hypot(dx, dy) || 1; dx /= l2; dy /= l2; }
      const w = width * (0.7 + 0.3 * t);
      len += Math.hypot(x - px, y - py); px = x; py = y;
      pos[i * 6] = x - dy * w; pos[i * 6 + 1] = -(y + dx * w); pos[i * 6 + 3] = x + dy * w; pos[i * 6 + 4] = -(y - dx * w);
      uv[i * 4] = uv[i * 4 + 2] = len / width;
    }
    m.geometry.attributes.position.needsUpdate = true; m.geometry.attributes.aUV.needsUpdate = true; m.visible = true;
  }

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
  const m4 = new THREE.Matrix4();
  function placeVox(i, k) { const b = g.board; m4.makeScale(k, k, k).setPosition(b.X[i] - off[0], b.Y[i] - off[1], b.Z[i] - off[2]); meshes[vmap[i * 2]].setMatrixAt(vmap[i * 2 + 1], m4); meshes[vmap[i * 2]].instanceMatrix.needsUpdate = true; }
  V.setLevel = (level, game) => {
    lv = level; g = game; anims = [];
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
    for (const y of yarns) ov.remove(y); yarns = [];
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
    const b = g.board; tmp.set(b.X[v] - off[0], b.Y[v] - off[1], b.Z[v] - off[2]);
    model.localToWorld(tmp); tmp.project(cam); const S = V.lay.shape;
    out.x = S.x + (tmp.x * 0.5 + 0.5) * S.w; out.y = S.y + (-tmp.y * 0.5 + 0.5) * S.h; return out;
  }
  const slotAnchor = (k) => { const c = V.lay.slots.cells[k]; return { x: c.x + c.w / 2, y: c.y + c.h * 0.42 }; };
  V.onEvent = (e) => {
    if (!g || V.home) return;
    const b = g.board;
    if (e.t === 'take') {
      anims.push({ v: e.v, t: 0 });
      for (const d of DIRS) { const x = b.X[e.v] + d[0], y = b.Y[e.v] + d[1], z = b.Z[e.v] + d[2]; if (x < 0 || y < 0 || z < 0 || x >= dims[0] || y >= dims[1] || z >= dims[2]) continue;
        const n = b.grid[(y * dims[2] + z) * dims[0] + x]; if (n >= 0 && b.alive[n]) anims.push({ v: n, t: 0, grow: true }); }
      if (V.lay && Math.random() < 0.55) { stitchScreen(e.v, sp); const a = slotAnchor(e.slot); spawn({ cv: yarnCurve(sp.x, sp.y, a.x, a.y), life: 0.38, size: 15, color: lv.shape.colors[b.C[e.v]] }); }
    }
    if (e.t === 'full') {
      spoolObjs[e.id].userData.pop = 0;
      const a = slotAnchor(e.slot), hex = lv.shape.colors[g.spools[e.id].c];
      for (let i = 0; i < 14; i++) { const ang = i / 14 * Math.PI * 2; spawn({ x: a.x, y: a.y, vx: Math.cos(ang) * 170, vy: Math.sin(ang) * 170 - 60, grav: 1, life: 0.6, size: 13, color: i % 2 ? '#fff6c0' : hex }); }
      spawn({ x: a.x, y: a.y, vx: 0, vy: 0, life: 0.45, size: 40, grow: 2.2, color: '#ffffff' });
    }
    if (e.t === 'tap') spoolObjs[e.id].userData.punch = 1;
  };

  // ---------------------------------------------------------------- frame
  V.frame = (dt, now) => {
    V.resize(); if (!lv || !g) return;
    V.t += dt;
    const L = V.lay, b = g.board, S = L.shape;
    if (now - V.dragT > 2.2) V.yaw += dt * 0.2;
    const rad = 0.5 * Math.hypot(dims[0], dims[1], dims[2]) + 0.4, aspect = S.w / S.h;
    cam.aspect = aspect; cam.fov = 30; cam.updateProjectionMatrix();
    const vf = THREE.MathUtils.degToRad(cam.fov) / 2, hf = Math.atan(Math.tan(vf) * aspect), dist = rad / Math.sin(Math.min(vf, hf)) * (V.home ? 1.0 : 1.04);
    cam.position.set(Math.sin(V.yaw) * Math.cos(V.pitch) * dist, Math.sin(V.pitch) * dist, Math.cos(V.yaw) * Math.cos(V.pitch) * dist); cam.lookAt(0, -0.05 * dims[1], 0);
    model.position.y = Math.sin(V.t * 1.3) * 0.12; shadow.material.opacity = 0.5 - Math.sin(V.t * 1.3) * 0.06;
    for (let i = anims.length - 1; i >= 0; i--) { // pulled stitches shrink away, newly uncovered ones swell in
      const a = anims[i]; a.t += dt;
      if (a.grow) { const k = Math.min(1, a.t / 0.12); placeVox(a.v, b.alive[a.v] ? 0.85 + 0.15 * k : 0); if (k >= 1 || !b.alive[a.v]) anims.splice(i, 1); }
      else { const k = Math.max(0, 1 - a.t / 0.16); placeVox(a.v, k * (1 + 0.25 * Math.sin(k * Math.PI))); if (k <= 0) anims.splice(i, 1); }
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
        if (sl.head >= 0 && sl.ph !== PH.OUT) { if (!yarns[yi]) yarns[yi] = makeYarn(); stitchScreen(sl.head, sp); setYarn(yarns[yi], yarnCurve(sp.x, sp.y, tx, ty - c.h * 0.08), Math.max(2.6, c.w * 0.05), u.hex); yi++; }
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
  function draw(S) {
    renderer.setScissorTest(false); renderer.setViewport(0, 0, V.W, V.H); renderer.clear(true, true, true);
    renderer.setScissorTest(true); renderer.setScissor(S.x, V.H - S.y - S.h, S.w, S.h); renderer.setViewport(S.x, V.H - S.y - S.h, S.w, S.h);
    renderer.render(scene, cam);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, V.W, V.H);
    if (!V.home) { renderer.clearDepth(); renderer.render(ov, ocam); }
  }
  V.paintLabel = () => {};
  return V;
}
