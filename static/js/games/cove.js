// Pirate's Cove. Thirty marks on a moonlit beach, each filled before the first dig.
// Every treasure multiplies the haul in the chest; a skull takes all of it.
import { $, $$, boot, el, icon, fmt, fmtX, fmtX2, pct, clamp, lerp, rand, pick, TAU, prefs, calm } from '../core/util.js';
import { onFrame, tween, wait, ease, Spring, hitStop } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, hud, bet, go, meter, toggle, celebrate, announce, refused, setOdds, openOdds, checkBroke, scene, pulse, post } from '../core/shell.js';

const { treasures: TREASURES, tides, spots: SPOTS, full: FULL, return: RETURN } = boot.rules;
const GLOW = { coin: '#ffc940', pearl: '#ffd6f2', goblet: '#cfe0ff', ruby: '#ff4a68', crown: '#ffd25a', dagger: '#c08bff', idol: '#ffb52e', eye: '#3fe8e0' };
const STORM = { calm: 0, rough: 0.42, storm: 1 };
const canvas = $('#beach'), g = canvas.getContext('2d'), stage = $('#ashore'), space = $('#space'), spotBox = $('#spots'), purse = $('#purse'), hold = $('#hold'), sum = $('#sum');
const turbo = () => prefs.get('turbo'), quick = ms => (turbo() ? ms * 0.5 : ms);
let tide = tides[prefs.get('cove')] ? prefs.get('cove') : 'calm', round = null, view = null, busy = false;

const off = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
const art = {};
const load = name => new Promise(done => { const im = new Image(); im.onload = async () => { const k = 220 / Math.max(im.naturalWidth, im.naturalHeight), c = off(im.naturalWidth * k, im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); art[name] = c; done(); }; im.onerror = done; im.src = `/static/img/cove/${name}.svg`; });

// ---------------------------------------------------------------------------
// The beach, in perspective: far rows by the water, near rows at your feet
// ---------------------------------------------------------------------------

const FAR = 0.62;
let W, H, D, cx, cols, rows, cw, yFar, yNear, phone, sand = null, sandKey = '', shoreline = [], box = { x: 0, y: 0, w: 200 };
const spot = i => { const c = i % cols, r = Math.floor(i / cols), s = 1 / lerp(1 / FAR, 1, (r + 0.5) / rows); return { x: cx + (c - (cols - 1) / 2) * cw * s, y: lerp(yFar, yNear, (s - FAR) / (1 - FAR)), s }; };
let marks = [];
const ship = () => { const asp = W / H, t = clamp((1.15 - asp) / 0.4), k = t * t * (3 - 2 * t); return { x: W / 2 + lerp(asp * 0.365, 0.095, k) * H, y: H / 2 - (lerp(0.055, 0.24, k) + 0.06 * lerp(1.06, 0.5, k)) * H, s: lerp(1.06, 0.5, k) * H }; };

function layout() {
  const r = space.getBoundingClientRect(), o = stage.getBoundingClientRect(); if (r.height < 120) return;
  W = innerWidth; H = innerHeight; D = Math.min(2, devicePixelRatio || 1); phone = W <= 900;
  canvas.width = W * D; canvas.height = H * D;
  [cols, rows] = phone ? [5, 6] : [6, 5]; cx = phone ? W / 2 : r.left + r.width / 2;
  const asp = W / H, t = clamp((1.15 - asp) / 0.4), hz = H / 2 - lerp(0.055, 0.24, t * t * (3 - 2 * t)) * H;
  yFar = hz + (phone ? 30 : 34); yNear = o.bottom - (phone ? 106 : 12);
  cw = phone ? (W - 10) / cols : Math.min((r.width + 70) / cols, 156, (yNear - yFar) * 0.44);
  box = phone ? { x: cx, y: o.bottom - 20, w: 108 } : { x: Math.min(W - 128, cx + cols * cw / 2 + 128), y: yNear - 18, w: clamp(W * 0.145, 150, 220) };
  stage.style.setProperty('--sky', `${hz - o.top + (phone ? 6 : 14)}px`);
  marks = Array.from({ length: SPOTS }, (_, i) => ({ ...spot(i), ...(marks[i] ? { kind: marks[i].kind, open: marks[i].open, lift: marks[i].lift, ghost: marks[i].ghost } : { kind: null, open: 0, lift: 0, ghost: 0 }) }));
  const key = [W, H, D, cx, cw, yFar, yNear].map(Math.round).join(); if (key !== sandKey) { sandKey = key; paintSand(); }
  placeSpots(o);
}

function shorePath() {
  const half = t => (cols * cw / 2 + 26) * lerp(FAR, 1, t) * (1 - 0.13 * Math.max(0, 1 - t) ** 7), out = [], n = 30, wob = k => Math.sin(k * 7.3) * 7 + Math.sin(k * 17.1 + 1) * 4, flare = t => (t > 0.5 ? ((t - 0.5) / 0.5) ** 2.2 * (W * 0.62) : 0);
  for (let i = 0; i <= n; i++) { const t = 1.05 - i / n * 1.05; out.push([cx - half(t) - flare(t) + wob(i), lerp(yFar - 20, yNear, t)]); }
  for (let i = 1; i < 12; i++) { const k = i / 12; out.push([lerp(cx - half(0), cx + half(0), k), yFar - 20 - Math.sin(k * Math.PI) ** 0.7 * 19 + wob(i + 40) * 0.5]); }
  for (let i = 0; i <= n; i++) { const t = i / n * 1.05; out.push([cx + half(t) + flare(t) + wob(i + 9), lerp(yFar - 20, yNear, t)]); }
  return out;
}
const trace = (q, pts, off2 = 0) => { q.beginPath(); pts.forEach(([x, y], i) => { const o = typeof off2 === 'function' ? off2(i) : off2, a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; const px = x + dy / l * o, py = y - dx / l * o; if (i) q.lineTo(px, py); else q.moveTo(px, py); }); };

function paintSand() {
  shoreline = shorePath(); sand = off(W * D, H * D);
  const q = sand.getContext('2d'); q.scale(D, D);
  let s = 41; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const clip = () => { trace(q, shoreline); q.lineTo(W + 60, H + 20); q.lineTo(-60, H + 20); q.closePath(); };
  q.save(); clip(); q.clip();
  const base = q.createLinearGradient(0, yFar - 30, 0, yNear + 20); base.addColorStop(0, '#5f7671'); base.addColorStop(0.35, '#94876a'); base.addColorStop(1, '#c79e68'); q.fillStyle = base; q.fillRect(0, yFar - 50, W, H);
  for (let i = 0; i < 1500; i++) {                                   // grain and wind ripples, closer together far away
    const t = r() ** 0.8, y = lerp(yFar - 30, H, t), k = lerp(FAR, 1, clamp((y - yFar) / (yNear - yFar))), x = r() * W, l = (18 + r() * 60) * k;
    q.strokeStyle = r() < 0.5 ? `rgba(255,236,190,${0.05 + r() * 0.1})` : `rgba(42,28,16,${0.05 + r() * 0.12})`; q.lineWidth = 0.8 + r() * 1.7 * k; q.beginPath(); q.moveTo(x, y); q.quadraticCurveTo(x + l / 2, y + (r() - 0.5) * 7 * k, x + l, y + (r() - 0.5) * 4); q.stroke();
  }
  for (let i = 0; i < 2600; i++) { const y = lerp(yFar - 30, H, r()), k = lerp(FAR, 1, clamp((y - yFar) / (yNear - yFar))); q.fillStyle = r() < 0.55 ? `rgba(30,20,12,${r() * 0.34})` : `rgba(255,246,214,${r() * 0.34})`; q.fillRect(r() * W, y, 1 + r() * 1.3 * k, 1 + r() * k); }
  const moon = q.createRadialGradient(cx, yFar - 20, 0, cx, yFar + 60, cols * cw * 0.55); moon.addColorStop(0, 'rgba(150,230,235,.34)'); moon.addColorStop(1, 'rgba(150,230,235,0)'); q.fillStyle = moon; q.fillRect(0, yFar - 60, W, H);
  for (const [x, y, z] of lanterns()) { const l = q.createRadialGradient(x, y, 0, x, y, z); l.addColorStop(0, 'rgba(255,190,96,.55)'); l.addColorStop(0.4, 'rgba(255,160,70,.20)'); l.addColorStop(1, 'rgba(255,140,60,0)'); q.fillStyle = l; q.beginPath(); q.ellipse(x, y, z, z * 0.62, 0, 0, TAU); q.fill(); }
  trace(q, shoreline, -16); q.lineWidth = 40; q.strokeStyle = 'rgba(18,40,44,.34)'; q.stroke(); trace(q, shoreline, -4); q.lineWidth = 16; q.strokeStyle = 'rgba(10,34,40,.5)'; q.stroke();
  const foot = q.createLinearGradient(0, yNear - 20, 0, H); foot.addColorStop(0, 'rgba(6,10,20,0)'); foot.addColorStop(0.6, 'rgba(6,10,20,.72)'); q.fillStyle = foot; q.fillRect(0, yNear - 20, W, H);
  // Flotsam, kept clear of the marks
  const litter = (n, fn) => { for (let i = 0, tries = 0; i < n && tries < 200; tries++) { const x = r() * W, y = lerp(yFar, yNear + 10, r()); if (marks.every(m => Math.hypot((x - m.x) / 1.1, (y - m.y) * 1.7) > cw * 0.36 * m.s) && q.isPointInPath(...(() => { clip(); return [x * D, y * D]; })())) { q.save(); q.translate(x, y); q.scale(lerp(FAR, 1, clamp((y - yFar) / (yNear - yFar))), lerp(FAR, 1, clamp((y - yFar) / (yNear - yFar)))); fn(r); q.restore(); i++; } } };
  litter(5, k => { q.rotate(k() * 3); q.scale(1, 0.62); q.fillStyle = '#3a1a10'; starfish(0, 3, 15); q.fillStyle = pick(['#ff7a59', '#ff9a5e', '#e8608a']); starfish(0, 0, 14); q.fillStyle = 'rgba(255,240,210,.6)'; for (let a = 0; a < 5; a++) for (const d of [4, 8]) { q.beginPath(); q.arc(Math.cos(a * TAU / 5 - Math.PI / 2) * d, Math.sin(a * TAU / 5 - Math.PI / 2) * d, 1.1, 0, TAU); q.fill(); } });
  litter(9, k => { q.rotate(k() * 2 - 1); q.fillStyle = '#2a1c14'; q.beginPath(); q.ellipse(0, 2, 8, 5, 0, 0, TAU); q.fill(); q.fillStyle = pick(['#f3e6d2', '#ffd9c9', '#d9e6ea']); q.beginPath(); q.ellipse(0, 0, 7.5, 5, 0, 0, TAU); q.fill(); q.strokeStyle = 'rgba(120,80,70,.5)'; q.lineWidth = 0.8; for (let a = -2; a <= 2; a++) { q.beginPath(); q.moveTo(0, 4.5); q.lineTo(a * 3, -3.6); q.stroke(); } });
  q.restore();
  function starfish(x, y, rad) { q.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, d = i % 2 ? rad * 0.42 : rad; q.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } q.closePath(); q.fill(); }
  for (const m of marks) {                                            // raked mounds, one under each mark
    const a = cw * 0.37 * m.s, b = a * 0.56; q.save(); q.translate(m.x, m.y);
    const o = q.createRadialGradient(0, b * 0.35, a * 0.2, 0, b * 0.35, a * 1.12); o.addColorStop(0, 'rgba(24,14,8,.42)'); o.addColorStop(1, 'rgba(24,14,8,0)'); q.scale(1, 0.58); q.fillStyle = o; q.beginPath(); q.arc(0, b * 0.5, a * 1.12, 0, TAU); q.fill(); q.scale(1, 1 / 0.58);
    const h = q.createRadialGradient(-a * 0.25, -b * 0.55, 0, 0, 0, a); h.addColorStop(0, 'rgba(255,238,196,.62)'); h.addColorStop(0.55, 'rgba(222,188,132,.42)'); h.addColorStop(1, 'rgba(120,88,54,.10)'); q.fillStyle = h; q.beginPath(); q.ellipse(0, 0, a * 0.94, b * 0.9, 0, 0, TAU); q.fill(); q.restore();
  }
}
const lanterns = () => (phone ? [[24, yNear + 58, 150], [W - 52, yNear + 58, 150]] : [[cx - cols * cw / 2 - 62, yNear - 40, 300], [Math.min(W - 46, box.x + box.w * 0.6), box.y - 30, 290]]);

// ---------------------------------------------------------------------------
// Things that move
// ---------------------------------------------------------------------------

const weather = { storm: 0, sail: 0, guns: 0, curse: 0 };
let grit = [], flying = [], pile = [], hover = -1, shovel = null, skull = null, kraken = null, ball = null;
const chest = { x: 0, y: 0, r: 0, a: 1, v: 0 };
const crab = { x: 0.3, y: 0.9, to: 0.5, t: 0, dir: 1 };
const INKY = '#1a0f08';

const drop = f => { flying = flying.filter(q => q !== f); };

function spray(x, y, n, s = 1, color = ['#e8c58c', '#b98f58', '#7a5a34', '#f4dcae']) { for (let i = calm() ? n * 0.4 : n; i > 0; i--) if (grit.length < 420) { const a = -Math.PI / 2 + rand(-1, 1) * 1.05, v = rand(120, 520) * s; grit.push({ x: x + rand(-14, 14) * s, y: y + rand(-4, 4), vx: Math.cos(a) * v, vy: Math.sin(a) * v, floor: y + rand(-8, 26) * s, t: 0, life: rand(0.5, 1.1), size: rand(1.4, 5.2) * s, color: pick(color) }); } }

/** Where the n-th treasure comes to rest: in the chest, then heaped, then spilling round it. */
function slot(n) {
  const w = box.w, rowsOf = [5, 5, 4, 3, 2]; let k = n, r = 0;
  while (r < rowsOf.length && k >= rowsOf[r]) k -= rowsOf[r++];
  const wob = (Math.sin(n * 12.9) * 43758.5) % 1;
  if (r < rowsOf.length) return { x: (k - (rowsOf[r] - 1) / 2) * w * 0.155 + wob * w * 0.03, y: -w * (0.42 + r * 0.115), rot: wob * 0.5 };
  const side = k % 2 ? 1 : -1, out = Math.floor(k / 2); return { x: side * w * (0.56 + (out % 3) * 0.13), y: -w * (0.06 + Math.floor(out / 3) * 0.13) + wob * 4, rot: wob * 0.8 };
}

function sprite(id, x, y, size, rot = 0, alpha = 1, glow = 0) {
  const im = art[id]; if (!im) return;
  if (glow > 0) { const z = size * 2.5; g.globalCompositeOperation = 'lighter'; g.globalAlpha = glow * alpha * 0.8; g.drawImage(fx.glowSprite(GLOW[id] || '#3fe8a0'), x - z / 2, y - z / 2, z, z); g.globalCompositeOperation = 'source-over'; }
  g.globalAlpha = alpha; g.save(); g.translate(x, y); g.rotate(rot); g.drawImage(im, -size / 2, -size / 2, size, size); g.restore(); g.globalAlpha = 1;
}

function drawMark(i, now) {
  const m = marks[i], a = cw * 0.37 * m.s, b = a * 0.56, live = round && !busy && !m.open, hot = live && hover === i;
  if (m.open > 0.01) {
    const o = ease.outBack(m.open); g.save(); g.translate(m.x, m.y); g.scale(o, o);
    g.fillStyle = 'rgba(255,232,186,.5)'; g.beginPath(); g.ellipse(0, b * 0.08, a * 0.98, b * 0.98, 0, 0, TAU); g.fill();
    const h = g.createRadialGradient(0, -b * 0.3, 0, 0, 0, a * 0.9); h.addColorStop(0, '#0d0704'); h.addColorStop(0.6, '#2a180c'); h.addColorStop(1, '#6b4a28'); g.fillStyle = h; g.beginPath(); g.ellipse(0, 0, a * 0.82, b * 0.78, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,240,206,.55)'; g.lineWidth = 2 * m.s; g.beginPath(); g.ellipse(0, b * 0.05, a * 0.84, b * 0.8, 0, 0.15, Math.PI - 0.15); g.stroke(); g.restore();
  } else {
    const d = a * 0.42, e = b * 0.5, k = hot ? 1 : live ? 0.72 + 0.1 * Math.sin(now * 2 + i) : 0.5;
    if (hot) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.55; g.drawImage(fx.glowSprite('#3fe8e0'), m.x - a * 1.3, m.y - b * 1.3, a * 2.6, b * 2.6); g.globalCompositeOperation = 'source-over'; }
    g.globalAlpha = k; g.lineCap = 'round';
    for (const [w, c, dy] of [[0.2, 'rgba(60,16,6,.55)', 1.6], [0.16, hot ? '#ffd0bd' : '#f0694a', 0]]) { g.strokeStyle = c; g.lineWidth = a * w; g.beginPath(); g.moveTo(m.x - d, m.y - e + dy); g.quadraticCurveTo(m.x - d * 0.1, m.y + dy, m.x + d * 1.02, m.y + e * 0.94 + dy); g.moveTo(m.x + d, m.y - e * 1.04 + dy); g.quadraticCurveTo(m.x + d * 0.06, m.y - e * 0.06 + dy, m.x - d * 0.96, m.y + e + dy); g.stroke(); }
    g.globalAlpha = 1;
  }
  if (m.kind != null && m.ghost > 0.01) { const id = m.kind < 0 ? 'skull' : TREASURES[m.kind].id; sprite(id, m.x, m.y - a * 0.34, a * 1.25 * lerp(0.4, 1, ease.outBack(m.ghost)), 0, m.ghost * (m.kind < 0 ? 0.95 : 0.78)); }
}

function drawShovel(x, y, s, tilt) {
  g.save(); g.translate(x, y); g.rotate(tilt); g.scale(s, s); g.lineCap = 'round';
  g.strokeStyle = INKY; g.lineWidth = 11; g.beginPath(); g.moveTo(0, -34); g.lineTo(0, -92); g.stroke(); g.strokeStyle = '#a8733a'; g.lineWidth = 6; g.stroke(); g.strokeStyle = INKY; g.lineWidth = 11; g.beginPath(); g.moveTo(-10, -95); g.lineTo(10, -95); g.stroke(); g.strokeStyle = '#c98a4a'; g.lineWidth = 6; g.stroke();
  const m = g.createLinearGradient(-16, 0, 16, 0); m.addColorStop(0, '#6c7b92'); m.addColorStop(0.4, '#f2f7ff'); m.addColorStop(1, '#55637a'); g.fillStyle = m; g.strokeStyle = INKY; g.lineWidth = 4; g.lineJoin = 'round'; g.beginPath(); g.moveTo(-15, -38); g.lineTo(15, -38); g.quadraticCurveTo(17, -12, 0, 2); g.quadraticCurveTo(-17, -12, -15, -38); g.closePath(); g.stroke(); g.fill(); g.restore();
}

function drawChest(now) {
  if (chest.a <= 0.01) return;
  const w = box.w, x = box.x + chest.x, y = box.y + chest.y, back = art.chest_back, front = art.chest_front; if (!back || !front) return;
  g.save(); g.globalAlpha = chest.a; g.translate(x, y); g.rotate(chest.r);
  g.fillStyle = 'rgba(0,0,0,.42)'; g.beginPath(); g.ellipse(0, 2, w * 0.58, w * 0.09, 0, 0, TAU); g.fill();
  const bh = w * back.height / back.width, fh = w * front.height / front.width; g.drawImage(back, -w / 2, -fh - bh * 0.82, w, bh);
  if (pile.length) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = chest.a * clamp(0.28 + pile.length * 0.05) * (0.9 + 0.1 * Math.sin(now * 3)); const z = w * (1.5 + pile.length * 0.03); g.drawImage(fx.glowSprite('#ffb52e'), -z / 2, -fh - z * 0.5, z, z); g.globalCompositeOperation = 'source-over'; g.globalAlpha = chest.a; }
  for (const p of pile) { const s = slot(p.n), size = w * (0.25 + Math.min(0.12, (TREASURES[p.kind].value - 1) * 0.03)); g.save(); g.translate(s.x, s.y + p.spring.value); g.rotate(s.rot); const im = art[TREASURES[p.kind].id]; if (im) g.drawImage(im, -size / 2, -size / 2, size, size); g.restore(); }
  g.drawImage(front, -w / 2, -fh, w, fh); g.restore();
  for (const p of pile.filter(q => q.n >= 19)) { const s = slot(p.n), size = w * 0.25; sprite(TREASURES[p.kind].id, x + s.x, y + s.y + p.spring.value, size, s.rot, chest.a); }
}

function drawLantern([x, y], now, seed) {
  const f = 0.9 + 0.08 * Math.sin(now * 11 + seed) + 0.05 * Math.sin(now * 23 + seed * 3), s = phone ? 0.62 : 1;
  g.save(); g.translate(x, y); g.scale(s, s); g.strokeStyle = INKY; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 6); g.lineTo(-3, -92); g.quadraticCurveTo(0, -112, 20, -104); g.stroke(); g.strokeStyle = '#6b4523'; g.lineWidth = 5; g.stroke();
  g.translate(20, -76); g.rotate(Math.sin(now * 1.3 + seed) * 0.07); g.fillStyle = INKY; g.beginPath(); g.roundRect(-13, -22, 26, 40, 6); g.fill(); g.fillStyle = `rgba(255,${190 + f * 30},110,1)`; g.beginPath(); g.roundRect(-9, -14, 18, 26, 4); g.fill(); g.fillStyle = '#b9803c'; g.fillRect(-13, -22, 26, 6); g.fillRect(-13, 13, 26, 6); g.fillRect(-1.5, -16, 3, 30);
  g.globalCompositeOperation = 'lighter'; const z = 210 * f; g.drawImage(fx.glowSprite('#ff9a3c'), -z / 2, -z / 2, z, z); g.restore();
}

function drawCrab(now) {
  const t = clamp((crab.y * (yNear - yFar)) / (yNear - yFar)), x = lerp(cx - cols * cw * 0.5, cx + cols * cw * 0.5, crab.x), y = lerp(yFar, yNear + (phone ? 20 : 4), t), s = lerp(FAR, 1, t) * (phone ? 0.62 : 0.86), step = crab.t > 0 ? now * 26 : 0;
  g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(0, 6, 19, 5, 0, 0, TAU); g.fill();
  for (const pass of [[7, INKY], [3.6, '#ff6a4a']]) { g.strokeStyle = pass[1]; g.lineWidth = pass[0]; g.lineCap = 'round'; g.beginPath(); for (const d of [-1, 1]) { for (let i = 0; i < 3; i++) { const k = Math.sin(step + i * 2 + (d > 0 ? 1.5 : 0)) * 3; g.moveTo(d * 9, 0); g.lineTo(d * (18 + i * 2), -3 + i * 2); g.lineTo(d * (20 + i * 3) + k, 5 + i); } g.moveTo(d * 10, -5); g.lineTo(d * 19, -12 + Math.sin(now * 2.4 + d) * 2); } g.stroke(); }
  for (const [k, c] of [[2, INKY], [0, '#ff7a59']]) { g.fillStyle = c; g.beginPath(); g.ellipse(0, -2, 14 + k, 9.5 + k, 0, 0, TAU); g.fill(); for (const d of [-1, 1]) { g.beginPath(); g.ellipse(d * 21, -15 + Math.sin(now * 2.4 + d) * 2, 6.5 + k, 5 + k, d * 0.6, 0, TAU); g.fill(); } } g.fillStyle = 'rgba(255,230,210,.6)'; g.beginPath(); g.ellipse(-4, -6, 5, 2.2, -0.3, 0, TAU); g.fill();
  for (const d of [-1, 1]) { g.strokeStyle = INKY; g.lineWidth = 2; g.beginPath(); g.moveTo(d * 4, -10); g.lineTo(d * 5, -16); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(d * 5, -17, 3.2, 0, TAU); g.fill(); g.fillStyle = '#000'; g.beginPath(); g.arc(d * 5 + crab.dir, -17, 1.6, 0, TAU); g.fill(); }
  g.restore();
}

function drawKraken() {
  const { t } = kraken, ground = box.y, bx = phone ? W - 16 : Math.min(W - 10, box.x + box.w * 0.9), by = ground + 30, rise = ease.outCubic(clamp(t / 0.38)), slam = ease.inCubic(clamp((t - 0.36) / 0.16)), pull = ease.inQuad(clamp((t - 0.62) / 0.5));
  const size = box.w * (phone ? 1.9 : 1.45), topX = bx - size * 0.15, topY = by - size * 1.65 * rise, tipX = lerp(topX - size * 0.35, box.x + chest.x - box.w * 0.25, slam), tipY = lerp(topY + size * 0.1, box.y + chest.y - box.w * 0.52, slam) + pull * 90, pts = [];
  for (let i = 0; i <= 34; i++) { const k = i / 34, u = 1 - k, a = u ** 3, b = 3 * u * u * k, c = 3 * u * k * k, d = k ** 3, w = Math.sin(k * 7 - t * 9) * 9 * (1 - slam) * k; pts.push([a * (bx + pull * 60) + b * (bx + 10) + c * (topX - size * 0.1) + d * tipX + w, a * (by + pull * 90) + b * lerp(by, topY - 40, 0.9) + c * (topY - size * 0.25) + d * tipY, lerp(size * 0.155, size * 0.03, k ** 0.8)]); }
  const skin = grow => { const L = [], R = []; pts.forEach(([x, y, r], i) => { const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, w = r + grow; L.push([x + dy / l * w, y - dx / l * w]); R.push([x - dy / l * w, y + dx / l * w]); }); g.beginPath(); [...L, ...R.reverse()].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
  g.lineJoin = 'round'; skin(5); g.fillStyle = '#12041f'; g.fill(); skin(0); const m = g.createLinearGradient(bx - size * 0.9, 0, bx, 0); m.addColorStop(0, '#b06bf0'); m.addColorStop(0.5, '#7a2fb0'); m.addColorStop(1, '#3a1060'); g.fillStyle = m; g.fill();
  g.save(); g.clip(); g.globalAlpha = 0.5; g.strokeStyle = '#dba8ff'; g.lineWidth = size * 0.03; g.beginPath(); pts.forEach(([x, y, r], i) => (i ? g.lineTo(x - r * 0.5, y - r * 0.35) : g.moveTo(x, y))); g.stroke(); g.restore(); g.globalAlpha = 1;
  for (let i = 3; i < pts.length - 1; i += 2) { const [x, y, r] = pts[i]; for (const [k, c] of [[0.32, '#ffd6f2'], [0.16, '#b45a9a']]) { g.fillStyle = c; g.beginPath(); g.ellipse(x + r * 0.4, y + r * 0.34, r * k, r * k * 0.8, 0.6, 0, TAU); g.fill(); } }
}

function draw(now) {
  g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H); if (!sand) return;
  // Glowing surf running up the sand
  g.lineJoin = g.lineCap = 'round'; g.globalCompositeOperation = 'lighter';
  const swell = 6 + weather.storm * 8;
  for (const [o, w, c, a] of [[15, 12, '#3fe8e0', 0.16], [9, 5, '#3fe8e0', 0.42], [2, 2.4, '#e6fffd', 0.75]]) { trace(g, shoreline, i => o + Math.sin(now * 1.1 + i * 0.55) * swell * 0.6 + Math.sin(now * 0.7 - i * 0.23) * swell * 0.5); g.globalAlpha = a; g.strokeStyle = c; g.lineWidth = w; g.stroke(); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.drawImage(sand, 0, 0, W, H);
  lanterns().forEach((l, i) => drawLantern(l, now, i * 4));
  const order = [...marks.keys()].sort((a, b) => marks[a].y - marks[b].y);
  for (const i of order) drawMark(i, now);
  drawCrab(now);
  if (kraken && kraken.t < 0.5) drawKraken();
  drawChest(now);
  if (kraken && kraken.t >= 0.5) drawKraken();
  if (round && !busy && hover >= 0 && !marks[hover].open) { const m = marks[hover]; drawShovel(m.x + 22 * m.s, m.y - 12 * m.s - Math.abs(Math.sin(now * 4)) * 9, 0.8 * m.s * (cw / 140), 0.34); }
  if (shovel) { const m = marks[shovel.i], k = Math.abs(Math.sin(shovel.t * Math.PI / 0.17)); drawShovel(m.x + 10 * m.s, m.y + 8 * m.s - k * 40 * m.s, 0.95 * m.s * (cw / 140), 0.18 + k * 0.5); }
  for (const p of grit) { g.globalAlpha = 1 - clamp((p.t / p.life - 0.6) / 0.4); g.fillStyle = p.color; g.beginPath(); g.arc(p.x, p.y, p.size / 2, 0, TAU); g.fill(); } g.globalAlpha = 1;
  if (skull) { const m = marks[skull.i], k = ease.outBack(clamp(skull.t / 0.35)), z = cw * (phone ? 1.5 : 1.25) * k, y = m.y - z * 0.72 - Math.sin(skull.t * 15) * 5; g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.9 * skull.a; const q = z * 3; g.drawImage(fx.glowSprite('#3fe8a0'), m.x - q / 2, y - q / 2, q, q); g.globalCompositeOperation = 'source-over'; sprite('skull', m.x, y, z, Math.sin(skull.t * 15) * 0.08, skull.a); }
  for (const f of flying) { const id = f.id; sprite(id, f.x, f.y, f.size, f.rot, f.alpha ?? 1, f.glow ?? 0); if (f.tag) { g.font = `${f.tagSize}px "Lalezar Tabular"`; const left = f.x > W * (phone ? 0.6 : 0.56), tx = f.x + f.size * (left ? -0.58 : 0.58); g.textAlign = left ? 'right' : 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = 'rgba(2,20,28,.9)'; g.strokeText(f.tag, tx, f.y); g.fillStyle = f.color; g.fillText(f.tag, tx, f.y); } }
  if (ball) { const k = ball.t / 0.62, s = ship(), x = lerp(s.x, box.x, k), y = lerp(s.y, box.y - box.w * 0.4, k) - Math.sin(k * Math.PI) * H * 0.12, r = lerp(3, 17, k); g.fillStyle = '#05070c'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.fillStyle = 'rgba(200,220,240,.5)'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.35, r * 0.32, 0, TAU); g.fill(); if (!calm()) fx.emit('smoke', { x, y, size: r * 2, end: r * 5, life: 0.5, alpha: 0.4, color: '#8a94a8' }); }
}

onFrame((dt, now) => {
  for (const m of marks) { m.open = lerp(m.open, m.dug ? 1 : 0, 1 - Math.exp(-dt * (m.dug ? 20 : 12))); if (m.wait > 0) m.wait -= dt; else m.ghost = lerp(m.ghost, m.show ? 1 : 0, 1 - Math.exp(-dt * 11)); }
  for (let i = grit.length - 1; i >= 0; i--) { const p = grit[i]; p.t += dt; if (p.t >= p.life) { grit[i] = grit[grit.length - 1]; grit.pop(); continue; } p.vy += 1500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.y > p.floor && p.vy > 0) { p.y = p.floor; p.vy *= -0.18; p.vx *= 0.4; } }
  for (const p of pile) p.spring.step(dt);
  if (shovel) shovel.t += dt; if (skull) skull.t += dt; if (kraken) kraken.t += dt; if (ball) ball.t += dt;
  if (crab.t > 0) { crab.t -= dt; crab.x += (crab.to - crab.x) * (1 - Math.exp(-dt * 2.2)); } else if (Math.random() < dt * 0.35) { crab.to = rand(0.04, 0.96); crab.dir = Math.sign(crab.to - crab.x); crab.t = rand(0.8, 1.8); crab.y = phone ? 0.97 : 0.97; }
  weather.storm = lerp(weather.storm, STORM[tide], 1 - Math.exp(-dt * 1.6)); weather.guns = Math.max(0, weather.guns - dt * 3.2); weather.curse = lerp(weather.curse, skull ? 1 : 0, 1 - Math.exp(-dt * (skull ? 9 : 2.6)));
  scene.snap = true; scene.params = [weather.storm, weather.sail, weather.guns, weather.curse];
  scene.energy = clamp(pile.length * 0.03 + weather.guns * 0.4, 0, 0.6);
  draw(now);
});

// ---------------------------------------------------------------------------
// Marks as buttons
// ---------------------------------------------------------------------------

function makeSpots() {
  spotBox.replaceChildren(...Array.from({ length: SPOTS }, (_, i) => {
    const b = el('button', { 'data-keys': true, 'aria-label': `Spot ${i + 1}` });
    b.addEventListener('click', e => dig(i).then(() => { if (e.detail === 0 && round) near(i)?.focus(); }));      // from the keyboard, step on to the next mark
    for (const [t, v] of [['pointerenter', i], ['focus', i], ['pointerleave', -1], ['blur', -1]]) b.addEventListener(t, () => { if (v >= 0 && v !== hover && round && !busy) sound.tone(240 + (i % cols) * 24, { type: 'triangle', dur: 0.04, vol: 0.05 }); hover = v; });
    return b;
  }));
}
const near = i => [...marks.keys()].filter(k => !marks[k].dug).sort((a, b) => Math.hypot(marks[a].x - marks[i].x, marks[a].y - marks[i].y) - Math.hypot(marks[b].x - marks[i].x, marks[b].y - marks[i].y)).map(k => spotBox.children[k])[0];
function placeSpots(o = stage.getBoundingClientRect()) { [...spotBox.children].forEach((b, i) => { const m = marks[i], w = cw * 0.94 * m.s, h = w * (phone ? 0.86 : 0.62); b.style.width = `${w}px`; b.style.height = `${h}px`; b.style.transform = `translate(${m.x - w / 2 - o.left}px,${m.y - h / 2 - o.top}px)`; b.disabled = !!m.dug; }); }

// ---------------------------------------------------------------------------
// Playing
// ---------------------------------------------------------------------------

const wipe = () => { marks.forEach(m => Object.assign(m, { dug: false, show: false, kind: null, wait: 0 })); pile = []; flying = []; Object.assign(chest, { x: 0, y: 0, r: 0, a: 1 }); skull = kraken = ball = null; [...spotBox.children].forEach((b, i) => { b.disabled = false; b.setAttribute('aria-label', `Spot ${i + 1}`); }); };

async function begin() {
  if (busy) return;
  if (bet.value > hud.shown) { refused({ short: true }); return; }
  busy = true; sound.press(); sound.whoosh(true, 0.5); surf();
  hud.playing++; hud.spend(bet.value); meter.clear(); meter.say(''); wipe(); go.enable(false);
  stage.classList.remove('settled'); purse.classList.remove('lost'); anchor();
  const r = await post('/api/play/cove/start', { bet: bet.value, tide });
  if (!r.ok) { busy = false; hud.playing--; hud.spend(-bet.value); paint(); if (r.open) resume(r.open); else refused(r); return; }
  arm(r); marks.forEach((m, i) => { if (!calm() && i % 3 === 0) setTimeout(() => fx.emit('star', { x: m.x, y: m.y - 6, size: 30, life: 0.6, color: '#3fe8e0', seed: rand(9) }), m.y * 0.5); });
  busy = false; paint();
}
function arm(r) { round = r.round; view = r; stage.classList.add('live'); bet.lock(true); show(r.pay); sum.innerHTML = r.finds.length ? '' : 'Your bet goes ashore at 0.97×'; meter.say('Pick any mark'); paint(); }
const heat = v => (v >= 10 ? '#ff7a59' : v >= 4 ? '#ffb52e' : '#3fe8e0');
function show(v) { hold.textContent = fmtX2(v); purse.style.setProperty('--heat', heat(v)); }

async function dig(i) {
  if (!round || busy || marks[i].dug) return;
  busy = true; hover = -1; go.enable(false); const m = marks[i]; if (!pile.length) sum.innerHTML = '';
  shovel = { i, t: 0 }; sound.dig(); spray(m.x, m.y, 16, m.s);
  const asked = post('/api/play/cove/dig', { round, spot: i }); let r = null; asked.then(v => { r = v; });
  await wait(quick(200)); spray(m.x, m.y, 20, m.s); sound.dig(); await wait(quick(150)); while (!r) { await wait(120); spray(m.x, m.y, 10, m.s); sound.dig(); }
  shovel = null;
  if (!r.ok) { busy = false; paint(); refused(r); return; }
  m.dug = true; spotBox.children[i].disabled = true;
  if (r.over && r.hit != null) { await cursed(i, r); return; }
  const item = TREASURES[r.kind]; m.kind = r.kind; spotBox.children[i].setAttribute('aria-label', `Spot ${i + 1}: ${item.name}`);
  await found(m, item, r);
  if (r.over) { await aboard(r, true); return; }
  view = r; busy = false; paint(); meter.say(`${item.name}. ${fmtX2(r.pay)} if you haul it aboard now.`);
}

async function found(m, item, r) {
  const v = item.value, rank = [1.1, 1.25, 1.5, 2, 3, 5, 10].filter(x => v >= x).length, color = GLOW[item.id], size = cw * (phone ? 0.86 : 0.62) * (1 + rank * 0.07);
  spray(m.x, m.y, 26 + rank * 6, m.s * 1.15); fx.ring(m.x, m.y, { end: cw * (0.8 + rank * 0.28), width: 8 + rank * 2, color, squash: 0.55 });
  fx.burst(m.x, m.y - 20, { n: 10 + rank * 9, kinds: ['star', 'spark', 'glow'], colors: [color, '#ffffff'], speed: [60, 260 + rank * 90], g: 220 });
  chime(rank); pulse(0.2 + rank * 0.1); if (rank >= 4) fx.shake(0.12 + rank * 0.06); if (rank >= 6) { hitStop(80); fx.confetti(rank * 18); sound.fanfare(rank - 4); fx.flash(color, 0.2, 380); }
  const f = { id: item.id, x: m.x, y: m.y, size, rot: 0, glow: 1, tag: fmtX(v).replace('×', '').replace(/^/, '×'), tagSize: clamp(size * 0.62, 30, 84), color: '#fff3c4' }; flying.push(f);
  const top = m.y - size * 0.95;
  await tween(quick(330 + rank * 40), k => { f.size = size * lerp(0.2, 1, k); f.y = lerp(m.y, top, k); f.rot = (1 - k) * 2.2; }, ease.outBack);
  if (rank >= 3) await wait(quick(rank * 70));
  // Off to the chest; the sum lands as the treasure does
  const n = pile.length, s = slot(n), to = { x: box.x + s.x, y: box.y + s.y }, from = { x: f.x, y: f.y }; f.tag = null;
  const before = r.before; sum.style.setProperty('--c', color); sum.innerHTML = `${before.toFixed(2)} <i>× ${v}</i>`;
  await tween(quick(360), k => { f.x = lerp(from.x, to.x, k); f.y = lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * (phone ? 70 : 130); f.size = lerp(size, box.w * 0.27, k); f.rot = k * 3; }, ease.inOut);
  drop(f);
  const p = { n, kind: r.kind, spring: new Spring(-26, 300, 11) }; pile.push(p); pile.slice(-7, -1).forEach(q => q.spring.kick(-90));
  sound.coin(n % 12); sound.noise({ dur: 0.07, vol: 0.14, f: 2400, q: 1.4 }); fx.burst(to.x, to.y, { n: 10, kinds: ['star', 'spark'], colors: ['#ffc940', '#fff3c4'], speed: [40, 240], g: 300 });
  sum.innerHTML = `${before.toFixed(2)} <i>× ${v}</i> = ${r.pay.toFixed(2)}`; purse.classList.remove('bump'); void purse.offsetWidth; purse.classList.add('bump');
  tween(quick(300), k => show(lerp(before, r.pay, k))).then(() => show(r.pay)); sound.score.lift = clamp(r.pay / 6);
  m.show = true;
}
function chime(rank) { const root = 392 * 2 ** (Math.min(12, pile.length) / 24); sound.bell(root, { dur: 0.8, vol: 0.15, wet: 0.45 }); sound.bell(root * 1.5, { at: 0.06, dur: 0.9, vol: 0.11, ratio: 3.5, wet: 0.5 }); if (rank >= 3) sound.win(rank - 1); if (rank >= 7) { sound.tone(55, { dur: 1.6, vol: 0.5, to: 34, wet: 0.5 }); sound.genie(); } }

// ---- A skull: the haul goes, one of three ways ----

async function cursed(i, r) {
  const m = marks[i], had = pile.length, way = had ? pick(['hole', 'kraken', 'cannon']) : 'none';
  m.kind = -1; skull = { i, t: 0, a: 1 };
  spray(m.x, m.y, 40, m.s * 1.3, ['#3fe8a0', '#b9ffe0', '#7a5a34', '#4a3420']); fx.ring(m.x, m.y, { end: cw * 2.4, width: 20, color: '#3fe8a0', squash: 0.6 }); hitStop(60); fx.shake(0.45);
  for (let k = 0; k < 5; k++) { sound.tone(210 - k * 16, { type: 'sawtooth', at: k * 0.11, dur: 0.1, vol: 0.13, to: 150 - k * 14, lp: 900, wet: 0.5 }); sound.noise({ at: k * 0.11, dur: 0.07, vol: 0.09, f: 620, q: 2, wet: 0.4 }); }
  sound.tone(62, { dur: 1.1, vol: 0.4, to: 38, wet: 0.5 }); purse.classList.add('lost'); sum.innerHTML = '';
  meter.say(had ? `A skull. ${fmtX2(r.lost)} gone.` : 'A skull on the first dig');
  hud.playing--; hud.settle(r.state); announce(r.events);
  await wait(quick(had ? 420 : 560));
  if (way === 'hole') {                                               // the sand takes it back
    const loot = pile; pile = []; sound.noise({ dur: 0.9, vol: 0.3, f: 300, fTo: 1800, q: 0.8, attack: 0.3 });
    loot.forEach((p, k) => { const s = slot(p.n), a = { x: box.x + s.x, y: box.y + s.y }, f = { id: TREASURES[p.kind].id, ...a, size: box.w * 0.27, rot: 0 }; flying.push(f); setTimeout(() => tween(quick(520), q => { const c = 1 - q, w = Math.sin(q * 9) * 46 * c; f.x = lerp(a.x, m.x, q) + w; f.y = lerp(a.y, m.y, q) - Math.sin(q * Math.PI) * 120; f.size = box.w * 0.27 * (1 - q * 0.8); f.rot = q * 9; }, ease.inQuad).then(() => { drop(f); spray(m.x, m.y, 5, m.s); sound.tone(500 - k * 18, { dur: 0.06, vol: 0.08, to: 180 }); }), k * 34); });
    await wait(quick(560 + loot.length * 34));
  }
  if (way === 'kraken') {                                             // the sea does
    kraken = { t: 0 }; sound.tone(48, { type: 'sawtooth', dur: 1.5, vol: 0.3, to: 30, lp: 260, wet: 0.5 }); sound.noise({ dur: 1.2, vol: 0.3, type: 'lowpass', f: 700, fTo: 160, wet: 0.3 });
    while (kraken.t < 0.52) await wait(16); fx.shake(0.7); sound.boom(0.7); spray(box.x, box.y, 40, 1.2); fx.ring(box.x, box.y - 20, { end: box.w * 1.4, width: 20, color: '#c98bff', squash: 0.5 }); pile.forEach(p => p.spring.kick(-rand(300, 620)));
    const t = tween(560, k => { chest.x = k * k * box.w * 0.95; chest.y = k * k * 120; chest.r = k * 0.5; chest.a = 1 - clamp((k - 0.7) / 0.3); }, ease.inQuad); await t; pile = [];
  }
  if (way === 'cannon') {                                             // or the ship's own guns
    weather.guns = 1; sound.boom(0.5); const s = ship(); fx.burst(s.x, s.y, { n: 14, kinds: ['glow', 'spark'], colors: ['#ffb52e', '#fff3c4'], speed: [40, 300] }); ball = { t: 0 }; sound.tone(1500, { dur: 0.6, vol: 0.1, to: 420 });
    while (ball.t < 0.62) await wait(16); ball = null; const c = { x: box.x, y: box.y - box.w * 0.35 }; sound.boom(1.1); hitStop(60); fx.shake(0.9); fx.flash('#ff9a4a', 0.3, 400); fx.ring(c.x, c.y, { end: box.w * 2, width: 32, color: '#ffd9a0' });
    fx.burst(c.x, c.y, { n: 60, kinds: ['spark', 'glow'], colors: ['#fff3c4', '#ffb52e', '#ff6a1e'], speed: [200, 1000], g: 500 }); fx.burst(c.x, c.y, { n: 26, kinds: ['shard'], colors: ['#7a3f16', '#a8622a', '#ffc940'], speed: [200, 800], g: 1100, size: [6, 16], life: [0.8, 1.6] }); spray(box.x, box.y, 50, 1.5);
    pile.forEach(p => { const sl = slot(p.n), f = { id: TREASURES[p.kind].id, x: box.x + sl.x, y: box.y + sl.y, size: box.w * 0.27, rot: 0 }, vx = rand(-560, 560), vy = rand(-900, -350); flying.push(f); const x = f.x, y = f.y; tween(900, (q, k) => { const t = k * 0.9; f.x = x + vx * t; f.y = y + vy * t + 900 * t * t; f.rot = k * 12; f.alpha = 1 - clamp((k - 0.7) / 0.3); }, ease.linear).then(() => drop(f)); }); pile = []; chest.a = 0;
    for (let k = 0; k < 10; k++) fx.emit('smoke', { x: c.x + rand(-40, 40), y: c.y + rand(-30, 30), vx: rand(-90, 90), vy: rand(-150, -20), drag: 1.2, size: 60, end: 240, life: rand(0.8, 1.7), alpha: 0.5, color: pick(['#3a3038', '#5a4a44']) }); await wait(quick(420));
  }
  tween(260, k => { if (skull) skull.a = 1 - k; }).then(() => { skull = null; m.show = true; }); kraken = null;
  reveal(r, i); finish();
}

// ---- Home with it ----

let voyage = 0;
function anchor() { voyage++; if (weather.sail > 0.02) { const mine = voyage; weather.sail = 1; tween(420, k => { if (voyage === mine) weather.sail = 1 + k; }).then(() => { if (voyage === mine) weather.sail = 0; }); } }
/** Three guns, then away. Resolves once the guns have fired; the sailing looks after itself. */
async function salute() {
  const mine = ++voyage, s = ship();
  for (let k = 0; k < 3; k++) {
    weather.guns = 1; sound.boom(0.55); fx.shake(0.16); fx.burst(s.x - s.s * 0.02, s.y + s.s * 0.03, { n: 12, kinds: ['glow', 'spark'], colors: ['#ffb52e', '#fff3c4'], speed: [40, 260] });
    if (!calm()) for (let q = 0; q < 4; q++) fx.emit('smoke', { x: s.x + rand(-0.12, 0.1) * s.s, y: s.y + s.s * 0.03, vx: rand(-60, 10), vy: rand(-30, 6), size: 20, end: 120, life: rand(0.8, 1.6), alpha: 0.5, color: '#b9c6d6' });
    await wait(quick(230));
  }
  (async () => {
    const own = fn => k => { if (voyage === mine) weather.sail = fn(k); };
    await tween(2100, own(k => k), ease.inQuad); await wait(500); await tween(900, own(k => 1 + k)); if (voyage === mine) weather.sail = 0;
  })();
}
async function aboard(r, whole) {
  busy = true; go.enable(false); const s = ship(), loot = pile; sound.cheer(whole || r.pay >= 5);
  meter.say(r.full ? (r.pay >= FULL ? `The hold is full at ${fmtX2(r.pay)}` : 'Every mark on the beach') : `${r.finds.length} ${r.finds.length > 1 ? 'treasures' : 'treasure'} aboard at ${fmtX2(r.pay)}`);
  loot.slice().reverse().forEach((p, k) => setTimeout(() => {
    const sl = slot(p.n), a = { x: box.x + sl.x, y: box.y + sl.y }, f = { id: TREASURES[p.kind].id, ...a, size: box.w * 0.27, rot: 0, glow: 0.6 }; pile = pile.filter(q => q !== p); flying.push(f);
    tween(quick(520), q => { f.x = lerp(a.x, s.x, q); f.y = lerp(a.y, s.y, q) - Math.sin(q * Math.PI) * H * 0.13; f.size = box.w * lerp(0.27, 0.07, q); f.rot = q * 7; }, ease.inOut).then(() => { drop(f); sound.coin(k); fx.burst(s.x, s.y, { n: 4, kinds: ['star'], colors: ['#ffc940', '#ffffff'], speed: [20, 130], g: 0 }); });
  }, k * quick(Math.min(60, 620 / loot.length))));
  await wait(quick(Math.min(620, loot.length * 60) + 420));
  await salute(); await celebrate({ payout: r.payout, stake: r.bet, from: s, quick: true });
  hud.playing--; hud.settle(r.state); announce(r.events); reveal(r); finish();
}
function reveal(r, from = -1) { const o = from >= 0 ? marks[from] : { x: box.x, y: box.y }; r.sand.forEach((k, i) => { const m = marks[i]; if (i === from) return; m.kind = k; m.wait = m.dug ? 0 : Math.hypot(m.x - o.x, m.y - o.y) * 0.0006; m.show = true; }); }
function finish() { round = null; view = null; stage.classList.remove('live'); stage.classList.add('settled'); sound.score.lift = 0; bet.lock(false); busy = false; paint(); checkBroke();
  if (chest.a < 1) { const mine = ++tideTurn; wait(900).then(() => { if (mine === tideTurn && !round) { Object.assign(chest, { x: 0, y: 0, r: 0 }); tween(500, k => { if (!round) chest.a = k; }); } }); }
}
let tideTurn = 0;

async function press() {
  if (busy) return;
  if (!round) { begin(); return; }
  if (!view.finds.length) return;
  busy = true; sound.press(); go.enable(false);
  const r = await post('/api/play/cove/cashout', { round });
  if (!r.ok) { busy = false; refused(r); paint(); return; }
  aboard(r, false);
}

let sea = null;
function surf() { if (sea || !sound.on) return; sea = sound.hold((c, out, hiss) => { const n = c.createBufferSource(), f = c.createBiquadFilter(), a = c.createGain(), l = c.createOscillator(), d = c.createGain(); n.buffer = hiss; n.loop = true; f.type = 'lowpass'; f.frequency.value = 520; a.gain.value = 0.5; l.frequency.value = 0.11; d.gain.value = 0.42; l.connect(d).connect(a.gain); n.connect(f).connect(a).connect(out); return { nodes: [n, l], vol: 0.11, attack: 1.2 }; }); }

// ---------------------------------------------------------------------------
// Readouts
// ---------------------------------------------------------------------------

function paint() {
  $$('#tides button').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.v === tide)); b.lastElementChild.textContent = pct(tides[b.dataset.v].safe, 0); });
  $('#worth').replaceChildren(...TREASURES.map((t, i) => el('li', { class: tides[tide].odds[i] ? '' : 'none', html: `<img src="/static/img/cove/${t.id}.svg" alt="${t.name}"><b>×${t.value}</b><small>${tides[tide].odds[i] ? `${Math.round(tides[tide].odds[i] * 1000) / 10}%` : 'none'}</small>` })));
  if (round) { const n = view.finds.length; go.mode(n > 0); go.enable(n > 0 && !busy); go.label(n ? 'Haul aboard' : 'Pick a mark', n ? `${icon('chip')}<span>${fmt(view.payout)}</span>` : ''); }
  else { go.mode(false); go.enable(!busy); go.label('Go ashore', '', icon('anchor')); }
}
function setTide(v) { if (round || busy) return; tide = v; prefs.set('cove', v); sound.noise({ dur: 0.9, vol: 0.2, type: 'lowpass', f: 300 + STORM[v] * 900, attack: 0.3, wet: 0.3 }); paint(); meter.say(`${pct(tides[v].safe, 0)} of marks hide treasure, the rest hide skulls.`); }
function resume(open) {
  hud.playing++; tide = open.tide; wipe(); stage.classList.remove('settled');
  open.dug.forEach((i, k) => { Object.assign(marks[i], { dug: true, open: 1, kind: open.finds[k], show: true, ghost: 1 }); pile.push({ n: k, kind: open.finds[k], spring: new Spring(0, 300, 11) }); });
  arm(open); placeSpots(); paint(); if (open.finds.length) meter.say(`${fmtX2(open.pay)} if you haul it aboard now.`);
}

start(boot.world, { game: boot.game, onPress: press });
scene.fps = 60;
toggle('Turbo', { on: turbo(), change: v => prefs.set('turbo', v), title: 'Quicker digs' });
$('#toggles').append(el('button', { class: 'led', title: 'Dig a random mark', onclick: () => { if (!round) press(); else if (!busy) { const left = [...marks.keys()].filter(i => !marks[i].dug); if (left.length) dig(pick(left)); } } }, 'Random mark'));
$$('#tides button').forEach(b => b.addEventListener('click', () => { if (b.dataset.v !== tide) setTide(b.dataset.v); else sound.click(); }));
spotBox.addEventListener('keydown', e => {
  const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key], i = [...spotBox.children].indexOf(document.activeElement); if (!d || i < 0) return;
  e.preventDefault(); for (let k = i + d; k >= 0 && k < SPOTS; k += d) if (!marks[k].dug) { spotBox.children[k].focus(); break; }
});
addEventListener('keydown', e => { if (round && e.key.startsWith('Arrow') && !spotBox.contains(document.activeElement) && !e.target.closest('input, dialog')) { e.preventDefault(); spotBox.querySelector('button:not([disabled])')?.focus(); } });
await Promise.all([...TREASURES.map(t => load(t.id)), ...['skull', 'chest_back', 'chest_front'].map(load), document.fonts.load('40px "Lalezar Tabular"'), document.fonts.load('40px "Logo cove"', "Pirate's Cove")]);
makeSpots(); layout(); paint(); weather.storm = STORM[tide];
new ResizeObserver(layout).observe(space); addEventListener('resize', layout);
if (boot.open) resume(boot.open); else meter.say('Treasure multiplies. A skull takes it all.');

setOdds("How Pirate's Cove pays", () => `
  <p>Your bet goes ashore at ${RETURN}×. Every treasure multiplies the haul by its own number, and a skull takes it all. What lies under each mark is drawn on its own before the first dig, so every dig has the same odds, and the whole beach is shown when the round ends.</p>
  <table><tr><th>Find</th><th>Haul</th><th>Calm</th><th>Rough</th><th>Storm</th></tr>${TREASURES.map((t, i) => `<tr><td>${t.name}</td><td>×${t.value}</td>${['calm', 'rough', 'storm'].map(k => `<td>${tides[k].odds[i] ? pct(tides[k].odds[i]) : '-'}</td>`).join('')}</tr>`).join('')}<tr><td>Skull</td><td>0</td>${['calm', 'rough', 'storm'].map(k => `<td>${pct(1 - tides[k].safe, 0)}</td>`).join('')}</tr></table>
  <p>The odds balance exactly: on average a dig leaves the haul worth what it was. Wherever you stop, the game returns about ${pct(RETURN, 0)} of what's bet over the long run. At ${fmt(FULL)}× or more the haul comes aboard by itself and pays in full, so one haul can pay at most ${fmt(FULL * TREASURES.at(-1).value)}×.</p>`);
stage.append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Odds`, style: 'right:18px;top:0' }));
