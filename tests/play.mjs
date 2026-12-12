// Plays levels in the browser through real taps (careful-player logic), checks win -> next level and save,
// then forces a stuck state with careless taps and uses the fail panel's +1 Slot. LEVELS=1,2 SIZE=P|L
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const PORT = process.env.PORT || 8131, LEVELS = (process.env.LEVELS || '1').split(',').map(Number), SIZE = process.env.SIZE || 'P';
const vp = SIZE === 'P' ? { width: 390, height: 844 } : { width: 844, height: 390 };
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text()); });
await p.addInitScript((lvl) => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', 1); localStorage.setItem('unspool.meta.v1', JSON.stringify({ v: 1, level: lvl, coins: 0, diff: 'easy', seenHow: true })); } }, LEVELS[0]);
await p.goto(`http://localhost:${PORT}/index.html`); await p.waitForTimeout(1200);
const choose = () => p.evaluate(() => { // careful player: a front spool whose colour can be pulled now and isn't covered
  const u = window.__us, g = u.g, L = u.V.lay, b = g.board; if (!g || document.querySelector('#ov.on')) return null;
  const reach = (c) => { let r = 0; for (let k = 0; k < b.expLen[c]; k++) if (b.Y[b.expList[c][k]] <= b.minY) r++; return r; };
  const cover = {}; for (const s of g.slots) if (s.s >= 0) { const sp = g.spools[s.s]; cover[sp.c] = (cover[sp.c] || 0) + sp.left; }
  const free = g.slots.filter(s => s.s < 0).length, moving = g.slots.some(s => s.s >= 0 && (s.ph !== 2 || s.idle < 2));
  let best = -1, bs = 0;
  for (let c = 0; c < g.cols.length; c++) { const id = g.cols[c][0]; if (id === undefined) continue; const sp = g.spools[id]; if (sp.link >= 0 && free < 2) continue; if (free < 1) continue;
    const o = reach(sp.c) - (cover[sp.c] || 0); let sc = o > 0 ? 1 + Math.min(o, sp.left) / sp.left : -1;
    const nx = g.cols[c][1]; if (nx !== undefined && !g.spools[nx].hidden && reach(g.spools[nx].c) - (cover[g.spools[nx].c] || 0) > 0) sc += 0.5;
    if (free === 1 && moving && o < sp.left) sc -= 1.2; if (sc > bs) { bs = sc; best = c; } }
  if (best < 0 && !moving && free) best = g.cols.findIndex(c => c.length);
  return best < 0 ? null : { x: L.tray.cols[best].cx, y: L.tray.y + L.tray.L * 0.4 };
});
await p.evaluate(() => document.getElementById('b-play').click()); await p.waitForTimeout(400);
await p.evaluate(() => document.getElementById('b-speed').click());
for (const n of LEVELS) {
  const t0 = Date.now();
  while (Date.now() - t0 < 240000) {
    const st = await p.evaluate(() => ({ won: window.__us.g.won, ov: document.querySelector('#ov.on h2')?.textContent || '' }));
    if (st.ov === 'Level complete!') break;
    if (st.ov) { console.log('panel:', st.ov, await p.evaluate(() => { const g = window.__us.g, b = g.board; const row = {}; for (let v = 0; v < b.V; v++) if (b.alive[v] && b.Y[v] === b.minY) row[b.C[v]] = (row[b.C[v]] || 0) + 1;
      return JSON.stringify({ minY: b.minY, row, slots: g.slots.map(s => s.s < 0 ? '-' : g.spools[s.s].c + ':' + g.spools[s.s].left + ':ph' + s.ph), fronts: g.cols.map(c => c.slice(0, 3).map(id => g.spools[id].c + ':' + g.spools[id].left + (g.spools[id].link >= 0 ? 'L' : '')).join(' ')) }); })); await p.screenshot({ path: `/home/claude/shots/play_panel_${n}.png` }); await p.evaluate(() => document.querySelector('#ov .btn')?.click()); }
    const pt = await choose(); if (pt) await p.mouse.click(pt.x, pt.y);
    await p.waitForTimeout(250);
  }
  await p.waitForTimeout(400); await p.screenshot({ path: `/home/claude/shots/play_win_${n}.png` });
  const m = await p.evaluate(() => JSON.parse(localStorage.getItem('unspool.meta.v1')));
  console.log(`level ${n}: ${Math.round((Date.now() - t0) / 1000)}s, saved level ${m.level}, coins ${m.coins}`);
  await p.evaluate(() => [...document.querySelectorAll('#ov .btn')].find(b => b.textContent.includes('Next'))?.click()); await p.waitForTimeout(500);
}
// careless taps on the current level until stuck, then +1 Slot from the panel
await p.evaluate(() => { const u = window.__us; u.meta.boost.slot = 1; u.meta.diff = 'easy'; u.start(3); });
for (let i = 0; i < 400; i++) {
  const ov = await p.evaluate(() => document.querySelector('#ov.on h2')?.textContent || ''); if (ov === 'No room!') break;
  if (ov) await p.evaluate(() => document.querySelector('#ov .btn')?.click());
  const pt = await p.evaluate((i) => { const u = window.__us, L = u.V.lay; const c = i % L.tray.cols.length; return { x: L.tray.cols[c].cx, y: L.tray.y + L.tray.L * 0.4 }; }, i);
  await p.mouse.click(pt.x, pt.y); await p.waitForTimeout(120);
}
await p.screenshot({ path: '/home/claude/shots/play_stuck.png' });
const before = await p.evaluate(() => ({ back: window.__us.meta.boost.back, coins: window.__us.meta.coins }));
await p.evaluate(() => [...document.querySelectorAll('#ov .btn')].find(b => b.textContent.includes('free'))?.click()); await p.waitForTimeout(300);
const sp = await p.evaluate(() => { const L = window.__us.V.lay, k = window.__us.g.slots.findIndex(s => s.s >= 0 && s.ph === 2), c = L.slots.cells[k]; return { x: c.x + c.w / 2, y: c.y + c.h / 2 }; });
await p.mouse.click(sp.x, sp.y); await p.waitForTimeout(500);
const after = await p.evaluate(() => ({ back: window.__us.meta.boost.back, coins: window.__us.meta.coins, stuck: window.__us.g.stuck, free: window.__us.g.slots.filter(s => s.s < 0).length }));
console.log('free send back on Easy:', JSON.stringify(before), '->', JSON.stringify(after));
await p.screenshot({ path: '/home/claude/shots/play_after_slot.png' });
console.log('errors:', errs.slice(0, 5).join(' | ') || 'none');
await b.close();
