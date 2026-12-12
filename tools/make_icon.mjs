// Home-screen icon: a knitted ball with a strand running to a spool, on the game's blue.
import sharp from 'sharp';
const rows = [];
for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
  const x = 116 + c * 28, y = 70 + r * 26, dx = x + 14 - 242, dy = y + 13 - 187; if (dx * dx + dy * dy > 122 * 122) continue;
  const col = (r === 2 || r === 6) ? '#ffcf2e' : (r < 2 ? '#ff57bd' : r > 6 ? '#2a8fe6' : '#ff57bd');
  rows.push(`<g transform="translate(${x},${y})"><path d="M2 2 C6 14 10 22 14 26 C18 22 22 14 26 2 C22 6 18 14 14 18 C10 14 6 6 2 2z" fill="${col}"/><path d="M4 4 C7 12 10 18 14 22" stroke="rgba(0,0,0,.22)" stroke-width="2" fill="none"/></g>`);
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<defs><radialGradient id="bg" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#3d5fb0"/><stop offset=".6" stop-color="#233f85"/><stop offset="1" stop-color="#14265a"/></radialGradient>
<radialGradient id="sh" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></radialGradient>
<clipPath id="ball"><circle cx="242" cy="187" r="122"/></clipPath></defs>
<rect width="512" height="512" fill="url(#bg)"/>
<circle cx="242" cy="187" r="124" fill="#c43c94"/>
<g clip-path="url(#ball)">${rows.join('')}<circle cx="242" cy="187" r="122" fill="url(#sh)"/></g>
<path d="M300 290 C320 340 250 360 300 420" stroke="#ff57bd" stroke-width="13" fill="none" stroke-linecap="round"/>
<g transform="translate(300,420) rotate(-12)">
 <rect x="-82" y="-36" width="164" height="72" rx="30" fill="#ff57bd"/>
 <g stroke="rgba(0,0,0,.16)" stroke-width="5">${[-50, -30, -10, 10, 30, 50].map(x => `<line x1="${x}" y1="-34" x2="${x}" y2="34"/>`).join('')}</g>
 <rect x="-102" y="-58" width="26" height="116" rx="12" fill="#ffb0e6" stroke="#8a2468" stroke-width="5"/>
 <rect x="76" y="-58" width="26" height="116" rx="12" fill="#ffb0e6" stroke="#8a2468" stroke-width="5"/>
</g>
</svg>`;
for (const s of [180, 512]) await sharp(Buffer.from(svg)).resize(s, s).png().toFile(`assets/icon-${s}.png`);
console.log('icons done');
