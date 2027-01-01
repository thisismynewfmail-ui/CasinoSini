// Fortune Wheel. The server picks a segment; the wheel is then thrown to stop there, in a
// small theatre: curtains, a house full of people, spotlights, and a flapper every peg hits.
import { $, $$, boot, el, icon, fmtX, pct, clamp, lerp, rand, TAU, prefs, calm } from '../core/util.js';
import { onFrame, tween, wait, ease, hitStop, Spring } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, hud, bet, go, meter, toggle, celebrate, announce, refused, setOdds, openOdds, checkBroke, scene, pulse, post } from '../core/shell.js';
import { wrap, Rotor, Flapper, drumRoll, cymbal, metal, disc, starPath, sheet, lit, bulb, bulbText } from '../core/wheel.js';

const { wheels, returns } = boot.rules;
const PAINT = { 0: ['#2f1d4b', '#150a28'], 1: ['#3f79ff', '#122d92'], 1.2: ['#2db4ff', '#0a4f9c'], 1.5: ['#a45cff', '#470f9f'], 1.6: ['#a45cff', '#470f9f'], 2: ['#ff4f9a', '#920a49'], 3: ['#2fe08c', '#05623a'], 5: ['#ffcf4a', '#b96405'], 10: ['#ffcf4a', '#b96405'] };
const canvas = $('#stagecraft'), g = canvas.getContext('2d');
let kind = wheels[prefs.get('wheel')] ? prefs.get('wheel') : 'classic';
const segs = () => wheels[kind], N = 20, S = TAU / N, turbo = () => prefs.get('turbo');

let W = 0, H = 0, D = 1, cx = 0, cy = 0, R = 0, floorY = 0, face = null, hasSign = false;
const rotor = new Rotor(rand(TAU), 0.05), flap = new Flapper();
let zoom = 0, dark = 0, lights = 'idle', hit = -1, hitT = 0, rig = 0, curtain = calm() ? 0 : 1;

function layout() {
  const r = $('#space').getBoundingClientRect(), phone = innerWidth <= 900;
  if (r.height < 120) return;
  W = innerWidth; H = innerHeight; D = Math.min(2, devicePixelRatio || 1);
  canvas.width = W * D; canvas.height = H * D;
  const room = phone ? 62 : 0, below = phone ? Math.min(118, r.height * 0.2) : 30;
  R = Math.min((r.width - 40) / 2 / 1.1, (r.height - room - below - 24) / 2 / 1.1);
  cx = r.left + r.width / 2; cy = r.top + room + 24 + R * 1.1; floorY = r.bottom;
  paintFace(); hangSign(r, phone); seatHouse();
}

// ---------------------------------------------------------------------------
// The wheel
// ---------------------------------------------------------------------------

/** Painted once per size, a little larger than shown so it stays sharp when the camera leans in. */
function paintFace() {
  const k = D * 1.25, s = Math.ceil(R * 2 * k), list = segs(), top = Math.max(...list);
  face = sheet(s); const q = face.getContext('2d'); q.translate(s / 2, s / 2); q.scale(k, k);
  const wedge = a => { q.beginPath(); q.moveTo(0, 0); q.arc(0, 0, R * 0.985, a, a + S); q.closePath(); };
  list.forEach((pay, i) => {
    const a = i * S, mid = a + S / 2, [hi, lo] = PAINT[pay];
    const f = q.createRadialGradient(0, 0, R * 0.15, 0, 0, R); f.addColorStop(0, lo); f.addColorStop(0.3, lo); f.addColorStop(0.78, hi); f.addColorStop(0.93, hi); f.addColorStop(1, lo);
    wedge(a); q.fillStyle = f; q.fill();
    q.save(); wedge(a); q.clip();
    if (!pay) {                                                      // velvet, quilted
      q.strokeStyle = 'rgba(190,150,255,.10)'; q.lineWidth = R * 0.005;
      for (let n = -14; n < 15; n++) { q.save(); q.rotate(mid); q.beginPath(); q.moveTo(R * 0.1, n * R * 0.065 - R * 0.5); q.lineTo(R, n * R * 0.065 + R * 0.4); q.moveTo(R * 0.1, n * R * 0.065 + R * 0.5); q.lineTo(R, n * R * 0.065 - R * 0.4); q.stroke(); q.restore(); }
    } else {                                                         // enamel, with rays let into it
      const rays = pay === top ? 7 : 3;
      for (let n = 0; n < rays; n++) { const b = a + S * (n + 0.5) / rays, h = S / rays * 0.24; q.fillStyle = `rgba(255,255,255,${pay === top ? 0.2 : 0.085})`; q.beginPath(); q.moveTo(0, 0); q.arc(0, 0, R, b - h, b + h); q.fill(); }
    }
    const edge = (at, c, w) => { q.strokeStyle = c; q.lineWidth = R * w; q.beginPath(); q.moveTo(Math.cos(at) * R * 0.18, Math.sin(at) * R * 0.18); q.lineTo(Math.cos(at) * R, Math.sin(at) * R); q.stroke(); };
    edge(a, 'rgba(255,255,255,.34)', 0.022); edge(a + S, 'rgba(0,0,0,.5)', 0.026);
    q.restore();
    q.save(); q.rotate(mid); q.translate(R * 0.755, 0); q.rotate(Math.PI / 2); q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round';
    const size = R * (pay ? (pay === top ? 0.17 : 0.135) : 0.1), text = pay ? fmtX(pay) : '0';
    q.font = `${size}px "Lalezar Tabular"`;
    if (pay) {
      q.fillStyle = 'rgba(20,0,30,.55)'; for (let n = 5; n > 0; n--) q.fillText(text, 0, n * size * 0.035);
      q.lineWidth = size * 0.17; q.strokeStyle = lo; q.strokeText(text, 0, 0);
      const ink = q.createLinearGradient(0, -size * 0.45, 0, size * 0.4); ink.addColorStop(0, '#ffffff'); ink.addColorStop(0.55, '#fff6d6'); ink.addColorStop(1, pay === top ? '#ffe08a' : '#ffd98a'); q.fillStyle = ink; q.fillText(text, 0, 0);
    } else { q.fillStyle = 'rgba(214,196,255,.5)'; q.fillText(text, 0, 0); }
    if (pay === top) for (const dx of [-0.085, 0, 0.085]) { q.save(); q.translate(dx * R * 0.8, R * 0.155); q.fillStyle = '#7a3c00'; starPath(q, R * 0.04, R * 0.018, 5); q.fill(); q.fillStyle = '#fff6cf'; starPath(q, R * 0.032, R * 0.014, 5); q.fill(); q.restore(); }
    q.restore();
    const dot = (rad, size2, c) => { q.fillStyle = c; disc(q, Math.cos(mid) * rad * R, Math.sin(mid) * rad * R, size2 * R); q.fill(); };
    if (pay) { dot(0.5, 0.015, '#ffe9a8'); dot(0.43, 0.01, '#ffe9a8aa'); }
  });
  for (let i = 0; i < N; i++) { const a = i * S; q.strokeStyle = metal(q, 0, -R, 0, R); q.lineWidth = R * 0.009; q.beginPath(); q.moveTo(Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2); q.lineTo(Math.cos(a) * R * 0.985, Math.sin(a) * R * 0.985); q.stroke(); }
  for (const [rad, w] of [[0.925, 0.006], [0.345, 0.012], [0.315, 0.004]]) { q.strokeStyle = metal(q, -R, -R, R, R); q.lineWidth = R * w; disc(q, 0, 0, R * rad); q.stroke(); }
}

// Which segment is under the pointer at the top, for any angle
const under = a => Math.floor(wrap(-Math.PI / 2 - a) / S);
const tip = () => ({ x: cx, y: cy - R * 0.95 });

function drawStand() {
  g.fillStyle = '#16040f'; g.beginPath(); g.moveTo(cx - R * 0.13, cy); g.lineTo(cx - R * 0.46, floorY + 40); g.lineTo(cx + R * 0.46, floorY + 40); g.lineTo(cx + R * 0.13, cy); g.fill();
  g.strokeStyle = metal(g, cx - R * 0.5, cy, cx + R * 0.5, cy + R); g.lineWidth = R * 0.032; g.stroke();
}

function drawWheel(now) {
  const halo = g.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.75); halo.addColorStop(0, `rgba(255,180,80,${0.3 + scene.energy * 0.3})`); halo.addColorStop(1, 'rgba(255,120,60,0)'); g.fillStyle = halo; disc(g, cx, cy, R * 1.75); g.fill();
  // Rim
  g.save(); g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = 44; g.shadowOffsetY = 20; g.fillStyle = metal(g, cx - R, cy - R, cx + R, cy + R); disc(g, cx, cy, R * 1.12); g.fill(); g.restore();
  g.fillStyle = '#3d0716'; disc(g, cx, cy, R * 1.09); g.fill(); g.strokeStyle = 'rgba(255,236,180,.5)'; g.lineWidth = R * 0.005; disc(g, cx, cy, R * 1.088); g.stroke();
  g.fillStyle = metal(g, cx + R, cy - R, cx - R, cy + R); disc(g, cx, cy, R * 1.014); g.fill();
  // Face, smeared across the distance it covers in one frame
  const a = rotor.angle, smear = Math.min(0.5, Math.abs(rotor.omega) / 60), copies = smear > 0.012 ? Math.min(9, 2 + Math.round(smear * 46)) : 1;
  for (let i = 0; i < copies; i++) { g.save(); g.translate(cx, cy); g.rotate(a - smear * i / copies * 1.25); g.globalAlpha = 1 / (i + 1); g.drawImage(face, -R, -R, R * 2, R * 2); g.restore(); }
  g.globalAlpha = 1;
  // Light that stays put while the wheel turns under it
  const key = g.createRadialGradient(cx - R * 0.35, cy - R * 0.55, R * 0.05, cx - R * 0.2, cy - R * 0.3, R * 1.35); key.addColorStop(0, 'rgba(255,255,255,.26)'); key.addColorStop(0.35, 'rgba(255,240,220,.05)'); key.addColorStop(0.62, 'rgba(10,0,20,.02)'); key.addColorStop(1, 'rgba(10,0,20,.48)');
  g.fillStyle = key; disc(g, cx, cy, R * 0.985); g.fill();
  if (hit >= 0) {
    const from = a + hit * S, p = 0.5 + 0.5 * Math.sin(hitT * 9), won = segs()[hit] > 1, out = won ? ease.outBack(clamp(hitT / 0.35)) * R * 0.035 : 0, mid = from + S / 2;
    g.save(); g.translate(Math.cos(mid) * out, Math.sin(mid) * out);
    if (won) { g.save(); g.shadowColor = PAINT[segs()[hit]][0]; g.shadowBlur = 40; g.fillStyle = '#000'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R * 0.985, from, from + S); g.fill(); g.clip(); g.shadowBlur = 0; g.translate(cx, cy); g.rotate(a); g.drawImage(face, -R, -R, R * 2, R * 2); g.restore(); }
    g.globalCompositeOperation = 'lighter'; g.fillStyle = won ? `rgba(255,246,214,${0.1 + 0.3 * p})` : 'rgba(160,120,255,.10)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R * 0.985, from, from + S); g.closePath(); g.fill(); g.globalCompositeOperation = 'source-over';
    if (won) { g.strokeStyle = '#fff6cf'; g.lineWidth = R * 0.014; g.stroke(); }
    g.restore();
  }
  // Pegs on the segment edges
  for (let i = 0; i < N; i++) {
    const b = a + i * S, x = cx + Math.cos(b) * R * 0.955, y = cy + Math.sin(b) * R * 0.955, r = R * 0.022;
    g.fillStyle = 'rgba(0,0,0,.45)'; disc(g, x, y + r * 0.6, r * 1.15); g.fill();
    const c = g.createRadialGradient(x - r * 0.4, y - r * 0.4, 0, x, y, r); c.addColorStop(0, '#fff'); c.addColorStop(0.5, '#ffd76a'); c.addColorStop(1, '#8c4704'); g.fillStyle = c; disc(g, x, y, r); g.fill();
  }
  // Hub
  g.save(); g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = 22; g.fillStyle = metal(g, cx - R * 0.2, cy - R * 0.2, cx + R * 0.2, cy + R * 0.2); disc(g, cx, cy, R * 0.19); g.fill(); g.restore();
  const core = g.createRadialGradient(cx - R * 0.045, cy - R * 0.055, 0, cx, cy, R * 0.15); core.addColorStop(0, '#ffc4d0'); core.addColorStop(0.3, '#ff2f5e'); core.addColorStop(1, '#4d041b'); g.fillStyle = core; disc(g, cx, cy, R * 0.145); g.fill();
  g.save(); g.translate(cx, cy); g.rotate(a); g.fillStyle = '#ffe9a8'; starPath(g, R * 0.112, R * 0.048, 8, 0); g.fill(); g.fillStyle = '#c23a1a55'; starPath(g, R * 0.07, R * 0.03, 8, 0); g.fill(); g.restore();
  // Bulbs
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 44; i++) { const b = i / 44 * TAU - Math.PI / 2; bulb(g, cx + Math.cos(b) * R * 1.052, cy + Math.sin(b) * R * 1.052, R * 0.165, lit(lights, i, now), lights === 'win' && i % 3 === 0 ? '#ff5fae' : '#ffc56a'); }
  g.globalCompositeOperation = 'source-over';
}

function drawFlapper() {
  g.save(); g.translate(cx, cy - R * 1.16); g.rotate(-flap.a * 0.66);
  const blade = (w, l, y) => { g.beginPath(); g.moveTo(-R * w, -R * y); g.quadraticCurveTo(0, -R * (y + 0.09), R * w, -R * y); g.lineTo(R * 0.009, R * l); g.lineTo(-R * 0.009, R * l); g.closePath(); };
  g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 14; g.shadowOffsetY = 6; g.fillStyle = '#4a0614'; blade(0.08, 0.228, 0.03); g.fill(); g.restore();
  const red = g.createLinearGradient(-R * 0.07, 0, R * 0.07, 0); red.addColorStop(0, '#ff9cab'); red.addColorStop(0.42, '#ff2f55'); red.addColorStop(1, '#8c0722'); g.fillStyle = red; blade(0.064, 0.204, 0.028); g.fill();
  g.fillStyle = metal(g, -R * 0.04, -R * 0.06, R * 0.04, R * 0.02); disc(g, 0, -R * 0.022, R * 0.038); g.fill(); g.restore();
}

// ---------------------------------------------------------------------------
// The theatre
// ---------------------------------------------------------------------------

// Spotlights: they wander, hunt while the wheel turns, and lock on when it stops
const lamps = [[0.1, '#ffe3a8'], [0.34, '#ff7fb8'], [0.66, '#8fc4ff'], [0.9, '#ffe3a8']].map(([x, color], i) => ({ x, color, i, ax: 0, ay: 0, glow: 0 }));
let aim = 'idle';
function drawBeams(dt, now) {
  g.globalCompositeOperation = 'lighter';
  for (const l of lamps) {
    const i = l.i, sx = W * l.x, sy = -30, t = now * (aim === 'hunt' ? 1 : 0.28);
    const to = aim === 'lock' ? [cx + (i - 1.5) * R * 0.035, cy - R * 0.72] : [cx + Math.cos(t * (1.5 + i * 0.23) + i * 1.9) * R * (aim === 'hunt' ? 0.8 : 1.5), cy + Math.sin(t * (1.9 - i * 0.17) + i * 2.3) * R * (aim === 'hunt' ? 0.7 : 0.55)];
    if (!l.ax) [l.ax, l.ay] = to;
    const k = 1 - Math.exp(-dt * (aim === 'lock' ? 9 : 3)); l.ax = lerp(l.ax, to[0], k); l.ay = lerp(l.ay, to[1], k);
    l.glow = lerp(l.glow, aim === 'lock' ? 1 : aim === 'hunt' ? 0.72 : 0.34, 1 - Math.exp(-dt * 4));
    const dx = l.ax - sx, dy = l.ay - sy, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, w = R * (aim === 'lock' ? 0.24 : 0.3);
    const beam = g.createLinearGradient(sx, sy, l.ax, l.ay); beam.addColorStop(0, fx.rgba(l.color, 0.3 * l.glow)); beam.addColorStop(1, fx.rgba(l.color, 0.035 * l.glow));
    g.fillStyle = beam; g.beginPath(); g.moveTo(sx - nx * 5, sy - ny * 5); g.lineTo(sx + nx * 5, sy + ny * 5); g.lineTo(l.ax + nx * w, l.ay + ny * w); g.lineTo(l.ax - nx * w, l.ay - ny * w); g.fill();
    const pool = g.createRadialGradient(l.ax, l.ay, 0, l.ax, l.ay, w * 1.25); pool.addColorStop(0, fx.rgba(l.color, 0.2 * l.glow)); pool.addColorStop(1, fx.rgba(l.color, 0)); g.fillStyle = pool; disc(g, l.ax, l.ay, w * 1.25); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
}

// The house: people in the front rows who lean in, jump up and sink back
let seats = [], hush = 0;
function seatHouse() {
  const s = clamp(W * 0.021, 15, 27), rows = [[0.84, 1.36, 0.5], [1.06, 0.5, 0]];
  seats = rows.flatMap(([scale, up, shift], row) => {
    const gap = s * 2.75 * scale, n = Math.ceil(W / gap) + 1;
    return Array.from({ length: n }, (_, i) => ({ row, x: (i + shift) * gap + rand(-3, 3), y: floorY + s * 1.15 - up * s * 1.1, s: s * scale * rand(0.94, 1.06), hat: Math.floor(rand(8)), seed: rand(TAU), jump: new Spring(0, 190, 11), wait: 0 }));
  });
}
function house(mood) {
  for (const p of seats) { p.wait = rand(0.32); p.mood = mood * rand(0.5, 1); }
}
function drawPerson(p, now) {
  const up = Math.max(0, p.jump.value), s = p.s, still = 1 - hush;
  g.save(); g.translate(p.x, p.y - up * s * 1.35 + Math.sin(now * 1.3 + p.seed) * s * 0.05 * still); g.rotate((cx - p.x) / W * 0.16 * hush + Math.sin(now * 0.8 + p.seed) * 0.02 * still); g.scale(s, s);
  const shape = () => {
    g.beginPath(); g.moveTo(-1.12, 3.4); g.quadraticCurveTo(-1.1, 0.5, -0.34, 0.36); g.lineTo(0.34, 0.36); g.quadraticCurveTo(1.1, 0.5, 1.12, 3.4); g.closePath();
    g.moveTo(0.4, -0.12); g.ellipse(0, -0.12, 0.4, 0.5, 0, 0, TAU);
    if (p.hat === 1) { g.moveTo(0.24, -0.76); g.arc(0, -0.76, 0.24, 0, TAU); }
    else if (p.hat === 2) { g.rect(-0.62, -0.5, 1.24, 0.1); g.rect(-0.38, -1.28, 0.76, 0.8); }
    else if (p.hat === 3) { g.rect(-0.6, -0.48, 1.2, 0.09); g.moveTo(0.42, -0.46); g.arc(0, -0.46, 0.42, 0, Math.PI, true); }
    else if (p.hat === 4) { g.moveTo(0.56, 0.1); g.ellipse(0, 0.06, 0.56, 0.7, 0, 0, TAU); }
    else if (p.hat === 5) { g.moveTo(-0.34, -0.44); g.lineTo(-0.3, -0.84); g.lineTo(-0.12, -0.6); g.lineTo(0, -0.94); g.lineTo(0.12, -0.6); g.lineTo(0.3, -0.84); g.lineTo(0.34, -0.44); g.closePath(); }
    else if (p.hat === 6) { g.moveTo(0.7, -0.42); g.ellipse(0, -0.42, 0.7, 0.12, 0, 0, TAU); g.moveTo(-0.38, -0.44); g.quadraticCurveTo(-0.3, -0.98, 0, -0.84); g.quadraticCurveTo(0.3, -0.98, 0.38, -0.44); g.closePath(); }
  };
  g.strokeStyle = '#0c0309'; g.lineCap = 'round'; g.lineWidth = 0.3;
  if (up > 0.04) for (const side of [-1, 1]) { const h = Math.min(1, up) * (1 + 0.12 * Math.sin(now * 11 + p.seed + side)); g.beginPath(); g.moveTo(side * 0.86, 0.9); g.quadraticCurveTo(side * 1.3, 0.5 - h * 0.8, side * (0.82 + 0.16 * Math.sin(p.seed)), 0.5 - h * 1.75); g.stroke(); }
  const body = g.createLinearGradient(0, -1, 0, 2.2); body.addColorStop(0, p.row ? '#170710' : '#240b18'); body.addColorStop(1, '#070106'); g.fillStyle = body; shape(); g.fill();
  g.strokeStyle = `rgba(255,172,96,${0.16 + scene.energy * 0.35 + up * 0.2})`; g.lineWidth = 0.055; g.beginPath(); g.ellipse(0, -0.12, 0.4, 0.5, 0, Math.PI * 1.06, Math.PI * 1.94); g.stroke(); g.beginPath(); g.moveTo(-0.98, 0.95); g.quadraticCurveTo(-0.8, 0.46, -0.34, 0.37); g.moveTo(0.98, 0.95); g.quadraticCurveTo(0.8, 0.46, 0.34, 0.37); g.stroke();
  g.restore();
}
function drawHouse(dt, now) {
  hush = lerp(hush, lights === 'slow' ? 1 : lights === 'spin' ? 0.5 : 0, 1 - Math.exp(-dt * 3));
  for (const p of seats) {
    if (p.mood && (p.wait -= dt) < 0) { p.jump.kick(p.mood > 0 ? 9 + p.mood * 9 : -5); p.hold = p.mood > 0 ? 0.5 + p.mood * 1.5 : 0; p.mood = 0; }
    p.hold = Math.max(0, (p.hold || 0) - dt); p.jump.target = p.hold ? 0.5 + 0.34 * Math.abs(Math.sin(now * 7 + p.seed)) : 0; p.jump.step(dt);
    drawPerson(p, now);
  }
}

// Velvet
let cloth = null;
function weave() {
  cloth = sheet(560, 640); const q = cloth.getContext('2d');
  for (let x = 0; x < 560; x += 2) { const f = (0.5 + 0.5 * Math.sin(x * 0.105 + Math.sin(x * 0.024) * 2.1)) ** 1.25, h = 0.5 + 0.5 * Math.sin(x * 0.037 + 1); q.fillStyle = `rgb(${Math.round(46 + 168 * f * (0.55 + 0.45 * h))},${Math.round(4 + 14 * f)},${Math.round(16 + 26 * f)})`; q.fillRect(x, 0, 2, 640); }
  const fall = q.createLinearGradient(0, 0, 0, 640); fall.addColorStop(0, 'rgba(0,0,0,.6)'); fall.addColorStop(0.3, 'rgba(0,0,0,0)'); fall.addColorStop(1, 'rgba(0,0,0,.3)'); q.fillStyle = fall; q.fillRect(0, 0, 560, 640);
  q.fillStyle = metal(q, 0, 590, 0, 628); q.fillRect(0, 590, 560, 12); for (let x = 0; x < 560; x += 7) q.fillRect(x, 602, 4, 24);
}
function drawDrapes(now) {
  if (curtain <= 0.001) return;
  cloth ?? weave();
  const open = 1 - curtain, w = W / 2 * lerp(1.03, 0.2, open) + 6, slide = open ** 3 * W * 0.14, h = floorY + 46;
  for (const side of [-1, 1]) { g.save(); if (side > 0) { g.translate(W, 0); g.scale(-1, 1); } g.translate(-slide, 0); g.transform(1, 0, Math.sin(now * 2.2) * 0.015 * curtain - open * 0.1, 1, 0, 0); g.drawImage(cloth, -12, 0, w + 24, h); g.restore(); }
  const gap = g.createLinearGradient(W / 2 - 60, 0, W / 2 + 60, 0); gap.addColorStop(0, 'rgba(255,200,120,0)'); gap.addColorStop(0.5, `rgba(255,210,140,${0.5 * curtain * open * 3})`); gap.addColorStop(1, 'rgba(255,200,120,0)'); if (open > 0.01 && open < 0.5) { g.globalCompositeOperation = 'lighter'; g.fillStyle = gap; g.fillRect(W / 2 - 60, 0, 120, h); g.globalCompositeOperation = 'source-over'; }
}

// The marquee: the name of the game in bulbs, hung on chains
const sign = { x: 0, y: 0, w: 0, h: 0, k: 1, board: null, glow: [], swing: new Spring(0, 26, 1.6) };
function hangSign(space, phone) {
  const p = $('.panel').getBoundingClientRect();
  const w = phone ? Math.min(W * 0.62, 250) : p.width, room = phone ? floorY - (cy + R * 1.12) + 22 : p.top - space.top - 22, h = Math.min(w * 0.5, room);
  hasSign = h > 52; if (!hasSign) return;
  const width = Math.min(w, h * 2.05);
  Object.assign(sign, { w: width, h, x: phone ? cx : p.left + p.width / 2, y: phone ? cy + R * 1.12 + (room - h) / 2 - 10 : space.top + (p.top - space.top - h) / 2 + 4, chains: !phone });
  const k = D, pad = 22, make = () => { const c = sheet((width + pad * 2) * k, (h + pad * 2) * k), q = c.getContext('2d'); q.scale(k, k); q.translate(pad + width / 2, pad + h / 2); return [c, q]; };
  const [board, q] = make(), rad = h * 0.16, box = (i, r) => { q.beginPath(); q.roundRect(-width / 2 + i, -h / 2 + i, width - i * 2, h - i * 2, r); };
  q.save(); q.shadowColor = 'rgba(0,0,0,.7)'; q.shadowBlur = 16; q.shadowOffsetY = 7; q.fillStyle = metal(q, -width / 2, -h / 2, width / 2, h / 2); box(0, rad); q.fill(); q.restore();
  const field = q.createLinearGradient(0, -h / 2, 0, h / 2); field.addColorStop(0, '#6d0a22'); field.addColorStop(1, '#260210'); q.fillStyle = '#1b0209'; box(h * 0.035, rad * 0.85); q.fill(); q.fillStyle = field; box(h * 0.135, rad * 0.5); q.fill();
  const lines = [['FORTUNE', -h * 0.145], ['WHEEL', h * 0.19]], size = Math.min(h * 0.37, width * 0.205), letters = [];
  for (const [text, y] of lines) { q.font = `${size}px "Logo wheel"`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round'; q.lineWidth = size * 0.13; q.strokeStyle = '#1b0209'; q.strokeText(text, 0, y); q.fillStyle = metal(q, 0, y - size * 0.5, 0, y + size * 0.5); q.fillText(text, 0, y); bulbText(text, '"Logo wheel"', size, size * 0.125).points.forEach(([x, dy]) => letters.push([x, y + dy])); }
  const edge = [], ew = width - h * 0.17, eh = h - h * 0.17, per = 2 * (ew + eh), n = Math.round(per / (h * 0.145) / 2) * 2;
  for (let i = 0; i < n; i++) { let d = i / n * per; edge.push(d < ew ? [d - ew / 2, -eh / 2] : (d -= ew) < eh ? [ew / 2, d - eh / 2] : (d -= eh) < ew ? [ew / 2 - d, eh / 2] : [-ew / 2, eh / 2 - (d - ew)]); }
  for (const [pts, s] of [[letters, size * 0.045], [edge, h * 0.03]]) for (const [x, y] of pts) { q.fillStyle = '#5a2a08'; disc(q, x, y, s * 1.2); q.fill(); q.fillStyle = '#fff1cf'; disc(q, x - s * 0.2, y - s * 0.2, s * 0.7); q.fill(); }
  const shine = (pts, s, c) => { const [layer, l] = make(); l.globalCompositeOperation = 'lighter'; pts.forEach(([x, y]) => l.drawImage(fx.glowSprite(c), x - s / 2, y - s / 2, s, s)); return layer; };
  Object.assign(sign, { board, pad, glow: [shine(letters, size * 0.34, '#ffc56a'), shine(edge.filter((_, i) => i % 2), h * 0.21, '#ffb347'), shine(edge.filter((_, i) => i % 2 === 0), h * 0.21, '#ffb347')] });
}
function drawSign(dt, now) {
  if (!hasSign) return;
  sign.swing.step(dt); const { w, h, pad } = sign, beat = Math.floor(now * (lights === 'win' ? 4.2 : 1.6)) % 2;
  g.save(); g.translate(sign.x, sign.chains ? 0 : sign.y + h / 2); g.rotate(sign.chains ? sign.swing.value + Math.sin(now * 0.9) * 0.006 : 0);
  if (sign.chains) { g.strokeStyle = '#8a6a34'; g.lineWidth = 2; g.setLineDash([5, 3]); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * w * 0.3, 0); g.lineTo(s * w * 0.36, sign.y + 6); g.stroke(); } g.setLineDash([]); g.translate(0, sign.y + h / 2); }
  const put = c => g.drawImage(c, -w / 2 - pad, -h / 2 - pad, w + pad * 2, h + pad * 2);
  put(sign.board); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.82 + 0.12 * Math.sin(now * 5); put(sign.glow[0]); g.globalAlpha = 1; put(sign.glow[1 + beat]); g.restore(); g.globalCompositeOperation = 'source-over';
}

function drawRig() {
  if (!rig) return;
  for (const s of [-1, 1]) {
    const x = cx + s * R * 0.62, to = cy - R * 0.9 + rig;
    g.strokeStyle = '#2a1408'; g.lineWidth = 7; g.beginPath(); g.moveTo(x, -10); g.lineTo(x, to); g.stroke(); g.strokeStyle = '#c79a5a'; g.lineWidth = 3.4; g.setLineDash([7, 4]); g.lineDashOffset = -rig; g.stroke(); g.setLineDash([]);
  }
}

// ---------------------------------------------------------------------------
// Every frame
// ---------------------------------------------------------------------------

let roll = null, pull = 0;
onFrame((dt, now) => {
  const k = rotor.progress, spinning = !!rotor.run, late = clamp((k - 0.66) / 0.34);
  rotor.idle = busy ? pull : rig ? 0 : 0.05; rotor.step(dt);
  const quick = turbo() || calm();
  zoom = lerp(zoom, spinning && !quick ? ease.inOut(late) : 0, 1 - Math.exp(-dt * (spinning ? 6 : 3.4)));
  dark = lerp(dark, spinning && !quick ? late * 0.8 : 0, 1 - Math.exp(-dt * 4.5));
  if (spinning) { lights = k > 0.7 ? 'slow' : 'spin'; sound.score.lift = lerp(0.8, 0.1, late); roll?.set(clamp(Math.abs(rotor.omega) / 12)); }
  flap.step(dt, (rotor.angle + Math.PI / 2) / S, speed => {
    if (!busy || rig) return;
    sound.peg2(clamp(speed / 44));
    if (speed < 10 && !calm()) { const q = tip(); fx.burst(q.x, q.y, { n: 4, colors: ['#fff3c4', '#ffb52e'], speed: [50, 220], life: [0.12, 0.3], size: [1, 2.6] }); }
  });
  hitT += dt;
  if (!face) return;
  g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
  if (dark > 0.01) { g.fillStyle = `rgba(6,0,10,${dark * 0.62})`; g.fillRect(0, 0, W, H); }
  const z = 1 + zoom * 0.34;                                         // lean in on the pointer as it slows
  g.save(); g.translate(cx, cy - R * 1.02); g.scale(z, z); g.translate(-cx, -(cy - R * 1.02) + zoom * R * 0.05);
  drawStand(); drawRig();
  g.save(); g.translate(0, rig); drawWheel(now); g.restore();
  if (!rig) drawFlapper();
  g.restore();
  drawBeams(dt, now); drawSign(dt, now); drawHouse(dt, now); drawDrapes(now);
});

// ---------------------------------------------------------------------------
// Playing
// ---------------------------------------------------------------------------

let busy = false, auto = false;
async function play() {
  if (busy) { rotor.hurry(); return; }
  if (rig) return;
  if (bet.value > hud.shown) { stopAuto(); refused({ short: true }); return; }
  busy = true; hit = -1; bet.lock(true); lockWheels(true); hud.playing++; meter.clear(); meter.say(''); sound.press();
  const staked = bet.value, quick = turbo(); hud.spend(staked); go.label('Skip ahead');
  if (curtain > 0.3) draw(0.3);
  tween(180, k => { pull = -0.7 * Math.sin(k * Math.PI); }, ease.linear);              // drawn back for the throw
  const r = await post('/api/play/wheel', { bet: staked, wheel: kind });
  if (!r.ok) { hud.playing--; hud.spend(-staked); stopAuto(); done(); refused(r); return; }
  sound.whoosh(true, 0.5); scene.energy = 0.35; aim = 'hunt'; roll = drumRoll();
  // the angle that puts this segment under the pointer
  await rotor.throw(-Math.PI / 2 - (r.segment + r.rest) * S, { turns: quick ? 2 : 5, ms: (quick ? 1900 : 5500) + rand(-200, 300) });
  roll.stop(); roll = null;
  await land(r, staked);
  hud.playing--; hud.settle(r.state); announce(r.events);
  await wait(quick || auto ? 240 : 560); done();
  if (checkBroke()) stopAuto(); else if (auto) setTimeout(() => auto && !busy && play(), quick ? 120 : 420);
}

async function land(r, staked) {
  hit = under(rotor.angle); hitT = 0;
  const li = $(`#legend li[data-pay="${r.pay}"]`); li?.classList.add('hit'); setTimeout(() => li?.classList.remove('hit'), 1900);
  const at = tip(), [hi] = PAINT[r.pay];
  if (r.pay > 1) {
    lights = 'win'; aim = 'lock'; scene.energy = clamp(0.4 + r.pay * 0.1); pulse(0.9); meter.say(fmtX(r.pay));
    if (r.pay >= 3) hitStop(70);
    fx.ring(at.x, at.y, { end: R * 1.1, width: 22, color: hi, life: 0.8 });
    fx.burst(at.x, at.y, { n: 40, kinds: ['star', 'spark', 'glow'], colors: [hi, '#fff3c4', '#ffffff'], speed: [120, 620], g: 380 });
    house(r.pay >= 3 ? 1 : 0.55); sign.swing.kick(r.pay >= 2 ? 0.7 : 0.25); cymbal(r.pay >= 3 ? 0.24 : 0.12);
    if (r.pay >= 2) { sound.cheer(r.pay >= 5); fx.confetti(r.pay >= 5 ? 190 : 80); fx.shake(0.16 + r.pay * 0.04); }
    await celebrate({ payout: r.payout, stake: staked, from: at, quick: true });
  } else if (r.payout) { lights = 'idle'; aim = 'idle'; meter.say('Even money. Your bet comes back.'); await celebrate({ payout: r.payout, stake: staked, from: at, quick: true }); }
  else { lights = 'idle'; aim = 'idle'; house(-0.6); meter.say('Nothing on this one'); sound.tone(196, { type: 'triangle', dur: 0.32, vol: 0.14, to: 130, wet: 0.2 }); }
}
function done() { busy = false; scene.energy = 0; sound.score.lift = 0; lights = 'idle'; aim = 'idle'; bet.lock(false); lockWheels(false); go.label('Spin', '', icon('spin')); }

const lockWheels = on => $$('#wheels button').forEach(b => { b.disabled = on; });
function stopAuto() { auto = false; autoLed.set(false); }

function describe() {
  const list = segs(), count = {}; list.forEach(p => { count[p] = (count[p] || 0) + 1; });
  $$('#wheels button').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.v === kind)); b.lastElementChild.textContent = fmtX(Math.max(...wheels[b.dataset.v])); });
  $('#wheel-note').innerHTML = `<b>${pct(list.filter(p => p > 1).length / N, 0)}</b> of this wheel pays more than your bet.`;
  $('#legend').replaceChildren(...Object.keys(count).map(Number).sort((a, b) => b - a).map(p => el('li', { 'data-pay': p, style: `--c:${PAINT[p][0]}`, html: `<i></i>${p ? fmtX(p) : '0'}<small>${pct(count[p] / N, 0)}</small>` })));
}
/** Up into the flies goes one wheel, down comes another. */
async function swap(v) {
  if (busy || rig || v === kind) return;
  kind = v; prefs.set('wheel', v); hit = -1; describe(); go.enable(false); lockWheels(true);
  const far = cy + R * 1.5, fast = turbo() || calm();
  sound.whoosh(true, 0.45); for (let i = 0; i < 6; i++) sound.noise({ at: i * 0.055, dur: 0.02, vol: 0.09, f: 2100 + i * 90, q: 3 });
  await tween(fast ? 170 : 420, k => { rig = -k * far || -0.01; }, ease.inBack);
  paintFace(); rotor.angle = rand(TAU); flap.phase = null; sound.whoosh(false, 0.4);
  await tween(fast ? 260 : 620, k => { rig = -(1 - k) * far || -0.01; }, t => (t < 0.62 ? (t / 0.62) ** 2 : 1 - 0.035 * Math.sin(Math.PI * (t - 0.62) / 0.38)));
  rig = 0; sound.tone(88, { dur: 0.28, vol: 0.5, to: 38 }); sound.noise({ dur: 0.12, vol: 0.2, f: 700 }); fx.shake(0.2); sign.swing.kick(0.3);
  if (!calm()) for (const s of [-1, 1]) for (let i = 0; i < 5; i++) fx.emit('smoke', { x: cx + s * R * rand(0.2, 0.5), y: Math.min(floorY, cy + R * 1.08), vx: s * rand(60, 240), vy: rand(-60, 0), drag: 2, size: 30, end: 130, life: rand(0.5, 1), alpha: 0.35, color: '#caa48a' });
  go.enable(true); lockWheels(false);
}
function draw(speed = 1) { curtain > 0 && !draw.on && (draw.on = true, tween(1500 * speed, k => { curtain = 1 - k; }, ease.inOut)); }

start(boot.world, { game: boot.game, onPress: play });
scene.fps = 60; scene.params = [0, 1, 0, 0];
toggle('Turbo', { on: turbo(), change: v => prefs.set('turbo', v), title: 'Shorter spins' });
const autoLed = toggle('Auto', { change: v => { auto = v; if (v && !busy) play(); }, title: 'Keep spinning' });
$$('#wheels button').forEach(b => b.addEventListener('click', () => { sound.click(); swap(b.dataset.v); }));
await Promise.all([document.fonts.load('40px "Lalezar Tabular"'), document.fonts.load('40px "Logo wheel"', 'FORTUNE WHEEL')]);
layout(); describe(); done();
new ResizeObserver(layout).observe($('#space')); addEventListener('resize', layout);
meter.say('Twenty segments. One spin.');
setTimeout(() => { sound.whoosh(true, 1.1); draw(); }, 260);

setOdds('How the Fortune Wheel pays', () => `
  <p>Each wheel has 20 segments of equal size, so the odds are simply how many of each there are.</p>
  ${Object.entries(wheels).map(([name, list]) => { const c = {}; list.forEach(p => { c[p] = (c[p] || 0) + 1; }); return `<div><h3>${name[0].toUpperCase() + name.slice(1)}, returns ${pct(returns[name])}</h3><table><tr><th>Pays</th><th>Segments</th><th>Chance</th></tr>${Object.keys(c).map(Number).sort((a, b) => b - a).map(p => `<tr><td>${p ? fmtX(p) : 'Nothing'}</td><td>${c[p]}</td><td>${pct(c[p] / N, 0)}</td></tr>`).join('')}</table></div>`; }).join('')}`);
$('.triple').append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Odds`, style: 'right:18px;top:0' }));
