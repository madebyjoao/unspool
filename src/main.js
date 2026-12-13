// Unspool: game loop, input, screens, saves, updates.
import { createView } from './render.js';
import { makeLevel, DIFFS } from './levels.js';
import { newGame, step, tap, canTap, front, sendBack, addSlot, reach, PH, TPS } from './sim.js';
import { symSvg } from './knit.js';
import { sfx, unlock, setSound } from './audio.js';

export const VERSION = '0.5.0';
const $ = (id) => document.getElementById(id);
const SAVE = 'unspool.meta.v1';
const COST = { slot: 120, back: 80 };
const MAX_EXTRA = 2;

// ---------------------------------------------------------------- save
const fresh = () => ({ v: 1, level: 1, coins: 50, diff: 'normal', boost: { slot: 2, back: 2 }, sound: true, sym: true, seenHow: false, wins: 0 });
function loadMeta() {
  try { const m = JSON.parse(localStorage.getItem(SAVE)); if (m && m.v) { const f = fresh(); return { ...f, ...m, boost: { ...f.boost, ...(m.boost || {}) } }; } } catch (e) { /* no save */ }
  return fresh();
}
const meta = loadMeta();
const saveMeta = () => { try { localStorage.setItem(SAVE, JSON.stringify(meta)); } catch (e) { /* private mode */ } };
setSound(meta.sound);

// ---------------------------------------------------------------- state
const V = createView($('c'), $('labels'));
V.sym = meta.sym;
let freeBack = false, mode = 'home', lv = null, g = null, paused = false, acc = 0, speed = 1, backMode = false, extra = 0, usedBoost = false, wonAt = 0, tapsDone = 0, pendingReload = false;
const app = window.__us = { meta, get g() { return g; }, get lv() { return lv; }, get mode() { return mode; }, V };

// ---------------------------------------------------------------- frames under the canvas (slots, tray panel)
let frameKey = '';
V.onLayout = () => { frameKey = ''; drawFrames(); };
function drawFrames() {
  const L = V.lay; if (!L) return;
  const key = mode + '|' + (g ? g.slots.length : 0) + '|' + L.slots.cells.map(c => c.x | 0).join(',') + '|' + (L.tray.y | 0) + (backMode ? 'b' : '');
  if (key === frameKey) return; frameKey = key;
  const f = $('frames'); f.innerHTML = '';
  const S = L.shape, ped = $('ped'), pw = Math.min(S.w * 0.75, S.h * 0.9);
  Object.assign(ped.style, { left: S.x + S.w / 2 - pw / 2 + 'px', top: S.y + S.h * (mode === 'home' ? 0.8 : 0.84) - pw * 0.09 + 'px', width: pw + 'px', height: pw * 0.18 + 'px' });
  if (mode !== 'play') return;
  const T = L.tray, p = document.createElement('div'); p.className = 'trayp';
  Object.assign(p.style, { left: T.x - 4 + 'px', top: T.y - 12 + 'px', width: T.w + 8 + 'px', height: T.h + 16 + 'px' }); f.appendChild(p);
  T.cols.forEach((c) => { const l = document.createElement('div'); l.className = 'lane'; Object.assign(l.style, { left: c.x + 5 + 'px', top: T.y - 4 + 'px', width: c.w - 10 + 'px', height: T.h + 1 + 'px' }); f.appendChild(l); });
  L.slots.cells.forEach((c, k) => { const d = document.createElement('div'); d.className = 'slot' + (k >= DIFFS[meta.diff].slots ? ' extra' : '') + (backMode && g.slots[k].s >= 0 && g.slots[k].ph === PH.PULL ? ' pick' : '');
    Object.assign(d.style, { left: c.x + 'px', top: c.y + 'px', width: c.w + 'px', height: c.h + 'px' }); f.appendChild(d); });
  T.cols.forEach((c, i) => { const m = document.createElement('div'); m.className = 'more'; m.id = 'more' + i; m.style.left = c.cx + 'px'; m.style.top = (T.y + T.L * 0.42 + 2.55 * T.rowH) + 'px'; f.appendChild(m); });
}
let moreKey = '', linkKey = '';
function drawExtras() {
  if (mode !== 'play' || !g) return;
  const mk = g.cols.map(c => c.length).join(',');
  if (mk !== moreKey) { moreKey = mk; g.cols.forEach((c, i) => { const el = $('more' + i); if (el) { el.textContent = c.length > 3 ? '+' + (c.length - 3) : ''; el.style.display = c.length > 3 ? 'block' : 'none'; } }); }
  const lk = (V.links || []).map(l => `${l.x | 0},${l.y1 | 0}`).join(';');
  if (lk !== linkKey) { linkKey = lk; $('links').innerHTML = (V.links || []).map(l => `<div class="lnk" style="left:${l.x}px;top:${l.y1}px;height:${l.y2 - l.y1}px"></div>`).join(''); }
}
V.paintLabel = (el, spool, txt, hid, dim, wait, queued) => {
  el.className = 'lbl' + (dim ? ' d' + dim : '') + (wait ? ' w' : '') + (hid ? ' h' : '') + (queued ? ' q' : '');
  el.innerHTML = (hid || !txt ? '' : `<i>${symSvg(lv.shape.syms[spool.c])}</i>`) + `<b>${txt}</b>` + (queued ? '<em>next</em>' : '');
};

// ---------------------------------------------------------------- HUD
function setCoins() { for (const id of ['g-coins', 'h-coins']) $(id).lastElementChild.textContent = meta.coins; }
function setBoosts() {
  const b = (id, key) => { const n = $(id).querySelector('.n'); const have = meta.boost[key];
    if (have > 0) { n.textContent = have; n.className = 'n'; } else { n.innerHTML = COST[key]; n.className = 'n c'; } };
  b('b-slot', 'slot'); b('b-back', 'back');
  $('b-slot').classList.toggle('off', extra >= MAX_EXTRA); $('b-back').classList.toggle('act', backMode);
}
function setProgress() { if (g) $('prog').style.width = (g.taken / g.board.V * 100).toFixed(1) + '%'; }
let toastT = 0;
function toast(msg, ms = 2200) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }

// ---------------------------------------------------------------- screens
function showHome() {
  mode = 'home'; paused = false; backMode = false; closeOv();
  if (pendingReload) { location.reload(); return; }
  $('home').classList.add('on'); $('top').classList.remove('on'); $('bottom').classList.remove('on'); $('links').innerHTML = ''; $('hand').style.display = 'none';
  const n = meta.level, hl = makeLevel(n);
  $('b-play').innerHTML = `Level ${n}<small>${DIFFS[meta.diff].name}</small>`; $('h-shape').textContent = hl.title;
  [...$('diff').children].forEach(b => b.classList.toggle('on', b.dataset.d === meta.diff));
  $('ver').textContent = 'v' + VERSION;
  lv = hl; g = newGame(hl, DIFFS[meta.diff].slots); V.home = true; V.setLevel(lv, g); drawFrames(); setCoins();
}
function startLevel(n) {
  closeOv(); mode = 'play'; paused = false; acc = 0; backMode = false; extra = 0; usedBoost = false; wonAt = 0; tapsDone = 0;
  lv = makeLevel(n); g = newGame(lv, DIFFS[meta.diff].slots);
  V.home = false; V.setLevel(lv, g); frameKey = ''; moreKey = ''; linkKey = '';
  $('home').classList.remove('on'); $('top').classList.add('on'); $('bottom').classList.add('on');
  $('lvname').innerHTML = `Level ${n}<small>${lv.title}</small>`; setCoins(); setBoosts(); setProgress(); drawFrames();
  if (!meta.seenHow) { meta.seenHow = true; saveMeta(); openHow(true); }
  else if (lv.def.tip === 'links') panel('Linked spools', '<p>A dotted line joins two spools. Tapping the front one sends <b>both</b> to the slots, so you need two free slots.</p>', [['Got it', 'g', closeOv]]);
  else if (lv.def.tip === 'hidden') panel('Hidden spools', '<p>Some spools show a <b>?</b> until they reach the front of their row. Keep a slot free for surprises.</p>', [['Got it', 'g', closeOv]]);
}

// ---------------------------------------------------------------- overlay panels
function panel(title, html, buttons, opts = {}) {
  paused = true; const card = $('card');
  card.innerHTML = `<h2 class="T">${title}</h2>${html}<div class="row"></div>`;
  const row = card.querySelector('.row');
  for (const [label, cls, fn] of buttons) { const b = document.createElement('button'); b.className = 'btn ' + (cls || ''); b.innerHTML = label; b.onclick = () => { unlock(); sfx.click(); fn(); }; row.appendChild(b); }
  $('ov').classList.add('on'); if (opts.after) opts.after(card);
}
function closeOv() { $('ov').classList.remove('on'); paused = false; }
function openHow(first) {
  panel(first ? 'How to play' : 'How to play', `<ol class="how">
    <li><b>Tap a spool</b> at the front of a row to send it up to a slot.</li>
    <li>The shape unravels <b>from the outside in</b>, one layer at a time. Each spool pulls its colour from the outer layer.</li>
    <li>Colours inside are a <b>surprise</b>: you only see them when the layer above is gone.</li>
    <li>Two spools of the same colour <b>take turns</b>: the second waits until the first is full.</li>
    <li>When its number reaches 0 the spool leaves and frees its slot. If every slot is waiting, you're stuck: use <b>+1 Slot</b> or <b>Send back</b>.</li>
    <li>Drag the shape to turn it. Each colour has a symbol to help tell them apart.</li></ol>`, [[first ? "Let's go" : 'OK', 'g', closeOv]]);
}
function toggles(card) {
  card.querySelectorAll('.tog').forEach(t => t.onclick = () => { unlock(); const k = t.dataset.k; meta[k] = !meta[k]; t.classList.toggle('on', meta[k]); saveMeta();
    if (k === 'sound') setSound(meta.sound); if (k === 'sym') V.setSymbols(meta.sym); sfx.click(); });
}
const optsHtml = () => `<div class="opt">Sound<button class="tog ${meta.sound ? 'on' : ''}" data-k="sound"></button></div>
  <div class="opt">Symbols on the yarn<button class="tog ${meta.sym ? 'on' : ''}" data-k="sym"></button></div>`;
function openPause() {
  if (mode !== 'play') return;
  panel('Paused', optsHtml(), [['Resume', 'g', closeOv], ['Restart', '', () => startLevel(lv.n)], ['How to play', 'x', openHow], ['Home', 'x', showHome]], { after: toggles });
}
function openSettings() { panel('Settings', optsHtml(), [['How to play', '', openHow], ['Close', 'g', closeOv]], { after: toggles }); }
function openFail() {
  sfx.stuck();
  const slotLbl = meta.boost.slot > 0 ? `+1 Slot (${meta.boost.slot})` : `+1 Slot <span class="coin"></span>${COST.slot}`;
  freeBack = meta.diff === 'easy';
  const backLbl = freeBack ? 'Send back (free)' : meta.boost.back > 0 ? `Send back (${meta.boost.back})` : `Send back <span class="coin"></span>${COST.back}`;
  const btns = [];
  if (extra < MAX_EXTRA) btns.push([slotLbl, 'o', () => { closeOv(); useSlot(); }]);
  btns.push([backLbl, freeBack ? 'g' : '', () => { closeOv(); startBack(true); }]);
  btns.push(['Restart', 'x', () => startLevel(lv.n)]);
  panel('No room!', '<p>Every slot is waiting for a colour that isn\'t on the outside yet.</p>' + (freeBack ? '<p class="sub">Easy mode: sending a spool back is free when you\'re stuck.</p>' : ''), btns);
}
function openWin() {
  sfx.win(); confetti();
  const n = lv.n, coins = Math.round((20 + 4 * Math.min(n, 30)) * DIFFS[meta.diff].coins + (usedBoost ? 0 : 10));
  meta.coins += coins; meta.wins++; if (meta.level === n) meta.level = n + 1; saveMeta(); setCoins();
  const st = usedBoost ? 2 : 3, star = (on) => `<svg viewBox="0 0 64 64"><path d="M32 4l8.6 17.6 19.4 2.8-14 13.6 3.3 19.3L32 48.2 14.7 57.3 18 38 4 24.4l19.4-2.8z" fill="${on ? 'url(#sg)' : '#d6d1f0'}" stroke="${on ? '#b86e06' : '#b5aee0'}" stroke-width="3" stroke-linejoin="round"/><defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2a0"/><stop offset=".5" stop-color="#ffd23a"/><stop offset="1" stop-color="#f09a12"/></linearGradient></defs></svg>`;
  panel('Level complete!', `<div class="stars">${star(true)}${star(true)}${star(st > 2)}</div><p>${lv.title} unravelled${usedBoost ? '' : ' with no boosts'}!</p><div class="reward"><span class="coin"></span>+${coins}</div>`,
    [['Next level', 'g', () => startLevel(meta.level)], ['Home', 'x', showHome]]);
}
function confetti() {
  const c = $('conf'), cols = ['#ffd257', '#ff57bd', '#34c24e', '#2a8fe6', '#ff8a1f', '#fff'];
  for (let i = 0; i < 70; i++) { const e = document.createElement('i'); e.style.left = Math.random() * 100 + 'vw'; e.style.background = cols[i % cols.length]; e.style.animationDuration = 1.6 + Math.random() * 1.6 + 's'; e.style.animationDelay = Math.random() * 0.5 + 's'; c.appendChild(e); }
  setTimeout(() => { c.innerHTML = ''; }, 4000);
}

// ---------------------------------------------------------------- boosts
function pay(key) {
  if (meta.boost[key] > 0) { meta.boost[key]--; return true; }
  if (meta.coins >= COST[key]) { meta.coins -= COST[key]; setCoins(); sfx.coin(); return true; }
  toast('Not enough coins. Win levels to earn more.'); return false;
}
function useSlot() {
  if (mode !== 'play' || !g || g.won) return;
  if (extra >= MAX_EXTRA) { toast('You already have the most slots for this level'); return; }
  if (!pay('slot')) return;
  extra++; usedBoost = true; addSlot(g); saveMeta(); V.layout(); frameKey = ''; drawFrames(); setBoosts(); sfx.full(); toast('+1 slot for this level');
}
function startBack(fromFail) {
  if (mode !== 'play' || !g) return;
  if (!fromFail) freeBack = false;
  if (backMode) { backMode = false; setBoosts(); frameKey = ''; drawFrames(); if (g.stuck) openFail(); return; }
  if (!g.slots.some(s => s.s >= 0 && s.ph === PH.PULL)) { toast('No spool in a slot to send back'); return; }
  if (!freeBack && meta.boost.back <= 0 && meta.coins < COST.back) { toast('Not enough coins. Win levels to earn more.'); return; }
  backMode = true; setBoosts(); frameKey = ''; drawFrames(); toast('Tap a spool in a slot to send it to the back of its row', 3000);
}
function doBack(k) {
  const sl = g.slots[k]; if (!sl || sl.s < 0 || sl.ph !== PH.PULL) return;
  if (!freeBack && !pay('back')) { backMode = false; setBoosts(); return; }
  sendBack(g, k); usedBoost = true; freeBack = false; backMode = false; saveMeta(); setBoosts(); frameKey = ''; drawFrames(); sfx.tap();
}

// ---------------------------------------------------------------- input
let drag = null, noRoomT = 0;
$('c').addEventListener('pointerdown', (e) => {
  unlock(); const x = e.clientX, y = e.clientY, h = V.hit(x, y);
  if (mode === 'home') { drag = { x, y }; return; }
  if (mode !== 'play' || paused || !h) return;
  if (h.t === 'shape') { drag = { x, y }; return; }
  if (backMode) { if (h.t === 'slot') doBack(h.k); return; }
  if (h.t === 'col') tryTap(h.i);
});
window.addEventListener('pointermove', (e) => { if (!drag) return; V.drag(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; });
window.addEventListener('pointerup', () => { drag = null; });
window.addEventListener('pointercancel', () => { drag = null; });
function tryTap(i) {
  if (!front(g, i)) return;
  if (tap(g, i)) { sfx.tap(); tapsDone++; handleEvents(); return; }
  sfx.no(); const now = performance.now();
  if (now - noRoomT > 1500) { noRoomT = now; const f = front(g, i); toast(f.link >= 0 ? 'Linked spools need 2 free slots' : 'No free slot'); }
  $('frames').classList.remove('shake'); void $('frames').offsetWidth; $('frames').classList.add('shake');
}
$('b-pause').onclick = () => { unlock(); sfx.click(); openPause(); };
$('b-speed').onclick = () => { unlock(); speed = speed === 1 ? 2 : 1; V.speed = speed; $('b-speed').classList.toggle('on', speed === 2); sfx.click(); };
$('b-slot').onclick = () => { unlock(); useSlot(); };
$('b-back').onclick = () => { unlock(); sfx.click(); startBack(); };
$('b-play').onclick = () => { unlock(); sfx.click(); startLevel(meta.level); };
$('b-set').onclick = () => { unlock(); sfx.click(); openSettings(); };
[...$('diff').children].forEach(b => b.onclick = () => { unlock(); sfx.click(); meta.diff = b.dataset.d; saveMeta(); showHome(); });

// ---------------------------------------------------------------- loop
function handleEvents() {
  for (const e of g.ev) {
    V.onEvent(e);
    if (e.t === 'take') sfx.pull();
    else if (e.t === 'full') sfx.full();
    else if (e.t === 'stuck') { if (!backMode) setTimeout(() => { if (mode === 'play' && g.stuck) openFail(); }, 350); }
    else if (e.t === 'won') wonAt = performance.now();
  }
  if (!meta.seenQueue && g.slots.some(s => s.queued)) { meta.seenQueue = true; saveMeta(); toast('Same colours take turns: this spool waits until the other one is full', 3500); }
  g.ev.length = 0;
}
// tutorial hand on level 1: points at a spool that can pull right now
function hand() {
  const h = $('hand');
  if (mode !== 'play' || lv.n !== 1 || tapsDone >= 3 || paused || !V.lay) { h.style.display = 'none'; return; }
  let best = -1; for (let i = 0; i < g.cols.length; i++) { const f = front(g, i); if (f && canTap(g, i) && reach(g.board, f.c) > 0) { best = i; break; } }
  if (best < 0 || g.slots.some(s => s.s >= 0 && s.ph !== PH.PULL)) { h.style.display = 'none'; return; }
  const c = V.lay.tray.cols[best]; h.style.display = 'block'; h.style.left = c.cx - 10 + 'px'; h.style.top = V.lay.tray.y + V.lay.tray.L * 0.55 + 'px';
}
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (mode === 'play' && g && !paused) {
    acc += dt * speed; let n = 0;
    while (acc >= 1 / TPS && n++ < 6) { step(g); handleEvents(); acc -= 1 / TPS; }
    if (wonAt && now - wonAt > 700) { wonAt = 0; openWin(); }
    setProgress();
  }
  V.frame(dt, now / 1000); drawFrames(); drawExtras(); hand();
}

// ---------------------------------------------------------------- updates: home-screen apps on iPhone can stay on an old copy
const BUILD = (document.querySelector('script[src^="app.js"]') || {}).getAttribute?.('src')?.split('v=')[1] || '';
async function checkUpdate() {
  if (!BUILD || !/^https?:$/.test(location.protocol)) return;
  try {
    const t = await (await fetch(`index.html?check=${Date.now()}`, { cache: 'no-store' })).text();
    const m = t.match(/app\.js\?v=([a-f0-9]+)/); if (!m || m[1] === BUILD) return;
    if (mode !== 'play') location.reload();
    else if (!pendingReload) { pendingReload = true; toast('Update ready: it installs when you go home', 4000); }
  } catch (e) { /* offline */ }
}
if ('serviceWorker' in navigator && BUILD && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
setInterval(checkUpdate, 5 * 60 * 1000); checkUpdate();
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'play' && !paused && !$('ov').classList.contains('on')) openPause(); } else checkUpdate(); });
window.addEventListener('orientationchange', () => setTimeout(() => V.resize(true), 250));
window.visualViewport?.addEventListener('resize', () => V.resize(true));

// ---------------------------------------------------------------- boot
document.fonts?.load('20px "Lilita One"').finally(() => { const l = $('load'); l.style.opacity = 0; setTimeout(() => l.remove(), 450); });
app.start = (n) => startLevel(n); app.home = showHome;
showHome(); requestAnimationFrame(frame);
