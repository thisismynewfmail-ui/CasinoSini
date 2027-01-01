// Crystal Plinko. The server draws twelve lefts and rights; the crystal bounces
// exactly that path. Any number can be falling at once, each its own bet.
import { $, $$, boot, icon, fmt, fmtX, pct, clamp, lerp, rand, TAU, prefs, calm } from '../core/util.js';
import { onFrame, Spring, ease } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, go, meter, setOdds, scene, pulse } from '../core/shell.js';
import { Body, Camera, table, choice, tape, rain, oddsButton, pointer } from '../core/drop.js';

const { tables, odds, rows: ROWS, returns } = boot.rules;
const SLOTS = ROWS + 1;
const TINT = { low: '#6de3ff', medium: '#b78aff', high: '#ff6fd0' };
// Cool in the middle, hot at the edges
const HEAT = ['#4f8dff', '#5bb0ff', '#6de3ff', '#8f7bff', '#c26bff', '#ff5fc4', '#ffc940'];
const heat = k => HEAT[Math.min(HEAT.length - 1, Math.abs(k - ROWS / 2))];
let risk = 'medium';
const pays = () => tables[risk];

// ---- The board ----
let cx, topY, tipY, gap, rowH, baseY, pegR, ballR, slotH, still = null;
const pegs = [], waves = [];
let buckets = [];
const view = table('#table', layout), cam = new Camera(view);

function layout({ x, y, w, h, phone }) {
  const head = phone ? 44 : 40;
  slotH = phone ? 36 : 48;
  gap = Math.min(w - (phone ? 2 : 24), (h - head - slotH) * 1.36) / SLOTS;
  rowH = Math.min((h - head - slotH - 12) / (ROWS + 0.45), gap * 1.34);
  cx = x + w / 2; topY = y + head + (h - head - slotH - 12 - rowH * (ROWS + 0.45)) / 2 + rowH * 0.66; tipY = topY - rowH * 0.95;
  pegR = clamp(gap * 0.105, 2.9, 8); ballR = clamp(gap * 0.235, 7, 16);
  baseY = topY + rowH * (ROWS - 1) + rowH * 0.8;
  pegs.length = 0;
  for (let row = 0; row < ROWS; row++) for (let i = 0; i < row + 3; i++) pegs.push({ row, i, x: cx + (i - (row + 2) / 2) * gap, y: topY + row * rowH, hit: 0 });
  buckets = Array.from({ length: SLOTS }, (_, k) => ({ x: slotX(k), dip: buckets[k]?.dip ?? new Spring(0, 320, 15), beam: 0, heat: buckets[k]?.heat ?? 0, n: buckets[k]?.n ?? 0 }));
  still = view.layer(paintStill);
}
const pegAt = (row, i) => pegs[(row * (row + 5)) / 2 + i];
const slotX = k => cx + (k - ROWS / 2) * gap;
const wide = () => gap * (ROWS + 2.1) / 2;               // half the board's width at the bottom

/** Everything that never moves: glass, tubes, ice, lettering and the pegs themselves. */
function paintStill(q) {
  const half = wide(), neck = gap * 1.25, pane = () => { q.beginPath(); q.moveTo(cx - neck, tipY); q.lineTo(cx + neck, tipY); q.lineTo(cx + half, baseY + 4); q.lineTo(cx - half, baseY + 4); q.closePath(); };
  const glass = q.createLinearGradient(0, tipY, 0, baseY); glass.addColorStop(0, 'rgba(150,130,255,.05)'); glass.addColorStop(0.55, 'rgba(60,90,210,.13)'); glass.addColorStop(1, 'rgba(90,190,255,.20)');
  q.fillStyle = glass; pane(); q.fill();
  q.save(); pane(); q.clip();
  for (const [o, w, a] of [[-0.72, 0.16, 0.05], [-0.5, 0.05, 0.07], [0.22, 0.24, 0.035], [0.58, 0.06, 0.06]]) { q.fillStyle = `rgba(220,240,255,${a})`; q.beginPath(); q.moveTo(cx + half * (o + 0.34), tipY); q.lineTo(cx + half * (o + w + 0.34), tipY); q.lineTo(cx + half * (o + w - 0.34), baseY); q.lineTo(cx + half * (o - 0.34), baseY); q.fill(); }
  q.restore();
  // Ice grows where the tubes meet the ground
  for (const s of [-1, 1]) for (const [dx, len, wid, a] of [[0.1, 2.5, 0.34, 0.32], [0.62, 1.7, 0.28, 0.62], [-0.28, 1.5, 0.26, 0.04], [1.0, 1.05, 0.22, 0.95]]) shard(q, cx + s * (half + dx * gap * 0.5), baseY + slotH * 0.9, len * rowH, wid * gap, s * a);
  q.lineCap = 'round';
  for (const s of [-1, 1]) for (const [w, a, c] of [[18, 0.07, '#6df3ff'], [9, 0.16, '#6df3ff'], [3.4, 0.95, '#9ff6ff'], [1.3, 1, '#ffffff']]) { q.globalAlpha = a; q.strokeStyle = c; q.lineWidth = w; q.beginPath(); q.moveTo(cx + s * neck, tipY); q.lineTo(cx + s * half, baseY + 4); q.stroke(); }
  q.globalAlpha = 1;
  // The name, either side of the gate
  const room = view.w / 2 - neck - (view.phone ? 12 : 30), size = Math.min(room / 3.55, view.phone ? 44 : 78);
  q.font = `${size}px "Logo plinko"`; q.textBaseline = 'middle'; q.lineJoin = 'round';
  for (const [text, side] of [['Crystal', -1], ['Plinko', 1]]) {
    const ty = tipY + size * 0.34, x = cx + side * (neck + (view.phone ? 11 : 26));
    q.textAlign = side < 0 ? 'right' : 'left';
    const ink = q.createLinearGradient(0, ty - size * 0.5, 0, ty + size * 0.45); ink.addColorStop(0, '#ffffff'); ink.addColorStop(0.5, '#b9f4ff'); ink.addColorStop(1, '#b58cff');
    q.shadowColor = '#58d8ff'; q.shadowBlur = size * 0.42; q.strokeStyle = ink; q.lineWidth = size * 0.022; q.strokeText(text, x, ty); q.shadowColor = '#8a5bff'; q.fillStyle = ink; q.fillText(text, x, ty); q.shadowBlur = 0; q.shadowColor = 'transparent';
  }
  for (const p of pegs) {
    const r = pegR, c = q.createRadialGradient(p.x - r * 0.35, p.y - r * 0.42, 0, p.x, p.y, r);
    c.addColorStop(0, '#ffffff'); c.addColorStop(0.42, '#b6d2ff'); c.addColorStop(1, '#33479e');
    q.fillStyle = 'rgba(4,4,30,.5)'; q.beginPath(); q.arc(p.x, p.y + r * 0.55, r * 1.08, 0, TAU); q.fill();
    q.fillStyle = c; q.beginPath(); q.arc(p.x, p.y, r, 0, TAU); q.fill();
  }
}
function shard(q, x, y, len, wid, lean) {
  q.save(); q.translate(x, y); q.rotate(lean);
  const body = (a, b, c0, c1) => { const c = q.createLinearGradient(0, -len, 0, 0); c.addColorStop(0, c0); c.addColorStop(1, c1); q.fillStyle = c; q.beginPath(); q.moveTo(0, -len); q.lineTo(a * wid, -len * 0.74); q.lineTo(a * wid, 0); q.lineTo(b * wid, 0); q.lineTo(b * wid, -len * 0.7); q.closePath(); q.fill(); };
  body(-1, 0.1, 'rgba(235,252,255,.92)', 'rgba(70,160,235,.25)'); body(1, 0.1, 'rgba(120,190,255,.85)', 'rgba(40,70,190,.25)');
  q.strokeStyle = 'rgba(255,255,255,.55)'; q.lineWidth = 1; q.beginPath(); q.moveTo(0, -len); q.lineTo(0.1 * wid, -len * 0.7); q.lineTo(0.1 * wid, 0); q.stroke(); q.restore();
}

// ---- Crystals: a six-sided prism with a point at each end, looking out on the sky behind it ----
const V = [];
for (const y of [-0.6, 0.6]) for (let i = 0; i < 6; i++) V.push([Math.cos(i * TAU / 6) * 0.84, y, Math.sin(i * TAU / 6) * 0.84]);
V.push([0, -1.46, 0], [0, 1.46, 0]);
const FACES = Array.from({ length: 6 }, (_, i) => { const j = (i + 1) % 6; return [[12, i, j], [i, 6 + i, 6 + j, j], [13, 6 + j, 6 + i]]; }).flat();
const lens = document.createElement('canvas'), lg = lens.getContext('2d', { alpha: false }), sky = $('#scene');
lens.width = 320; lens.height = 200;
let glassy = null;
const move = new DOMMatrix();
let looked = -1;
/** Copy the sky, brightened, for the crystals to bend. It drifts slowly, so a few looks a second do. */
function lookOut(now) {
  if ((!falling.length && calm()) || scene.drawn !== now || (glassy && now - looked < 0.12)) return;
  looked = now;
  lg.globalCompositeOperation = 'source-over'; lg.drawImage(sky, 0, 0, 320, 200);
  lg.globalCompositeOperation = 'lighter'; lg.drawImage(lens, 0, 0); lg.drawImage(lens, 0, 0);
  glassy = view.g.createPattern(lens, 'repeat');
}
function gem(g, x, y, r, spin, roll, color, rich) {
  const ca = Math.cos(spin), sa = Math.sin(spin), cb = Math.cos(roll), sb = Math.sin(roll), pts = V.map(([X, Y, Z]) => {
    const x1 = X * ca + Z * sa, z1 = Z * ca - X * sa, y2 = Y * 0.94 - z1 * 0.34, z2 = Y * 0.34 + z1 * 0.94;
    return [x1 * cb - y2 * sb, x1 * sb + y2 * cb, z2];
  });
  const z = r * 6.2;
  g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.72; g.drawImage(fx.glowSprite(color), x - z / 2, y - z / 2, z, z); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  for (const f of FACES) {
    const [a, b, c] = f.map(i => pts[i]), front = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (front <= 0) continue;
    let nx = 0, ny = 0; for (const i of f) { nx += pts[i][0]; ny += pts[i][1]; } nx /= f.length; ny /= f.length;
    g.beginPath(); f.forEach((i, n) => (n ? g.lineTo(x + pts[i][0] * r, y + pts[i][1] * r) : g.moveTo(x + pts[i][0] * r, y + pts[i][1] * r))); g.closePath();
    g.fillStyle = color; g.fill();
    if (rich && glassy) {                                         // the sky, upside down and squeezed, a different piece of it in every face
      const M = -0.42, k = view.W / lens.width, j = view.H / lens.height;
      Object.assign(move, { a: k * M, d: j * M, e: x - (x + nx * 260) * M, f: y - (y + ny * 210) * M });
      glassy.setTransform(move); g.globalAlpha = 0.86; g.fillStyle = glassy; g.fill(); g.globalAlpha = 1;
    }
    const light = clamp(0.5 - nx * 0.42 - ny * 0.62);
    g.fillStyle = light > 0.5 ? `rgba(255,255,255,${(light - 0.5) * 1.25})` : `rgba(14,0,58,${(0.5 - light) * 0.8})`; g.fill();
    g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = Math.max(0.7, r * 0.07); g.stroke();
  }
}

// ---- Falling ----
const falling = [];
let ready = 1, tempo = 1, watched = null, breath = null, flare = 0, flareAt = 0;
const quick = () => (prefs.get('turbo') ? 0.55 : 1);
const gate = () => ({ x: cx, y: tipY - ballR * 2.1 });

function press() {
  ready = 0;
  const b = new Body(gate().x, gate().y, { color: TINT[risk], k: 0, done: -1, roll: 0, rolling: 0, lag: rand(0.93, 1.08), turn: 9, held: true });
  b.ride(k => [cx + Math.sin(k * 400) * 1.2, gate().y + ease.outQuad(k) * ballR * 1.1], 30);    // trembles in the gate until the house answers
  falling.push(b);
  sound.tone(520, { dur: 0.14, vol: 0.09, to: 1040, wet: 0.25 }); sound.bell(1568, { dur: 0.4, vol: 0.05, ratio: 3.5, wet: 0.4 });
  const c = cam.page(cx, tipY); fx.ring(c.x, c.y, { end: gap * 1.9, width: 7, color: b.color, squash: 0.28, life: 0.4 });
  return b;
}
function release(r, b) {
  b.r = r; b.held = false; b.done = 0;
  const p = pegAt(0, 1); b.hop(p.x + rand(-1, 1) * gap * 0.04, p.y - pegR - ballR * 0.9, 0.3 * quick(), 1);
}

/** The best prize still ahead of a crystal. Only asked once it is down to its last three rows. */
function within(b) {
  const left = ROWS - b.done;
  return !b.held && left <= 3 && left >= 1 ? Math.max(...pays().slice(b.k, b.k + left + 1)) : 0;
}

/** A peg has been struck: take the turn the server drew and set off for the next row. */
function next(b) {
  if (b.done >= ROWS) { arrive(b); return false; }
  const row = b.done, p = pegAt(row, b.k + 1), dir = b.r.path[row];
  p.hit = 1; b.turn = (dir ? 1 : -1) * rand(5, 10); b.rolling = (dir ? 1 : -1) * rand(2.5, 6);
  if (waves.length > 13) waves.shift();
  waves.push({ x: p.x, y: p.y, t: 0, c: b.color });
  sound.peg(row, clamp((p.x - cx) / (gap * 6), -1, 1));
  if (!calm() && falling.length < 14) { const c = cam.page(p.x, p.y); fx.burst(c.x, c.y, { n: 4, colors: [b.color, '#ffffff'], speed: [30, 170], life: [0.15, 0.4], size: [1, 2.6], g: 200 }); }
  b.k += dir; b.done++;
  if (b.done < ROWS) { const q = pegAt(row + 1, b.k + 1); b.hop(q.x + rand(-1, 1) * gap * 0.05, q.y - pegR - ballR * 0.9, 0.225 * b.lag * quick(), rowH * rand(0.22, 0.5)); }
  else b.hop(slotX(b.k) + rand(-1, 1) * gap * 0.1, baseY + slotH * 0.5, 0.26 * quick(), rowH * rand(0.2, 0.4));
}

function arrive(b) {
  const { slot, pay } = b.r, k = buckets[slot], at = cam.page(k.x, baseY), color = heat(slot);
  k.dip.kick(260 + Math.min(700, pay * 30)); k.beam = 1; k.n++; k.heat = Math.min(1.6, k.heat + 0.3 + Math.min(0.6, pay * 0.04));
  note(fmtX(pay), color); sound.slot(pay);
  fx.burst(at.x, at.y, { n: pay >= 5 ? 46 : pay > 1 ? 16 : 7, kinds: pay > 1 ? ['star', 'spark', 'glow'] : ['spark'], colors: [color, '#ffffff', b.color], angle: -Math.PI / 2, spread: 1.5, speed: [90, 330 + Math.min(500, pay * 26)], g: 520 });
  if (pay >= 2) { fx.ring(at.x, at.y, { end: gap * (1.6 + Math.min(4, pay * 0.14)), width: 12, color, squash: 0.5 }); flare = Math.max(flare, clamp(0.3 + pay / 14)); flareAt = (at.x - view.W / 2) / view.H; }
  if (pay >= 5) {
    fx.shake(Math.min(0.8, 0.22 + pay * 0.018)); pulse(Math.min(1, 0.4 + pay * 0.03));
    fx.burst(at.x, at.y, { n: 16, kinds: ['shard'], colors: ['#d8f6ff', '#8fd8ff', b.color], angle: -Math.PI / 2, spread: 1.9, speed: [200, 720], g: 1300, drag: 0.5, life: [0.7, 1.4], size: [4, 10], vr: 10 });
  }
  if (pay > 1) meter.say(fmtX(pay)); else meter.say(`${fmtX(pay)} back`);
  drops.land(b.r, at);
}

// ---- Drawing ----
function draw(now, dt) {
  const g = view.begin(), { W, H } = view;
  if (!still) return;
  lookOut(now);
  g.save(); cam.apply(g); g.drawImage(still, 0, 0, W, H);
  // Where your crystals have landed
  const total = buckets.reduce((s, b) => s + b.n, 0);
  if (total) for (const [k, b] of buckets.entries()) { const h = Math.min(1, b.n / total / 0.3) * rowH * 3.4; if (!h) continue; const c = g.createLinearGradient(0, baseY - h, 0, baseY); c.addColorStop(0, fx.rgba(heat(k), 0.34)); c.addColorStop(1, fx.rgba(heat(k), 0.05)); g.fillStyle = c; g.fillRect(b.x - gap * 0.42, baseY - h, gap * 0.84, h); }

  // Light travels outward through the pegs from every strike
  g.globalCompositeOperation = 'lighter';
  for (const w of waves) { const r = w.t * 560; g.globalAlpha = 0.3 * (1 - w.t / 0.6) ** 2; g.strokeStyle = w.c; g.lineWidth = 2; g.beginPath(); g.arc(w.x, w.y, r * 0.62, 0, TAU); g.stroke(); }
  const reach = gap * 1.7;
  for (const p of pegs) {
    let lit = p.hit;
    for (const w of waves) { const d = Math.hypot(p.x - w.x, p.y - w.y) - w.t * 560; if (Math.abs(d) < gap) lit += 0.55 * (1 - w.t / 0.6) * Math.exp(-((d / (gap * 0.42)) ** 2)); }
    if (pointer.live > 0) { const d = Math.hypot(p.x - pointer.x, p.y - pointer.y); if (d < reach * 2) lit += 0.5 * pointer.live * Math.exp(-((d / reach) ** 2)); }
    if (lit < 0.03) continue;
    const z = pegR * (6 + 9 * Math.min(1.3, lit)); g.globalAlpha = Math.min(1, lit); g.drawImage(fx.glowSprite(p.tint || '#8fb4ff'), p.x - z / 2, p.y - z / 2, z, z);
  }
  for (const [k, b] of buckets.entries()) {
    const c = heat(k);
    if (b.beam > 0.02) { const h = rowH * 7, l = g.createLinearGradient(0, baseY - h, 0, baseY); l.addColorStop(0, fx.rgba(c, 0)); l.addColorStop(1, fx.rgba(c, Math.min(1, 0.8 * b.beam))); g.globalAlpha = 1; g.fillStyle = l; g.fillRect(b.x - gap * 0.46, baseY - h, gap * 0.92, h); }
    const warm = b.heat + (watched && pays()[k] >= 10 && k >= watched.k && k <= watched.k + ROWS - watched.done ? 0.9 + 0.5 * Math.sin(now * 14) : 0);
    if (warm > 0.03) { const z = gap * (2.1 + warm * 1.5); g.globalAlpha = Math.min(1, warm * 0.75); g.drawImage(fx.glowSprite(c), b.x - z / 2, baseY + slotH * 0.25 - z / 2, z, z); }
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';

  for (const [k, b] of buckets.entries()) {                       // the far lip of each cup, behind the crystals
    const y = baseY + 6 + b.dip.value, w = gap * 0.9;
    g.fillStyle = 'rgba(6,2,34,.8)'; g.beginPath(); g.ellipse(b.x, y, w / 2, slotH * 0.15, 0, 0, TAU); g.fill();
    g.strokeStyle = heat(k); g.lineWidth = 2; g.stroke();
  }
  drawGate(g, now);
  for (const b of falling) {
    g.globalCompositeOperation = 'lighter';
    b.trail.forEach((q, i) => { const a = (i + 1) / b.trail.length, z = ballR * 3.3 * a; g.globalAlpha = 0.3 * a; g.drawImage(fx.glowSprite(b.color), q[0] - z / 2, q[1] - z / 2, z, z); });
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    gem(g, b.x, b.y, ballR * (b === watched ? 1.14 : 1), b.spin, b.roll, b.color, falling.length < 18);
  }
  drawCups(g, now);
  g.restore();
}

function drawGate(g, now) {
  const rx = gap * 1.28, ry = gap * 0.24, e = 0.75 + 0.25 * Math.sin(now * 3), z = gap * 3.4, c = TINT[risk], ring = (from, to) => {
    for (const [w, a, s] of [[9, 0.2, c], [3.5, 0.95, '#e9e0ff'], [1.2, 1, '#ffffff']]) { g.globalAlpha = a; g.strokeStyle = s; g.lineWidth = w; g.beginPath(); g.ellipse(cx, tipY, rx, ry, 0, from, to); g.stroke(); } g.globalAlpha = 1;
  };
  g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.6 * e; g.drawImage(fx.glowSprite(c), cx - z / 2, tipY - z / 2, z, z); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#120b3ccc'; g.beginPath(); g.ellipse(cx, tipY, rx, ry, 0, 0, TAU); g.fill();
  ring(Math.PI, TAU);
  const s = ease.outBack(clamp(ready)), near = pointer.live * clamp(1 - Math.hypot(pointer.x - cx, pointer.y - tipY) / (gap * 5)), at = gate();
  if (s > 0.02) gem(g, at.x, at.y + Math.sin(now * 2.1) * ballR * 0.16, ballR * 1.16 * s, now * (1.5 + near * 5), Math.sin(now * 1.3) * 0.16, c, true);
  ring(0, Math.PI);
}

function drawCups(g, now) {
  const size = clamp(gap * 0.38, 13, 23);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${size}px "Lalezar Tabular"`;
  for (const [k, b] of buckets.entries()) {
    const y = baseY + 6 + b.dip.value, c = heat(k), w = gap * 0.9, l = b.x - w / 2, lip = slotH * 0.15;
    const cup = () => { g.beginPath(); g.moveTo(l, y); g.bezierCurveTo(l + w * 0.06, y + lip * 1.3, l + w * 0.94, y + lip * 1.3, l + w, y); g.lineTo(l + w * 0.93, y + slotH - 8); g.quadraticCurveTo(l + w * 0.91, y + slotH, l + w * 0.82, y + slotH); g.lineTo(l + w * 0.18, y + slotH); g.quadraticCurveTo(l + w * 0.09, y + slotH, l + w * 0.07, y + slotH - 8); g.closePath(); };
    g.save(); g.translate(0, 5); g.fillStyle = 'rgba(4,2,24,.55)'; cup(); g.fill(); g.restore();
    const f = g.createLinearGradient(l, 0, l + w, 0); f.addColorStop(0, '#ffffff'); f.addColorStop(0.1, c); f.addColorStop(0.72, c); f.addColorStop(1, '#170a52');
    g.fillStyle = f; cup(); g.fill();
    const d = g.createLinearGradient(0, y, 0, y + slotH); d.addColorStop(0, 'rgba(255,255,255,.5)'); d.addColorStop(0.3, 'rgba(255,255,255,0)'); d.addColorStop(1, 'rgba(12,0,60,.5)'); g.fillStyle = d; g.fill();
    if (Math.abs(k - ROWS / 2) === ROWS / 2) { const s = (now * 0.45 + (k ? 0.3 : 0)) % 1.6 - 0.3; g.save(); cup(); g.clip(); g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.moveTo(l + w * s, y); g.lineTo(l + w * (s + 0.2), y); g.lineTo(l + w * (s + 0.02), y + slotH); g.lineTo(l + w * (s - 0.18), y + slotH); g.fill(); g.restore(); }
    const v = pays()[k], text = v >= 100 || gap < 34 ? String(v) : `${v}×`; g.fillStyle = 'rgba(255,255,255,.45)'; g.fillText(text, b.x, y + slotH * 0.6 + 1); g.fillStyle = '#0b0330'; g.fillText(text, b.x, y + slotH * 0.6);
  }
}

// ---- Every frame ----
let glint = 0;
onFrame((raw, now) => {
  // Time stretches only while a prize of 10× or more is still within a crystal's reach
  const open = falling.length <= 8 && !calm() ? falling.filter(b => within(b) >= 10).sort((a, b) => within(b) - within(a))[0] : null;
  if (open !== watched) {
    if (open && !watched) { breath = sound.riser(); scene.energy = 0.5; }
    if (!open) { breath?.stop(0.05); breath = null; }
    watched = open ?? null;
  }
  tempo = lerp(tempo, watched ? [0.3, 0.42, 0.56][ROWS - watched.done - 1] ?? 1 : 1, 1 - Math.exp(-raw * 12));
  cam.to = watched ? { x: watched.x, y: lerp(watched.y, baseY, 0.45), z: 1.34 } : null; cam.step(raw);
  const dt = raw * tempo;

  ready = Math.min(1, ready + raw * 6);
  for (const p of pegs) p.hit = p.hit > 0.01 ? p.hit * Math.exp(-raw * 5.5) : 0;
  for (let i = waves.length - 1; i >= 0; i--) if ((waves[i].t += raw) > 0.6) waves.splice(i, 1);
  for (const [k, b] of buckets.entries()) {
    b.dip.step(raw); b.beam *= Math.exp(-raw * 3); b.heat *= Math.exp(-raw * 0.3);
    if (b.heat > 0.5 && !calm() && Math.random() < b.heat * raw * 7) { const c = cam.page(b.x + rand(-1, 1) * gap * 0.35, baseY); fx.emit('glow', { x: c.x, y: c.y, vx: rand(-14, 14), vy: rand(-90, -40), size: rand(6, 14), life: rand(0.5, 1.1), color: heat(k) }); }
  }
  for (let i = falling.length - 1; i >= 0; i--) { const b = falling[i]; b.roll += b.rolling * dt; if (!b.step(dt, next)) falling.splice(falling.indexOf(b), 1); }
  if ((glint -= raw) < 0 && pegs.length) { glint = rand(0.15, 0.5); pegs[Math.floor(rand(pegs.length))].hit = 0.55; }
  flare = Math.max(0, flare - raw * 0.34);
  scene.params = [flare, flareAt, clamp(falling.length / 14), 0];
  scene.energy = watched ? 0.5 : clamp(falling.length * 0.05, 0, 0.5); sound.score.lift = clamp(falling.length * 0.12);
  draw(now, raw);
});

// ---- Playing ----
start(boot.world, { game: boot.game, onPress: () => drops.drop() });
scene.fps = 1000;                                                 // the crystals bend the sky drawn this very frame
go.label('Drop', '', icon('crystal'));
const drops = rain({ url: '/api/play/plinko', ask: () => ({ risk }), choices: $('#risk'), press, release, cancel: b => { const i = falling.indexOf(b); if (i >= 0) falling.splice(i, 1); } });
const note = tape($('#tape'), 8);

choice($('#risk'), 'risk', tables, 'medium', v => {
  risk = v;
  const t = pays();
  $$('#risk button').forEach(b => { b.lastElementChild.textContent = fmtX(tables[b.dataset.v][0]); });
  $('#risk-note').innerHTML = `Outside slots pay <b>${fmtX(t[0])}</b>, about 1 drop in ${fmt(1 / (odds[0] * 2))}. The middle pays <b>${fmtX(t[ROWS / 2])}</b>.`;
  buckets.forEach((b, i) => { b.n = 0; b.dip.kick(i % 2 ? 90 : 130); b.beam = 0.5; });
});
meter.say('Hold the button to let it rain');
oddsButton('.triple');
setOdds('How Crystal Plinko pays', () => `
  <p>At each of the ${ROWS} rows the crystal goes left or right with equal chance, so the middle fills up and the edges are rare.</p>
  <table><tr><th>Slot</th><th>Chance</th><th>Low</th><th>Medium</th><th>High</th></tr>${Array.from({ length: ROWS / 2 + 1 }, (_, k) => `<tr><td>${k === ROWS / 2 ? 'Middle' : k === 0 ? 'Outside' : `${k} in from outside`}</td><td>${pct(k === ROWS / 2 ? odds[k] : odds[k] * 2)}</td><td>${fmtX(tables.low[k])}</td><td>${fmtX(tables.medium[k])}</td><td>${fmtX(tables.high[k])}</td></tr>`).join('')}</table>
  <p>Long-run return: ${pct(returns.low)} on low, ${pct(returns.medium)} on medium, ${pct(returns.high)} on high.</p>`);

await Promise.all([document.fonts.load('20px "Lalezar Tabular"'), document.fonts.load('40px "Logo plinko"', 'CrystalPlinko')]);
view.fit();
