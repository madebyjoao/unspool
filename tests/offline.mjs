// Load, let the service worker cache the game, go offline, reload, start a level. Then fake a new build and check the update reload.
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const PORT = process.env.PORT || 8131;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage(); const errs = [];
p.on('pageerror', e => errs.push(e.message));
await p.goto(`http://localhost:${PORT}/index.html`); await p.waitForFunction(() => navigator.serviceWorker?.controller || null, null, { timeout: 15000 }).catch(() => {});
await p.reload(); await p.waitForTimeout(1500);
await ctx.setOffline(true); await p.reload(); await p.waitForTimeout(1500);
const ok = await p.evaluate(() => { window.__us.start(1); return !!window.__us.g && document.fonts.check('20px "Lilita One"'); });
console.log('offline boot + level start:', ok);
await ctx.setOffline(false);
// update: change the built page's hash and see the app reload itself on the home screen
const html = fs.readFileSync('dist/index.html', 'utf8'); fs.writeFileSync('dist/index.html', html.replace(/app\.js\?v=([a-f0-9]+)/, 'app.js?v=deadbeef'));
await p.evaluate(() => window.__us.home()); await p.evaluate(() => { window.__mark = 1; document.dispatchEvent(new Event('visibilitychange')); });
await p.waitForTimeout(2500); const reloaded = await p.evaluate(() => !window.__mark);
fs.writeFileSync('dist/index.html', html);
console.log('update reload on home:', reloaded, 'errors:', errs.join(' | ') || 'none');
await b.close();
