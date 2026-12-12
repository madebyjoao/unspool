// Close-up frames of yarn leaving the shape. LEVEL=n node tests/closeup.mjs -> /home/claude/shots/close_*.png
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const PORT = process.env.PORT || 8131, LEVEL = +(process.env.LEVEL || 9);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage(); const errs = [];
p.on('pageerror', e => errs.push(e.message));
await p.addInitScript((lvl) => localStorage.setItem('unspool.meta.v1', JSON.stringify({ v: 1, level: lvl, coins: 300, diff: 'easy', seenHow: true })), LEVEL);
await p.goto(`http://localhost:${PORT}/index.html`); await p.waitForTimeout(1200);
await p.evaluate(() => { window.__us.start(window.__us.meta.level); document.querySelector('#ov.on .btn')?.click(); });
await p.waitForTimeout(300);
for (let i = 0; i < 4; i++) {
  const pt = await p.evaluate(() => { const u = window.__us, g = u.g, L = u.V.lay, b = g.board;
    for (let c = 0; c < g.cols.length; c++) { const id = g.cols[c][0]; if (id === undefined) continue; const sp = g.spools[id]; let r = 0; for (let k = 0; k < b.expLen[sp.c]; k++) if (b.Y[b.expList[sp.c][k]] <= b.minY) r++;
      if (r > 0) return { x: L.tray.cols[c].cx, y: L.tray.y + L.tray.L * 0.4 }; } return null; });
  if (pt) await p.mouse.click(pt.x, pt.y); await p.waitForTimeout(700);
}
await p.waitForTimeout(900);
const S = await p.evaluate(() => window.__us.V.lay.shape);
await p.screenshot({ path: `/home/claude/shots/close_wide.png` });
for (let i = 0; i < 3; i++) { await p.screenshot({ path: `/home/claude/shots/close_${i}.png`, clip: { x: 60, y: S.y + S.h * 0.45, width: 270, height: S.h * 0.6 } }); await p.waitForTimeout(70); }
console.log('errors:', errs.join(' | ') || 'none');
await b.close();
