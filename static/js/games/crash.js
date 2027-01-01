// Aether Crash: the rocket climbs from the pad past the planets until it goes.
import { $, boot, el, icon, fmtX2, clamp, lerp, rand, pick, TAU, prefs, calm, pct } from '../core/util.js';
import { wait, ease, hitStop, slowMo } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { setOdds, openOdds, scene, pulse, go } from '../core/shell.js';
import { flight, fly, canvas, sprite, reach, playOn, afterMs } from '../core/flight.js';

const RETURN = boot.rules.return;
const ZONES = [[1, 'On the pad'], [1.12, 'Over the city'], [1.5, 'Into the clouds'], [2, 'Through the sound barrier'], [2.5, 'Stratosphere'], [3.2, 'Edge of space'], [5, 'Earth orbit'], [7.5, 'Passing the moon'], [13, 'Asteroid belt'], [19, 'The ringed world'], [30, 'Nebula'], [60, 'Down the wormhole'], [150, 'Beyond the charts']];
const HEAT = ['#ff8f3f', '#ffb52e', '#ffd15c', '#6fd8ff', '#5f9bff', '#a88bff', '#ff6fd0', '#ff5fae'];
const heat = m => HEAT[Math.min(HEAT.length - 1, Math.floor(Math.log2(Math.max(1, m)) * 1.3))];

const art = {};
for (const [k, src] of Object.entries({ rocket: 'rocket', capsule: 'capsule', satellite: 'crash/satellite', station: 'crash/station' })) { art[k] = new Image(); art[k].src = `/static/img/${src}.svg`; }
const ship = { x: 0, y: 0, tilt: 0, rise: 0, shown: true, throttle: 0, lean: 0 };
const pod = { on: false, x: 0, y: 0, vy: 0, t: 0 };
let flown = 0, blast = 0, engine = null, beat = 0, sign = null, cone = 0, arms = 0, keen = 0, mx = 0, sunk = 0;
let signY = 0;
const v = canvas(() => { sign = null; const r = $('#mult-n').getBoundingClientRect(); signY = r.top + r.height / 2; }), g = v.g;

const size = () => clamp(Math.min(v.W * (v.phone ? 0.4 : 0.34), (v.floor - v.top) * 0.4), 104, 290);
const home = () => ({ x: v.W / 2, y: v.top + (v.floor - v.top) * (v.phone ? 0.68 : 0.64) });
const padTop = () => v.floor - size() * 0.10;
const nozzle = () => { const s = size(), a = ship.tilt; return { x: ship.x - Math.sin(a) * s * 0.5, y: ship.y + Math.cos(a) * s * 0.5 }; };

// ---- The sign over the pad ----

function makeSign() {
  const s = size(), w = Math.min(v.W * 0.94, s * 3.9), h = w * 0.2, c = document.createElement('canvas'); c.width = w * v.D; c.height = h * 1.9 * v.D;
  const q = c.getContext('2d'); q.scale(v.D, v.D); q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round';
  let px = h * 0.72; q.font = `${px}px "Logo crash"`; px *= Math.min(1, w * 0.86 / q.measureText('Aether Crash').width); q.font = `${px}px "Logo crash"`;
  const y = h * 0.95;
  for (const [lw, col, blur, a] of [[px * 0.2, '#ff8f3f', px * 0.7, 0.55], [px * 0.13, '#ff5a1e', px * 0.35, 0.9]]) { q.globalAlpha = a; q.shadowColor = '#ff8f3f'; q.shadowBlur = blur * v.D; q.lineWidth = lw; q.strokeStyle = col; q.strokeText('Aether Crash', w / 2, y); }
  q.shadowBlur = 0; q.globalAlpha = 1; q.lineWidth = px * 0.1; q.strokeStyle = '#2b0d00'; q.strokeText('Aether Crash', w / 2, y);
  const ink = q.createLinearGradient(0, y - px * 0.5, 0, y + px * 0.5); ink.addColorStop(0, '#ffffff'); ink.addColorStop(0.55, '#ffe2bd'); ink.addColorStop(1, '#ff9a4a'); q.fillStyle = ink; q.fillText('Aether Crash', w / 2, y);
  sign = { c, w, h: h * 1.9, mid: y, px };
}

// ---- Exhaust: its own pool, drawn under the rocket ----

const flames = [];
function exhaust(dt) {
  if (ship.throttle <= 0.02 || !ship.shown) return;
  const n = nozzle(), s = size(), power = ship.throttle, count = calm() ? 1 : Math.round(1 + power * 2.6);
  for (let i = 0; i < count; i++) flames.push({ x: n.x + rand(-1, 1) * s * 0.075, y: n.y, vx: -Math.sin(ship.tilt) * 300 + rand(-34, 34), vy: (430 + power * 620) * rand(0.7, 1.15), t: 0, life: rand(0.22, 0.46), s: s * rand(0.14, 0.26) * (0.7 + power * 0.5), hue: Math.random() });
  if (!calm() && reach() < 1.3 && Math.random() < 0.5) flames.push({ smoke: true, x: n.x + rand(-9, 9), y: n.y + s * 0.3, vx: rand(-44, 44), vy: 260 + power * 260, t: 0, life: rand(0.9, 1.6), s: s * 0.18 });
}

/** The steady flame under the nozzle, three tongues deep. */
function jet(s, now) {
  const p = ship.throttle; if (p < 0.03) return;
  const n = nozzle(), long = s * (0.35 + p * 0.95) * (1 + 0.07 * Math.sin(now * 61) + 0.05 * Math.sin(now * 37)), hot = heat(flight.mult);
  g.globalCompositeOperation = 'lighter'; g.save(); g.translate(n.x, n.y - s * 0.03); g.rotate(ship.tilt);
  for (const [w, l, c, a] of [[0.135, 1, hot, 0.5], [0.1, 0.72, '#ffb52e', 0.75], [0.058, 0.44, '#fff6d8', 0.95]]) {
    const len = long * l, r = s * w, f = g.createLinearGradient(0, 0, 0, len); f.addColorStop(0, fx.rgba(c, a)); f.addColorStop(0.45, fx.rgba(c, a * 0.7)); f.addColorStop(1, fx.rgba(c, 0)); g.fillStyle = f;
    const sway = Math.sin(now * 29 + l * 5) * r * 0.25; g.beginPath(); g.moveTo(-r * 0.7, 0); g.bezierCurveTo(-r * 1.5, len * 0.3, -r * 0.5 + sway, len * 0.7, sway, len); g.bezierCurveTo(r * 0.5 + sway, len * 0.7, r * 1.5, len * 0.3, r * 0.7, 0); g.fill();
  }
  g.restore();
}

// ---- What the rocket passes on the way ----

const SIGHTS = [[1.32, 'plane'], [1.75, 'balloon'], [3.7, 'satellite'], [5.6, 'station'], ...Array.from({ length: 15 }, (_, i) => [13 + i * 0.42, 'rock']), [33, 'satellite'], ...Array.from({ length: 8 }, (_, i) => [40 + i * 2.1, 'rock'])];
let seen = 0;
const passing = [];
const rockShape = () => Array.from({ length: 11 }, (_, i) => { const a = i / 11 * TAU, r = rand(0.72, 1.1); return [Math.cos(a) * r, Math.sin(a) * r]; });
function sights(m) {
  while (seen < SIGHTS.length && m >= SIGHTS[seen][0]) {
    const [at, kind] = SIGHTS[seen], s = size(), side = seen % 2 ? 1 : -1; seen++;
    if (m > at * 1.15) continue;                                    // rejoined mid-flight: that one is long gone
    const wide = v.phone ? v.W * 0.3 : v.W * rand(0.24, 0.36), o = { kind, t: 0, side, x: v.W / 2 + side * wide, y: -s * 0.8, vy: v.H * 0.34, s: s * 0.9, rot: rand(-0.3, 0.3), vr: rand(-0.12, 0.12) };
    if (kind === 'plane') Object.assign(o, { x: side < 0 ? -s : v.W + s, y: v.H * 0.3, vx: -side * v.W * 0.3, vy: v.H * 0.13, s: s * 0.5 });
    if (kind === 'balloon') Object.assign(o, { s: s * 0.4, vy: v.H * 0.24 });
    if (kind === 'station') Object.assign(o, { s: s * 1.9, vy: v.H * 0.2, vr: 0.05 });
    if (kind === 'rock') Object.assign(o, { x: v.W / 2 + side * rand(s * 0.7, v.W * 0.46), s: s * rand(0.1, 0.42), vy: v.H * rand(0.5, 1.1), vr: rand(-2, 2), shape: rockShape(), pits: Array.from({ length: 4 }, () => [rand(-0.5, 0.5), rand(-0.5, 0.5), rand(0.08, 0.2)]) });
    passing.push(o);
    if (kind === 'station' || kind === 'satellite') [0, 0.12, 0.34].forEach(d => sound.tone(1480, { at: d, dur: 0.07, vol: 0.05, wet: 0.5, pan: side * 0.6 }));
    if (kind === 'plane') sound.noise({ dur: 1.6, attack: 0.6, vol: 0.07, type: 'lowpass', f: 420, pan: side * 0.6 });
  }
}
function drawSights(dt, now) {
  for (let i = passing.length - 1; i >= 0; i--) {
    const o = passing[i]; o.t += dt; o.x += (o.vx || 0) * dt; o.y += o.vy * dt * (flight.mode === 'flying' || flight.mode === 'out' ? 0.8 + reach() * 0.5 : 0.35); o.rot += o.vr * dt;
    if (o.y > v.H + o.s * 1.4 || (o.vx && Math.abs(o.x - v.W / 2) > v.W)) { passing.splice(i, 1); continue; }
    g.save(); g.translate(o.x, o.y); g.rotate(o.kind === 'plane' || o.kind === 'balloon' ? 0 : o.rot);
    const s = o.s, im = art[o.kind];
    if (o.kind === 'station' || o.kind === 'satellite') {
      const w = s, h = w * im.height / im.width, c = sprite(im, w); if (c) g.drawImage(c, -w / 2, -h / 2, w, h);
      if (Math.sin(now * 5) > 0) { g.globalCompositeOperation = 'lighter'; const z = w * 0.16; g.drawImage(fx.glowSprite('#ff4b62'), -z / 2, -h * 0.44 - z / 2, z, z); }
    } else if (o.kind === 'rock') {
      const c = g.createRadialGradient(-s * 0.35, -s * 0.4, s * 0.1, 0, 0, s * 1.1); c.addColorStop(0, '#c9b6a8'); c.addColorStop(0.5, '#7a6672'); c.addColorStop(1, '#1e1626');
      g.fillStyle = c; g.strokeStyle = '#120a1c'; g.lineWidth = Math.max(2, s * 0.07); g.lineJoin = 'round'; g.beginPath(); o.shape.forEach(([x, y], k) => (k ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s))); g.closePath(); g.fill(); g.stroke();
      for (const [x, y, r] of o.pits) { g.fillStyle = 'rgba(20,10,30,.45)'; g.beginPath(); g.ellipse(x * s, y * s, r * s, r * s * 0.8, 0, 0, TAU); g.fill(); g.strokeStyle = 'rgba(255,235,215,.28)'; g.lineWidth = s * 0.03; g.beginPath(); g.arc(x * s, y * s, r * s, 0.3, 2.2); g.stroke(); }
    } else if (o.kind === 'plane') {
      const d = -o.side; g.scale(d, 1); g.fillStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.moveTo(-s * 0.5, -3); g.lineTo(-s * 6, -9); g.lineTo(-s * 6, 9); g.lineTo(-s * 0.5, 3); g.fill();
      g.fillStyle = '#dfe8ff'; g.strokeStyle = '#1b0a2a'; g.lineWidth = s * 0.05; g.beginPath(); g.moveTo(-s * 0.5, -s * 0.02); g.lineTo(-s * 0.58, -s * 0.24); g.lineTo(-s * 0.42, -s * 0.24); g.lineTo(-s * 0.3, -s * 0.07); g.lineTo(s * 0.34, -s * 0.08); g.quadraticCurveTo(s * 0.54, -s * 0.06, s * 0.56, s * 0.02); g.quadraticCurveTo(s * 0.5, s * 0.08, s * 0.3, s * 0.08); g.lineTo(-s * 0.4, s * 0.06); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#8fa4d8'; g.beginPath(); g.moveTo(s * 0.1, s * 0.03); g.lineTo(-s * 0.22, s * 0.26); g.lineTo(-s * 0.08, s * 0.26); g.lineTo(s * 0.24, s * 0.03); g.fill(); g.stroke(); g.fillStyle = '#ffd98a'; for (let k = 0; k < 8; k++) g.fillRect(-s * 0.24 + k * s * 0.07, -s * 0.045, s * 0.03, s * 0.035);
      if (Math.sin(now * 8) > 0.2) { g.globalCompositeOperation = 'lighter'; g.drawImage(fx.glowSprite('#ff4b62'), -s * 0.75, -s * 0.4, s * 0.4, s * 0.4); }
    } else {
      const sway = Math.sin(now * 1.4) * 0.07; g.rotate(sway);
      for (let k = 0; k < 6; k++) { g.fillStyle = ['#ff5fae', '#ffe2c4'][k % 2]; g.beginPath(); g.moveTo(0, s * 0.62); const a = (k / 6 - 0.5) * 2, b = ((k + 1) / 6 - 0.5) * 2; g.bezierCurveTo(a * s * 0.95, s * 0.3, a * s * 0.95, -s * 0.62, 0, -s * 0.62); g.bezierCurveTo(b * s * 0.95, -s * 0.62, b * s * 0.95, s * 0.3, 0, s * 0.62); g.fill(); }
      g.strokeStyle = '#1b0a2a'; g.lineWidth = s * 0.05; g.beginPath(); g.moveTo(0, s * 0.62); g.bezierCurveTo(-s * 0.95, s * 0.3, -s * 0.95, -s * 0.62, 0, -s * 0.62); g.bezierCurveTo(s * 0.95, -s * 0.62, s * 0.95, s * 0.3, 0, s * 0.62); g.stroke(); g.fillStyle = '#a8431a'; g.fillRect(-s * 0.12, s * 0.74, s * 0.24, s * 0.18); g.strokeRect(-s * 0.12, s * 0.74, s * 0.24, s * 0.18); g.lineWidth = s * 0.02; g.beginPath(); g.moveTo(-s * 0.1, s * 0.74); g.lineTo(-s * 0.05, s * 0.56); g.moveTo(s * 0.1, s * 0.74); g.lineTo(s * 0.05, s * 0.56); g.stroke();
    }
    g.restore(); g.globalCompositeOperation = 'source-over';
  }
}

// ---- Drawing ----

/** The pad, its gantry arms and the sign slide away beneath the rocket as it climbs. */
function drawPad(s, now, dt) {
  sunk = flown * s * 2.1 + ship.rise * s * 0.9;
  const y = padTop() + sunk, x = v.W / 2, w = s * 1.15, lit = flight.mode === 'arming' || ship.throttle > 0.3;
  arms = lerp(arms, flight.mode === 'idle' ? 0 : 1, 1 - Math.exp(-dt * 6));
  if (!sign && document.fonts.check('20px "Logo crash"')) makeSign();
  if (sign) {
    const sy = signY + sunk, hum = flight.mode === 'idle' ? (Math.sin(now * 0.7) > 0.96 ? 0.55 + 0.45 * Math.abs(Math.sin(now * 23)) : 1) : Math.max(0, 1 - arms * 1.05);
    if (sy < v.H && hum > 0.02) { g.globalAlpha = hum; g.drawImage(sign.c, x - sign.w / 2, sy - sign.mid, sign.w, sign.h); g.globalAlpha = 1; }
  }
  if (y > v.H + s) return;
  for (const side of [-1, 1]) {
    const tx = x + side * s * 0.78, h = s * 1.06;
    g.strokeStyle = '#1b2148'; g.lineWidth = s * 0.03; g.beginPath(); g.moveTo(tx - s * 0.055, y); g.lineTo(tx - s * 0.055, y - h); g.lineTo(tx + s * 0.055, y - h); g.lineTo(tx + s * 0.055, y); g.stroke();
    g.lineWidth = s * 0.014; g.beginPath(); for (let i = 0; i < 8; i++) { g.moveTo(tx - s * 0.055, y - h * i / 8); g.lineTo(tx + s * 0.055, y - h * (i + 1) / 8); g.moveTo(tx + s * 0.055, y - h * i / 8); g.lineTo(tx - s * 0.055, y - h * (i + 1) / 8); } g.stroke();
    // Service arms hold the rocket, then swing clear
    for (const k of [0.42, 0.74]) { const a = arms * 1.15; g.save(); g.translate(tx - side * s * 0.05, y - h * k); g.rotate(side * a); g.fillStyle = '#2a3268'; g.strokeStyle = '#0c1030'; g.lineWidth = s * 0.012; g.beginPath(); g.rect(side > 0 ? -s * 0.47 : 0, -s * 0.022, s * 0.47, s * 0.044); g.fill(); g.stroke(); g.fillStyle = '#ffc940'; g.fillRect(side > 0 ? -s * 0.47 : s * 0.43, -s * 0.034, s * 0.04, s * 0.068); g.restore(); }
    const on = Math.sin(now * (lit ? 13 : 2.4) + side) > 0;
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = on ? 1 : 0.25; const z = s * 0.3; g.drawImage(fx.glowSprite(lit ? '#ff8f3f' : '#ff4b62'), tx - z / 2, y - h - z / 2, z, z); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  const deck = g.createLinearGradient(0, y, 0, y + s * 0.2); deck.addColorStop(0, '#59649c'); deck.addColorStop(0.16, '#262d5c'); deck.addColorStop(1, '#0c1030');
  g.fillStyle = deck; g.beginPath(); g.moveTo(x - w * 0.78, y); g.lineTo(x + w * 0.78, y); g.lineTo(x + w * 0.94, y + s * 0.13); g.lineTo(x + w * 0.94, y + s * 1.6); g.lineTo(x - w * 0.94, y + s * 1.6); g.lineTo(x - w * 0.94, y + s * 0.13); g.fill();
  if (ship.throttle > 0.02) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = ship.throttle; const z = s * 2.3; g.drawImage(fx.glowSprite('#ff8f3f'), x - z / 2, y - z * 0.14, z, z * 0.34); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  for (let i = -5; i <= 5; i++) { const on = lit ? (Math.floor(now * 16) + Math.abs(i)) % 3 === 0 : (Math.floor(now * 2) + i + 10) % 2 === 0; g.fillStyle = on ? '#ffc940' : '#3a3157'; g.fillRect(x + i * w * 0.155 - s * 0.03, y + s * 0.045, s * 0.06, s * 0.026); }
}

function render(dt, now) {
  g.setTransform(v.D, 0, 0, v.D, 0, 0); g.clearRect(0, 0, v.W, v.H);
  const s = size(), hot = heat(flight.mult);
  drawPad(s, now, dt); drawSights(dt, now); exhaust(dt);
  for (const pass of ['smoke', 'fire']) {
    g.globalCompositeOperation = pass === 'fire' ? 'lighter' : 'source-over';
    for (let i = flames.length - 1; i >= 0; i--) {
      const f = flames[i];
      if (!!f.smoke !== (pass === 'smoke')) continue;
      f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt;
      const k = f.t / f.life;
      if (k >= 1 || f.y > v.H + 200) { flames[i] = flames[flames.length - 1]; flames.pop(); continue; }
      if (f.smoke) { const z = f.s * (1 + k * 3.4); g.globalAlpha = 0.13 * (1 - k); g.fillStyle = '#b9c6ee'; g.beginPath(); g.arc(f.x, f.y, z / 2, 0, TAU); g.fill(); }
      else { const z = f.s * (1.25 - k) * 2.1; g.globalAlpha = (1 - k) * 0.85; g.drawImage(fx.glowSprite(k < 0.16 ? '#fff3c4' : f.hue < 0.5 ? hot : '#ff6a1e'), f.x - z / 2, f.y - z / 2, z, z * 1.35); }
    }
  }
  g.globalAlpha = 1;
  const hull = sprite(art.rocket, s * 140 / 228);
  if (ship.shown && hull) {
    const n = nozzle(), w = s * 140 / 228, glow = clamp(reach() / 4);
    if (ship.throttle > 0.02) { const z = s * (0.95 + 0.1 * Math.sin(now * 47)) * (0.6 + ship.throttle * 0.6); g.drawImage(fx.glowSprite('#ff8f3f'), n.x - z / 2, n.y - z * 0.34, z, z); }
    if (glow > 0.3) { const z = s * 2.6; g.globalAlpha = (glow - 0.3) * 0.8; g.drawImage(fx.glowSprite(hot), ship.x - z / 2, ship.y - z / 2, z, z); g.globalAlpha = 1; }
    jet(s, now);
    g.globalCompositeOperation = 'source-over';
    g.save(); g.translate(ship.x, ship.y); g.rotate(ship.tilt); g.drawImage(hull, -w / 2, -s / 2, w, s);
    if (cone > 0) {                                                 // vapour snapped off the hull as it goes through the sound barrier
      const k = 1 - cone; g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) { const r = s * (0.28 + k * 1.15 + i * 0.1), c = g.createRadialGradient(0, 0, r * 0.45, 0, 0, r); c.addColorStop(0, 'rgba(220,240,255,0)'); c.addColorStop(0.75, `rgba(225,242,255,${0.5 * cone})`); c.addColorStop(1, 'rgba(220,240,255,0)'); g.save(); g.translate(0, -s * 0.08 + s * k * (0.3 + i * 0.16)); g.scale(1, 0.3); g.fillStyle = c; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); g.restore(); }
      cone = Math.max(0, cone - dt * 1.5);
    }
    g.restore();
  }
  g.globalCompositeOperation = 'source-over';
  if (pod.on) {
    pod.t += dt; const open = ease.outBack(clamp((pod.t - 0.35) / 0.5));
    pod.vy += ((open > 0.2 ? 62 : 420) - pod.vy) * (1 - Math.exp(-dt * 4)); pod.y += pod.vy * dt; pod.x += Math.sin(pod.t * 1.7) * 26 * dt + 46 * dt * Math.exp(-pod.t);
    const h = s * 0.62, w = h * 140 / 180;
    g.save(); g.translate(pod.x, pod.y); g.rotate(Math.sin(pod.t * 1.9) * 0.16);
    g.save(); g.beginPath(); g.rect(-w, -h / 2 + h * 0.68, w * 2, h * 0.4); g.clip(); g.drawImage(art.capsule, -w / 2, -h / 2, w, h); g.restore();
    if (open > 0) { g.save(); g.translate(0, h * 0.2); g.scale(open, open); g.beginPath(); g.rect(-w, -h * 0.72, w * 2, h * 0.7); g.clip(); g.drawImage(art.capsule, -w / 2, -h / 2 - h * 0.2, w, h); g.restore(); }
    g.restore();
    if (pod.y > v.H + s) pod.on = false;
  }
}

function frame(dt, now) {
  const h = home(), mode = flight.mode, air = mode === 'flying' || mode === 'out', a = mode === 'down' ? Math.log(flight.mult) : reach(), s = size();
  const speed = air ? clamp(0.18 + a * 0.24) : 0;
  flown += dt * (air ? 1.1 + speed * 7 : 0);
  ship.throttle = lerp(ship.throttle, mode === 'arming' ? 0.62 : air ? 0.55 + speed * 0.5 : keen, 1 - Math.exp(-dt * 7));
  const rattle = air ? speed * 2.6 : mode === 'arming' ? 2.2 : keen * 1.5;
  ship.lean = lerp(ship.lean, mode === 'idle' ? mx * 0.035 : 0, 1 - Math.exp(-dt * 4));
  ship.tilt = lerp(ship.tilt, air ? Math.sin(now * 0.9) * 0.05 + mx * 0.07 : ship.lean, 1 - Math.exp(-dt * 3));
  ship.rise = lerp(ship.rise, air ? 1 : 0, 1 - Math.exp(-dt * (air ? 1.3 : 9)));
  ship.x = h.x + (air ? Math.sin(now * 0.63) * v.W * 0.014 + mx * v.W * 0.02 : 0) + rand(-1, 1) * rattle;
  ship.y = lerp(padTop() - s * 0.485, h.y, ship.rise) + rand(-1, 1) * rattle + (air ? Math.sin(now * 1.3) * 5 : 0);
  blast = Math.max(0, blast - dt * 0.9);
  scene.snap = true;
  scene.params = [lerp(scene.params[0], a, mode === 'idle' || mode === 'arming' ? 1 - Math.exp(-dt * 2.6) : 1 - Math.exp(-dt * 9)), flown, lerp(scene.params[2], speed, 1 - Math.exp(-dt * 3)), blast];
  scene.energy = air ? speed : mode === 'arming' ? 0.35 : keen * 0.3;
  engine?.set(speed); sound.score.lift = air ? clamp(0.3 + speed) : 0;
  if (mode === 'flying') { sights(flight.mult); if ((beat -= dt) < 0) { beat = lerp(0.9, 0.36, speed); if (flight.mult > 1.6) sound.tone(64, { dur: 0.13, vol: 0.2 + speed * 0.16, to: 42 }); } }
  render(dt, now);
}

// ---- Moments ----

function steam(n, spread = 320) { if (calm()) return; const p = { x: v.W / 2, y: padTop() }; for (let i = 0; i < n; i++) { const d = i % 2 ? 1 : -1; fx.emit('smoke', { x: p.x + d * rand(0, 50), y: p.y + rand(-4, 20), vx: d * rand(spread * 0.3, spread), vy: rand(-50, 30), drag: 1.7, size: 50, end: 240, life: rand(0.7, 1.7), alpha: 0.5, color: '#a9b4dc', vr: rand(-1, 1) }); } }

function boom() {
  const s = size(); cone = 1; slowMo(0.45, 320);
  sound.noise({ dur: 0.14, vol: 0.5, type: 'highpass', f: 1500, wet: 0.5 }); sound.tone(150, { dur: 0.6, vol: 0.6, to: 30 }); sound.noise({ at: 0.04, dur: 0.9, vol: 0.26, type: 'lowpass', f: 1400, fTo: 90, wet: 0.5 });
  for (const [k, q] of [[3, 0.32], [2.1, 0.3], [4.4, 0.34]]) fx.ring(ship.x, ship.y - s * 0.05, { size: s * 0.3, end: s * k, width: 16, color: '#dff1ff', life: 0.75, squash: q });
  fx.shake(0.42); pulse(0.9);
}

function explode(empty) {
  const c = { x: ship.x, y: ship.y }, s = size(), n = empty ? 0.5 : 1;
  ship.shown = false; flames.length = 0; engine?.stop(0.03); engine = null; blast = empty ? 0.5 : 1;
  if (!empty) hitStop(90);
  sound.boom(n); fx.shake(empty ? 0.25 : 0.95); fx.flash('#ff8a4a', empty ? 0.12 : 0.34, 420); pulse(1);
  fx.ring(c.x, c.y, { end: s * 3, width: 34 * n, color: '#ffd9a0', life: 0.8 }); fx.ring(c.x, c.y, { end: s * 1.9, width: 20 * n, color: '#ff6a1e', life: 0.55, squash: 0.34 });
  fx.burst(c.x, c.y, { n: 60 * n, kinds: ['spark'], colors: ['#fff3c4', '#ffb52e', '#ff6a1e'], speed: [200, 1150], g: 420, life: [0.5, 1.4], size: [2, 6] });
  fx.burst(c.x, c.y, { n: 26 * n, kinds: ['glow'], colors: ['#ff8f3f', '#ffd15c', '#ff4a2e'], speed: [40, 420], g: -60, drag: 3, life: [0.4, 1], size: [14, 40] });
  fx.burst(c.x, c.y, { n: 24 * n, kinds: ['shard'], colors: ['#dfe8ff', '#8fa4d8', '#e01f72', '#ff5a3c'], speed: [180, 820], g: 900, drag: 0.5, life: [1, 2], size: [7, 19], vr: 9 });
  if (!calm()) for (let i = 0; i < 18 * n; i++) fx.emit('smoke', { x: c.x + rand(-50, 50), y: c.y + rand(-50, 50), vx: rand(-170, 170), vy: rand(-190, 90), drag: 1.5, size: 90, end: 340, life: rand(1, 2.3), alpha: 0.55, color: pick(['#4a3a55', '#6b4a4a', '#2c2640']), vr: rand(-1, 1) });
}
const turbo = () => prefs.get('turbo');

fly({
  go: 'Launch', icon: 'rocket', cash: 'Cash out', idle: 'Ready on the pad', arming: 'Ignition', zones: ZONES, heat, frame, armMs: 720,
  autoNote: m => `Reaches ${fmtX2(m)} on ${pct(Math.min(1, RETURN / m))} of flights.`,
  arm() {
    pod.on = false; seen = 0; passing.length = 0;
    engine?.stop(0.02); engine = sound.engine(); steam(turbo() ? 6 : 16, 240);
    sound.noise({ dur: 0.7, attack: 0.3, vol: 0.12, type: 'highpass', f: 2600 });
    if (!turbo()) [0, 0.2, 0.4].forEach((at, i) => sound.tone(520 + i * 130, { type: 'square', at, dur: 0.07, vol: 0.05, lp: 2400 }));
  },
  lift(resumed) {
    if (resumed) { ship.rise = 1; flown = 30; seen = SIGHTS.filter(([m]) => m <= flight.mult).length; engine = sound.engine(); return; }
    sound.whoosh(true, 0.9); sound.tone(70, { dur: 0.9, vol: 0.5, to: 34 }); fx.shake(0.5); steam(30);
    fx.burst(v.W / 2, padTop(), { n: 40, colors: ['#fff3c4', '#ffb52e', '#ff6a1e'], angle: -Math.PI / 2, spread: 2.9, speed: [120, 620], g: 700 });
  },
  step(n) {
    if (n === 2) boom();
    fx.ring(ship.x, ship.y, { size: size() * 0.6, end: size() * 1.6, width: 9, color: heat(flight.mult), life: 0.7 }); pulse(0.6);
  },
  out(r) {
    Object.assign(pod, { on: true, x: ship.x + size() * 0.1, y: ship.y, vy: -160, t: 0 });
    sound.eject(); fx.ring(ship.x, ship.y, { end: 320, width: 18, color: '#35f39a' });
    fx.burst(ship.x, ship.y, { n: 34, kinds: ['spark', 'star'], colors: ['#7dffc0', '#ffffff', '#ffc940'], speed: [120, 560], g: 260 });
    return { x: pod.x, y: pod.y };
  },
  async away(r) {                                                   // the empty rocket races on to where it was always going to end
    if (r.point > r.pay) await playOn(r, m => `The rocket flies on: ${m}`, afterMs(r));
    explode(true); $('#zone').textContent = `The rocket went at ${fmtX2(r.point)}`;
    await wait(turbo() ? 420 : 950);
  },
  ended: () => 'Crashed',
  async crash() { explode(false); await wait(turbo() ? 620 : 1300); },
  reset() { engine?.stop(0.1); engine = null; Object.assign(ship, { shown: true, rise: 0, throttle: 0 }); flown = 0; },
});

addEventListener('pointermove', e => { mx = (e.clientX / innerWidth) * 2 - 1; }, { passive: true });
go.node.addEventListener('pointerenter', () => { if (flight.mode === 'idle') { keen = 0.16; sound.noise({ dur: 0.35, attack: 0.1, vol: 0.05, type: 'lowpass', f: 600 }); } });
go.node.addEventListener('pointerleave', () => { keen = 0; });
document.fonts.load('40px "Logo crash"');

setOdds('How Aether Crash pays', `
  <p>Cash out before the rocket goes and your bet is multiplied by the number on screen. The crash point is drawn by the house at launch and shown after every flight, including the ones you leave early.</p>
  <table><tr><th>Target</th><th>Reached on</th><th>Pays</th></tr>${[1.5, 2, 3, 5, 10, 25, 100].map(m => `<tr><td>${fmtX2(m)}</td><td>${pct(RETURN / m)}</td><td>${fmtX2(m)}</td></tr>`).join('')}</table>
  <p>About ${pct(1 - RETURN, 0)} of flights never leave the pad. Every target returns ${pct(RETURN, 0)} of what's bet over the long run.</p>`);
$('.flight').append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Odds`, style: 'right:18px;top:0' }));
