// Screenshots at phone sizes: home, level start, mid-level. PORT=8131 ONLY=P,L LEVEL=n node tests/shots.mjs
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const PORT = process.env.PORT || 8131, ONLY = (process.env.ONLY || 'P,L').split(','), LEVEL = +(process.env.LEVEL || 1);
const sizes = { P: { width: 390, height: 844 }, L: { width: 844, height: 390 } };
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const k of ONLY) {
  const ctx = await b.newContext({ viewport: sizes[k], deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text()); });
  await p.addInitScript((lvl) => { localStorage.setItem('unspool.meta.v1', JSON.stringify({ v: 1, level: lvl, coins: 300, diff: 'normal', seenHow: lvl > 1 })); }, LEVEL);
  // simulated safe areas (iPhone): notch top in portrait, sides in landscape
  await p.addInitScript((k) => { const s = document.createElement('style'); s.textContent = k === 'P' ? ':root{--st:47px;--sb:34px}' : ':root{--sl:47px;--sr:47px;--sb:21px}'; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s)); }, k);
  await p.goto(`http://localhost:${PORT}/index.html`); await p.waitForTimeout(1500);
  await p.screenshot({ path: `/home/claude/shots/${k}_home.png` });
  await p.evaluate(() => document.getElementById('b-play').click()); await p.waitForTimeout(600);
  await p.screenshot({ path: `/home/claude/shots/${k}_start.png` });
  await p.evaluate(() => document.querySelector('#ov.on .btn')?.click()); await p.waitForTimeout(300);
  // play a few smart taps through the real input
  for (let i = 0; i < 14; i++) {
    const pt = await p.evaluate(() => { const u = window.__us, g = u.g, L = u.V.lay; if (!g) return null;
      const free = g.slots.filter(s => s.s < 0).length; if (free < 2) return null;
      for (let c = 0; c < g.cols.length; c++) { const id = g.cols[c][0]; if (id === undefined) continue; const sp = g.spools[id]; let r = 0; const b = g.board; for (let k = 0; k < b.expLen[sp.c]; k++) if (b.Y[b.expList[sp.c][k]] <= b.minY) r++;
        if (r > 0) return { x: L.tray.cols[c].cx, y: L.tray.y + L.tray.L * 0.4 }; } return null; });
    if (pt) await p.mouse.click(pt.x, pt.y);
    await p.waitForTimeout(500);
  }
  await p.screenshot({ path: `/home/claude/shots/${k}_mid.png` });
  console.log(k, 'errors:', errs.slice(0, 5).join(' | ') || 'none');
  await ctx.close();
}
await b.close();
