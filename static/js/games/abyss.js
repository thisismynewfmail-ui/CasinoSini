// Abyss: a submarine goes down until the sea wins. Half the bet can ride up in a diving
// bell at any moment; the searchlight follows the pointer.
import { $, boot, el, icon, fmt, fmtX2, clamp, lerp, rand, pick, TAU, prefs, calm, pct } from '../core/util.js';
import { wait, ease, hitStop } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { setOdds, openOdds, scene, pulse, go } from '../core/shell.js';
import { flight, fly, canvas, sprite, afterMs } from '../core/flight.js';

const RETURN = boot.rules.return, turbo = () => prefs.get('turbo');
// Metres for a multiplier, along real depths: the shelf, the Titanic at 3,800 m, Challenger Deep at 10,935 m
const DEPTHS = [[1, 0], [1.1, 40], [1.5, 200], [2, 450], [3, 1000], [5, 2250], [10, 3800], [25, 6000], [60, 8336], [150, 10935], [1000, 10935]].map(([m, d]) => [Math.log(m), d]);
const metres = a => { const i = Math.max(1, DEPTHS.findIndex(d => a <= d[0])), [a0, d0] = DEPTHS[i - 1], [a1, d1] = DEPTHS[i]; return lerp(d0, d1, clamp((a - a0) / (a1 - a0))); };
const ZONES = [[1, 'Just under the surface'], [1.1, 'As deep as sport divers go'], [1.5, 'Twilight zone'], [2, 'Past the deepest scuba dive'], [3, 'Midnight zone: no sunlight, ever'], [5, 'As deep as sperm whales go'], [10, 'Level with the Titanic'], [25, 'Into the trench'], [60, 'Level with the deepest fish ever filmed'], [150, 'Challenger Deep, the bottom of the sea']];
const HEAT = ['#7fe8ff', '#3aa0ff', '#4f7dff', '#7d6bff', '#7dffd8', '#ff7ad0', '#ff8a5a'];
const heat = m => HEAT[Math.min(HEAT.length - 1, Math.floor(Math.log(Math.max(1, m)) * 1.5))];

const art = {};
for (const k of ['sub', 'bell', 'whale', 'angler', 'turtle', 'squid']) { art[k] = new Image(); art[k].src = `/static/img/abyss/${k}.svg`; }
const bake = (k, w) => sprite(art[k], w);

const sub = { x: 0, y: 0, tilt: 0, shown: true, crush: 0, prop: 0, rise: 0 };
const bell = { on: false, x: 0, y: 0, v: 0, t: 0 };
let sunk = 0, fall = 0, lamp = 0.5, dark = 0, mx = 0, my = 0, touched = 0, hum = null, logo = null, ping = 1.5, creak = 2, signY = 0, surfacing = null, keen = 0, cracks = [], cracked = 0;
const v = canvas(view => { logo = null; const r = $('#mult-n').getBoundingClientRect(); signY = r.top + r.height / 2; cracks = shatter(view.W, view.H); }), g = v.g;
const width = () => clamp(Math.min(v.W * 0.44, (v.floor - v.top) * 0.62), 170, 430);
const home = () => ({ x: v.W * 0.5, y: v.top + (v.floor - v.top) * (v.phone ? 0.66 : 0.63) });
/** A point on the sub, in units of its width from the middle, nose to the right. */
const on = (x, y) => { const w = width(), c = Math.cos(sub.tilt), s = Math.sin(sub.tilt); return { x: sub.x + (x * c - y * s) * w, y: sub.y + (x * s + y * c) * w }; };

// ---- Glass: the deeper, the further the cracks reach. Same depth, same cracks ----

function shatter(W, H) {
  let n = 7; const r = () => { n = (n * 16807) % 2147483647; return n / 2147483647; }, out = [], R = Math.min(W, H);
  const grow = (x, y, a, len, t0, t1, depth) => {
    for (let i = 0; i < 7; i++) {
      const t = lerp(t0, t1, i / 7), l = len * (0.6 + r() * 0.8), b = a + (r() - 0.5) * 0.9, x1 = x + Math.cos(b) * l, y1 = y + Math.sin(b) * l;
      out.push({ t, x, y, x1, y1, w: 2.2 - depth * 0.7, glint: r() > 0.72 });
      if (depth < 2 && r() < 0.62) grow(x1, y1, b + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.6), len * 0.55, t + 0.03, Math.min(1, t + 0.3), depth + 1);
      x = x1; y = y1;
    }
  };
  for (const [x, y, a, t] of [[0.99, 0.15, 2.7, 0], [0.0, 0.72, -0.35, 0.1], [0.12, 0.0, 1.25, 0.3], [1, 0.8, -2.7, 0.42], [0, 0.25, 0.3, 0.6], [0.86, 0, 1.9, 0.72]]) grow(x * W, y * H, a, R * 0.055, t, Math.min(1, t + 0.55), 0);
  return out.sort((p, q) => p.t - q.t);
}
function drawCracks(a) {
  const p = clamp((a - 0.62) / 3.4), n = cracks.findIndex(c => c.t >= p), count = p <= 0 ? 0 : n < 0 ? cracks.length : n;
  if (flight.mode === 'flying' && count > cracked + 5) { cracked = count; sound.noise({ dur: 0.07, vol: 0.16, type: 'highpass', f: 3400, wet: 0.35, pan: rand(-0.7, 0.7) }); sound.tone(2100, { dur: 0.05, vol: 0.05, to: 1200 }); fx.shake(0.09); }
  if (flight.mode === 'idle') cracked = 0;
  if (!count) return;
  g.lineCap = 'round';
  for (const [dx, c, a2] of [[1.6, '#00101f', 0.5], [0, '#dff6ff', 0.62]]) { g.strokeStyle = c; g.globalAlpha = a2; for (let i = 0; i < count; i++) { const k = cracks[i]; g.lineWidth = k.w; g.beginPath(); g.moveTo(k.x + dx, k.y + dx); g.lineTo(k.x1 + dx, k.y1 + dx); g.stroke(); } }
  g.globalCompositeOperation = 'lighter'; for (let i = 0; i < count; i++) if (cracks[i].glint) { const k = cracks[i]; g.globalAlpha = 0.16; g.fillStyle = '#9fe6ff'; g.beginPath(); g.moveTo(k.x, k.y); g.lineTo(k.x1, k.y1); g.lineTo(k.x1 + 16, k.y + 9); g.fill(); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}

// ---- Bubbles ----

const bubbles = [];
function bubble(x, y, r, vx = 0, vy = 0) { if (bubbles.length < (calm() ? 50 : 240)) bubbles.push({ x, y, r, vx, vy: vy - 30, t: rand(9), life: rand(1.6, 3.6) }); }
function drawBubbles(dt, up) {
  g.lineWidth = 1.5;
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i]; b.life -= dt; b.t += dt; b.vx *= Math.exp(-dt * 1.6); b.vy += (-(70 + b.r * 9) - b.vy) * (1 - Math.exp(-dt * 2)); b.x += (b.vx + Math.sin(b.t * 5) * 16) * dt; b.y += (b.vy - up) * dt;
    if (b.life < 0 || b.y < -20 || b.y > v.H + 260) { bubbles[i] = bubbles[bubbles.length - 1]; bubbles.pop(); continue; }
    const a = Math.min(1, b.life * 2); g.globalAlpha = 0.16 * a; g.fillStyle = '#9fe6ff'; g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.fill(); g.globalAlpha = 0.7 * a; g.strokeStyle = '#d8f8ff'; g.stroke(); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, Math.max(0.8, b.r * 0.22), 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
}

// ---- Who lives where ----

const LIFE = [[1.06, 'school'], [1.22, 'turtle'], [1.42, 'school'], [1.62, 'jelly'], [1.72, 'jelly'], [1.95, 'jelly'], [2.3, 'lantern'], [2.9, 'whale'], [3.9, 'jelly'], [4.1, 'jelly'], [4.8, 'squid'], [6.2, 'angler'], [8, 'lantern'], [9.5, 'chain'], [12, 'angler'], [15, 'squid'], [19, 'chain'], [27, 'eye'], [40, 'angler'], [62, 'eye'], [90, 'chain'], [150, 'eye']];
let met = 0;
const life = [];
function meet(m) {
  while (met < LIFE.length && m >= LIFE[met][0]) { const [at, kind] = LIFE[met++]; if (m < at * 1.12) spawn(kind); }
}
function spawn(kind) {
  const w = width(), side = life.length % 2 ? 1 : -1, y = v.H * rand(0.35, 0.8), o = { kind, side, t: 0, y, x: v.W / 2 - side * (v.W / 2 + w * 0.6), vx: side * v.W * 0.16, vy: -v.H * 0.05, s: w, seed: rand(99) };
  if (kind === 'school' || kind === 'lantern') Object.assign(o, { s: w * 1.05, y: v.H * rand(0.5, 0.78), vx: side * v.W * 0.26, fish: Array.from({ length: kind === 'school' ? 19 : 24 }, () => [rand(-1, 1) * rand(0.3, 1), rand(-1, 1) * rand(0.1, 0.55), rand(0.7, 1.2), rand(TAU)]) });
  if (kind === 'turtle') o.s = w * 0.42;
  if (kind === 'jelly') Object.assign(o, { x: v.W * (0.5 + side * rand(0.2, 0.4)), y: v.H * 1.1, vx: rand(-8, 8), vy: -v.H * rand(0.1, 0.16), s: w * rand(0.13, 0.24), hue: pick(['#ff7ad0', '#7dffd8', '#8fb4ff', '#c48bff']) });
  if (kind === 'whale') { Object.assign(o, { s: Math.max(w * 2.1, v.W * 0.5), vx: side * v.W * 0.125, y: v.H * 0.42, vy: -v.H * 0.008 }); o.x = v.W / 2 - side * (v.W / 2 + o.s * 0.5); song(); }
  if (kind === 'squid') Object.assign(o, { s: w * 0.95, y: v.H * 0.72, vy: -v.H * 0.07, vx: side * v.W * 0.22 });
  if (kind === 'angler') Object.assign(o, { s: w * 0.62, vx: side * v.W * 0.1, y: v.H * rand(0.6, 0.75), vy: -v.H * 0.03 });
  if (kind === 'chain') Object.assign(o, { s: v.W * 0.7, vx: side * v.W * 0.1, y: v.H * 0.55, vy: -v.H * 0.02 });
  if (kind === 'eye') { Object.assign(o, { s: Math.min(v.W * 0.62, v.H * 0.8), x: v.W * 0.5, y: v.H * 0.52, vx: 0, vy: 0 }); growl(); }
  life.push(o);
}
/** Draw a side-on creature in upright slices so it swims: still at the head, sweeping at the tail. */
function swim(k, x, y, w, flip, t, amp, alpha, { headFirst = true, tilt = 0 } = {}) {
  const c = bake(k, w); if (!c) return;
  const h = w * c.height / c.width, n = 24, sw = c.width / n, dw = w / n; g.save(); g.translate(x, y); g.scale(flip, 1); g.rotate(tilt); g.globalAlpha = alpha;
  for (let i = 0; i < n; i++) { const u = headFirst ? 1 - i / n : i / n, dy = Math.sin(t - u * 3.1) * amp * w * u ** 1.7; g.drawImage(c, i * sw, 0, sw, c.height, -w / 2 + i * dw, -h / 2 + dy, dw + 0.7, h); }
  g.restore(); g.globalAlpha = 1;
}
/** How well lit a point is: by the sun near the top, by the searchlight anywhere. */
function light(x, y, day) { const l = on(0.34, 0.2), a = Math.atan2(y - l.y, x - l.x), d = Math.hypot(x - l.x, y - l.y) / width(); let da = Math.abs(a - lamp - sub.tilt); if (da > Math.PI) da = TAU - da; return clamp(day * 1.1 + clamp(1.25 - da * 3.2) * clamp(1.5 - d * 0.42) + 0.13); }

function drawLife(dt, up, day, now) {
  for (let i = life.length - 1; i >= 0; i--) {
    const o = life[i]; o.t += dt; o.x += o.vx * dt; o.y += (o.vy - up * 0.35) * dt;
    if (o.kind === 'eye' ? o.t > 7.5 : o.t > 1 && (Math.abs(o.x - v.W / 2) > v.W / 2 + o.s || o.y < -o.s * 1.6)) { life.splice(i, 1); continue; }
    const lit = light(o.x, o.y, day), s = o.s;
    if (o.kind === 'school' || o.kind === 'lantern') {
      const deep = o.kind === 'lantern'; if (Math.random() < dt * 0.4) o.vy += rand(-40, 40);
      for (const [fx_, fy, z, p] of o.fish) { const x = o.x + fx_ * s * 0.7 + Math.sin(now * 1.3 + p) * s * 0.03, y = o.y + fy * s * 0.7 + Math.sin(now * 2 + p + fx_ * 3) * s * 0.03, r = s * 0.037 * z, l = deep ? 0.35 + lit * 0.65 : clamp(lit + 0.2), wag = Math.sin(now * 11 + p) * 0.35; g.save(); g.translate(x, y); g.scale(o.side, 1); g.globalAlpha = l; const body = deep ? ['#5f86c8', '#1d3468'] : z > 0.95 ? ['#fff0a0', '#ff8a2a'] : ['#ffffff', '#6fa8d8'], sh = g.createLinearGradient(0, -r * 0.7, 0, r * 0.7); sh.addColorStop(0, body[0]); sh.addColorStop(1, body[1]); g.fillStyle = sh; g.beginPath(); g.moveTo(r * 1.8, 0); g.quadraticCurveTo(r * 0.6, -r * 1.25, -r * 1.6, -r * 0.1); g.lineTo(-r * 1.6, r * 0.1); g.quadraticCurveTo(r * 0.6, r * 1.15, r * 1.8, 0); g.fill(); g.beginPath(); g.moveTo(r * 0.3, -r * 0.6); g.lineTo(-r * 0.5, -r * 1.15); g.lineTo(-r * 0.7, -r * 0.45); g.fill(); g.beginPath(); g.moveTo(-r * 1.5, 0); g.lineTo(-r * 2.7, -r * 0.8 + wag * r); g.lineTo(-r * 2.7, r * 0.8 + wag * r); g.fill(); g.fillStyle = deep ? '#a9c8ff88' : '#ffffff88'; g.fillRect(-r * 0.9, -r * 0.1, r * 1.7, r * 0.18); g.fillStyle = '#04101f'; g.beginPath(); g.arc(r * 1.05, -r * 0.14, r * 0.17, 0, TAU); g.fill(); g.restore(); if (deep) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.5 + 0.5 * Math.sin(now * 3 + p); const q = r * 3.4; g.drawImage(fx.glowSprite('#7dffd8'), x - q / 2, y + r * 0.3 - q / 2, q, q); g.globalCompositeOperation = 'source-over'; } }
      g.globalAlpha = 1;
    } else if (o.kind === 'jelly') jelly(o.x + Math.sin(o.t * 0.9 + o.seed) * 12, o.y, s, o.t + o.seed, o.hue, clamp(0.55 + lit * 0.5));
    else if (o.kind === 'whale') swim('whale', o.x, o.y, s, o.side, o.t * 1.5, 0.055, clamp(0.34 + lit * 0.66), { tilt: Math.sin(o.t * 0.5) * 0.04 });
    else if (o.kind === 'turtle') swim('turtle', o.x, o.y, s, o.side, o.t * 2.6, 0.03, clamp(lit + 0.25), { tilt: Math.sin(o.t) * 0.08 });
    else if (o.kind === 'squid') { const jet = 0.6 + 0.8 * Math.max(0, Math.sin(o.t * 2.1)); o.x += o.vx * dt * (jet - 1); swim('squid', o.x, o.y, s, o.side, o.t * 3.1, 0.07, clamp(0.3 + lit * 0.7)); }
    else if (o.kind === 'angler') {
      const l = { x: o.x + o.side * s * 0.27, y: o.y - s * 0.34 + Math.sin(o.t * 1.7) * s * 0.02 }, near = light(o.x, o.y, day); swim('angler', o.x, o.y, s, o.side, o.t * 2.3, 0.05, clamp(0.10 + near * 0.95));
      g.globalCompositeOperation = 'lighter'; const q = s * (0.8 + 0.14 * Math.sin(o.t * 4)); g.drawImage(fx.glowSprite('#7dffd8'), l.x - q / 2, l.y - q / 2, q, q); g.drawImage(fx.glowSprite('#ffffff'), l.x - q * 0.15, l.y - q * 0.15, q * 0.3, q * 0.3); g.globalCompositeOperation = 'source-over';
    } else if (o.kind === 'chain') {
      g.globalCompositeOperation = 'lighter'; for (let k = 0; k < 46; k++) { const u = k / 46, x = o.x - o.side * u * s * 0.8, y = o.y + Math.sin(u * 8 - o.t * 1.1 + o.seed) * s * 0.07 * (0.4 + u) + Math.sin(u * 3 + o.t * 0.5) * s * 0.05, q = s * 0.05 * (1.15 - u * 0.5) * (0.7 + 0.5 * Math.max(0, Math.sin(o.t * 5 - k * 0.5))); g.drawImage(fx.glowSprite(k % 7 === 0 ? '#ff7ad0' : k % 3 ? '#7dffd8' : '#8fb4ff'), x - q / 2, y - q / 2, q, q); if (k % 2 === 0) { g.strokeStyle = 'rgba(125,255,216,.18)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.sin(o.t + k) * 9, y + s * 0.04, x + Math.sin(o.t * 1.3 + k) * 14, y + s * 0.085); g.stroke(); } } g.globalCompositeOperation = 'source-over';
    } else if (o.kind === 'eye') eye(o, now);
  }
}
function jelly(x, y, s, t, c, a) {
  const p = 0.5 + 0.5 * Math.sin(t * 2.1), w = s * (1.06 - p * 0.18), h = s * (0.85 + p * 0.22); g.save(); g.translate(x, y - p * s * 0.12); g.globalCompositeOperation = 'lighter'; g.globalAlpha = a * 0.75; const q = s * 4; g.drawImage(fx.glowSprite(c), -q / 2, -q / 2, q, q);
  g.lineCap = 'round'; for (let i = 0; i < 9; i++) { const u = (i - 4) / 4.5, long = i % 2 ? 2.5 : 1.5; g.strokeStyle = fx.rgba(c, i % 2 ? 0.5 : 0.8); g.lineWidth = i % 2 ? 1.6 : 3; g.beginPath(); g.moveTo(u * w * 0.86, 0); for (let k = 1; k <= 7; k++) g.lineTo(u * w * 0.8 + Math.sin(t * 2.2 - k * 0.8 + i) * s * 0.11 * k / 4, k / 7 * s * long); g.stroke(); }
  const b = g.createRadialGradient(-w * 0.25, -h * 0.55, 0, 0, -h * 0.3, w * 1.2); b.addColorStop(0, 'rgba(255,255,255,.95)'); b.addColorStop(0.3, fx.rgba(c, 0.75)); b.addColorStop(1, fx.rgba(c, 0.22)); g.fillStyle = b; g.beginPath(); g.moveTo(-w, 0); g.bezierCurveTo(-w * 1.06, -h * 1.35, w * 1.06, -h * 1.35, w, 0); for (let i = 5; i > 0; i--) { const x1 = lerp(-w, w, (i - 1) / 5), x2 = lerp(-w, w, i / 5); g.quadraticCurveTo((x1 + x2) / 2, s * 0.2, x1, 0); } g.fill(); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.6; g.stroke(); g.restore(); g.globalAlpha = 1;
}
/** Something vast at the bottom opens an eye, and it follows the sub's lamp. */
function eye(o, now) {
  const k = ease.inOut(clamp(o.t / 1.5)) * ease.inOut(clamp((7.5 - o.t) / 1.1)), blink = o.t > 3.6 && o.t < 3.95 ? Math.abs((o.t - 3.775) / 0.175) : 1, open = k * clamp(blink), w = o.s / 2, h = w * 0.52 * open, tx = mx * w * 0.16, ty = my * h * 0.12;
  g.save(); g.translate(o.x, o.y); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.5 * k; for (let i = 0; i < 26; i++) { const a = i / 26 * TAU, q = w * 0.12 * (0.6 + 0.6 * Math.max(0, Math.sin(now * 1.8 - i * 0.7))); g.drawImage(fx.glowSprite(i % 3 ? '#1f9a80' : '#7dffd8'), Math.cos(a) * w * 1.22 - q / 2, Math.sin(a) * w * 0.84 - q / 2, q, q); } g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  if (h > 1) {
    const lid = () => { g.beginPath(); g.moveTo(-w, 0); g.quadraticCurveTo(0, -h * 2, w, 0); g.quadraticCurveTo(0, h * 2, -w, 0); };
    g.shadowColor = '#2fe6b8'; g.shadowBlur = 60; lid(); g.fillStyle = '#03140f'; g.fill(); g.shadowBlur = 0; g.save(); lid(); g.clip();
    const r = w * 0.56, c = g.createRadialGradient(tx, ty, r * 0.1, tx, ty, r); c.addColorStop(0, '#eafff0'); c.addColorStop(0.22, '#b8ff7a'); c.addColorStop(0.55, '#1f9a6a'); c.addColorStop(0.92, '#063a34'); c.addColorStop(1, '#021512'); const white = g.createRadialGradient(0, 0, 0, 0, 0, w); white.addColorStop(0, '#2a5a4a'); white.addColorStop(1, '#04140f'); g.fillStyle = white; g.fillRect(-w, -w, w * 2, w * 2); g.fillStyle = c; g.beginPath(); g.arc(tx, ty, r, 0, TAU); g.fill();
    g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgba(190,255,150,.16)'; g.lineWidth = 2; for (let i = 0; i < 44; i++) { const a = i / 44 * TAU; g.beginPath(); g.moveTo(tx + Math.cos(a) * r * 0.2, ty + Math.sin(a) * r * 0.2); g.lineTo(tx + Math.cos(a + 0.05) * r * 0.93, ty + Math.sin(a + 0.05) * r * 0.93); g.stroke(); } g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000805'; g.beginPath(); g.ellipse(tx * 1.25, ty * 1.25, r * (0.12 + 0.05 * Math.sin(now * 1.1)), r * 0.82, 0, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.ellipse(tx - r * 0.34, ty - r * 0.36, r * 0.13, r * 0.08, -0.6, 0, TAU); g.fill(); g.restore();
    g.strokeStyle = '#0d3f36'; g.lineWidth = w * 0.035; lid(); g.stroke();
  }
  g.restore();
}

// ---- The sub ----

function drawSub(dt, now, night) {
  const w = width(), im = bake('sub', w); if (!im || !sub.shown) return;
  const h = w * im.height / im.width, nose = on(0.34, 0.2), beam = lamp + sub.tilt, reachB = w * (1.5 + night * 1.1), power = (0.10 + 0.42 * night) * (0.94 + 0.06 * Math.sin(now * 17));
  // Searchlight
  g.save(); g.translate(nose.x, nose.y); g.rotate(beam); g.globalCompositeOperation = 'lighter';
  for (const [sp, a] of [[0.34, 0.16], [0.29, 0.2], [0.24, 0.24], [0.19, 0.3], [0.13, 0.36], [0.06, 0.3]]) { const c = g.createLinearGradient(0, 0, reachB, 0); c.addColorStop(0, `rgba(255,246,214,${power * a * 1.5})`); c.addColorStop(0.5, `rgba(190,232,255,${power * a * 0.5})`); c.addColorStop(1, 'rgba(160,220,255,0)'); g.fillStyle = c; g.beginPath(); g.moveTo(0, -5); g.lineTo(reachB, -reachB * sp); g.lineTo(reachB, reachB * sp); g.lineTo(0, 5); g.fill(); }
  g.fillStyle = '#eafaff'; for (let i = 0; i < 16; i++) { const d = ((i * 0.0917 + now * 0.012) % 1) * reachB * 0.9, y = Math.sin(i * 7.3 + now * 0.4) * d * 0.17; g.globalAlpha = 0.5 * night * (1 - d / reachB); g.fillRect(d, y, 2, 2); } g.globalAlpha = 1;
  g.restore();
  g.save(); g.translate(sub.x, sub.y); g.rotate(sub.tilt); if (sub.crush) g.scale(1 - sub.crush * 0.8, 1 - sub.crush * 0.86);
  // Propeller
  const px = -w * 0.43, py = h * 0.045, r = h * 0.17; g.fillStyle = '#8fb0d4'; g.strokeStyle = '#061024'; g.lineWidth = w * 0.011; for (let i = 0; i < 3; i++) { const a = sub.prop + i * TAU / 3, l = Math.cos(a); g.beginPath(); g.ellipse(px, py + l * r * 0.5, w * 0.017, Math.max(2, Math.abs(l) * r * 0.55), Math.sin(a) * 0.3, 0, TAU); g.fill(); g.stroke(); } g.fillStyle = '#c86a26'; g.beginPath(); g.ellipse(px + w * 0.01, py, w * 0.02, w * 0.02, 0, 0, TAU); g.fill(); g.stroke();
  g.drawImage(im, -w / 2, -h / 2, w, h);
  g.globalCompositeOperation = 'lighter';
  for (const [x, y, c, z] of [[0.311, 0.042, '#8ff0ff', 0.55], [-0.122, -0.06, '#ffc247', 0.17], [-0.022, -0.07, '#ffc247', 0.17], [0.078, -0.07, '#ffc247', 0.17], [0.3, 0.235, '#fffbe0', 0.3]]) { const q = w * z; g.globalAlpha = 0.18 + 0.62 * night; g.drawImage(fx.glowSprite(c), x * w - q / 2, y * h * 1.68 - q / 2, q, q); }
  if (Math.sin(now * 3.4) > 0.75) { const q = w * 0.13; g.globalAlpha = 1; g.drawImage(fx.glowSprite('#ff4b62'), w * 0.116 - q / 2, -h * 0.49 - q / 2, q, q); }
  g.restore(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}

function makeLogo() {
  const w = Math.min(v.W * 0.86, v.H * 0.95), c = document.createElement('canvas'), q = c.getContext('2d'); let px = w * 0.3; c.width = w * v.D; c.height = px * 1.7 * v.D; q.scale(v.D, v.D); q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round'; q.font = `${px}px "Logo abyss"`; if ('letterSpacing' in q) q.letterSpacing = `${px * 0.09}px`; px *= Math.min(1, w * 0.92 / q.measureText('ABYSS').width); q.font = `${px}px "Logo abyss"`; if ('letterSpacing' in q) q.letterSpacing = `${px * 0.09}px`;
  const y = px * 0.84, x = w / 2 + px * 0.045; q.shadowColor = '#7dffd8'; q.shadowBlur = px * 0.35 * v.D; q.lineWidth = px * 0.1; q.strokeStyle = '#053a5c'; q.strokeText('ABYSS', x, y); q.shadowBlur = 0; const ink = q.createLinearGradient(0, y - px * 0.4, 0, y + px * 0.4); ink.addColorStop(0, '#ffffff'); ink.addColorStop(0.45, '#bff6ff'); ink.addColorStop(1, '#2a9fe0'); q.fillStyle = ink; q.fillText('ABYSS', x, y);
  logo = { c, w, h: px * 1.7, mid: y };
}
let sign = 0;
function drawLogo(dt, now) {
  if (!logo && document.fonts.check('20px "Logo abyss"')) makeLogo();
  sign = lerp(sign, flight.mode === 'idle' ? 0 : 1, 1 - Math.exp(-dt * 5)); if (!logo || sign > 0.97) return;
  const sh = 6, top = Math.round((signY - logo.mid - sign * 60) * v.D), left = v.W / 2 - logo.w / 2; g.globalAlpha = 1 - sign;      // seen through moving water
  for (let y = 0, i = 0; y < logo.c.height; y += sh, i++) { const dx = Math.sin(now * 1.7 + i * 0.16) * (2.4 + sign * 40) + Math.sin(now * 2.9 + i * 0.35) * 1.2; g.drawImage(logo.c, 0, y, logo.c.width, sh, left + dx, (top + y) / v.D, logo.w, sh / v.D); }
  g.globalAlpha = 1;
}

// ---- Every frame ----

const depthN = $('#depth b'); $('#mult > span').after($('#depth'));
function frame(dt, now) {
  const mode = flight.mode, diving = mode === 'flying' || mode === 'out', h = home(), w = width();
  let a = Math.log(flight.mult);
  if (surfacing) a *= 1 - ease.inOut(surfacing.k);
  const speed = surfacing ? -Math.sin(surfacing.k * Math.PI) * 3.2 : mode === 'flying' ? 0.55 + a * 0.28 : mode === 'arming' ? 0.22 : 0;
  fall = lerp(fall, speed, 1 - Math.exp(-dt * 3)); sunk += fall * dt * 3.1;
  const night = clamp(a / 1.3), day = Math.exp(-a * 1.3), up = fall * v.H * 0.15;
  sub.rise = lerp(sub.rise, diving ? 1 : 0, 1 - Math.exp(-dt * 1.4)); sub.prop += dt * (3 + Math.abs(fall) * 13 + keen * 8);
  const bobY = Math.sin(now * 1.15) * w * 0.022, jitter = mode === 'flying' ? clamp(a * 0.5) * 1.4 : 0;
  sub.x = h.x + Math.sin(now * 0.43) * w * 0.05 + rand(-1, 1) * jitter; sub.y = h.y - (1 - sub.rise) * (v.floor - v.top) * 0.05 + bobY + rand(-1, 1) * jitter - (surfacing ? Math.sin(surfacing.k * Math.PI) * v.H * 0.07 : 0);
  sub.tilt = lerp(sub.tilt, surfacing ? -0.34 * Math.sin(surfacing.k * Math.PI) : mode === 'flying' || mode === 'arming' ? 0.15 + Math.sin(now * 0.7) * 0.035 : Math.sin(now * 0.8) * 0.03, 1 - Math.exp(-dt * 2.6));
  // The lamp follows the pointer; left alone it sweeps
  const nose = on(0.34, 0.2); let aim = 0.42 + Math.sin(now * 0.55) * 0.5;
  if (touched && performance.now() - touched < 6000) { aim = Math.atan2(v.H * (0.5 + my / 2) - nose.y, v.W * (0.5 + mx / 2) - nose.x) - sub.tilt; while (aim > Math.PI) aim -= TAU; while (aim < -Math.PI) aim += TAU; aim = clamp(aim, -1.15, 1.9); }
  lamp = lerp(lamp, aim, 1 - Math.exp(-dt * 5));
  dark = Math.max(0, dark - dt * 0.75);
  scene.snap = true; scene.params = [lerp(scene.params[0], a, mode === 'idle' ? 1 - Math.exp(-dt * 3) : 1 - Math.exp(-dt * 9)), sunk, night, clamp(dark * 1.3)]; scene.energy = surfacing ? 0.5 : mode === 'flying' ? 0.12 : 0;
  sound.score.lift = mode === 'flying' ? clamp(0.12 + a * 0.12) : 0; hum?.set(clamp(a / 4), Math.abs(fall));
  if (mode === 'flying') {
    meet(flight.mult); depthN.textContent = fmt(metres(a));
    if ((ping -= dt) < 0) { ping = 3.4; [0, 0.34, 0.68].forEach((d, i) => sound.tone(1180, { at: d, dur: 0.9, vol: 0.07 / (1 + i * 1.6), wet: 0.9 })); if (!calm()) fx.ring(nose.x, nose.y, { size: 10, end: w * 1.1, width: 3, color: '#7dffd8', life: 1.1, alpha: 0.5 }); }
    if ((creak -= dt) < 0) { creak = lerp(7, 2.2, night) * rand(0.7, 1.3); if (a > 0.4) groan(clamp(a / 3.5)); }
  } else if (mode === 'out') depthN.textContent = fmt(metres(a));
  if (Math.random() < dt * (mode === 'idle' ? 3 : 9 + Math.abs(fall) * 12)) { const p = on(-0.44, rand(-0.02, 0.06)); bubble(p.x, p.y, rand(1.5, 5), -rand(20, 90), rand(-20, 20)); }
  if (diving && Math.random() < dt * 5) bubble(rand(v.W), v.H + 10, rand(1.5, 7), 0, -rand(20, 90));
  render(dt, now, a, up, day, night);
}
function render(dt, now, a, up, day, night) {
  g.setTransform(v.D, 0, 0, v.D, 0, 0); g.clearRect(0, 0, v.W, v.H);
  drawLife(dt, up, day, now); drawLogo(dt, now); drawSub(dt, now, night); drawBubbles(dt, up * 0.8);
  if (bell.on) {
    bell.t += dt; bell.v = lerp(bell.v, v.H * 0.95, 1 - Math.exp(-dt * 1.7)); bell.y -= bell.v * dt; const w = width() * 0.24, im = bake('bell', w); if (Math.random() < 0.7) bubble(bell.x + rand(-w, w) * 0.4, bell.y + w * 0.6, rand(2, 6), rand(-40, 40), 60);
    g.globalCompositeOperation = 'lighter'; const q = w * 3.4; g.drawImage(fx.glowSprite('#35f39a'), bell.x - q / 2, bell.y - q / 2, q, q); g.globalCompositeOperation = 'source-over'; g.strokeStyle = '#ffc98a'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(bell.x, bell.y - w * 0.6); g.lineTo(bell.x + Math.sin(now * 2) * 5, -20); g.stroke();
    if (im) { g.save(); g.translate(bell.x, bell.y); g.rotate(Math.sin(bell.t * 5) * 0.09); g.drawImage(im, -w / 2, -w * 0.625, w, w * 1.25); g.restore(); }
    if (bell.y < -w) bell.on = false;
  }
  if (dark > 0) { g.fillStyle = `rgba(0,3,10,${clamp(dark) * 0.55})`; g.fillRect(0, 0, v.W, v.H); }
  drawCracks(surfacing ? a : flight.mode === 'down' ? Math.log(flight.mult) + 0.6 : a);
}

// ---- Sounds of the deep ----

function groan(k) { const f = rand(62, 96), pan = rand(-0.7, 0.7); sound.tone(f, { type: 'sawtooth', dur: rand(0.7, 1.5), vol: 0.05 + k * 0.09, attack: 0.2, to: f * rand(0.66, 0.84), lp: 420 + k * 300, q: 6, pan, wet: 0.7 }); sound.noise({ dur: 0.5, attack: 0.15, vol: 0.03 + k * 0.05, f: 320, q: 7, pan, wet: 0.6 }); if (k > 0.35) fx.shake(0.05 + k * 0.08); }
function song() { let at = 0.1; for (const [f, to, d] of [[310, 470, 1.1], [430, 250, 1.4], [520, 640, 0.7], [380, 210, 1.9]]) { sound.tone(f, { at, dur: d, vol: 0.085, attack: d * 0.35, to, wet: 1 }); sound.tone(f * 1.5, { at, dur: d, vol: 0.022, attack: d * 0.35, to: to * 1.5, wet: 1 }); at += d * 0.95; } }
function growl() { sound.tone(44, { type: 'sawtooth', dur: 3, vol: 0.34, attack: 1.1, to: 29, lp: 240, q: 5, wet: 0.5 }); sound.noise({ dur: 3, attack: 1.2, vol: 0.14, type: 'lowpass', f: 180, wet: 0.6 }); fx.shake(0.35); }
const pressure = () => sound.hold((c, out, hiss) => { const n = c.createBufferSource(), f = c.createBiquadFilter(), o = c.createOscillator(), m = c.createGain(); n.buffer = hiss; n.loop = true; f.type = 'lowpass'; f.frequency.value = 420; o.frequency.value = 58; m.gain.value = 0.5; n.connect(f).connect(out); o.connect(m).connect(out); return { nodes: [n, o], vol: 0.13, attack: 0.5, set: (t, k, s) => { f.frequency.setTargetAtTime(lerp(460, 150, k) + s * 50, t, 0.3); o.frequency.setTargetAtTime(lerp(58, 34, k), t, 0.5); } }; });
const hush = () => { hum?.stop(0.12); hum = null; };

fly({
  go: 'Dive', icon: 'sub', cash: 'Surface', halfLabel: 'Send half up', halfDone: 'Half is safe', idle: 'Hatch open, tanks full', arming: 'Flooding the tanks', zones: ZONES, heat, frame, armMs: 760,
  autoNote: m => `Gets to ${fmtX2(m)} on ${pct(Math.min(1, RETURN / m))} of dives.`,
  arm() {
    met = 0; cracked = 0; life.length = 0; surfacing = null; Object.assign(sub, { shown: true, crush: 0 }); hush(); hum = pressure();
    [0, 0.17, 0.34].forEach(at => sound.tone(620, { type: 'sawtooth', at, dur: 0.14, vol: 0.05, to: 440, lp: 1800 })); sound.noise({ dur: 0.9, attack: 0.2, vol: 0.16, type: 'lowpass', f: 900, fTo: 300 });
    for (let i = 0; i < 46; i++) { const p = on(rand(-0.3, 0.3), rand(-0.1, 0.25)); bubble(p.x, p.y, rand(2, 9), rand(-170, 170), rand(-90, 60)); }
  },
  lift(resumed) { if (resumed) { met = LIFE.filter(([m]) => m <= flight.mult).length; sub.rise = 1; hum = pressure(); cracked = 999; return; } sound.whoosh(false, 0.9); sound.tone(120, { dur: 0.7, vol: 0.3, to: 44 }); },
  step() { const p = on(0, 0); fx.ring(p.x, p.y, { size: width() * 0.3, end: width() * 0.95, width: 7, color: heat(flight.mult), life: 0.9 }); pulse(0.45); },
  halfPress() { const p = on(0.03, -0.28); Object.assign(bell, { on: true, x: p.x, y: p.y, v: 30, t: 0 }); [0, 0.16].forEach(at => sound.bell(1320, { at, dur: 1.1, vol: 0.14, ratio: 2.4, wet: 0.5 })); sound.noise({ dur: 0.8, attack: 0.05, vol: 0.18, f: 700, fTo: 2400, q: 0.8 }); for (let i = 0; i < 26; i++) bubble(p.x + rand(-20, 20), p.y + rand(-10, 20), rand(2, 8), rand(-120, 120), rand(-160, 20)); },
  half() { const s = $('#safe').getBoundingClientRect(), c = { x: s.left + s.width / 2, y: s.top + s.height / 2 }; sound.win(2); fx.ring(c.x, c.y, { end: 190, width: 14, color: '#35f39a' }); fx.burst(c.x, c.y, { n: 26, kinds: ['star', 'spark'], colors: ['#7dffc0', '#ffc940', '#ffffff'], speed: [80, 380], g: 200 }); },
  out() {
    const ms = turbo() ? 620 : 1150, began = performance.now(); surfacing = { k: 0 }; life.length = 0;
    (async () => { while (surfacing && surfacing.k < 1) { await wait(0); if (surfacing) surfacing.k = clamp((performance.now() - began) / ms); } sound.noise({ dur: 0.9, vol: 0.22, attack: 0.02, type: 'highpass', f: 1300, wet: 0.35 }); const p = on(0, -0.3); fx.burst(p.x, p.y, { n: 46, kinds: ['glow', 'spark'], colors: ['#d8fbff', '#ffffff', '#7fe8ff'], angle: -Math.PI / 2, spread: 1.5, speed: [160, 700], g: 1100, size: [2, 6], life: [0.4, 1] }); })();
    sound.noise({ dur: 1.1, attack: 0.1, vol: 0.2, f: 400, fTo: 2600, q: 0.7, wet: 0.2 }); sound.win(3); for (let i = 0; i < 70; i++) { const p = on(rand(-0.4, 0.4), rand(0, 0.3)); bubble(p.x, p.y, rand(2, 9), rand(-150, 150), rand(60, 420)); }
    const p = on(0, -0.1); fx.ring(p.x, p.y, { end: width(), width: 16, color: '#35f39a' }); return p;
  },
  async away(r) { await wait(turbo() ? 620 : 1150); $('#zone').textContent = `The hull would have gone at ${fmtX2(r.point)}, ${fmt(metres(Math.log(Math.max(1, r.point))))} m down`; await wait(clamp(afterMs(r), turbo() ? 420 : 900, 1500)); },
  ended: () => 'The hull gave way',
  async crash(r) {
    const c = on(0, 0), w = width(); hush(); depthN.textContent = fmt(metres(Math.log(Math.max(1, r.point)))); groan(1); const t = performance.now(); for (let k = 0; k < 1;) { await wait(0); k = clamp((performance.now() - t) / 110); sub.crush = k * k; }
    sub.shown = false; sub.crush = 0; hitStop(70); dark = 1.25; fx.flash('#bfeaff', 0.34, 300); fx.shake(0.95); pulse(0.9);
    sound.tone(92, { dur: 1.5, vol: 0.9, to: 17 }); sound.noise({ dur: 0.16, vol: 0.5, type: 'lowpass', f: 2600, fTo: 200 }); sound.noise({ at: 0.05, dur: 1.7, vol: 0.34, type: 'lowpass', f: 500, fTo: 50, wet: 0.5 });
    if (sound.ctx) { const now = sound.ctx.currentTime; sound.music.gain.setTargetAtTime(0, now, 0.01); setTimeout(() => sound.levels(), turbo() ? 700 : 1600); }      // then nothing at all
    fx.ring(c.x, c.y, { end: w * 1.9, width: 30, color: '#d8f8ff', life: 0.8 }); fx.ring(c.x, c.y, { end: w * 0.9, width: 60, color: '#7fc8ff', life: 0.4 });
    fx.burst(c.x, c.y, { n: 30, kinds: ['shard'], colors: ['#ee8a3c', '#a8431a', '#f6e2c4', '#8fb0d4'], speed: [90, 480], g: 210, drag: 2.2, life: [1, 2.2], size: [6, 18], vr: 5 });
    for (let i = 0; i < 90; i++) { const q = rand(TAU), d = rand(w * 0.3); bubble(c.x + Math.cos(q) * d, c.y + Math.sin(q) * d, rand(2, 13), Math.cos(q) * rand(40, 340), Math.sin(q) * rand(40, 300)); }
    await wait(turbo() ? 560 : 1350);
  },
  reset() { hush(); surfacing = null; life.length = 0; met = 0; Object.assign(sub, { shown: true, crush: 0 }); depthN.textContent = '0'; },
});

const look = e => { mx = (e.clientX / innerWidth) * 2 - 1; my = (e.clientY / innerHeight) * 2 - 1; touched = performance.now(); };
addEventListener('pointermove', look, { passive: true }); addEventListener('pointerdown', look, { passive: true });
go.node.addEventListener('pointerenter', () => { if (flight.mode === 'idle') { keen = 1; sound.noise({ dur: 0.3, attack: 0.1, vol: 0.05, type: 'lowpass', f: 500 }); } });
go.node.addEventListener('pointerleave', () => { keen = 0; });
document.fonts.load('40px "Logo abyss"');

setOdds('How Abyss pays', `
  <p>Surface before the hull gives way and your bet is multiplied by the number on screen. The depth it gives way at is drawn by the house as you dive and shown after every dive.</p>
  <p>Once a dive, you can send half the bet up at the number you're on. The other half stays aboard at the same odds.</p>
  <table><tr><th>Target</th><th>Depth</th><th>Reached on</th></tr>${[1.5, 2, 3, 5, 10, 25, 100].map(m => `<tr><td>${fmtX2(m)}</td><td>${fmt(metres(Math.log(m)))} m</td><td>${pct(RETURN / m)}</td></tr>`).join('')}</table>
  <p>About ${pct(1 - RETURN, 0)} of dives end at the surface. Both halves return ${pct(RETURN, 0)} of what's bet over the long run, whenever they come up.</p>`);
$('.flight').append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Odds`, style: 'right:18px;top:0' }));
