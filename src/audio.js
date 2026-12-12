// Small synth sounds (no files). Unlocked on the first touch (iOS needs a gesture).
let ctx = null, master = null, on = true, lastPull = 0;
export function setSound(v) { on = v; }
export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination); } catch (e) { ctx = null; }
}
function tone(f, t0, dur, type = 'sine', vol = 0.3, f2 = null) {
  if (!ctx || !on) return; const t = ctx.currentTime + t0, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
export const sfx = {
  tap() { tone(520, 0, 0.12, 'triangle', 0.25, 780); },
  pull() { if (!ctx || !on) return; const n = ctx.currentTime; if (n - lastPull < 0.07) return; lastPull = n; tone(900 + Math.random() * 300, 0, 0.04, 'sine', 0.05); },
  full() { [660, 880, 1320].forEach((f, i) => tone(f, i * 0.06, 0.18, 'triangle', 0.22)); },
  no() { tone(220, 0, 0.16, 'square', 0.08, 160); },
  stuck() { tone(300, 0, 0.25, 'sawtooth', 0.1, 150); tone(200, 0.2, 0.35, 'sawtooth', 0.1, 110); },
  win() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.28, 'triangle', 0.24)); },
  click() { tone(700, 0, 0.06, 'sine', 0.15); },
  coin() { tone(1200, 0, 0.08, 'square', 0.06); tone(1600, 0.06, 0.12, 'square', 0.06); },
};
