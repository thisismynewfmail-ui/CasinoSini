// Getaway: a chase down the coast road, seen from behind the car. The server announces
// every ramp at the start; the road shows each one coming with its boost and its odds.
import { $, $$, boot, el, icon, fmtX, fmtX2, clamp, lerp, rand, pick, TAU, prefs, calm, pct } from '../core/util.js';
import { wait, ease, hitStop, slowMo, Spring } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { setOdds, openOdds, scene, pulse, go } from '../core/shell.js';
import { flight, fly, canvas, sprite, reach, playOn, afterMs } from '../core/flight.js';

const { return: RETURN, ramps: RAMPS, first: FIRST, gap: EVERY } = boot.rules, HY = 0.04;                        // the horizon, in screen heights above the middle, as in the world shader
const ZONES = [[1, 'Through the gears'], [1.25, 'Coast road'], [2, 'Blue lights behind'], [3, 'Helicopter overhead'], [5, 'Every car in the county'], [10, 'State police'], [20, 'The whole coast is looking'], [50, 'Front page news'], [150, 'A legend']];
const WANTED = [1.25, 2, 3, 5, 10];
const HEAT = ['#ff4fd8', '#ff6f9a', '#ffb02e', '#27e9ff', '#8fb4ff', '#c48bff'];
const heat = m => HEAT[Math.min(HEAT.length - 1, Math.floor(Math.log2(Math.max(1, m)) * 1.2))];
const odds = b => ({ 1.25: '4 in 5', 1.5: '2 in 3', 2: '1 in 2' }[b] || pct(1 / b, 0));
const turbo = () => prefs.get('turbo');

const art = {};
for (const k of ['car', 'police', 'sedan', 'coupe', 'wagon', 'truck', 'block', 'heli']) { art[k] = new Image(); art[k].src = `/static/img/getaway/${k}.svg`; }
for (const k of ['lamp', 'rocket', 'gems/diamond', 'slots/scatter', 'slots/wild']) { art[k] = new Image(); art[k].src = `/static/img/${k}.svg`; }

// ---- The road ----

const ROAD = 6.4, LANES = [-4, 0, 4], GAP = 30, LIP = 1.7;
let dist = 400, speed = 14, F = 1, CD = 7.6, camH = 2.7, camX = 0, hy = 0, lift = 0;
const wave = (s, a, w, p) => a * Math.sin(s * w + p);
const bend = s => wave(s, 0.0021, 0.0051, 1.3) + wave(s, 0.0013, 0.0137, 0);
const heading = s => -0.0021 / 0.0051 * Math.cos(s * 0.0051 + 1.3) - 0.0013 / 0.0137 * Math.cos(s * 0.0137);
const rise = s => wave(s, 0.026, 0.0069, 0.6) + wave(s, 0.016, 0.0171, 2);
const hash = n => { const x = Math.sin(n * 127.1 + 3.1) * 43758.5453; return x - Math.floor(x); };

let Z = [], X = [], Y = [], S = [], hint = 0;
/** The centre line ahead of the camera: bends and hills summed up from here to the horizon. */
function survey(rampZ) {
  Z = [1.15]; S = [dist + 1.15]; X = [0]; Y = [0]; hint = 0;
  const flat = z => (rampZ == null ? 1 : clamp((Math.abs(z - rampZ) - 45) / 110)), tilt = rise(dist) * 0.7;
  let s = Math.ceil((dist + 1.3) / 3) * 3, head = 0;
  while (s - dist < 430) {
    const z = s - dist, i = Z.length - 1, dz = z - Z[i], m = s - dz / 2, f = flat(z);
    head += bend(m) * f * dz; Z.push(z); S.push(s); X.push(X[i] + head * dz); Y.push(Y[i] + (rise(m) - tilt) * f * dz);
    s += z < 72 || s % 6 ? 3 : z < 200 || s % 15 ? 6 : 15;
  }
}
/** Page position and pixels per metre of a point x metres from the centre line, z ahead, h up. */
function at(z, x = 0, h = 0) {
  if (z < Z[hint]) hint = 0;
  while (hint < Z.length - 2 && Z[hint + 1] < z) hint++;
  const t = clamp((z - Z[hint]) / (Z[hint + 1] - Z[hint])), k = F * v.H / z;
  return [v.W / 2 + (lerp(X[hint], X[hint + 1], t) + x - camX) * k, hy + (camH + lift - lerp(Y[hint], Y[hint + 1], t) - h) * k, k];
}
const quad = (a, b, c, d) => { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.fill(); };
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const shades = {};
/** A colour fading into the evening haze with distance. */
function shade(c, z) {
  const k = Math.min(9, Math.floor(z / 40)), key = c + k;
  if (!shades[key]) { const a = hex(c), b = [176, 52, 120], t = (k / 9) ** 1.2 * 0.8; shades[key] = `rgb(${a.map((n, i) => Math.round(lerp(n, b[i], t)))})`; }
  return shades[key];
}

let logo = null;
const v = canvas(view => { CD = view.phone ? 10.5 : 7.6; camH = view.phone ? 2.15 : 2.7; hy = view.H * (0.5 - HY); logo = null; }), g = v.g;

function drawRoad() {
  const far = v.W * 3;
  for (let i = Z.length - 2; i >= 0; i--) {
    const z0 = Z[i], z1 = Z[i + 1], a = at(z0, 0), b = at(z1, 0);
    if (b[1] >= a[1]) continue;                                     // the far side of a crest
    const band = Math.floor(S[i] / 12) % 2, k0 = a[2], k1 = b[2], L = x => [a[0] + x * k0, a[1]], R = x => [b[0] + x * k1, b[1]];
    g.fillStyle = shade(band ? '#2a0f3c' : '#240b36', z0); quad(L(ROAD), [Math.max(far, a[0] + far), a[1] + 1], [Math.max(far, b[0] + far), b[1]], R(ROAD));
    g.fillStyle = shade('#1a0a2e', z0); quad([a[0] - 8.6 * k0, a[1] + 7 * k0], L(-8.2), R(-8.2), [b[0] - 8.6 * k1, b[1] + 7 * k1]);
    g.fillStyle = shade(band ? '#3b2150' : '#341c48', z0); quad(L(-8.3), L(-ROAD), R(-ROAD), R(-8.3));
    g.fillStyle = shade(band ? '#1e1433' : '#1b112f', z0); quad(L(-ROAD), [a[0] + ROAD * k0, a[1] + 1], R(ROAD), R(-ROAD));
  }
  // Sun on the tarmac
  const e = at(260), glow = v.H * 0.95; g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.34; g.save(); g.translate(e[0], e[1]); g.scale(1, 0.55); g.beginPath(); g.rect(-glow, 0, glow * 2, glow); g.clip(); g.drawImage(fx.glowSprite('#ff6a5a'), -glow / 2, -glow / 2, glow, glow); g.restore(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  // Lane dashes
  for (let s = Math.floor(dist / 11) * 11; s < dist + 210; s += 11) {
    const z0 = Math.max(1.3, s - dist), z1 = s + 4.6 - dist;
    if (z1 < 1.5) continue;
    g.fillStyle = `rgba(255,232,248,${0.85 * (1 - (s - dist) / 230)})`;
    for (const x of [-2, 2]) quad(at(z0, x - 0.09), at(z0, x + 0.09), at(z1, x + 0.09), at(z1, x - 0.09));
  }
  // Neon edges
  g.globalCompositeOperation = 'lighter';
  for (const [x, c] of [[-6.1, '#27e9ff'], [6.1, '#ff4fd8']]) for (const [w, a] of [[0.55, 0.13], [0.26, 0.28], [0.1, 1]]) {
    g.fillStyle = fx.rgba(c, a); g.beginPath();
    for (let i = 0; i < Z.length; i++) { const p = at(Z[i], x - w); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }
    for (let i = Z.length - 1; i >= 0; i--) { const p = at(Z[i], x + w); g.lineTo(p[0], p[1]); }
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
}

// ---- Things beside and on the road ----

const sprites = {};
function offscreen(key, w, h, paint) { if (!sprites[key]) { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); sprites[key] = c; } return sprites[key]; }
const palm = i => offscreen(`palm${i}`, 300, 420, (q, w, h) => {
  const lean = [-50, 36, -16][i], top = [w / 2 + lean, 128];
  q.lineCap = 'round'; const bark = q.createLinearGradient(0, 128, 0, h); bark.addColorStop(0, '#5a1846'); bark.addColorStop(1, '#14061f');
  q.fillStyle = bark; q.beginPath(); q.moveTo(w / 2 - 13, h); q.quadraticCurveTo(w / 2 + lean * 0.1 - 8, h * 0.6, top[0] - 7, top[1]); q.lineTo(top[0] + 7, top[1]); q.quadraticCurveTo(w / 2 + lean * 0.1 + 10, h * 0.6, w / 2 + 14, h); q.fill();
  q.strokeStyle = 'rgba(255,130,120,.5)'; q.lineWidth = 2; for (let y = h - 14; y > 140; y -= 15) { const t = (h - y) / (h - 128), x = w / 2 + lean * t * t; q.beginPath(); q.moveTo(x - 9 + t * 4, y); q.lineTo(x + 2, y - 4); q.stroke(); }
  for (let n = 0; n < 11; n++) {
    const a = -Math.PI * 0.98 + n * Math.PI * 1.96 / 10 * 0.5 + (n % 2) * 0.12 - 0.02, len = 118 + (n * 37 % 30), dx = Math.cos(a), dy = Math.sin(a);
    for (let t = 0.06; t < 1; t += 0.05) { const x = top[0] + dx * t * len, y = top[1] + dy * t * len * 0.72 + t * t * 82, s = 27 * (1 - t * 0.55); q.strokeStyle = n % 3 === 0 && t > 0.3 ? '#7a2058' : '#1c0828'; q.lineWidth = 4.5 * (1 - t * 0.6); q.beginPath(); q.moveTo(x, y); q.lineTo(x - dy * s * 0.35 + dx * 6, y + s); q.moveTo(x, y); q.lineTo(x + dy * s * 0.5 + dx * 12, y + s * 0.35); q.stroke(); }
  }
});
const tower = i => offscreen(`tower${i}`, 200, 480, (q, w, h) => {
  const r = n => hash(n + i * 31), c = q.createLinearGradient(0, 0, 0, h); c.addColorStop(0, ['#4a1a6a', '#2c1258', '#5a1a5a'][i]); c.addColorStop(1, '#1a0830'); q.fillStyle = c; q.fillRect(14, 30, w - 28, h); q.fillRect(50, 8, w - 100, 40); q.fillRect(w / 2 - 2, 0, 4, 20);
  for (let y = 46; y < h; y += 20) for (let x = 26; x < w - 30; x += 19) if (r(x * 3.1 + y) > 0.42) { q.fillStyle = r(x + y * 7) > 0.7 ? '#6fe6ff' : '#ffc470'; q.globalAlpha = 0.35 + 0.65 * r(x * y); q.fillRect(x, y, 11, 11); }
  q.globalAlpha = 1; q.strokeStyle = ['#ff4fd8', '#27e9ff', '#ffb02e'][i]; q.lineWidth = 4; q.strokeRect(14, 30, w - 28, h + 9);
});
const BOARDS = ['lamp', 'slots/wild', 'rocket', 'gems/diamond', 'slots/scatter'];

function stand(im, z, x, h, w, base = 0) { const [px, py, k] = at(z, x, base); g.drawImage(im, px - w * k / 2, py - h * k, w * k, h * k); }

function scenery(list) {
  for (let n = Math.floor(dist / 17); n * 17 < dist + 330; n++) { const z = n * 17 - dist; if (z > 2.4) list.push([z, () => { const i = n % 3; stand(palm(i), z, 9.6 + hash(n) * 7, 8.5 + hash(n + 9) * 2.5, 7); }]); }
  for (let n = Math.floor(dist / 46); n * 46 < dist + 420; n++) { const z = n * 46 - dist; if (z > 14) list.push([z + 30, () => { const w = 14 + hash(n + 3) * 9; stand(tower(n % 3), z + 30, 32 + hash(n) * 46, w * (1.5 + hash(n + 7) * 1.4), w); }]); }
  for (let n = Math.floor(dist / 34); n * 34 < dist + 260; n++) {
    const z = n * 34 - dist; if (z < 2.6) continue;
    list.push([z, () => {
      const a = at(z, -7.9), b = at(z, -7.9, 6.6), c = at(z, -5.2, 7.1), k = a[2];
      g.strokeStyle = shade('#3a1a58', z); g.lineWidth = Math.max(1, 0.13 * k); g.lineCap = 'round'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.quadraticCurveTo(b[0], c[1], c[0], c[1]); g.stroke();
      g.globalCompositeOperation = 'lighter'; const q = 2.6 * k; g.globalAlpha = 0.85; g.drawImage(fx.glowSprite('#7fe8ff'), c[0] - q / 2, c[1] - q / 2, q, q); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }]);
  }
  for (let n = Math.floor(dist / 240); n * 240 < dist + 260; n++) {
    const z = n * 240 + 90 - dist; if (z < 4) continue;
    list.push([z, () => {
      const a = at(z, 9, 2.6), k = a[2], w = 6.6 * k, h = 3.6 * k; if (k < 1) return;
      g.fillStyle = '#14061f'; g.fillRect(a[0] + w * 0.16, a[1], 0.22 * k, 2.6 * k); g.fillRect(a[0] + w * 0.8, a[1], 0.22 * k, 2.6 * k);
      const c = g.createLinearGradient(0, a[1] - h, 0, a[1]); c.addColorStop(0, '#3a1470'); c.addColorStop(1, '#0c0428'); g.fillStyle = c; g.fillRect(a[0], a[1] - h, w, h);
      const pic = art[BOARDS[((n % 5) + 5) % 5]], q = h * 0.84 * pic.width / (pic.height || 1), im = sprite(pic, q); if (im) g.drawImage(im, a[0] + w / 2 - q / 2, a[1] - h * 0.92, q, h * 0.84);
      const on = Math.floor(clock * 2 + n) % 2; g.strokeStyle = on ? '#ff4fd8' : '#27e9ff'; g.lineWidth = Math.max(1.5, 0.11 * k); g.strokeRect(a[0], a[1] - h, w, h);
    }]);
  }
  // The rail on the sea side
  list.push([0, () => {
    for (let s = Math.ceil((dist + 2.2) / 6) * 6; s < dist + 130; s += 6) { const a = at(s - dist, -7.5), b = at(s - dist, -7.5, 0.95); g.strokeStyle = shade('#574070', s - dist); g.lineWidth = Math.max(1, a[2] * 0.1); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    for (const [lo, hi, c] of [[0.5, 0.92, '#8f7ab8'], [0.8, 0.92, '#ffb0c8']]) { g.fillStyle = c; g.beginPath(); for (let i = 1; i < Z.length && Z[i] < 260; i++) { const p = at(Z[i], -7.5, hi); i > 1 ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } for (let i = Z.length - 1; i > 0; i--) if (Z[i] < 260) { const p = at(Z[i], -7.5, lo); g.lineTo(p[0], p[1]); } g.fill(); }
  }, 999]);
}

// ---- Traffic ----

const traffic = [];
function drive(dt, rampS) {
  const busy = flight.mode === 'down' ? 0 : 5;
  if (traffic.length < busy && Math.random() < dt * 2.4) {
    const s = dist + rand(250, 360), lane = pick(LANES);
    if (!traffic.some(t => Math.abs(t.s - s) < 26) && !(rampS && Math.abs(s - rampS) < 120)) traffic.push({ s, x: lane, v: rand(11, 17), kind: pick(['sedan', 'coupe', 'wagon', 'sedan', 'coupe', 'truck']), side: 0 });
  }
  for (let i = traffic.length - 1; i >= 0; i--) {
    const t = traffic[i], z = t.s - dist; t.s += t.v * dt * (speed / 60 + 0.4);
    if (!t.side && z < CD + 1.2) { t.side = 1; if (speed > 30 && !jump) { const pan = clamp((t.x - car.x) / 4, -1, 1); sound.noise({ dur: 0.34, attack: 0.05, vol: 0.11, type: 'bandpass', f: 1300, fTo: 300, q: 0.7, pan }); if (!calm()) fx.shake(0.07); } }
    if (z < 1.6 || (rampS && t.s > rampS - 75 && t.s < rampS + 80 && z > 60)) traffic.splice(i, 1);
  }
}
function vehicle(im, z, x, { w = 2.35, h = 0, turn = 0, tail = 1, shadow = 1 } = {}) {
  const [px, py, k] = at(z, x, h), W = w * k, H = W * im.height / im.width, gy = at(z, x)[1];
  g.globalAlpha = 0.5 * shadow; g.fillStyle = '#05010c'; g.beginPath(); g.ellipse(px, gy, W * 0.5, W * 0.075, 0, 0, TAU); g.fill(); g.globalAlpha = 1;
  g.save(); g.translate(px, py); if (turn) { g.rotate(turn * 0.4); g.transform(1, 0, -turn * 0.5, 1, 0, 0); } const c = sprite(im, W); if (c) g.drawImage(c, -W / 2, -H * 0.97, W, H); g.restore();
  if (tail) { g.globalCompositeOperation = 'lighter'; const q = W * 0.5, y = py - H * (im === art.truck ? 0.15 : 0.4); g.globalAlpha = 0.5 * tail; for (const s of [-1, 1]) g.drawImage(fx.glowSprite('#ff2d55'), px + s * W * 0.27 - q / 2, y - q / 2, q, q); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  return { x: px, y: py, w: W, h: H };
}
function beacon(x, y, w, phase = 0) {                              // the light bar: about twice a second
  const red = Math.sin(clock * 13 + phase) > 0; g.globalCompositeOperation = 'lighter';
  for (const [s, c, on] of [[-1, '#ff2d55', red], [1, '#2f7dff', !red]]) { const q = w * (on ? 1.5 : 0.35); g.globalAlpha = on ? 0.95 : 0.4; g.drawImage(fx.glowSprite(c), x + s * w * 0.13 - q / 2, y - q / 2, q, q); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}

// ---- Ramps ----

let next = 0, jump = null, leapAt = 0, fall = null, block = null, leaving = null, wipe = 0, clock = 0;
function drawRamp(list, z, boost) {
  const face = z - 9;
  if (z + GAP < 1.5) return;
  list.push([z + GAP + 1, () => {                                   // the missing stretch of road
    const a = Math.max(1.3, z), b = Math.max(1.4, z + GAP); if (b < 1.6) return;
    const top = at(b)[1], c = g.createLinearGradient(0, top, 0, top + v.H * 0.3); c.addColorStop(0, '#1a0634'); c.addColorStop(0.4, '#0b0320'); c.addColorStop(1, '#04010c'); g.fillStyle = c;
    const n = 9, edge = (s, o, amp) => Array.from({ length: n }, (_, i) => at(Math.max(1.3, s + (i % 2 ? amp : 0)), lerp(-8.3, 8.4, i / (n - 1)) + o));
    const nearE = edge(a, 0, 1.2), farE = edge(b, 0, -1.6).reverse(); g.beginPath(); [...nearE, ...farE].forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.fill();
    g.save(); g.clip();                                             // the broken face on the far side, and the sea below
    for (let i = 0; i < n - 1; i++) { const x0 = lerp(-8.3, 8.4, i / (n - 1)), x1 = lerp(-8.3, 8.4, (i + 1) / (n - 1)), d = 2.1 + hash(i + 3) * 1.7; g.fillStyle = i % 2 ? '#4a2160' : '#3c194f'; quad(at(b - 1.6, x0), at(b - 1.6, x1), at(b - 1.6, x1, -d), at(b - 1.6, x0, -d)); }
    g.fillStyle = 'rgba(255,120,160,.35)'; for (let i = 0; i < 22; i++) { const z2 = lerp(Math.max(3, a), b, hash(i + 40)), q = at(z2, lerp(-8, 8, hash(i)), -4.5), l = q[2] * (0.5 + hash(i + 7)) * (0.6 + 0.4 * Math.sin(clock * 2 + i)); g.fillRect(q[0] - l, q[1], l * 2, Math.max(1, q[2] * 0.04)); }
    g.restore();
    g.strokeStyle = '#ffb02e'; g.lineWidth = Math.max(1, at(b)[2] * 0.09); g.beginPath(); farE.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
  }]);
  if (z > (jump ? CD - 2.4 : 1.5)) list.push([Math.max(1.4, z - 0.1), () => {
    const a = Math.max(1.3, face), h0 = LIP * (a - face) / 9, A = at(a, -3.3, h0), B = at(a, 3.3, h0), C = at(z, 3.3, LIP), D = at(z, -3.3, LIP), E = at(z, 3.3), G = at(z, -3.3);
    g.fillStyle = '#14061f'; quad(D, C, E, G);
    const c = g.createLinearGradient(0, D[1], 0, A[1]); c.addColorStop(0, '#ffcf6a'); c.addColorStop(0.5, '#ff6f4a'); c.addColorStop(1, '#a01c86'); g.fillStyle = c; quad(A, B, C, D);
    g.fillStyle = '#2b0024cc'; for (let i = 0; i < 4; i++) { const t0 = (i + 0.15) / 4, t1 = (i + 0.6) / 4, y = t => face + t * 9; if (y(t0) < a) continue; const p = (t, x) => at(y(t), x, LIP * t); g.beginPath(); [p(t0, -3), p(t1, 0), p(t0, 3), p(t0 + 0.1, 3), p(t1 + 0.11, 0), p(t0 + 0.1, -3)].forEach((q, n) => (n ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.fill(); }
    g.globalCompositeOperation = 'lighter'; for (const [w, o] of [[9, 0.25], [3, 1]]) { g.strokeStyle = fx.rgba('#fff0b8', o); g.lineWidth = w * clamp(A[2] / 60, 0.3, 1.6); g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(D[0], D[1]); g.lineTo(C[0], C[1]); g.lineTo(B[0], B[1]); g.stroke(); } g.globalCompositeOperation = 'source-over';
  }]);
  for (const s of [-1, 1]) if (z - 4 > 2) list.push([z - 4, () => {  // barricades either side
    const a = at(z - 4, s * 5, 0), k = a[2], w = 2.7 * k, h = 0.5 * k; g.fillStyle = '#f2ecff'; g.fillRect(a[0] - w / 2, a[1] - 1.1 * k, w, h); g.fillStyle = '#ff3a5e'; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(a[0] - w / 2 + i * w / 4, a[1] - 0.6 * k); g.lineTo(a[0] - w / 2 + (i + 0.5) * w / 4, a[1] - 0.6 * k); g.lineTo(a[0] - w / 2 + (i + 1) * w / 4, a[1] - 1.1 * k); g.lineTo(a[0] - w / 2 + (i + 0.5) * w / 4, a[1] - 1.1 * k); g.fill(); }
    g.fillStyle = '#14061f'; g.fillRect(a[0] - w * 0.4, a[1] - 0.6 * k, 0.1 * k, 0.6 * k); g.fillRect(a[0] + w * 0.36, a[1] - 0.6 * k, 0.1 * k, 0.6 * k);
    if (Math.sin(clock * 12 + s) > 0) { g.globalCompositeOperation = 'lighter'; const q = 1.8 * k; g.drawImage(fx.glowSprite('#ffb02e'), a[0] - q / 2, a[1] - 1.3 * k - q / 2, q, q); g.globalCompositeOperation = 'source-over'; }
  }]);
  const sz = z - 62; if (sz > 2.2) list.push([sz, () => {            // the sign over the road
    const a = at(sz, -7.6), b = at(sz, 7.6), k = a[2], top = a[1] - 8.4 * k, h = 2.9 * k; g.fillStyle = '#1c0a30'; g.fillRect(a[0] - 0.16 * k, top, 0.32 * k, 8.4 * k); g.fillRect(b[0] - 0.16 * k, top, 0.32 * k, 8.4 * k); g.fillRect(a[0], top, b[0] - a[0], 0.3 * k);
    const x = a[0] + 2.2 * k, w = b[0] - a[0] - 4.4 * k; g.fillStyle = '#0a0218'; g.fillRect(x, top, w, h); g.strokeStyle = '#ffb02e'; g.lineWidth = Math.max(1, 0.12 * k); g.strokeRect(x, top, w, h);
    g.save(); g.beginPath(); g.rect(x, top, w, h); g.clip(); g.fillStyle = '#ffcf6a';
    for (let i = -1; i < 7; i++) { const q = x + w * ((i + (clock * 1.4) % 1) / 6), u = h * 0.3; g.globalAlpha = 0.35 + 0.65 * ((i + 7) % 3 === 0); g.beginPath(); g.moveTo(q, top + h * 0.78); g.lineTo(q + w * 0.06, top + h * 0.28); g.lineTo(q + w * 0.12, top + h * 0.78); g.lineTo(q + w * 0.09, top + h * 0.78); g.lineTo(q + w * 0.06, top + h * 0.28 + u); g.lineTo(q + w * 0.03, top + h * 0.78); g.fill(); }
    g.restore();
  }]);
}

// ---- The car ----

const car = { x: 0, lane: 0, steer: 0, h: 0, spin: 0, shown: true, spring: new Spring(0, 30, 9), think: 0, burn: 0 };
let mx = 0, keen = 0, engine = null, siren = null, wanted = 0, heli = 0;
const cops = [{ x: -4.4, p: 0 }, { x: 4.4, p: 2.4 }];
const spot = () => { const p = at(CD, car.x, car.h); return { x: p[0], y: p[1] - 0.6 * p[2] }; };

function steer(dt, rampZ) {
  if ((car.think -= dt) < 0) {
    car.think = 0.35;
    if (rampZ != null && rampZ < 130) car.lane = 0;
    else { const room = LANES.map(l => Math.min(200, ...traffic.filter(t => Math.abs(t.x - l) < 2.5 && t.s > dist + CD - 4).map(t => t.s - dist - CD))); const here = LANES.indexOf(car.lane); if (room[here] < speed * 1.1) car.lane = LANES[room.indexOf(Math.max(...room))]; }
  }
  car.spring.target = leaving ? 15 : car.lane + (rampZ != null && rampZ < 60 ? 0 : mx * 0.9);
  const was = car.x; car.x = car.spring.step(dt); car.steer = lerp(car.steer, clamp((car.x - was) / Math.max(dt, 1e-3) / 26, -0.5, 0.5) + bend(dist) * 18, 1 - Math.exp(-dt * 9));
}

function drawCar(dt) {
  if (!car.shown) return;
  const jitter = speed > 20 && !car.h ? Math.sin(dist * 0.9) * 0.014 + Math.sin(dist * 2.3) * 0.009 : 0;
  const p = at(CD, car.x, car.h + jitter), W = 2.35 * p[2];
  g.globalCompositeOperation = 'lighter'; g.globalAlpha = jump ? 0 : 0.4; const u = W * 1.9; g.save(); g.translate(p[0], at(CD, car.x)[1]); g.scale(1, 0.2); g.drawImage(fx.glowSprite('#27e9ff'), -u / 2, -u / 2, u, u); g.restore(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  const b = vehicle(art.car, CD, car.x, { h: car.h + jitter, turn: car.steer + car.spin, tail: 1 + (leaving ? 1 : 0), shadow: jump ? 0 : 1 });
  if (car.burn > 0.02) { g.globalCompositeOperation = 'lighter'; for (const s of [-0.34, -0.26, 0.26, 0.34]) { const q = W * 0.34 * car.burn * rand(0.75, 1.15); g.drawImage(fx.glowSprite(s < 0 === Math.random() < 0.5 ? '#6fd8ff' : '#ff8fe0'), b.x + s * W - q / 2, b.y - b.h * 0.14 - q / 2, q, q * 1.15); } g.globalCompositeOperation = 'source-over'; }
}

function makeLogo() {
  const w = Math.min(v.W * 0.92, v.H * 0.95), c = document.createElement('canvas'); let px = w * 0.34; c.width = w * v.D; c.height = px * 2 * v.D;
  const q = c.getContext('2d'); q.scale(v.D, v.D); q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round'; q.font = `${px}px "Logo getaway"`; px *= Math.min(1, w * 0.84 / q.measureText('Getaway').width); q.font = `${px}px "Logo getaway"`;
  q.translate(w / 2, px * 0.98); q.rotate(-0.09); const t = 'Getaway';
  q.shadowColor = '#ff2fb0'; q.shadowBlur = px * 0.35 * v.D; q.lineWidth = px * 0.16; q.strokeStyle = '#5a0a6a'; q.strokeText(t, 0, 0); q.shadowBlur = 0; q.lineWidth = px * 0.12; q.strokeStyle = '#2b0024'; q.strokeText(t, 0, px * 0.03); q.lineWidth = px * 0.055; q.strokeStyle = '#ff6fe0'; q.strokeText(t, 0, 0);
  const ink = q.createLinearGradient(0, -px * 0.42, 0, px * 0.42); [[0, '#ffffff'], [0.3, '#bfeaff'], [0.5, '#4a7ad0'], [0.52, '#2a1a70'], [0.6, '#ff8fd0'], [0.85, '#ffe2b0'], [1, '#ffffff']].forEach(([o, k]) => ink.addColorStop(o, k)); q.fillStyle = ink; q.fillText(t, 0, 0);
  logo = { c, w, h: px * 2, mid: px * 0.98 };
}

// ---- Every frame ----

const rampBox = $('#ramp'), lamps = $$('#wanted .ic');
$('#mult').append(rampBox, $('#wanted'));
let gone = 0;
function frame(dt, now, real) {
  clock = now;
  const mode = flight.mode, driving = mode === 'flying' || mode === 'out', a = mode === 'down' ? Math.log(flight.mult) : reach();
  const want = mode === 'idle' ? 15 + keen * 10 : mode === 'arming' ? 26 : mode === 'down' ? (fall ? 16 : block ? (block.hit ? 0 : 62) : 0) : 40 + 52 * (1 - Math.exp(-a * 0.8));
  speed = lerp(speed, want, 1 - Math.exp(-dt * (mode === 'down' ? 9 : 1.9))); dist += speed * dt;
  const rush = clamp((speed - 20) / 70); F = lerp(F, lerp(1.06, v.phone ? 0.86 : 0.76, rush), 1 - Math.exp(-dt * 3));

  // The next ramp is placed by the clock, so the lip is under the car exactly when the server says
  const ramp = mode === 'flying' ? flight.ramps[next] : null;
  let rampZ = ramp ? CD + (ramp[0] - flight.t) * speed : null;
  if (ramp && flight.t >= ramp[0]) { takeOff(ramp); next++; rampZ = null; }
  if (ramp && rampZ > 330) rampZ = null;
  showRamp(ramp);
  const lipZ = jump ? jump.s - dist : rampZ;

  steer(dt, rampZ); drive(dt, lipZ == null ? null : dist + lipZ);
  if (jump) {
    const u = (dist + CD - jump.s) / jump.len;
    if (fall) { fall.t += dt; car.h = LIP + 2.2 * fall.t - 15 * fall.t * fall.t; car.spin = lerp(car.spin, 0.5, dt * 2.5); if (car.h < -3.4 && car.shown) wreck(true); }
    else { car.h = u < 0 ? 0 : LIP * (1 - u) + 4 * jump.high * u * (1 - u); if (u >= 1) land(); }
  } else if (rampZ != null && rampZ - CD < 9) car.h = LIP * clamp(1 - (rampZ - CD) / 9);
  else car.h = Math.max(0, car.h - dt * 9);
  lift = lerp(lift, jump && !fall ? car.h * 0.42 : 0, 1 - Math.exp(-dt * 7));
  const up = scene.params[3] = lerp(scene.params[3] || 1, jump && !fall ? 1.85 : 1, 1 - Math.exp(-dt * 5));
  hy = v.H * (0.5 - HY + 0.07 * Math.max(0, up - 1));
  camX = lerp(camX, clamp(car.x * 0.42, -2.6, 2.6), 1 - Math.exp(-dt * 4));
  if (leapAt && performance.now() >= leapAt) { leapAt = 0; if (flight.mode === 'flying') leap(); }

  scene.snap = true; scene.params = [clamp(heading(dist) * 1.5, -1, 1), dist, lerp(scene.params[2], clamp(a * 0.42), 1 - Math.exp(-dt * 1.2)), up]; scene.energy = driving ? rush * 0.5 : 0;
  sound.score.lift = driving ? clamp(0.35 + rush * 0.6) : 0;
  car.burn = lerp(car.burn, mode === 'arming' ? 0.9 : jump && !fall ? 1.5 : driving ? 0.35 + rush * 0.4 : keen * 0.7, 1 - Math.exp(-dt * 8));
  const gear = Math.log(Math.max(1, speed / 9)) / Math.log(1.42), rev = jump ? 1.15 : gear % 1; engine?.set(0.28 + rev * 0.72, rush);
  if (Math.floor(gear) !== gone) { if (Math.floor(gear) > gone && driving) { sound.noise({ dur: 0.1, vol: 0.1, f: 900 }); car.burn = 1.2; } gone = Math.floor(gear); }
  const level = mode === 'flying' ? WANTED.filter(m => flight.mult >= m).length : mode === 'idle' || mode === 'arming' ? 0 : wanted;
  if (level !== wanted) { if (level > wanted && mode === 'flying') chase(level); wanted = level; lamps.forEach((n, i) => n.classList.toggle('on', i < level)); }
  siren?.set(wanted / 5); heli = lerp(heli, wanted >= 3 && mode !== 'down' ? 1 : 0, 1 - Math.exp(-dt * 1.5));
  if (rush > 0.3 && !calm() && Math.random() < rush * 0.7) { const s = pick([-1, 1]), y = rand(0.2, 1) * v.H; streaks.push({ x: v.W / 2 + s * v.W * rand(0.3, 0.52), y, t: 0, l: rand(0.12, 0.3) }); }
  if (wipe > 0) wipe = Math.max(0, wipe - real * 2.6);
  render(dt, lipZ, jump ? jump.boost : ramp?.[1], rush);
}

const streaks = [];
function render(dt, lipZ, boost, rush) {
  g.setTransform(v.D, 0, 0, v.D, 0, 0); g.clearRect(0, 0, v.W, v.H);
  survey(lipZ);
  drawRoad();
  const list = []; scenery(list);
  if (lipZ != null) drawRamp(list, lipZ, boost);
  for (const t of traffic) { const z = t.s - dist; if (z > 1.8) list.push([z, () => vehicle(art[t.kind], z, t.x, { w: t.kind === 'truck' ? 2.9 : 2.2 })]); }
  // Flankers surge and fall back; the harder they want you the closer they sit
  if (wanted >= 2 && flight.mode !== 'idle') cops.slice(0, wanted >= 4 ? 2 : 1).forEach((c, i) => {
    const z = leaving ? CD - 2 + (leaving.t ** 2) * 70 + i * 6 : CD - 1.9 + Math.sin(clock * 0.8 + c.p) * 2.1 + (1 - clamp(c.in = clamp((c.in || 0) + dt * 0.7))) * -6, x = clamp(c.x + car.x * 0.35, -5.3, 5.3);
    if (z > 1.9 && !jump) list.push([z, () => { const b = vehicle(art.police, z, x, { w: 2.35 }); beacon(b.x, b.y - b.h * 0.95, b.w, c.p); }]);
  });
  else cops.forEach(c => { c.in = 0; });
  if (block) list.push([block.z, () => {
    for (const s of [-1, 1]) { const im = art.block, [x, y, k] = at(block.z, s * 3.2), w = 5.6 * k, h = w * im.height / im.width; g.save(); g.translate(x, y); g.rotate(s * 0.035); const c = sprite(im, w); if (c) g.drawImage(c, -w / 2, -h * 0.96, w, h); g.restore(); beacon(x + w * 0.03, y - h * 0.9, w * 0.4, s); }
  }]);
  list.push([CD, () => drawCar(dt)]);
  list.sort((a, b) => b[0] - a[0]).forEach(o => o[1]());
  if (heli > 0.02) drawHeli();
  drawMirror();
  g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
  for (let i = streaks.length - 1; i >= 0; i--) { const q = streaks[i]; q.t += dt; if (q.t > q.l) { streaks.splice(i, 1); continue; } const k = q.t / q.l, dx = q.x - v.W / 2, dy = q.y - hy, e = 1 + k * 0.7; g.strokeStyle = `rgba(255,200,240,${0.32 * Math.sin(k * Math.PI) * rush})`; g.lineWidth = 2.4; g.beginPath(); g.moveTo(v.W / 2 + dx * e, hy + dy * e); g.lineTo(v.W / 2 + dx * (e + 0.24), hy + dy * (e + 0.24)); g.stroke(); }
  g.globalCompositeOperation = 'source-over';
  if (!logo && document.fonts.check('20px "Logo getaway"')) makeLogo();
  sign = lerp(sign, flight.mode === 'idle' ? 0 : 1, 1 - Math.exp(-dt * (flight.mode === 'idle' ? 6 : 4)));
  if (logo && sign < 0.97) { const k = 1 + sign * sign * 2.4, y = $y + Math.sin(clock * 1.1) * 4; g.globalAlpha = 1 - sign; g.drawImage(logo.c, v.W / 2 - logo.w * k / 2, y - logo.mid * k, logo.w * k, logo.h * k); g.globalAlpha = 1; }
  if (wipe > 0) for (let i = 0; i < 5; i++) { const k = ease.inOut(clamp(wipe * 1.5 - i * 0.1)), w = v.W / 5 + 2; g.fillStyle = ['#2b0024', '#5a0a6a', '#8f1278', '#5a0a6a', '#2b0024'][i]; g.fillRect(i * v.W / 5, v.H * (1 - k), w, v.H * k); }
}
let sign = 0, $y = 0;
const placeSign = () => { const r = $('#mult-n').getBoundingClientRect(); $y = r.top + r.height / 2 + v.H * 0.01; };
addEventListener('resize', placeSign); placeSign();

function drawHeli() {
  const w = clamp(v.W * 0.15, 86, 190), side = clamp(Math.sin(clock * 0.3) * 2.6, -1, 1), x = v.W * (0.5 + 0.33 * side + 0.03 * Math.sin(clock * 0.7)), y = v.top + v.H * (0.15 + 0.03 * Math.sin(clock * 0.9)) - (1 - heli) * v.H * 0.4, im = art.heli, h = w * im.height / im.width, c = spot(), flip = side > 0 ? -1 : 1;
  g.globalCompositeOperation = 'lighter'; const beam = g.createLinearGradient(x, y, c.x, c.y + 20); beam.addColorStop(0, `rgba(214,236,255,${0.34 * heli})`); beam.addColorStop(1, 'rgba(214,236,255,.05)'); g.fillStyle = beam; const r = v.H * 0.13; g.beginPath(); g.moveTo(x - 3, y + h * 0.4); g.lineTo(x + 3, y + h * 0.4); g.lineTo(c.x + r, c.y + 30); g.lineTo(c.x - r, c.y + 30); g.fill(); g.globalAlpha = 0.5; g.beginPath(); g.moveTo(x - 4, y + h * 0.4); g.lineTo(x + 4, y + h * 0.4); g.lineTo(c.x + r * 1.25, c.y + 34); g.lineTo(c.x - r * 1.25, c.y + 34); g.fill();
  g.globalAlpha = 0.2 * heli; g.beginPath(); g.ellipse(c.x, c.y + 30, r, r * 0.24, 0, 0, TAU); g.fillStyle = '#d6ecff'; g.fill(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.save(); g.translate(x, y); g.scale(flip, 1); g.rotate(0.06); const hc = sprite(im, w); if (hc) g.drawImage(hc, -w * 0.58, -h * 0.2, w, h); g.strokeStyle = 'rgba(210,225,255,.5)'; g.lineWidth = 3; g.beginPath(); g.ellipse(0, -h * 0.07, w * 0.6 * Math.abs(Math.sin(clock * 31)) + 8, 2.5, 0, 0, TAU); g.stroke(); g.restore();
  if (Math.sin(clock * 9) > 0) { g.globalCompositeOperation = 'lighter'; g.drawImage(fx.glowSprite('#ff2d55'), x - 16, y + h * 0.3, 32, 32); g.globalCompositeOperation = 'source-over'; }
}

/** Who is behind: one set of headlights for each lamp lit on the wanted meter. */
function drawMirror() {
  if (v.W < 1000 || flight.mode === 'idle') return;
  const w = 300, h = 54, x = v.W / 2 - w / 2, y = 7; g.save(); g.beginPath(); g.roundRect(x, y, w, h, 17); g.fillStyle = '#12061f'; g.fill(); g.clip();
  const c = g.createLinearGradient(0, y, 0, y + h); c.addColorStop(0, '#1c0a3a'); c.addColorStop(0.4, '#4a1450'); c.addColorStop(0.42, '#140824'); c.addColorStop(1, '#1e0f34'); g.fillStyle = c; g.fillRect(x, y, w, h);
  g.strokeStyle = '#ffe2f4'; g.lineWidth = 1.5; for (let i = 0; i < 5; i++) { const k = ((i / 5 + dist * -0.011) % 1 + 1) % 1, t = 1 - k; g.globalAlpha = t; g.beginPath(); g.moveTo(x + w / 2, y + h * (0.42 + 0.58 * t * t)); g.lineTo(x + w / 2, y + h * (0.42 + 0.58 * Math.min(1, t * t + 0.1))); g.stroke(); } g.globalAlpha = 1;
  for (let i = 0; i < wanted; i++) { const near = 0.5 + 0.13 * Math.sin(clock * (0.6 + i * 0.13) + i * 2), px = x + w / 2 + [0, -74, 76, -124, 122][i] * (0.8 + near * 0.3) + Math.sin(clock + i) * 4, s = 17 + near * 13, py = y + h * 0.5 + near * 9; g.fillStyle = '#05020c'; g.beginPath(); g.roundRect(px - s, py - s * 0.36, s * 2, s * 0.8, 5); g.fill(); g.beginPath(); g.roundRect(px - s * 0.6, py - s * 0.78, s * 1.2, s * 0.5, 4); g.fill(); g.globalCompositeOperation = 'lighter'; for (const d of [-1, 1]) g.drawImage(fx.glowSprite('#fff2d8'), px + d * s * 0.66 - s * 0.55, py - s * 0.45, s * 1.1, s * 1.1); g.globalCompositeOperation = 'source-over'; beacon(px, py - s * 0.82, s * 1.3, i * 1.7); }
  g.restore(); g.strokeStyle = '#6a4a8c'; g.lineWidth = 3; g.beginPath(); g.roundRect(x, y, w, h, 17); g.stroke();
}

// ---- Moments ----

function showRamp(ramp) {
  const left = ramp ? ramp[0] - flight.t : 0, on = ramp && left > 0 && left < 4.2;
  if (rampBox.hidden === !on) { if (on) rampBox.style.setProperty('--left', clamp(left / 4.2)); rampBox.classList.toggle('near', on && left < 1.5); return; }
  rampBox.hidden = !on;
  if (!on) return;
  $('b', rampBox).textContent = fmtX(ramp[1]); $('span', rampBox).textContent = 'Ramp ahead'; $('small', rampBox).textContent = `Clears ${odds(ramp[1])}`;
  [0, 0.11].forEach(d => sound.tone(880, { type: 'square', at: d, dur: 0.07, vol: 0.05, lp: 2600 }));
}
function takeOff([, boost]) {
  jump = { s: dist + CD, len: 44, high: 2.2 + boost * 0.5, boost }; leapAt = performance.now() + 175;
  if (!calm()) slowMo(0.34, 1050);
  sound.whoosh(true, 0.8); sound.tone(90, { type: 'sawtooth', dur: 0.5, vol: 0.12, to: 260, lp: 1400 }); fx.shake(0.2);
  const p = spot(); if (!calm()) fx.burst(p.x, p.y + 20, { n: 20, colors: ['#ffcf6a', '#ffffff'], angle: -Math.PI / 2, spread: 2.4, speed: [100, 420], g: 700 });
}
/** Only once the number has really moved: the far side of the gap. */
function leap() {
  const p = spot(); sound.fanfare(1); sound.rankUp(); pulse(1);
  fx.ring(p.x, p.y, { end: v.H * 0.5, width: 26, color: '#ffcf6a', life: 0.9 }); fx.ring(p.x, p.y, { end: v.H * 0.32, width: 14, color: '#ff6fe0', life: 0.7 });
  fx.burst(p.x, p.y, { n: 60, kinds: ['star', 'spark', 'glow'], colors: ['#ffcf6a', '#ff6fe0', '#ffffff', '#27e9ff'], speed: [140, 800], g: 200, life: [0.5, 1.3] });
  fx.pop(p.x, p.y - v.H * 0.13, `${fmtX(jump?.boost ?? 1.5)}`, 'big');
}
function land() {
  jump = null; car.h = 0; const p = spot();
  sound.tone(80, { dur: 0.35, vol: 0.5, to: 36 }); sound.noise({ dur: 0.45, vol: 0.18, f: 2300, fTo: 900, q: 3 }); fx.shake(0.4);
  fx.burst(p.x, p.y + 24, { n: 34, colors: ['#ffcf6a', '#ffffff', '#ff8f3f'], angle: -Math.PI / 2, spread: 2.9, speed: [120, 640], g: 1100, life: [0.25, 0.7] });
}
function chase(level) {
  if (level === 1) siren ??= sound.hold((c, out) => {
    const o = c.createOscillator(), l = c.createOscillator(), d = c.createGain(), f = c.createBiquadFilter(), m = c.createGain(); o.type = 'sawtooth'; o.frequency.value = 860; l.frequency.value = 0.42; d.gain.value = 300; f.type = 'bandpass'; f.frequency.value = 1000; f.Q.value = 1.2; m.gain.value = 0;
    l.connect(d).connect(o.frequency); o.connect(f).connect(m).connect(out); return { nodes: [o, l], vol: 0.05, attack: 0.4, set: (t, k) => m.gain.setTargetAtTime(k, t, 0.5) };
  });
  sound.noise({ dur: 0.12, vol: 0.12, f: 2600, q: 4 }); sound.tone(1250, { type: 'square', dur: 0.16, vol: 0.035, to: 700, lp: 2400 });
  if (level === 3) for (let i = 0; i < 14; i++) sound.noise({ at: i * 0.085, dur: 0.06, vol: 0.07 * (1 - i / 16), type: 'lowpass', f: 260 });
}
const quiet = () => { engine?.stop(0.05); engine = null; siren?.stop(0.2); siren = null; };

function wreck(water) {
  const p = spot(); p.y = Math.min(p.y, v.floor - 10); car.shown = false; quiet(); hitStop(70);
  sound.boom(1); fx.shake(0.95); fx.flash('#ff7a5a', 0.32, 420); pulse(1);
  fx.ring(p.x, p.y, { end: v.H * 0.55, width: 32, color: '#ffe0b0', life: 0.8, squash: 0.5 });
  fx.burst(p.x, p.y, { n: 64, kinds: ['spark', 'glow'], colors: ['#fff3c4', '#ffb02e', '#ff4f6a'], angle: -Math.PI / 2, spread: 2.6, speed: [180, 1050], g: 700, life: [0.5, 1.3] });
  fx.burst(p.x, p.y, { n: 24, kinds: ['shard'], colors: ['#2fd6ee', '#0c7fae', '#12142e', '#ff3a5e'], angle: -Math.PI / 2, spread: 2.2, speed: [260, 900], g: 1100, drag: 0.4, life: [0.9, 1.8], size: [6, 17] });
  if (water) { sound.noise({ at: 0.1, dur: 1, vol: 0.22, attack: 0.05, type: 'highpass', f: 1500, wet: 0.4 }); fx.burst(p.x, v.floor, { n: 40, kinds: ['glow'], colors: ['#d6b0ff', '#ffffff', '#8fd8ff'], angle: -Math.PI / 2, spread: 0.9, speed: [300, 1100], g: 1500, life: [0.5, 1.1], size: [3, 8] }); }
  if (!calm()) for (let i = 0; i < 16; i++) fx.emit('smoke', { x: p.x + rand(-60, 60), y: p.y + rand(-30, 20), vx: rand(-120, 120), vy: rand(-260, -40), drag: 1.2, size: 70, end: 300, life: rand(0.9, 2), alpha: 0.55, color: pick(['#2c1240', '#4a2050', '#1c0a2c']), vr: rand(-1, 1) });
}

fly({
  go: 'Drive', icon: 'car', cash: 'Take the exit', idle: 'Keys are in it', arming: 'Burning rubber', zones: ZONES, heat, frame, armMs: 760,
  autoNote: m => `Takes the exit the moment you're at ${fmtX2(m)} or more.`,
  arm() {
    Object.assign(car, { shown: true, spin: 0, h: 0 }); jump = fall = block = leaving = null; next = 0; engine?.stop(0.02);
    engine = sound.hold((c, out) => {
      const a = c.createOscillator(), b = c.createOscillator(), s = c.createOscillator(), f = c.createBiquadFilter(), m = c.createGain(); a.type = b.type = 'sawtooth'; s.type = 'square'; b.detune.value = 11; f.type = 'lowpass'; f.Q.value = 3; m.gain.value = 0.5;
      a.connect(f); b.connect(f); s.connect(m).connect(f); f.connect(out);
      return { nodes: [a, b, s], vol: 0.085, attack: 0.08, set: (t, rev, load) => { const q = 48 + rev * 92; a.frequency.setTargetAtTime(q, t, 0.05); b.frequency.setTargetAtTime(q * 1.5, t, 0.05); s.frequency.setTargetAtTime(q / 2, t, 0.05); f.frequency.setTargetAtTime(340 + rev * 900 + load * 1100, t, 0.06); } };
    });
    sound.noise({ dur: 0.8, attack: 0.08, vol: 0.16, f: 2500, fTo: 1700, q: 5 });
    const p = at(CD, car.x); if (!calm()) for (let i = 0; i < (turbo() ? 8 : 26); i++) { const s = i % 2 ? 1 : -1; fx.emit('smoke', { x: p[0] + s * p[2] * 0.85, y: p[1], vx: s * rand(20, 190), vy: rand(-90, 10), drag: 1.5, size: 30, end: 210, life: rand(0.7, 1.5), alpha: 0.5, color: pick(['#e8c4f0', '#c48fd8', '#ffb0c8']), delay: rand(0.35), vr: rand(-1, 1) }); }
  },
  lift(resumed) {
    if (!resumed) { sound.whoosh(true, 0.7); fx.shake(0.3); return; }
    this.arm(); next = flight.ramps.filter(([t]) => t <= flight.t).length; speed = 70;
  },
  step() { pulse(0.5); },
  out() {
    leaving = { t: 0 }; sound.noise({ dur: 0.7, attack: 0.03, vol: 0.2, f: 2600, fTo: 1500, q: 5, pan: 0.5 }); sound.win(3); car.spring.k = 9; car.spring.c = 4;
    const p = spot(); fx.ring(p.x, p.y, { end: v.H * 0.3, width: 16, color: '#35f39a' }); fx.burst(p.x, p.y, { n: 30, kinds: ['star', 'spark'], colors: ['#7dffc0', '#ffffff', '#ffc940'], speed: [120, 520], g: 260 });
    return p;
  },
  async away(r) {
    const go_ = performance.now(), run = async () => { while (leaving && performance.now() - go_ < 2600) { leaving.t = (performance.now() - go_) / 1000; if (leaving.t > 0.95) car.shown = false; await wait(0); } };
    run(); [0.25, 0.6].forEach(d => sound.noise({ at: d, dur: 0.5, attack: 0.1, vol: 0.13, f: 1500, fTo: 380, q: 0.8 }));
    await wait(turbo() ? 300 : 620); engine?.stop(0.25); engine = null;
    if (r.point > r.pay) await playOn(r, m => `The road runs on: ${m}`, afterMs(r));
    $('#zone').textContent = r.ramp != null ? `The next jump would have missed, at ${fmtX2(r.point)}` : `The roadblock was at ${fmtX2(r.point)}`;
    await wait(turbo() ? 420 : 950);
  },
  ended: r => (r.ramp != null ? 'Short of the far side' : 'Roadblock'),
  async crash(r) {
    leapAt = 0;
    if (r.ramp != null) { if (!jump) takeOff(flight.ramps[r.ramp]); leapAt = 0; fall = { t: 0 }; sound.tone(520, { type: 'triangle', dur: 0.9, vol: 0.1, to: 90 }); await wait(turbo() ? 320 : 520); if (car.shown) wreck(true); }
    else {
      jump = null; block = { z: CD + 34, hit: false }; sound.noise({ dur: 0.4, vol: 0.24, f: 2900, fTo: 1900, q: 6 }); sound.tone(1100, { type: 'square', dur: 0.2, vol: 0.05, to: 600, lp: 2600 });
      const ms = turbo() ? 240 : 400, t = performance.now(); for (let k = 0; k < 1;) { await wait(0); k = clamp((performance.now() - t) / ms); block.z = lerp(CD + 34, CD + 1.6, k); car.steer = Math.sin(k * 9) * 0.3; }
      block.hit = true; wreck(false);
    }
    await wait(turbo() ? 460 : 1000);
  },
  reset() {
    quiet(); if (!car.shown || fall || block || leaving) { wipe = 1; dist += 300; traffic.length = 0; }
    jump = fall = block = leaving = null; leapAt = 0; next = 0; Object.assign(car, { shown: true, spin: 0, h: 0, lane: 0 }); Object.assign(car.spring, { value: 0, v: 0, target: 0, k: 30, c: 9 });
  },
});

addEventListener('pointermove', e => { mx = (e.clientX / innerWidth) * 2 - 1; }, { passive: true });
go.node.addEventListener('pointerenter', () => { if (flight.mode === 'idle') { keen = 1; sound.tone(70, { type: 'sawtooth', dur: 0.4, vol: 0.06, to: 130, lp: 700 }); } });
go.node.addEventListener('pointerleave', () => { keen = 0; });
document.fonts.load('40px "Logo getaway"'); document.fonts.load('20px "Lalezar Tabular"');

setOdds('How Getaway pays', `
  <p>Take an exit whenever you like and your bet is multiplied by the number on screen. Where the chase ends is drawn by the house as you pull away, and shown after every drive.</p>
  <div><h3>Ramps</h3><table><tr><th>Ramp</th><th>Clears</th><th>How common</th><th>Turns 2.00× into</th></tr>${Object.keys(RAMPS).map(Number).map(b => `<tr><td>${fmtX(b)}</td><td>${odds(b)}</td><td>${pct(RAMPS[b] ?? RAMPS[b.toFixed(1)], 0)}</td><td>${fmtX2(2 * b)}</td></tr>`).join('')}</table><p>The first comes ${FIRST[0]} to ${FIRST[1]} seconds in, then one every ${EVERY[0]} to ${EVERY[1]} seconds. A bigger ramp pays more and misses more, in exact proportion.</p></div>
  <div><h3>How far drives get</h3><table><tr><th>At least</th><th>Drives</th></tr>${[1.5, 2, 3, 5, 10, 25, 100].map(m => `<tr><td>${fmtX2(m)}</td><td>${pct(RETURN / m)}</td></tr>`).join('')}</table></div>
  <p>Every exit returns about ${pct(RETURN, 0)} of what's bet over the long run, before a ramp or after one.</p>`);
$('.flight').append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Odds`, style: 'right:18px;top:0' }));
