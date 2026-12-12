// Three.js view: the knitted shape (perspective, top/left), and an overlay in screen pixels for the
// slots, the spool tray and the yarn strands between them.
import * as THREE from 'three';
import { stitchTextures, threadTexture } from './knit.js';
import { PH } from './sim.js';

const lum = (hex) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };

export function createView(canvas, labelsEl) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0); renderer.autoClear = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;

  // ---------------------------------------------------------------- shape scene
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 500);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x5a6aa0, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.9); sun.position.set(-4, 8, 10); scene.add(sun);
  const rim = new THREE.DirectionalLight(0xbfd4ff, 0.7); rim.position.set(6, -3, -6); scene.add(rim);
  const model = new THREE.Group(); scene.add(model);

  // ---------------------------------------------------------------- overlay scene (CSS px, y down)
  const ov = new THREE.Scene(), ocam = new THREE.OrthographicCamera(0, 1, 0, -1, -2000, 2000); ocam.position.z = 1000;
  ov.add(new THREE.AmbientLight(0xffffff, 1.2));
  const od = new THREE.DirectionalLight(0xffffff, 2.2); od.position.set(-0.5, 0.8, 1); ov.add(od);

  const V = { renderer, W: 1, H: 1, dpr: 1, lay: null, yaw: 0.6, pitch: 0.42, dragT: -9, sym: true, spin: 0 };
  let lv = null, g = null, meshes = [], vmap = null, anims = [], spoolObjs = [], yarns = [], labels = [], dims = [1, 1, 1];

  // ---------------------------------------------------------------- spool model (axis along x, length 1)
  const spoolGeo = {
    core: new THREE.CylinderGeometry(0.17, 0.17, 0.92, 18).rotateZ(Math.PI / 2),
    wound: new THREE.CylinderGeometry(1, 1, 0.8, 24, 1, false).rotateZ(Math.PI / 2),
    flange: new THREE.CylinderGeometry(0.44, 0.44, 0.09, 28).rotateZ(Math.PI / 2),
    hole: new THREE.CircleGeometry(0.09, 12).rotateY(Math.PI / 2),
  };
  const matCache = new Map();
  function spoolMats(hex) {
    if (matCache.has(hex)) return matCache.get(hex);
    const c = new THREE.Color(hex), fl = c.clone().lerp(new THREE.Color(0xffffff), 0.18);
    const t = threadTexture().clone(); t.repeat.set(1, 3); t.needsUpdate = true;
    const m = { wound: new THREE.MeshStandardMaterial({ color: c, map: t, roughness: 0.75 }), flange: new THREE.MeshStandardMaterial({ color: fl, roughness: 0.45, metalness: 0.05 }) };
    matCache.set(hex, m); return m;
  }
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x1a1a24 });
  function makeSpool(hex) {
    const m = spoolMats(hex), grp = new THREE.Group(), spin = new THREE.Group(); grp.add(spin);
    const wound = new THREE.Mesh(spoolGeo.wound, m.wound); spin.add(wound);
    for (const x of [-0.45, 0.45]) { const f = new THREE.Mesh(spoolGeo.flange, m.flange); f.position.x = x; spin.add(f); const h = new THREE.Mesh(spoolGeo.hole, holeMat); h.position.x = x + Math.sign(x) * 0.05; h.rotation.y = x < 0 ? Math.PI : 0; spin.add(h); }
    grp.rotation.set(0.42, -0.5, 0.06);
    grp.userData = { spin, wound, hex };
    return grp;
  }
  const hiddenHex = '#8a8fa8';

  // ---------------------------------------------------------------- yarn strand (a ribbon shaded to look round)
  const yarnMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color() } },
    vertexShader: 'attribute vec2 aUV; varying vec2 vUV; void main(){ vUV = aUV; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 uColor; varying vec2 vUV; void main(){ float a = vUV.y; float sh = 0.55 + 0.55*sqrt(max(0.0,1.0-a*a)); float tw = 0.88 + 0.12*sin(vUV.x*1.1 + a*2.6); gl_FragColor = vec4(uColor*sh*tw, 1.0);\n#include <colorspace_fragment>\n}',
  });
  const SEG = 28;
  function makeYarn() {
    const geo = new THREE.BufferGeometry(), pos = new Float32Array((SEG + 1) * 2 * 3), uv = new Float32Array((SEG + 1) * 2 * 2), idx = [];
    for (let i = 0; i <= SEG; i++) { uv[i * 4 + 1] = -1; uv[i * 4 + 3] = 1; if (i < SEG) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aUV', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
    const m = new THREE.Mesh(geo, yarnMat.clone()); m.frustumCulled = false; m.visible = false; m.position.z = -100; ov.add(m); return m;
  }
  function setYarn(m, ax, ay, bx, by, width, hex) {
    m.material.uniforms.uColor.value.set(hex);
    const pos = m.geometry.attributes.position.array, uv = m.geometry.attributes.aUV.array;
    const mx = (ax + bx) / 2, my = (ay + by) / 2 + Math.min(70, Math.abs(bx - ax) * 0.25 + 20);
    let len = 0, px = ax, py = ay;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, u = 1 - t, x = u * u * ax + 2 * u * t * mx + t * t * bx, y = u * u * ay + 2 * u * t * my + t * t * by;
      const t2 = Math.min(1, t + 0.01), u2 = 1 - t2, x2 = u2 * u2 * ax + 2 * u2 * t2 * mx + t2 * t2 * bx, y2 = u2 * u2 * ay + 2 * u2 * t2 * my + t2 * t2 * by;
      let dx = x2 - x, dy = y2 - y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const w = width * (0.75 + 0.25 * t);
      len += Math.hypot(x - px, y - py); px = x; py = y;
      pos[i * 6] = x - dy * w; pos[i * 6 + 1] = -(y + dx * w); pos[i * 6 + 3] = x + dy * w; pos[i * 6 + 4] = -(y - dx * w);
      uv[i * 4] = uv[i * 4 + 2] = len * 0.5;
    }
    m.geometry.attributes.position.needsUpdate = true; m.geometry.attributes.aUV.needsUpdate = true; m.visible = true;
  }

  // ---------------------------------------------------------------- level setup
  V.setLevel = (level, game) => {
    lv = level; g = game; anims = [];
    for (const m of meshes) { model.remove(m); m.dispose?.(); }
    meshes = []; dims = level.shape.dims;
    const b = g.board, box = new THREE.BoxGeometry(1, 1, 1), ox = (dims[0] - 1) / 2, oy = (dims[1] - 1) / 2, oz = (dims[2] - 1) / 2;
    vmap = new Int32Array(b.V * 2);
    const m4 = new THREE.Matrix4();
    for (let c = 0; c < b.nc; c++) {
      const hex = level.shape.colors[c], dark = lum(hex) < 0.18, tx = stitchTextures(V.sym ? level.shape.syms[c] : null, dark);
      const mat = new THREE.MeshStandardMaterial({ color: hex, map: tx.map, normalMap: tx.normal, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.92 });
      if (tx.emissive) { mat.emissive = new THREE.Color(0xffffff); mat.emissiveMap = tx.emissive; mat.emissiveIntensity = 0.32; }
      let n = 0; for (let i = 0; i < b.V; i++) if (b.C[i] === c) n++;
      const im = new THREE.InstancedMesh(box, mat, n); let k = 0;
      for (let i = 0; i < b.V; i++) if (b.C[i] === c) { m4.makeTranslation(b.X[i] - ox, b.Y[i] - oy, b.Z[i] - oz); if (!b.alive[i]) m4.makeScale(0, 0, 0); im.setMatrixAt(k, m4); vmap[i * 2] = c; vmap[i * 2 + 1] = k; k++; }
      im.instanceMatrix.needsUpdate = true; meshes.push(im); model.add(im);
    }
    // spools
    for (const o of spoolObjs) ov.remove(o); spoolObjs = level.spools.map((s, id) => { const o = makeSpool(level.shape.colors[s.c]); o.visible = false; o.userData.id = id; o.userData.init = false; ov.add(o); return o; });
    const hid = spoolMats(hiddenHex); spoolObjs.forEach(o => o.userData.hidMat = hid);
    for (const y of yarns) ov.remove(y); yarns = [];
    labelsEl.innerHTML = ''; labels = spoolObjs.map(() => { const d = document.createElement('div'); d.className = 'lbl'; labelsEl.appendChild(d); d._t = ''; return d; });
    V.extras = []; V.resize(true);
  };
  V.setSymbols = (on) => { V.sym = on; if (lv && g) { const keep = { yaw: V.yaw, pitch: V.pitch }; V.setLevel(lv, g); Object.assign(V, keep); } };

  // ---------------------------------------------------------------- layout (CSS px)
  const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;top:env(safe-area-inset-top);bottom:env(safe-area-inset-bottom);left:env(safe-area-inset-left);right:env(safe-area-inset-right);pointer-events:none;visibility:hidden'; document.body.appendChild(probe);
  V.layout = () => {
    const W = V.W, H = V.H, r = probe.getBoundingClientRect(), st = r.top, sb = H - r.bottom, sl = r.left, sr = W - r.right;
    const S = g ? g.slots.length : 5, C = lv ? lv.cols : 5, port = H >= W;
    const top = st + 58, bar = 66;
    let shape, slots, tray, pw;
    if (V.home) {
      shape = port ? { x: 0, y: st + 150, w: W, h: Math.max(160, H - st - 150 - sb - 230) } : { x: sl, y: st + 20, w: W * 0.5 - sl, h: H - st - sb - 30 };
      pw = { x: 0, w: W }; slots = { y: -999, h: 0, sw: 0 }; tray = { x: 0, y: -999, w: 1, h: 0 };
    } else if (port) {
      const sh = Math.max(200, Math.min(H * 0.46, H - top - 330));
      shape = { x: 0, y: top, w: W, h: sh };
      pw = { x: sl + 10, w: W - sl - sr - 20 };
      const sw = Math.min(84, (pw.w - 8 * (S - 1)) / S);
      slots = { y: top + sh + 8, h: sw * 0.82, sw };
      tray = { x: pw.x, y: slots.y + slots.h + 16, w: pw.w, h: H - sb - bar - (slots.y + slots.h + 16) - 6 };
    } else {
      const lw = Math.round(W * 0.5);
      shape = { x: sl, y: top - 10, w: lw - sl, h: H - top + 10 - sb - 6 };
      pw = { x: lw + 6, w: W - lw - sr - 16 };
      const sw = Math.min(78, (pw.w - 8 * (S - 1)) / S);
      slots = { y: st + 62, h: sw * 0.82, sw };
      tray = { x: pw.x, y: slots.y + slots.h + 14, w: pw.w, h: H - sb - bar - (slots.y + slots.h + 14) - 4 };
    }
    const gap = 8, tw = S * slots.sw + (S - 1) * gap, sx = pw.x + (pw.w - tw) / 2;
    slots.cells = []; for (let i = 0; i < S; i++) slots.cells.push({ x: sx + i * (slots.sw + gap), y: slots.y, w: slots.sw, h: slots.h });
    const colW = tray.w / C, L = Math.min(colW * 0.74, 76, (tray.h - 30) / 2.7);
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
    const T = L.tray; if (y >= T.y - 8 && y <= T.y + T.h && x >= T.x && x <= T.x + T.w) return { t: 'col', i: Math.min(T.cols.length - 1, Math.floor((x - T.x) / (T.w / T.cols.length))) };
    const S = L.shape; if (x >= S.x && x <= S.x + S.w && y >= S.y && y <= S.y + S.h) return { t: 'shape' };
    return null;
  };
  V.drag = (dx, dy) => { V.yaw += dx * 0.011; V.pitch = Math.max(-0.5, Math.min(1.1, V.pitch + dy * 0.008)); V.dragT = performance.now() / 1000; };

  // ---------------------------------------------------------------- events from the sim
  const tmp = new THREE.Vector3();
  V.onEvent = (e) => {
    if (e.t === 'take') { anims.push({ v: e.v, t: 0 }); }
    if (e.t === 'full') { const o = spoolObjs[e.id]; o.userData.pop = 0; }
    if (e.t === 'tap') { const o = spoolObjs[e.id]; o.userData.punch = 1; }
  };
  function stitchScreen(v, out) {
    const b = g.board; tmp.set(b.X[v] - (dims[0] - 1) / 2, b.Y[v] - (dims[1] - 1) / 2, b.Z[v] - (dims[2] - 1) / 2);
    model.localToWorld(tmp); tmp.project(cam); const S = V.lay.shape;
    out.x = S.x + (tmp.x * 0.5 + 0.5) * S.w; out.y = S.y + (-tmp.y * 0.5 + 0.5) * S.h; return out;
  }

  // ---------------------------------------------------------------- frame
  const m4 = new THREE.Matrix4(), sp = {};
  V.frame = (dt, now) => {
    V.resize(); if (!lv || !g) return;
    const L = V.lay, b = g.board, S = L.shape;
    // shape camera
    if (now - V.dragT > 2.2) V.yaw += dt * 0.22;
    const ox = (dims[0] - 1) / 2, oy = (dims[1] - 1) / 2, oz = (dims[2] - 1) / 2;
    const rad = 0.5 * Math.hypot(dims[0], dims[1], dims[2]), aspect = S.w / S.h;
    cam.aspect = aspect; cam.fov = 30; cam.updateProjectionMatrix();
    const vf = THREE.MathUtils.degToRad(cam.fov) / 2, hf = Math.atan(Math.tan(vf) * aspect), dist = rad / Math.sin(Math.min(vf, hf)) * 1.02;
    cam.position.set(Math.sin(V.yaw) * Math.cos(V.pitch) * dist, Math.sin(V.pitch) * dist, Math.cos(V.yaw) * Math.cos(V.pitch) * dist); cam.lookAt(0, -0.04 * dims[1], 0);
    model.position.set(0, 0, 0);
    // stitches being pulled shrink away
    for (let i = anims.length - 1; i >= 0; i--) {
      const a = anims[i]; a.t += dt; const k = Math.max(0, 1 - a.t / 0.16), c = vmap[a.v * 2], im = meshes[c];
      m4.makeScale(k, k, k).setPosition(b.X[a.v] - ox, b.Y[a.v] - oy, b.Z[a.v] - oz); im.setMatrixAt(vmap[a.v * 2 + 1], m4); im.instanceMatrix.needsUpdate = true;
      if (k <= 0) anims.splice(i, 1);
    }
    if (V.home) {
      for (const o of spoolObjs) o.visible = false; for (const l of labels) l.style.display = 'none'; for (const y of yarns) y.visible = false; V.links = [];
      renderer.setScissorTest(false); renderer.setViewport(0, 0, V.W, V.H); renderer.clear(true, true, true);
      renderer.setScissorTest(true); renderer.setScissor(S.x, V.H - S.y - S.h, S.w, S.h); renderer.setViewport(S.x, V.H - S.y - S.h, S.w, S.h);
      renderer.render(scene, cam); renderer.setScissorTest(false); return;
    }
    // spools: slots
    const T = L.tray, inSlot = new Map();
    g.slots.forEach((s, k) => { if (s.s >= 0) inSlot.set(s.s, k); });
    let yi = 0;
    for (let id = 0; id < spoolObjs.length; id++) {
      const o = spoolObjs[id], u = o.userData, spool = g.spools[id];
      let tx, ty, tl, vis = true, dim = 0, lbl = null;
      if (inSlot.has(id)) {
        const k = inSlot.get(id), c = L.slots.cells[k], sl = g.slots[k]; tx = c.x + c.w / 2; ty = c.y + c.h * 0.5; tl = c.w * 0.78;
        if (sl.ph === PH.OUT) { u.pop = (u.pop || 0) + dt; ty -= u.pop * 260; tl *= 1 + u.pop * 1.5; }
        lbl = sl.ph === PH.OUT ? '' : String(spool.left);
        if (sl.ph === PH.PULL && sl.idle < 2) u.spin.rotation.x -= dt * 14;
        u.wait = sl.ph === PH.PULL && sl.idle > 6;
        // yarn from the last stitch to the spool
        if (sl.head >= 0 && sl.ph !== PH.OUT) { if (!yarns[yi]) yarns[yi] = makeYarn(); stitchScreen(sl.head, sp); setYarn(yarns[yi], sp.x, sp.y, tx, ty - c.h * 0.1, Math.max(2.4, c.w * 0.045), u.hex); yi++; }
      } else {
        const col = g.cols[spool.col], d = col.indexOf(id);
        if (d < 0 || d > 2 || spool.left <= 0) { vis = false; }
        else { const cc = T.cols[spool.col]; tl = T.L * Math.pow(0.88, d); tx = cc.cx; ty = T.y + T.L * 0.42 + d * T.rowH; dim = d; lbl = spool.hidden ? '?' : String(spool.left); }
        u.wait = false;
      }
      if (!vis) { o.visible = false; labels[id].style.display = 'none'; continue; }
      if (!u.init) { o.position.set(tx, -ty, 0); u.len = tl; u.init = true; }
      const f = 1 - Math.exp(-dt * 14);
      o.position.x += (tx - o.position.x) * f; o.position.y += (-ty - o.position.y) * f; u.len += (tl - u.len) * f;
      let s = u.len; if (u.punch) { u.punch = Math.max(0, u.punch - dt * 4); s *= 1 + Math.sin(u.punch * Math.PI) * 0.18; }
      if (inSlot.has(id) && g.slots[inSlot.get(id)].ph === PH.OUT) { const p = u.pop; if (p > 0.38) { o.visible = false; labels[id].style.display = 'none'; continue; } }
      o.scale.setScalar(s); o.position.z = inSlot.has(id) ? 300 : 100 - dim * 20; o.visible = true;
      // wound thickness: tray spools are full, slot spools fill up as they pull
      const fill = inSlot.has(id) ? 0.24 + 0.16 * (1 - spool.left / spool.need) : 0.36;
      u.wound.scale.set(1, fill, fill);
      const hid = spool.hidden && !inSlot.has(id);
      const mats = hid ? u.hidMat : spoolMats(u.hex);
      if (u.wound.material !== mats.wound) { u.wound.material = mats.wound; u.spin.children.forEach(ch => { if (ch.geometry === spoolGeo.flange) ch.material = mats.flange; }); }
      // label
      const el = labels[id]; el.style.display = 'block';
      const txt = lbl + '|' + (hid ? 'h' : '') + (dim ? 'd' + dim : '') + (u.wait ? 'w' : '') + (spool.link >= 0 ? 'l' : '');
      if (el._t !== txt) { el._t = txt; V.paintLabel(el, spool, lbl, hid, dim, u.wait); }
      el.style.transform = `translate(${o.position.x.toFixed(1)}px,${(-o.position.y).toFixed(1)}px) translate(-50%,-50%)`;
      el.style.fontSize = Math.round(s * 0.36) + 'px';
    }
    for (let i = yi; i < yarns.length; i++) yarns[i].visible = false;
    // links between paired spools in the tray
    V.links = [];
    for (let i = 0; i < g.cols.length; i++) { const col = g.cols[i]; for (let d = 0; d < Math.min(2, col.length - 1); d++) { const a = g.spools[col[d]]; if (a.link === col[d + 1]) V.links.push({ x: T.cols[i].cx, y1: T.y + T.L * 0.42 + d * T.rowH, y2: T.y + T.L * 0.42 + (d + 1) * T.rowH }); } }

    renderer.setScissorTest(false); renderer.setViewport(0, 0, V.W, V.H); renderer.clear(true, true, true);
    renderer.setScissorTest(true); renderer.setScissor(S.x, V.H - S.y - S.h, S.w, S.h); renderer.setViewport(S.x, V.H - S.y - S.h, S.w, S.h);
    renderer.render(scene, cam);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, V.W, V.H); renderer.clearDepth(); renderer.render(ov, ocam);
  };
  V.paintLabel = () => {};
  V.screenOfSlot = (k) => { const c = V.lay.slots.cells[k]; return { x: c.x + c.w / 2, y: c.y + c.h / 2 }; };
  V.shapeCenter = () => { const S = V.lay.shape; return { x: S.x + S.w / 2, y: S.y + S.h / 2 }; };
  V.colStats = () => meshes.length;
  return V;
}
