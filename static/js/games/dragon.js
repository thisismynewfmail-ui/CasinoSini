// Dragon's Hoard. Real strips on springs, lines that pay from both ends, coins with
// values on them, and three breaths when six of them wake the dragon.
import { $, $$, boot, el, icon, fmt, fmtX, rand, pick, clamp, lerp, TAU, prefs, calm, pct } from '../core/util.js';
import { onFrame, wait, ease, hitStop, clock } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, hud, bet, go, meter, toggle, celebrate, bigWin, announce, refused, setOdds, openOdds, checkBroke, scene, pulse, post } from '../core/shell.js';
import { AutoPlay, Drum, act, exact, flourish, loadArt, makeSprites, offscreen, pour, tally } from '../core/reels.js';
import { Beast } from './dragon-beast.js';

const { strips, lines: LINES, pays, wake: WAKE, hoard: HOARD, odds } = boot.rules;
const COLS = 5, ROWS = 3, CELLS = 15, N = strips[0].length;
const IDS = [...Object.keys(pays), 'wild', 'coin1', 'coin2', 'coin3', 'coin4'];
const GLOW = { goblet: '#ff6a78', ring: '#3dff9a', dagger: '#7fb2ff', horn: '#ffc27a', shield: '#35d8e8', helm: '#a98bff', crown: '#ffd25a', egg: '#ff6a3a', wild: '#ffb02e', coin1: '#ffa066', coin2: '#ffd25a', coin3: '#ff4a6e', coin4: '#ff8a2e' };
const STYLE = { goblet: 'drip', ring: 'gleam', dagger: 'slash', horn: 'blow', shield: 'shock', helm: 'beat', crown: 'gleam', egg: 'fire', wild: 'fire' };
const NAME = { goblet: 'Goblet', ring: 'Ring', dagger: 'Dagger', horn: 'Horn', shield: 'Shield', helm: 'Helm', crown: 'Crown', egg: 'Dragon egg', wild: "Dragon's eye" };
const LINE_COLORS = ['#ffb02e', '#ff5a3c', '#3dff9a', '#5fb8ff', '#ff6fd0', '#ffe27a', '#35d8e8', '#b78aff', '#ff8a5c', '#9dff5a'];
const grade = v => `coin${v >= 50 ? 4 : v >= 10 ? 3 : v >= 2 ? 2 : 1}`;

// ---- The machine ----

const box = $('#machine'), canvas = $('#reels'), g = canvas.getContext('2d'), lair = $('#lair');
let D = 1, W = 0, H = 0, cw = 0, ch = 0, rx = 0, ry = 0, edge = 0, crown = 0, frame = null, cracks = null, images = {}, sprites = {};
const beast = new Beast($('#beast'));
const reels = Array.from({ length: COLS }, (_, c) => new Drum(c, N));
const worth = Array.from({ length: COLS }, () => ({}));      // value of the coin at each place on the strip, for this spin
{ const coins = () => reels.reduce((n, d) => n + [0, 1, 2].filter(r => strips[d.c][(d.pos + r) % N] === 'coin').length, 0); while (coins() > 2) reels.forEach(d => { d.pos = Math.floor(rand(N)); }); }
let thrown = new Map(), held = new Map(), loose = new Map(), mode = 'reels', stake = 10;

function layout() {
  const bw = box.clientWidth, bh = box.clientHeight, small = innerWidth <= 900;
  if (!bw || !bh) return;
  D = Math.min(2, devicePixelRatio || 1);
  edge = clamp(bw * 0.030, 12, 28);
  const room = bh * (small ? 0.40 : 0.265);
  let w = (bw - edge * 2 - 4) / COLS, h = (bh - edge * 2 - room) / ROWS;
  h = Math.min(h, w * 1.08); w = Math.min(w, h * 1.16);
  cw = w; ch = h; crown = clamp(Math.min(room * 0.62, w * 0.62), 36, 98); rx = edge; ry = edge + crown;
  W = cw * COLS + edge * 2; H = ch * ROWS + edge * 2 + crown;
  canvas.width = W * D; canvas.height = H * D; canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
  const spare = bh - H, size = small ? Math.min(innerWidth * 0.80, (spare + crown * 0.2) / 0.64) : Math.min(bw * 0.52, (spare + crown) * 1.85), low = small ? Math.max(0, (spare - size * 0.64) * 0.6) : 6;
  canvas.style.bottom = `${low}px`;
  sprites = makeSprites(images, Math.min(cw * 0.96, ch * 0.98) * D, GLOW);
  makeFrame(small);
  $('#feature').style.top = `${bh - low - edge * 0.5}px`;
  const r = box.getBoundingClientRect(), left = r.left + (bw - W) / 2, top = r.top + bh - low - H;
  beast.settle(small ? { x: left + W * 0.5 + size * 0.14, y: top + crown * 0.16 - size * 0.235, size, base: { x: innerWidth + size * 0.18, y: top - size * 0.10 } }
    : { x: left + W - size * 0.05, y: top + crown + edge - size * 0.185, size, base: { x: Math.min(innerWidth - size * 0.20, left + W + size * 0.42), y: innerHeight + 30 } });
}

function makeFrame(small) {
  frame = offscreen(W * D, H * D);
  const q = frame.getContext('2d'); q.scale(D, D);
  const x = rx, y = ry, w = cw * COLS, h = ch * ROWS, ring = (o, i) => { q.beginPath(); q.roundRect(x - o, y - o, w + o * 2, h + o * 2, edge * 0.8); q.roundRect(x - i, y - i, w + i * 2, h + i * 2, 8); };
  const stone = q.createLinearGradient(0, y - edge, W, y + h + edge); [[0, '#6a4b48'], [0.2, '#2f2022'], [0.45, '#513a38'], [0.7, '#1d1214'], [1, '#4a3331']].forEach(([o, c]) => stone.addColorStop(o, c));
  q.shadowColor = 'rgba(0,0,0,.8)'; q.shadowBlur = 34; q.shadowOffsetY = 12; ring(edge, 0); q.fillStyle = '#140a0b'; q.fill('evenodd'); q.shadowColor = 'transparent'; q.fillStyle = stone; ring(edge, 0); q.fill('evenodd');
  q.save(); ring(edge, 0); q.clip('evenodd');
  for (let i = 0; i < 900; i++) { q.fillStyle = Math.random() < 0.5 ? 'rgba(255,210,190,.07)' : 'rgba(0,0,0,.16)'; q.beginPath(); q.ellipse(rand(W), rand(ry - edge, H), rand(0.6, 3.4), rand(0.5, 2), rand(3), 0, TAU); q.fill(); }
  q.restore();
  cracks = new Path2D();
  for (let i = 0; i < 20; i++) {
    const side = i % 4, along = rand(0.08, 0.92); let px = side < 2 ? x + w * along : side === 2 ? x - edge * 0.5 : x + w + edge * 0.5, py = side === 0 ? y - edge * 0.5 : side === 1 ? y + h + edge * 0.5 : y + h * along;
    cracks.moveTo(px, py); for (let k = 0; k < 6; k++) { px += side < 2 ? rand(4, 13) : rand(-0.3, 0.3) * edge; py += side < 2 ? rand(-0.3, 0.3) * edge : rand(4, 13); cracks.lineTo(px, py); }
  }
  const gold = q.createLinearGradient(0, y, W, y + h); [[0, '#fff3c4'], [0.2, '#f2a024'], [0.45, '#8c4704'], [0.6, '#ffe08a'], [0.85, '#b9650b'], [1, '#ffd45f']].forEach(([o, c]) => gold.addColorStop(o, c));
  q.lineWidth = Math.max(3, edge * 0.20); q.strokeStyle = '#1a0c04'; q.beginPath(); q.roundRect(x - 2, y - 2, w + 4, h + 4, 8); q.stroke(); q.lineWidth = Math.max(2, edge * 0.14); q.strokeStyle = gold; q.stroke();
  q.lineWidth = 1.6; q.strokeStyle = 'rgba(255,214,186,.35)'; q.beginPath(); q.roundRect(x - edge + 1.5, y - edge + 1.5, w + edge * 2 - 3, h + edge * 2 - 3, edge * 0.8); q.stroke();
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {                 // corner plates
    const cx = sx < 0 ? x : x + w, cy = sy < 0 ? y : y + h, s = edge * 1.5;
    q.save(); q.translate(cx, cy); q.scale(sx, sy); q.fillStyle = '#1a0c04'; q.beginPath(); q.moveTo(edge + 2, edge + 2); q.lineTo(-s * 1.1, edge + 2); q.lineTo(-s * 0.8, edge * 0.2); q.lineTo(edge * 0.2, edge * 0.1); q.lineTo(edge * 0.1, -s * 0.8); q.lineTo(edge + 2, -s * 1.1); q.closePath(); q.fill();
    q.fillStyle = gold; q.beginPath(); q.moveTo(edge, edge); q.lineTo(-s, edge); q.lineTo(-s * 0.74, edge * 0.34); q.lineTo(edge * 0.30, edge * 0.24); q.lineTo(edge * 0.24, -s * 0.74); q.lineTo(edge, -s); q.closePath(); q.fill();
    const rb = q.createRadialGradient(edge * 0.46, edge * 0.44, 0, edge * 0.58, edge * 0.58, edge * 0.36); rb.addColorStop(0, '#ffd0c8'); rb.addColorStop(0.4, '#ff3a2c'); rb.addColorStop(1, '#6d0610'); q.fillStyle = '#4a2002'; q.beginPath(); q.arc(edge * 0.58, edge * 0.58, edge * 0.38, 0, TAU); q.fill(); q.fillStyle = rb; q.beginPath(); q.arc(edge * 0.58, edge * 0.58, edge * 0.30, 0, TAU); q.fill(); q.restore();
  }
  // Coins drifted up against the foot of it
  const pile = images.coin2;
  if (pile) for (let i = 0; i < W / 9; i++) { const u = rand(-1, 1), px = W / 2 + Math.sign(u) * Math.abs(u) ** 0.55 * W * 0.5, s = edge * rand(0.5, 0.86), t = rand(0.35, 0.9); q.save(); q.translate(px, H - edge * rand(0.12, 0.42 + Math.abs(u) * 0.5)); q.rotate(rand(-0.5, 0.5)); q.scale(1, t); q.drawImage(pile, -s / 2, -s / 2, s, s); q.restore(); }
  // The name, on a slab
  const fs = crown * (small ? 0.78 : 0.86); q.font = `${fs}px "Logo dragon"`; const tw = Math.min(q.measureText("Dragon's Hoard").width, W * 0.92), lx = small ? W / 2 : Math.max(tw / 2 + fs * 0.5, W * 0.33), ly = crown * 0.52;
  const slab = k => { q.beginPath(); q.moveTo(lx - tw / 2 - fs * 0.34 - k, ly + fs * 0.66 + k); q.lineTo(lx - tw / 2 - fs * 0.44 - k, ly - fs * 0.24); q.lineTo(lx - tw / 2 - fs * 0.12, ly - fs * 0.56 - k); q.lineTo(lx + tw / 2 + fs * 0.20, ly - fs * 0.52 - k); q.lineTo(lx + tw / 2 + fs * 0.46 + k, ly - fs * 0.1); q.lineTo(lx + tw / 2 + fs * 0.32 + k, ly + fs * 0.66 + k); q.closePath(); };
  q.shadowColor = 'rgba(0,0,0,.7)'; q.shadowBlur = 16; q.shadowOffsetY = 6; slab(2); q.fillStyle = '#120809'; q.fill(); q.shadowColor = 'transparent'; slab(0); q.fillStyle = stone; q.fill(); q.lineWidth = 2; q.strokeStyle = gold; slab(-4); q.stroke();
  q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round'; const ink = q.createLinearGradient(0, ly - fs * 0.4, 0, ly + fs * 0.42); [[0, '#fffbe0'], [0.35, '#ffd45f'], [0.68, '#ff7a1e'], [1, '#c4200a']].forEach(([o, c]) => ink.addColorStop(o, c));
  q.shadowColor = '#ff5a1e'; q.shadowOffsetY = 0; q.shadowBlur = fs * 0.35 * D; q.lineWidth = fs * 0.15; q.strokeStyle = '#1f0604'; q.strokeText("Dragon's Hoard", lx, ly, W * 0.92); q.shadowColor = 'transparent'; q.fillStyle = ink; q.fillText("Dragon's Hoard", lx, ly, W * 0.92);
}

const cell = (c, r) => ({ x: rx + (c + 0.5) * cw, y: ry + (r + 0.5) * ch });
const onPage = (c, r) => { const b = canvas.getBoundingClientRect(), p = cell(c, r); return { x: b.left + p.x * b.width / W, y: b.top + p.y * b.height / H }; };
const spot = i => onPage(Math.floor(i / ROWS), i % ROWS);
const middle = () => { const b = canvas.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height * 0.58 }; };

// ---- Drawing ----

let winners = new Set(), shown = [], lineAt = 0, focus = -1, cycle = 0, dim = 0, wonAt = 0, spinning = false, hover = null;
const solo = { i: -1, t: -9, next: 1.5 };

function drawSymbol(id, x, y, { blur = 0, k = 1, rx: sx = 1, rot = 0, dx = 0, dy = 0, glow = 0, alpha = 1 } = {}) {
  const s = sprites[id];
  if (!s) return;
  const z = s.sharp.width / D;
  if (blur > 0.5) { const h = s.blur.height / D; g.globalAlpha = alpha; g.drawImage(s.blur, x - z / 2, y - h / 2, z, h); g.globalAlpha = 1; return; }
  g.save(); g.translate(x + dx * z, y + dy * z); if (rot) g.rotate(rot); g.scale(k * sx, k);
  if (glow > 0) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = glow * alpha; const q = s.glow.width / D; g.drawImage(s.glow, -q / 2, -q / 2, q, q); g.globalCompositeOperation = 'source-over'; }
  g.globalAlpha = alpha; g.drawImage(s.sharp, -z / 2, -z / 2, z, z); g.restore();
}

/** A coin with what it is worth on it, in chips. */
function drawCoin(v, x, y, { k = 1, glow = 0, alpha = 1, hot = 0, blur = 0 } = {}) {
  const id = v ? grade(v) : 'coin2', z = sprites[id] ? sprites[id].sharp.width / D * k : 0;
  drawSymbol(id, x, y, { k, glow, alpha, blur });
  if (v && blur <= 0.5) {
    const t = fmt(v * stake), fs = z * [0, 0.44, 0.42, 0.34, 0.27, 0.235, 0.20, 0.17][Math.min(7, t.length)];
    g.globalAlpha = alpha; g.font = `${fs}px "Lalezar Tabular"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = fs * 0.2; g.strokeStyle = 'rgba(40,10,2,.85)'; g.strokeText(t, x, y + fs * 0.06); g.fillStyle = v >= 50 ? '#ffe27a' : '#fffdf2'; g.fillText(t, x, y + fs * 0.06); g.globalAlpha = 1;
  }
  if (hot > 0.01) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = clamp(hot); g.drawImage(fx.glowSprite('#ffd15c'), x - z, y - z, z * 2, z * 2); g.globalAlpha = clamp(hot * 0.9); g.drawImage(fx.glowSprite('#ffffff'), x - z * 0.7, y - z * 0.7, z * 1.4, z * 1.4); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
}

function draw(dt, now) {
  if (!frame) return;
  g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
  const ww = cw * COLS, hh = ch * ROWS, up = beast.awake;
  g.save(); g.beginPath(); g.roundRect(rx - 2, ry - 2, ww + 4, hh + 4, 8);
  const back = g.createLinearGradient(0, ry, 0, ry + hh); back.addColorStop(0, '#120507'); back.addColorStop(0.55, up > 0.4 ? '#4a1208' : '#2c0c0c'); back.addColorStop(1, '#120406'); g.fillStyle = back; g.fill(); g.clip();
  if (mode === 'hoard') drawHoard(dt, now); else drawReels(now);
  const shade = g.createLinearGradient(0, ry, 0, ry + hh); const e = mode === 'hoard' ? 0.35 : 0.88;
  shade.addColorStop(0, `rgba(10,2,2,${e})`); shade.addColorStop(0.13, `rgba(10,2,2,${e * 0.18})`); shade.addColorStop(0.3, 'rgba(10,2,2,0)'); shade.addColorStop(0.7, 'rgba(10,2,2,0)'); shade.addColorStop(0.87, `rgba(10,2,2,${e * 0.18})`); shade.addColorStop(1, `rgba(10,2,2,${e})`); g.fillStyle = shade; g.fillRect(rx, ry, ww, hh);
  for (let c = 1; c < COLS; c++) { const x = rx + c * cw; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x - 3, ry, 6, hh); g.fillStyle = 'rgba(214,150,90,.8)'; g.fillRect(x - 1, ry, 2, hh); }
  if (mode === 'reels') drawLines(now);
  g.restore();
  g.drawImage(frame, 0, 0, W, H);
  g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';                     // lava in the cracks
  const hum = 0.35 + 0.15 * Math.sin(now * 1.7) + up * 0.5; for (const [w, a, c] of [[7, 0.16, '#ff4a0e'], [2.6, 0.75, '#ff8a2e'], [1, 0.9, '#fff0b0']]) { g.globalAlpha = a * hum; g.strokeStyle = c; g.lineWidth = w; g.stroke(cracks); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}

function drawReels(now) {
  for (const reel of reels) {
    const c = reel.c, x = rx + (c + 0.5) * cw;
    if (reel.hot > 0.01) { const a = reel.hot * (0.5 + 0.2 * Math.sin(now * 9)), f = g.createLinearGradient(x - cw / 2, 0, x + cw / 2, 0); f.addColorStop(0, `rgba(255,150,40,${a})`); f.addColorStop(0.5, `rgba(255,80,20,${a * 0.3})`); f.addColorStop(1, `rgba(255,150,40,${a})`); g.fillStyle = f; g.fillRect(x - cw / 2, ry, cw, ch * ROWS); }
    const blur = clamp((Math.abs(reel.v) - 9) / 10), base = Math.floor(reel.pos), resting = reel.mode === 'rest';
    for (let n = -1; n <= ROWS; n++) {
      const idx = ((base + n) % N + N) % N, y = ry + (base + n - reel.pos + 0.5) * ch, r = Math.round(base + n - reel.pos), i = c * ROWS + r, id = strips[c][idx];
      if (y < ry - ch * 0.7 || y > ry + ch * (ROWS + 0.7) || (resting && thrown.has(i))) continue;
      if (id === 'coin') { const known = worth[c][idx]; drawCoin(known, x, y, { blur, k: resting ? 1 + 0.02 * Math.sin(now * 3 + i) : 1, glow: resting && known ? 0.35 + 0.15 * Math.sin(now * 3 + i) : 0 }); continue; }
      if (resting && winners.has(i)) { const t = now - wonAt + c * 0.13, a = act(STYLE[id], t); drawSymbol(id, x, y, { ...a, glow: 0.8 + 0.2 * Math.sin(now * 6) }); flourish(g, STYLE[id], x, y, sprites[id].sharp.width / D, t, GLOW[id], sprites[id].sharp); }
      else if (resting && !winners.size && solo.i === i && now - solo.t < 1.15) { const t = now - solo.t; drawSymbol(id, x, y, { ...act(STYLE[id], t), glow: 0.5 * Math.sin(t / 1.15 * Math.PI) }); flourish(g, STYLE[id], x, y, sprites[id].sharp.width / D, t, GLOW[id], sprites[id].sharp); }
      else drawSymbol(id, x, y, { blur, alpha: resting ? 1 - dim * 0.68 : 1, k: resting && hover === i && !winners.size ? 1.09 : 1, glow: resting && hover === i && !winners.size ? 0.5 : 0 });
    }
  }
  for (const [i, t] of thrown) { t.t += clock.dt; const p = cell(Math.floor(i / ROWS), i % ROWS); g.fillStyle = 'rgba(40,10,6,.94)'; g.fillRect(p.x - cw / 2 + 3, p.y - ch / 2, cw - 6, ch); drawCoin(t.v, p.x, p.y, { k: 1 + 0.4 * Math.exp(-t.t * 8) * Math.cos(t.t * 20), glow: 0.5, hot: Math.exp(-t.t * 2.6) }); }
}

const FILL = [...Object.keys(pays), ...Object.keys(pays).slice(0, 6), 'coin2'];      // one coin in fifteen, near enough the real chance
function drawHoard(dt, now) {
  for (let i = 0; i < CELLS; i++) {
    const p = cell(Math.floor(i / ROWS), i % ROWS), z = Math.min(cw, ch) * 0.92, x0 = p.x - cw / 2, y0 = p.y - ch / 2, slot = loose.get(i), coin = held.get(i);
    const well = g.createRadialGradient(p.x, p.y + z * 0.06, z * 0.1, p.x, p.y, z * 0.52); well.addColorStop(0, '#2a0d08'); well.addColorStop(0.8, '#0d0303'); well.addColorStop(1, '#3a1a10'); g.fillStyle = well; g.beginPath(); g.arc(p.x, p.y, z * 0.48, 0, TAU); g.fill(); g.lineWidth = 2; g.strokeStyle = 'rgba(214,130,80,.35)'; g.stroke();
    if (slot) {
      slot.pos += slot.v * dt; g.save(); g.beginPath(); g.rect(x0 + 3, y0 + 2, cw - 6, ch - 4); g.clip();
      const b = Math.floor(slot.pos), f = slot.pos - b; for (let k = -1; k <= 1; k++) drawSymbol(FILL[((b - k) % FILL.length + FILL.length) % FILL.length], p.x, p.y + (k + f) * ch, { blur: 1, alpha: 0.62 }); g.restore();
    }
    if (coin) {
      coin.t += dt; coin.hot = Math.max(0, (coin.hot || 0) - dt * 0.9);
      if (coin.gone) continue;
      const k = clamp(coin.t / 0.2), drop = (1 - k) ** 2, ring = coin.t < 2 ? 0.26 * Math.exp(-coin.t * 7) * Math.cos(coin.t * 24) : 0;
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.28 + 0.12 * Math.sin(now * 2.4 + i); const q = z * 1.7; g.drawImage(fx.glowSprite(GLOW[grade(coin.v)]), p.x - q / 2, p.y - q / 2, q, q); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      drawCoin(coin.v, p.x, p.y - drop * ch * 1.1, { k: 1 + ring, hot: coin.hot });
    }
  }
}

function trace(l, k, color, now, strong) {
  const from = l.side < 0 ? COLS - 1 : 0, at = n => cell(from + n * l.side, l.rows[from + n * l.side]), pts = [{ x: l.side < 0 ? rx + cw * COLS : rx, y: at(0).y }, ...Array.from({ length: l.count }, (_, n) => at(n))];
  if (l.count === COLS) pts.push({ x: l.side < 0 ? rx : rx + cw * COLS, y: at(COLS - 1).y });
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  g.lineJoin = g.lineCap = 'round'; g.setLineDash([len * k, len * 2]); g.globalCompositeOperation = 'lighter';
  const hum = 0.86 + 0.14 * Math.sin(now * 23 + l.line), p = new Path2D(); pts.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y)));
  for (const [w, a, c] of [[20, 0.13, color], [11, 0.26, color], [5.5, 0.95, color], [2.2, 1, '#ffffff']]) { g.globalAlpha = a * hum * (strong ? 1 : 0.62); g.lineWidth = w * clamp(cw / 130, 0.6, 1.15); g.strokeStyle = c; g.stroke(p); }
  g.setLineDash([]); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}
function drawLines(now) {
  shown.forEach((l, i) => { if (focus < 0 || focus === i) trace(l, clamp((clock.now - lineAt - (focus < 0 ? i * 0.07 : 0)) / 0.34), LINE_COLORS[l.line % LINE_COLORS.length], now, focus >= 0 || shown.length < 4); });
  if (focus < 0 || !shown[focus]) return;
  const l = shown[focus], c = l.side < 0 ? 3 : 1, p = cell(c, l.rows[c]), k = ease.outBack(clamp((clock.now - lineAt - 0.1) / 0.3)), t = exact(l.pay * stake);
  g.font = `${ch * 0.36 * k}px "Lalezar Tabular"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = 'rgba(26,4,2,.94)'; g.strokeText(t, p.x, p.y + ch * 0.24); g.fillStyle = '#fff3c4'; g.fillText(t, p.x, p.y + ch * 0.24);
}

let ember = 0;
onFrame((dt, now) => {
  reels.forEach(r => r.step(dt));
  if (!busy && !calm() && (solo.next -= dt) < 0) { solo.next = rand(1.5, 2.8); solo.t = now; solo.i = Math.floor(rand(CELLS)); }
  dim = lerp(dim, winners.size ? 1 : 0, 1 - Math.exp(-dt * 9));
  if (shown.length > 1 && !spinning) { cycle += dt; if (cycle > 1.15) { cycle = 0; focus = (focus + 1) % shown.length; lineAt = clock.now; describe(shown[focus]); } }
  if ((ember -= dt) < 0 && !calm()) { ember = rand(0.1, 0.3) / (1 + beast.awake * 2); fx.emit('glow', { x: rand(innerWidth), y: innerHeight - rand(60, 160), vx: rand(-14, 14), vy: rand(-90, -34), size: rand(5, 12), life: rand(1.6, 3.4), color: pick(['#ff8a2e', '#ffc93a', '#ff4a1e']) }); }
  draw(dt, now);
  beast.step(dt, now); beast.burn(dt); beast.draw(now);
  scene.params = [beast.awake, clamp(beast.fury * (beast.target ? 1 : 0.4)), 0, 0];
});

// ---- Sounds of its own ----

const clink = n => { const f = 392 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33][Math.min(14, Math.max(0, n - 1))] / 12); sound.bell(f, { dur: 0.9, vol: 0.15, ratio: 2.76, bright: 2.4, wet: 0.35 }); sound.bell(f * 1.5, { at: 0.05, dur: 0.6, vol: 0.07, ratio: 2.76, wet: 0.35 }); sound.tone(130, { type: 'triangle', dur: 0.1, vol: 0.2, to: 64 }); };
const anvil = () => { sound.bell(880, { dur: 1.1, vol: 0.2, ratio: 1.41, bright: 4, wet: 0.5 }); sound.bell(1320, { at: 0.02, dur: 0.8, vol: 0.1, ratio: 1.41, bright: 3, wet: 0.5 }); sound.tone(92, { dur: 0.26, vol: 0.42, to: 40 }); sound.noise({ dur: 0.07, vol: 0.22, type: 'highpass', f: 3200 }); };

// ---- Coins, breaths ----

const pips = $$('#pips i'), lamps = $$('#breaths i'), bar = $('#feature');
let found = 0, left = 3;
function count(n) { found = n; pips.forEach((p, i) => p.classList.toggle('on', i < n)); $('#pips').setAttribute('aria-label', `${Math.min(n, WAKE)} of ${WAKE} coins`); }
function breaths(n) { left = n; lamps.forEach((l, i) => l.classList.toggle('on', i < n)); $('#breaths').setAttribute('aria-label', `${n} breath${n === 1 ? '' : 's'} left`); }
const sumHeld = () => [...held.values()].reduce((s, c) => s + c.v, 0);
function paintBar() { $('#f-count').textContent = `${held.size} of ${CELLS} coins`; $('#f-sum').textContent = fmt(sumHeld() * stake); }

function spinUp(fast) {
  spinning = true; winners = new Set(); shown = []; focus = -1; thrown = new Map(); worth.forEach(w => Object.keys(w).forEach(k => delete w[k])); count(0); wonAt = 0;
  reels.forEach(r => r.spin(r.c * (fast ? 0.015 : 0.05), fast ? 40 : 32));
  hum = sound.reels();
}

let slam = false, hum = null;
async function spinDown(spin, fast) {
  const began = clock.now; slam = false; let coins = 0, riser = null;
  spin.stops.forEach((s, c) => { for (let r = 0; r < ROWS; r++) { const i = (s + r) % N; if (strips[c][i] === 'coin') { const was = spin.thrown.find(t => t[0] === c && t[1] === r && t[3]), v = spin.coins.find(q => q[0] === c && q[1] === r)[2]; worth[c][i] = was ? v / 2 : v; } } });
  for (const r of reels) {
    const tease = coins >= WAKE - 2 && coins < WAKE && !slam && !fast;      // near enough that this reel could do it
    if (tease) { r.want = 1; riser ??= sound.riser(); scene.energy = 0.5; beast.stare = 1; meter.say(`${WAKE - coins} more would wake it`); }
    const due = fast ? 0.1 + r.c * 0.05 : 0.5 + r.c * 0.17;
    while (!slam && clock.now - began < due) await wait(16);
    if (tease) { let t = 0; while (!slam && t < 1.1) { await wait(50); t += 0.05; } }
    await r.land(spin.stops[r.c]); sound.reelStop(r.c, fast);
    const foot = onPage(r.c, 2); if (!calm()) fx.burst(foot.x, foot.y + ch * 0.5, { n: 6, colors: ['#ffb02e', '#ffe0a0'], spread: 2.6, speed: [60, 240], life: [0.2, 0.45], size: [1, 2.6] });
    for (let k = 0; k < ROWS; k++) if (strips[r.c][(spin.stops[r.c] + k) % N] === 'coin') { coins++; count(coins); clink(coins); const p = onPage(r.c, k); beast.notice(p); fx.ring(p.x, p.y, { color: '#ffc940', end: ch * 0.8, width: 10 }); fx.burst(p.x, p.y, { n: 12, kinds: ['star', 'spark'], colors: ['#ffe08a', '#ffffff'], speed: [70, 280], g: 200 }); }
    r.want = 0;
  }
  if (riser) { riser.stop(0.05); meter.say(''); }
  scene.energy = 0; hum?.stop(); hum = null; await wait(fast ? 40 : 110); spinning = false;
}

/** The dragon stirs in its sleep and spits coins onto the reels. */
async function stir(list, fast) {
  meter.say('It stirs in its sleep'); beast.temper = 0.55; beast.growl(1); beast.stare = 1; scene.energy = 0.5; await wait(fast ? 160 : 460);
  for (const [c, r, v, forged] of list) {
    const p = onPage(c, r), i = c * ROWS + r;
    await beast.spit(p, forged ? '#fff0b0' : '#ffb02e');
    if (!forged) count(found + 1);
    thrown.set(i, { v, t: 0 });
    if (forged) { anvil(); fx.pop(p.x, p.y - ch * 0.4, '×2'); } else clink(found);
    fx.shake(0.2); fx.ring(p.x, p.y, { color: '#ffb02e', end: ch, width: 14 }); fx.burst(p.x, p.y, { n: 24, kinds: ['spark', 'glow'], colors: ['#ffd15c', '#ff6a1e', '#ffffff'], speed: [90, 460], g: 360 });
    await wait(fast ? 50 : 150);
  }
  scene.energy = 0; if (found < WAKE) beast.temper = 0;
  await wait(fast ? 60 : 240);
}

const describe = l => meter.say(`Line ${l.line + 1}${l.side < 0 ? ', from the right,' : ''} pays ${exact(l.pay * stake)}`);
function showLines(spin) {
  shown = spin.lines.map(l => ({ ...l, rows: LINES[l.line] })).sort((a, b) => b.pay - a.pay);
  lineAt = clock.now; wonAt = clock.now; focus = shown.length > 1 ? -1 : 0; cycle = 0;
  winners = new Set(shown.flatMap(l => Array.from({ length: l.count }, (_, n) => { const c = l.side < 0 ? COLS - 1 - n : n; return c * ROWS + l.rows[c]; })));
  shown.slice(0, 8).forEach((_, i) => setTimeout(() => sound.line(i), i * 70));
  if (shown.length === 1) describe(shown[0]); else meter.say(`${shown.length} winning lines`);
  for (const k of winners) { const p = spot(k); fx.burst(p.x, p.y, { n: 5, kinds: ['star'], colors: ['#ffe08a', '#ff8a5c'], speed: [20, 130], g: 0, life: [0.4, 0.9] }); }
}

// ---- Awake ----

async function theHoard(r) {
  const a = r.awake;
  hurry = false; meter.clear(); meter.say(''); tally.clear(); winners = new Set(); shown = []; lair.classList.add('awake'); $('#breaths').hidden = false; breaths(3); sound.score.lift = 1;
  const shout = el('div', { class: 'waking', 'aria-hidden': 'true' }, 'The dragon wakes'); document.body.append(shout); setTimeout(() => shout.remove(), 1950);
  const up = beast.roar(); fx.flash('#ff6a1e', 0.3, 500); pulse(1); await wait(330);
  held = new Map(r.coins.map(([c, q, v]) => [c * ROWS + q, { v, t: 9, hot: 0.7 }])); mode = 'hoard'; loose = new Map();
  for (let i = 0; i < CELLS; i++) if (!held.has(i)) { const p = spot(i); fx.burst(p.x, p.y, { n: 12, kinds: ['glow', 'spark'], colors: ['#ff8a2e', '#ff4a1e', '#ffd15c'], speed: [60, 320], g: -90, life: [0.4, 1], size: [2, 7] }); if (!calm()) fx.emit('smoke', { x: p.x, y: p.y, vx: rand(-20, 20), vy: -60, size: 40, end: 150, life: 1, alpha: 0.5, color: '#3a2220' }); }
  bar.hidden = false; paintBar(); await up; await wait(200);
  meter.say('Every new coin gives it three more breaths');
  for (const b of a.breaths) await breathe(b);
  await gather(a, r.bet);
}

async function breathe(b) {
  const fast = hurry || turbo(), empty = [...Array(CELLS).keys()].filter(i => !held.has(i)), tight = left === 1 || empty.length <= 2;
  breaths(left - 1); beast.fury = 0.6; sound.noise({ dur: 0.5, vol: 0.13, f: 300, fTo: 900, q: 0.6, attack: 0.3 });
  empty.forEach(i => loose.set(i, { pos: rand(FILL.length), v: rand(13, 18) }));
  const whirr = sound.reels(), riser = tight && !fast ? sound.riser() : null; if (tight && !fast) { scene.energy = 0.6; meter.say(empty.length <= 2 ? `${empty.length === 1 ? 'One place' : 'Two places'} left` : 'Last breath'); }
  await wait(fast ? 240 : tight ? 1250 : 640);
  const fresh = new Map(b.new.map(([c, r, v]) => [c * ROWS + r, v]));
  for (const i of empty) {
    loose.delete(i);
    if (!fresh.has(i)) { sound.noise({ dur: 0.018, vol: 0.06, f: 1700 }); await wait(fast ? 5 : tight ? 60 : 20); continue; }
    const p = spot(i); held.set(i, { v: fresh.get(i), t: 0, hot: 0.5 }); await wait(80);
    clink(held.size); beast.notice(p); paintBar(); hitStop(30); fx.shake(0.14 + Math.min(0.4, fresh.get(i) * 0.02)); fx.ring(p.x, p.y, { color: GLOW[grade(fresh.get(i))], end: ch * 1.1, width: 15 });
    fx.burst(p.x, p.y, { n: 20, kinds: ['star', 'spark', 'glow'], colors: ['#ffe08a', '#ffffff', GLOW[grade(fresh.get(i))]], speed: [80, 420], g: 320 }); await wait(fast ? 50 : 170);
  }
  whirr.stop(); riser?.stop(0.05); scene.energy = 0;
  if (fresh.size && b.left === 3) { breaths(3); sound.tone(220, { type: 'sawtooth', dur: 0.3, vol: 0.06, to: 660, lp: 1800 }); sound.noise({ dur: 0.35, vol: 0.14, f: 500, fTo: 1800, q: 0.6 }); lamps.forEach(l => { const r = l.getBoundingClientRect(); fx.burst(r.left + r.width / 2, r.top + r.height / 2, { n: 8, kinds: ['glow'], colors: ['#ffb02e', '#ff5a1e'], speed: [30, 160], g: -160, life: [0.3, 0.7], size: [3, 7] }); }); meter.say(''); }
  else breaths(b.left);
  if (b.forge) {
    const [c, r, v] = b.forge, i = c * ROWS + r, p = spot(i); meter.say('Forged to double'); await wait(fast ? 40 : 160);
    await beast.breathe([p], () => { Object.assign(held.get(i), { v, t: 0, hot: 1.5 }); anvil(); fx.shake(0.3); pulse(0.8); fx.pop(p.x, p.y - ch * 0.42, '×2'); fx.ring(p.x, p.y, { color: '#fff0b0', end: ch * 1.3, width: 18 }); fx.burst(p.x, p.y, { n: 34, kinds: ['spark', 'star'], colors: ['#fff6cf', '#ffb02e', '#ff6a1e'], speed: [120, 620], g: 520 }); paintBar(); }, fast ? 110 : 260);
  }
  await wait(fast ? 70 : 240);
}

/** One sweep of fire, and every coin comes home. */
async function gather(a, chipsPer) {
  const fast = hurry || turbo(), order = [...held.keys()].sort((x, y) => x - y), pts = order.map(spot), to = $('#win').getBoundingClientRect(), end = { x: to.left + to.width / 2, y: to.top + to.height / 2 || innerHeight - 90 };
  let sum = 0; meter.say(''); await wait(fast ? 120 : 420);
  await beast.breathe(pts, n => {
    const coin = held.get(order[n]), p = pts[n]; sum += coin.v; coin.gone = true; clink(n + 1); fx.shake(0.07);
    fx.emit('image', { image: images[grade(coin.v)], x: p.x, y: p.y, size: Math.min(cw, ch) * 0.9, end: 24, life: 0.46, path: { a: p, b: { x: p.x, y: p.y - 130 }, c: { x: lerp(p.x, end.x, 0.6), y: p.y - 40 }, d: end }, then: () => fx.burst(end.x, end.y, { n: 7, colors: ['#ffc940', '#fff0b8'], speed: [60, 240], life: [0.2, 0.4] }) });
    fx.burst(p.x, p.y, { n: 12, kinds: ['glow', 'spark'], colors: ['#ffb02e', '#ff5a1e', '#ffffff'], speed: [70, 360], g: -40, life: [0.25, 0.6], size: [2, 6] });
    tally.to(sum * chipsPer, 90); $('#f-sum').textContent = fmt(sum * chipsPer);
  }, fast ? 62 : clamp(1900 / order.length, 105, 210));
  if (a.full) {
    const prize = $('#prize'); prize.classList.add('won'); meter.say('All fifteen. The Hoard is yours.'); await wait(500);
    sound.boom(0.7); sound.fanfare(3); fx.shake(1); fx.confetti(160, ['#ffc940', '#ff5a1e', '#fff0b0']); tally.to((sum + HOARD) * chipsPer, 1200); await wait(1500); prize.classList.remove('won');
  }
  await wait(fast ? 150 : 420);
  const amount = a.pay * chipsPer, b = canvas.getBoundingClientRect();
  if (a.pay >= 15) { pour({ x: b.left + b.width / 2, y: b.bottom - 16, w: b.width * 0.6 }, clamp(a.pay * 1.4, 30, 130), 1700); await bigWin(amount, chipsPer, { title: a.full ? 'THE HOARD' : 'DRAGONFIRE', tier: a.pay >= 100 ? 3 : a.pay >= 40 ? 2 : 1, note: `${held.size} coins` }); await hud.earn(amount, middle()); }
  else await celebrate({ payout: amount, stake: chipsPer, from: middle() });
  bar.hidden = true; $('#breaths').hidden = true; lair.classList.remove('awake'); mode = 'reels'; held = new Map(); beast.temper = 0; sound.score.lift = 0; count(found);
}

// ---- Playing ----

let busy = false, hurry = false;
const turbo = () => prefs.get('turbo');
const face = () => go.label(busy ? 'Hurry' : 'Spin', '', busy ? '' : icon('spin'));
const auto = new AutoPlay(() => play(), () => !busy);

async function play() {
  if (busy) { if (auto.left) auto.stop(); slam = hurry = true; return; }
  if (bet.value > hud.shown) { auto.stop(); refused({ short: true }); return; }
  busy = true; hurry = false; bet.lock(true); hud.playing++; meter.clear(); tally.clear(); meter.say(''); stake = bet.value;
  const fast = turbo(); sound.press(); hud.spend(stake); spinUp(fast); face();
  const asked = clock.now, r = await post('/api/play/dragon', { bet: stake });
  if (!r.ok) { hud.playing--; hud.spend(-stake); hum?.stop(); auto.stop(); reels.forEach(q => q.back()); spinning = false; busy = false; bet.lock(false); face(); refused(r); return; }
  if (clock.now - asked < 0.12) await wait(fast ? 20 : 140);
  await spinDown(r, fast);
  if (r.thrown.length) await stir(r.thrown, fast);
  if (r.lines.length) {
    showLines(r); await wait(fast || auto.left ? 240 : 460);
    await celebrate({ payout: r.lines_paid, stake, from: middle(), quick: fast || auto.left > 0 });
    if (r.awake) await wait(fast ? 120 : 500);
  }
  if (r.awake) await theHoard(r); else { beast.temper = 0; if (!r.payout) meter.say(found >= 4 ? `${found} coins. It sleeps on.` : ''); }
  hud.playing--; hud.settle(r.state); announce(r.events);
  busy = false; bet.lock(false); face();
  if (checkBroke()) { auto.stop(); return; }
  auto.next({ payout: r.payout, cost: stake, paused: !!r.awake });
}

// ---- Start-up ----

start(boot.world, { game: boot.game, onPress: play });
scene.fps = 60;
toggle('Turbo', { on: turbo(), change: v => prefs.set('turbo', v), title: 'Faster reels' });
$('#toggles').append(auto.led);
const price = () => { $('#hoard').textContent = fmt(HOARD * bet.value); };
bet.onchange = price; price(); face(); count(0);

canvas.addEventListener('pointermove', e => {
  const b = canvas.getBoundingClientRect(), c = Math.floor(((e.clientX - b.left) * W / b.width - rx) / cw), r = Math.floor(((e.clientY - b.top) * H / b.height - ry) / ch), i = c >= 0 && c < COLS && r >= 0 && r < ROWS ? c * ROWS + r : null;
  if (i === hover) return;
  hover = i;
  if (i == null || busy) return;
  const id = thrown.has(i) ? 'coin' : strips[c][((Math.round(reels[c].pos) + r) % N + N) % N]; sound.hover();
  meter.say(id === 'coin' ? 'Six coins wake the dragon' : id === 'wild' ? "The dragon's eye stands in for any treasure" : `${NAME[id]}: ${pays[id].map((p, k) => `${k + 3} for ${exact(p * bet.value)}`).join(', ')}`);
});
canvas.addEventListener('pointerleave', () => { hover = null; if (!busy) meter.say(''); });

setOdds("How Dragon's Hoard pays", () => `
  <div><h3>At a bet of ${fmt(bet.value)}</h3><div class="pays">${Object.entries(pays).reverse().map(([id, p]) => `<div><img src="/static/img/dragon/${id}.svg" alt="${NAME[id]}"><div>${p.map((v, i) => `<small>${i + 3} <b>${exact(v * bet.value)}</b></small>`).reverse().join('')}</div></div>`).join('')}</div></div>
  <div><h3>Lines</h3><p>10 lines, each paid from the left and from the right. Five of a kind counts once. The dragon's eye is wild on the three middle reels and stands in for everything except coins.</p></div>
  <div><h3>Coins</h3><p>A coin is worth 1 to 50 times the bet. They pay when six or more show, which wakes the dragon: about 1 spin in ${fmt(1 / odds.wake)}. On about 1 spin in ${boot.rules.stir_in} it stirs and flicks two or three onto the reels; one that lands on a coin doubles it.</p></div>
  <div><h3>Awake</h3><p>Coins stay put and every empty place spins. Each place turns up a coin ${pct(boot.rules.coin_chance)} of the time. The dragon has three breaths, and any new coin gives it three again. On 1 breath in ${boot.rules.forge_in} its fire doubles a coin. It is worth ${fmtX(odds.wake_pay)} the bet on average, and fills all fifteen places about 1 time in ${fmt(odds.wake / odds.full)}, for ${fmtX(HOARD)} on top.</p></div>
  <div><h3>Return</h3><p>${pct(odds.return)} of what's bet comes back over the long run: ${pct(odds.lines)} from lines and ${pct(odds.return - odds.lines)} from the hoard.</p></div>`);
lair.append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Pays`, style: 'right:auto;left:18px;top:0' }));

await Promise.all([loadArt('dragon', IDS).then(r => { images = r; }), beast.ready, document.fonts.load('40px "Logo dragon"', "Dragon's Hoard"), document.fonts.load('40px "Lalezar Tabular"')]);
layout();
new ResizeObserver(layout).observe(box); addEventListener('resize', layout);
meter.say('Six coins wake the dragon');
