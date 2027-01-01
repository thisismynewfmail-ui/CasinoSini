// Carnival Six. Chips go on the counter, the big wheel goes round, and the leather rides
// over the pegs. A boost leaves the chips where they are and sends the wheel again.
import { $, $$, boot, el, icon, fmt, fmtX, pct, clamp, lerp, rand, pick, TAU, centre, prefs, calm } from '../core/util.js';
import { onFrame, wait, ease, hitStop, Spring } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, hud, bet, go, meter, toggle, celebrate, announce, refused, say, setOdds, openOdds, checkBroke, scene, pulse, post } from '../core/shell.js';
import { Rotor, Flapper, cymbal, metal, disc, starPath, sheet, lit, bulb, wrap } from '../core/wheel.js';

const { wheel: WHEEL, numbers: NUMBERS, boosts: BOOSTS, counts, stack: STACK } = boot.rules;
const N = WHEEL.length, S = TAU / N;
const COLOR = { 2: '#2f86ff', 3: '#1fb866', 6: '#ff8a2a', 14: '#a24dff', 21: '#ff3f93', 42: '#e8202f', 0: '#1b1024', x2: '#dfe8ff', x7: '#ffc62e' };
const canvas = $('#midway'), g = canvas.getContext('2d'), counter = $('#counter');
const turbo = () => prefs.get('turbo');
const toys = ['bear', 'duck', 'bunny'].map(n => { const im = new Image(120, 140); im.src = `/static/img/carnival/${n}.svg`; return im; });

let W = 0, H = 0, D = 1, cx = 0, cy = 0, R = 0, sill = 0, face = null, hub = null, booth = null, hang = [];
const rotor = new Rotor(rand(TAU), -0.035), flap = new Flapper({ reach: 0.3, stiff: 480, damp: 12 });
let lights = 'idle', hit = -1, hitT = 0, zoom = 0, mult = 1;

// ---------------------------------------------------------------------------
// The booth
// ---------------------------------------------------------------------------

function layout() {
  const r = $('#space').getBoundingClientRect(), c = counter.getBoundingClientRect(), phone = innerWidth <= 900, head = phone ? 62 : 40;
  if (r.height < 90) return;
  W = innerWidth; H = innerHeight; D = Math.min(2, devicePixelRatio || 1);
  canvas.width = W * D; canvas.height = H * D;
  R = Math.min((r.height - head) / 1.17, W * (phone ? 0.74 : 0.4));
  cx = r.left + r.width / 2; cy = c.top - R * 0.075 - Math.max(0, r.height - head - R * 1.17) * 0.4;
  sill = c.top + c.height / 2;                                       // the counter hides everything lower
  paintFace(); paintHub(); raiseBooth(c, r, phone);
}

function paintFace() {
  const k = D * 1.12, s = Math.ceil(R * 2 * k); face = sheet(s); const q = face.getContext('2d'); q.translate(s / 2, s / 2); q.scale(k, k);
  WHEEL.forEach((v, i) => {
    const a = i * S, mid = a + S / 2, c = COLOR[v], boost = v in BOOSTS;
    q.beginPath(); q.moveTo(0, 0); q.arc(0, 0, R * 0.985, a, a + S); q.closePath();
    const f = q.createRadialGradient(0, 0, R * 0.25, 0, 0, R); f.addColorStop(0, fx.rgba(c, 1)); f.addColorStop(1, fx.rgba(c, 1)); q.fillStyle = f; q.fill();
    const d = q.createRadialGradient(0, 0, R * 0.3, 0, 0, R); d.addColorStop(0, 'rgba(10,0,20,.62)'); d.addColorStop(0.55, 'rgba(10,0,20,.34)'); d.addColorStop(0.72, 'rgba(10,0,20,0)'); d.addColorStop(0.95, 'rgba(255,255,255,.12)'); d.addColorStop(1, 'rgba(10,0,20,.3)'); q.fillStyle = d; q.fill();
    if (boost) { q.save(); q.clip(); for (let n = 0; n < 5; n++) { const b = a + S * (n + 0.5) / 5; q.fillStyle = v === 'x7' ? 'rgba(232,32,47,.9)' : 'rgba(47,134,255,.85)'; q.beginPath(); q.moveTo(Math.cos(mid) * R * 0.45, Math.sin(mid) * R * 0.45); q.arc(0, 0, R, b - S * 0.045, b + S * 0.045); q.fill(); } q.restore(); }
    q.save(); q.rotate(mid); q.translate(R * 0.885, 0); q.rotate(Math.PI / 2); q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round';
    const t = boost ? `${BOOSTS[v]}×` : String(v), size = R * (t.length > 1 ? 0.088 : 0.108); q.font = `${size}px "Lalezar Tabular"`;
    if (v) { q.lineWidth = size * 0.24; q.strokeStyle = 'rgba(16,2,28,.8)'; q.strokeText(t, 0, 0); } q.fillStyle = v ? '#ffffff' : 'rgba(255,255,255,.55)'; q.fillText(t, 0, 0); q.restore();
    if (v && !boost) { q.fillStyle = 'rgba(255,255,255,.55)'; disc(q, Math.cos(mid) * R * 0.79, Math.sin(mid) * R * 0.79, R * 0.008); q.fill(); }
  });
  for (let i = 0; i < N; i++) { const a = i * S; q.strokeStyle = 'rgba(255,240,214,.8)'; q.lineWidth = R * 0.0042; q.beginPath(); q.moveTo(Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3); q.lineTo(Math.cos(a) * R * 0.985, Math.sin(a) * R * 0.985); q.stroke(); }
  for (const [rad, w] of [[0.965, 0.008], [0.745, 0.012], [0.72, 0.004]]) { q.strokeStyle = metal(q, -R, -R, R, R); q.lineWidth = R * w; disc(q, 0, 0, R * rad); q.stroke(); }
}

/** The boss of the wheel carries the name and does not turn. */
function paintHub() {
  const r = R * 0.47, k = D * 1.12, s = Math.ceil(r * 2.2 * k); hub = sheet(s); const q = hub.getContext('2d'); q.translate(s / 2, s / 2); q.scale(k, k);
  q.save(); q.shadowColor = 'rgba(0,0,0,.7)'; q.shadowBlur = 24; q.shadowOffsetY = 6; q.fillStyle = metal(q, -r, -r, r, r); disc(q, 0, 0, r); q.fill(); q.restore();
  q.save(); disc(q, 0, 0, r * 0.955); q.clip(); for (let i = 0; i < 24; i++) { q.fillStyle = i % 2 ? '#f6e9d2' : '#d3152f'; q.beginPath(); q.moveTo(0, 0); q.arc(0, 0, r, i / 24 * TAU, (i + 1) / 24 * TAU); q.fill(); }
  const sh = q.createRadialGradient(0, -r * 0.3, r * 0.1, 0, 0, r); sh.addColorStop(0, 'rgba(255,255,255,.18)'); sh.addColorStop(0.6, 'rgba(40,0,20,.12)'); sh.addColorStop(1, 'rgba(30,0,16,.6)'); q.fillStyle = sh; q.fillRect(-r, -r, r * 2, r * 2); q.restore();
  q.fillStyle = metal(q, -r, -r, r, r); disc(q, 0, 0, r * 0.84); q.fill(); const pit = q.createRadialGradient(0, -r * 0.3, 0, 0, 0, r * 0.8); pit.addColorStop(0, '#5b0c3a'); pit.addColorStop(1, '#1b0420'); q.fillStyle = pit; disc(q, 0, 0, r * 0.805); q.fill();
  // CARNIVAL on an arc, SIX beneath it
  const word = 'CARNIVAL', size = r * 0.285, rad = r * 0.56; q.font = `${size}px "Logo carnival"`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round';
  const wide = [...word].map(c => q.measureText(c).width * 1.02), total = wide.reduce((a, b) => a + b, 0); let run = -total / 2;
  const ink = (t, x, y, fs) => { q.lineWidth = fs * 0.16; q.strokeStyle = '#14021a'; q.strokeText(t, x, y); const c = q.createLinearGradient(0, y - fs / 2, 0, y + fs / 2); c.addColorStop(0, '#ffffff'); c.addColorStop(0.5, '#fff0c9'); c.addColorStop(1, '#ffb52e'); q.fillStyle = c; q.fillText(t, x, y); };
  [...word].forEach((c, i) => { const a = (run + wide[i] / 2) / rad; run += wide[i]; q.save(); q.rotate(a); ink(c, 0, -rad, size); q.restore(); });
  q.font = `${r * 0.33}px "Logo carnival"`; ink('SIX', 0, -r * 0.2, r * 0.33);
  for (const x of [-1, 1]) { q.save(); q.translate(x * r * 0.45, -r * 0.2); q.fillStyle = '#ffcf4a'; starPath(q, r * 0.075, r * 0.032, 5); q.fill(); q.restore(); }
}

/** Two striped poles, a string of bulbs, and prizes hung where everybody can see them. */
function raiseBooth(c, r, phone) {
  booth = phone ? null : { left: Math.max(150, c.left + 12), right: Math.min(W - 150, c.right - 12), top: r.top + 30, foot: c.top + 8 };
  hang = [];
  if (!booth) return;
  const s = clamp(R * 0.19, 58, 92), free = (booth.right - booth.left) / 2 - R * 1.1, set = free > s * 0.6 ? [[0.0, 0.34, 0], [0.0, 0.66, 1]] : [[-0.9, 0.3, 0], [-0.9, 0.62, 1]];
  for (const side of [-1, 1]) for (const [out, down, n] of set) hang.push({ x: (side < 0 ? booth.left : booth.right) - side * (s * 0.78 + Math.max(0, out) * s) * (out < 0 ? -1 : 1), y: lerp(booth.top, booth.foot, down) - s * 0.5, s: s * rand(0.94, 1.06), toy: (n + (side > 0 ? 2 : 0)) % 3, swing: new Spring(rand(-0.1, 0.1), 22, 0.9), seed: rand(TAU), side });
}

// ---- Drawing ----

const tip = () => ({ x: cx, y: cy - R * 0.98 });
function drawBooth(dt, now) {
  if (!booth) return;
  for (const x of [booth.left, booth.right]) {
    const w = 15; g.save(); g.beginPath(); g.roundRect(x - w / 2, booth.top, w, booth.foot - booth.top, 5); g.fillStyle = '#f6e9d2'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 14; g.fill(); g.shadowColor = 'transparent'; g.clip(); g.fillStyle = '#d3152f'; for (let y = booth.top - 30; y < booth.foot; y += 34) { g.beginPath(); g.moveTo(x - w, y + 20); g.lineTo(x + w, y); g.lineTo(x + w, y + 17); g.lineTo(x - w, y + 37); g.fill(); }
    const s = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); s.addColorStop(0, 'rgba(0,0,0,.45)'); s.addColorStop(0.35, 'rgba(255,255,255,.35)'); s.addColorStop(1, 'rgba(0,0,0,.55)'); g.fillStyle = s; g.fillRect(x - w, booth.top, w * 2, booth.foot - booth.top); g.restore();
    g.fillStyle = metal(g, x - 13, booth.top - 24, x + 13, booth.top + 4); disc(g, x, booth.top - 8, 12); g.fill();
  }
  for (const h of hang) {
    h.swing.step(dt); const a = h.swing.value + Math.sin(now * 1.1 + h.seed) * 0.035, pole = h.side < 0 ? booth.left : booth.right;
    g.strokeStyle = '#8a4a2a'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(pole, h.y); g.lineTo(h.x, h.y); g.stroke();
    g.save(); g.translate(h.x, h.y); g.rotate(a); g.strokeStyle = '#e9d6bd'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, h.s * 0.24); g.stroke(); const im = toys[h.toy]; if (im.complete) g.drawImage(im, -h.s * 0.5, h.s * 0.16, h.s, h.s * 1.167); g.restore();
  }
}

function drawWheel(now) {
  const a = rotor.angle, halo = g.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.6), hot = mult > 1;
  halo.addColorStop(0, hot ? 'rgba(255,170,40,.55)' : `rgba(255,120,90,${0.26 + scene.energy * 0.3})`); halo.addColorStop(1, 'rgba(255,90,120,0)'); g.fillStyle = halo; disc(g, cx, cy, R * 1.6); g.fill();
  g.save(); g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = 36; g.shadowOffsetY = 16; g.fillStyle = '#7a3314'; disc(g, cx, cy, R * 1.085); g.fill(); g.restore();
  g.strokeStyle = '#c4672f'; g.lineWidth = R * 0.014; disc(g, cx, cy, R * 1.075); g.stroke(); g.strokeStyle = '#3a1206'; g.lineWidth = R * 0.05; disc(g, cx, cy, R * 1.04); g.stroke(); g.fillStyle = metal(g, cx + R, cy - R, cx - R, cy + R); disc(g, cx, cy, R * 1.006); g.fill();
  const smear = Math.min(0.3, Math.abs(rotor.omega) / 60) * Math.sign(rotor.omega || 1), copies = Math.abs(smear) > 0.008 ? Math.min(8, 2 + Math.round(Math.abs(smear) * 60)) : 1;
  for (let i = 0; i < copies; i++) { g.save(); g.translate(cx, cy); g.rotate(a - smear * i / copies * 1.2); g.globalAlpha = 1 / (i + 1); g.drawImage(face, -R, -R, R * 2, R * 2); g.restore(); }
  g.globalAlpha = 1;
  const key = g.createRadialGradient(cx, cy - R * 0.75, R * 0.05, cx, cy - R * 0.3, R * 1.3); key.addColorStop(0, 'rgba(255,248,230,.24)'); key.addColorStop(0.4, 'rgba(255,240,220,.02)'); key.addColorStop(1, 'rgba(14,0,24,.55)'); g.fillStyle = key; disc(g, cx, cy, R * 0.985); g.fill();
  if (hit >= 0) {
    const from = a + hit * S, p = 0.5 + 0.5 * Math.sin(hitT * 9), v = WHEEL[hit], out = ease.outBack(clamp(hitT / 0.3)) * R * 0.03, grow = S * 0.34 * clamp(hitT / 0.3), mid = from + S / 2;
    g.save(); g.translate(Math.cos(mid) * out, Math.sin(mid) * out); g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R * 1.01, from - grow, from + S + grow); g.closePath(); g.save(); g.shadowColor = v ? COLOR[v] : '#6a4a9a'; g.shadowBlur = 46; g.fillStyle = COLOR[v]; g.fill(); g.restore(); g.lineWidth = R * 0.01; g.strokeStyle = '#fff6df'; g.stroke(); g.fillStyle = `rgba(255,255,255,${0.1 + 0.16 * p})`; g.fill();
    g.translate(cx, cy); g.rotate(mid); g.translate(R * 0.8, 0); g.rotate(Math.PI / 2); const t = v in BOOSTS ? `${BOOSTS[v]}×` : String(v), size = R * 0.15; g.font = `${size}px "Lalezar Tabular"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = size * 0.24; g.strokeStyle = 'rgba(16,2,28,.9)'; g.strokeText(t, 0, 0); g.fillStyle = '#fff'; g.fillText(t, 0, 0); g.restore();
  }
  for (let i = 0; i < N; i++) {
    const b = a + i * S, y = cy + Math.sin(b) * R * 0.99; if (y > cy + R * 0.2) continue;
    const x = cx + Math.cos(b) * R * 0.99, r = R * 0.0135; g.fillStyle = 'rgba(0,0,0,.5)'; disc(g, x, y + r * 0.7, r * 1.1); g.fill(); g.fillStyle = '#8a4a1c'; disc(g, x, y, r); g.fill(); g.fillStyle = '#f0b878'; disc(g, x - r * 0.28, y - r * 0.3, r * 0.5); g.fill();
  }
  const s = R * 0.47 * 2.2; g.drawImage(hub, cx - s / 2, cy - s / 2, s, s);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 60; i++) { const b = i / 60 * TAU - Math.PI / 2, y = cy + Math.sin(b) * R * 1.04; if (y < cy + R * 0.2) bulb(g, cx + Math.cos(b) * R * 1.04, y, R * 0.11, lit(hot && lights === 'idle' ? 'win' : lights, i, now), hot ? '#ffb52e' : ['#ffc56a', '#ff6f9a', '#7dffb4'][i % 3]); }
  for (let i = 0; i < 22; i++) { const b = i / 22 * TAU, y = cy + Math.sin(b) * R * 0.421; bulb(g, cx + Math.cos(b) * R * 0.421, y, R * 0.07, lit(lights === 'spin' ? 'slow' : lights, i, now), '#ffd98a'); }
  g.globalCompositeOperation = 'source-over';
}

/** A strap of leather with stitching. It bows over as a peg drags it, then slaps back. */
function drawFlapper() {
  const len = R * 0.21, w = R * 0.026, bend = flap.a * R * 0.075; g.save(); g.translate(cx, cy - R * 1.155);
  g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 10; g.shadowOffsetY = 5; g.beginPath(); g.moveTo(-w * 1.25, 0); g.bezierCurveTo(-w * 1.2, len * 0.45, bend * 0.45 - w, len * 0.72, bend - w * 0.72, len * 0.98); g.quadraticCurveTo(bend, len * 1.06, bend + w * 0.72, len * 0.98); g.bezierCurveTo(bend * 0.45 + w, len * 0.72, w * 1.2, len * 0.45, w * 1.25, 0); g.closePath(); const hide = g.createLinearGradient(-w, 0, w, 0); hide.addColorStop(0, '#d68a4c'); hide.addColorStop(0.5, '#9c5524'); hide.addColorStop(1, '#5a2a0c'); g.fillStyle = hide; g.fill(); g.restore();
  g.strokeStyle = 'rgba(255,226,180,.85)'; g.lineWidth = Math.max(1, R * 0.0036); g.setLineDash([R * 0.012, R * 0.01]); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * w * 0.8, len * 0.08); g.bezierCurveTo(s * w * 0.76, len * 0.45, bend * 0.45 + s * w * 0.6, len * 0.72, bend + s * w * 0.4, len * 0.92); g.stroke(); } g.setLineDash([]);
  g.fillStyle = '#4a1a08'; g.beginPath(); g.roundRect(-R * 0.085, -R * 0.055, R * 0.17, R * 0.078, R * 0.016); g.fill(); g.fillStyle = metal(g, -R * 0.08, -R * 0.05, R * 0.08, R * 0.02); g.beginPath(); g.roundRect(-R * 0.078, -R * 0.048, R * 0.156, R * 0.064, R * 0.013); g.fill(); g.fillStyle = '#d3152f'; g.save(); g.translate(0, -R * 0.016); starPath(g, R * 0.03, R * 0.013, 5); g.fill(); g.restore(); g.restore();
}

let busy = false, auto = false, gasp = false;
onFrame((dt, now) => {
  const k = rotor.progress, turning = !!rotor.run, late = clamp((k - 0.62) / 0.38), quick = turbo() || calm();
  rotor.idle = busy ? 0 : -0.035; rotor.step(dt);
  zoom = lerp(zoom, turning && !quick ? ease.inOut(late) : 0, 1 - Math.exp(-dt * (turning ? 5 : 3.2)));
  if (turning) { lights = k > 0.7 ? 'slow' : 'spin'; sound.score.lift = lerp(0.8, 0.25, late); }
  flap.step(dt, (rotor.angle + Math.PI / 2) / S, speed => {
    if (!busy) return;
    const v = clamp(speed / 60); sound.noise({ dur: 0.024, vol: 0.1 + 0.14 * (1 - v), f: 1250 + v * 700, q: 1.8 }); sound.tone(310 - v * 90, { type: 'triangle', dur: 0.05, vol: 0.13 * (1.15 - v), to: 170 });
    for (const h of hang) if (v < 0.5) h.swing.kick(rand(-0.05, 0.05) * (1 - v));
    if (speed < 9 && !gasp && turning) { gasp = true; crowd(0.05, 0.9, 520, 760); }
  });
  hitT += dt;
  if (!face) return;
  g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
  drawBooth(dt, now);
  const z = 1 + zoom * 0.2; g.save(); g.beginPath(); g.rect(0, 0, W, sill); g.clip(); g.translate(cx, cy - R); g.scale(z, z); g.translate(-cx, -(cy - R) + zoom * R * 0.04); drawWheel(now); drawFlapper(); g.restore();
});
/** Voices in the crowd, as breath: higher at the end for a gasp, lower for a sigh. */
const crowd = (vol, dur, from, to) => { for (let i = 0; i < 4; i++) sound.noise({ at: i * 0.03, dur, attack: dur * 0.35, vol, f: from * rand(0.85, 1.2), fTo: to * rand(0.85, 1.2), q: 2.4, pan: rand(-0.8, 0.8), wet: 0.35 }); };
function rocket(x, y, color) { sound.tone(900, { dur: 0.05, vol: 0.05, to: 300 }); sound.noise({ dur: 0.5, vol: 0.14, type: 'lowpass', f: 1800, fTo: 120, wet: 0.4, pan: (x / W) * 2 - 1 }); fx.burst(x, y, { n: 46, kinds: ['spark', 'star', 'glow'], colors: [color, '#ffffff', '#ffd98a'], speed: [160, 560], g: 240, drag: 1.9, life: [0.7, 1.5] }); fx.ring(x, y, { end: 120, color, width: 6 }); }

// ---------------------------------------------------------------------------
// Chips on the counter
// ---------------------------------------------------------------------------

const DISCS = [[1, '#8fa2c8'], [5, '#e0324a'], [10, '#2f7dff'], [25, '#18a860'], [100, '#25203a'], [500, '#8e3ff0'], [1000, '#e39a12']];
const color = v => DISCS.findLast(d => v >= d[0])[1];
let down = {}, hand = 5; const undo = [];
const total = () => Object.values(down).reduce((a, b) => a + b, 0);

/** The fewest discs that make up an amount, biggest at the bottom; tall piles are cut short. */
function change(v) { const out = []; for (const [d] of [...DISCS].reverse()) while (v >= d && out.length < 7) { out.push(d); v -= d; } return out; }
function paintSpot(n, fresh) {
  const s = $(`[data-n="${n}"]`, counter), v = down[n] || 0, pile = $('.pile', s), want = v ? change(v) : [];
  s.classList.toggle('on', v > 0); s.classList.remove('swept'); $('.sum', s).textContent = fmt(v); s.setAttribute('aria-label', `${n}: pays ${n} times, ${counts[n]} of ${N} segments${v ? `, ${fmt(v)} chips down` : ''}`);
  const have = [...pile.children].map(c => +c.dataset.v);
  if (String(have) === String(want) && !fresh) return;
  const keep = fresh ? 0 : have.findIndex((d, i) => d !== want[i]); const from = keep < 0 ? have.length : keep;
  while (pile.children.length > from) pile.lastChild.remove();
  want.slice(from).forEach((d, i) => pile.append(el('i', { class: 'disc', 'data-v': d, style: `--i:${from + i};--d:${color(d)};animation-delay:${i * 45}ms` })));
}
function paintCounter() {
  NUMBERS.forEach(n => paintSpot(n));
  const sum = total(), small = sum > 0 && sum < boot.min_bet;
  if (!busy) { go.label('Spin', '', icon('ferris')); go.enable(sum >= boot.min_bet); meter.say(!sum ? 'Tap a number to put chips on it' : small ? `The smallest bet is ${fmt(boot.min_bet)} chips` : `${fmt(sum)} chip${sum > 1 ? 's' : ''} down`); }
  $('[data-do=undo]').disabled = !undo.length; $('[data-do=clear]').disabled = !sum; $('[data-do=double]').disabled = !sum || sum * 2 > hud.shown;
  $$('.coin').forEach(b => { b.setAttribute('aria-pressed', String(+b.dataset.v === hand)); });
}
const remember = () => { undo.push({ ...down }); if (undo.length > 40) undo.shift(); prefs.set('carnival', down); };
function lay(n, v = hand) {
  if (busy) return;
  if (total() + v > hud.shown) { sound.deny(); if (!checkBroke()) say('Not enough chips for that.'); return; }
  undo.push({ ...down }); down[n] = (down[n] || 0) + v; prefs.set('carnival', down); paintCounter();
  const c = centre($(`[data-n="${n}"] .pile`, counter)); setTimeout(() => { sound.chip(); sound.tone(150, { type: 'triangle', dur: 0.06, vol: 0.2, to: 90 }); fx.burst(c.x, c.y, { n: 5, colors: ['#fff0c9', color(v)], speed: [40, 170], life: [0.15, 0.35], size: [1, 2.4], g: 500 }); }, 200);
}
function build() {
  counter.replaceChildren(...NUMBERS.map((n, i) => {
    const s = el('button', { class: 'spot', 'data-n': n, 'data-keys': true, style: `--c:${COLOR[n]};--n:${i}`, html: `<b>${n}</b><small>${counts[n]} of ${N}</small><span class="pile"></span><span class="sum"></span>` });
    s.addEventListener('click', () => lay(n)); s.addEventListener('contextmenu', e => { e.preventDefault(); take(n); });
    s.addEventListener('keydown', e => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); take(n); } const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) $$('.spot')[clamp(i + d, 0, 5)].focus(); });
    return s;
  }));
  $('#bet').innerHTML = `<div class="bet rack" role="group" aria-label="Chip to play with">${[5, 10, 25, 100, 500].map(v => `<button class="coin" data-v="${v}" style="--d:${color(v)}" aria-label="${v} chip">${v}</button>`).join('')}</div>
    <div class="quick"><button data-do="undo">Undo</button><button data-do="double" aria-label="Double every bet">2×</button><button data-do="clear">Clear</button></div>`;
  $$('.coin').forEach(b => b.addEventListener('click', () => { hand = +b.dataset.v; prefs.set('carnival-hand', hand); sound.chip(); paintCounter(); }));
  const acts = { undo: () => { down = undo.pop() || {}; prefs.set('carnival', down); sound.chip(); }, clear: () => { remember(); down = {}; prefs.set('carnival', down); sound.whoosh(false, 0.25); }, double: () => { remember(); for (const n in down) down[n] *= 2; prefs.set('carnival', down); sound.chip(); setTimeout(() => sound.chip(), 70); } };
  $$('[data-do]').forEach(b => b.addEventListener('click', () => { if (!busy) { acts[b.dataset.do](); paintCounter(); } }));
}
function take(n) { if (busy || !down[n]) return; remember(); down[n] = Math.max(0, down[n] - hand); if (!down[n]) delete down[n]; prefs.set('carnival', down); sound.chip(); paintCounter(); }

// ---------------------------------------------------------------------------
// Playing
// ---------------------------------------------------------------------------

const lately = $('#lately');
function addResult([n, m]) { lately.prepend(el('li', { style: `--c:${n ? COLOR[n] : '#3a2a52'}`, 'aria-label': `${n}${m > 1 ? `, at ${m} times` : ''}`, html: `${n}${m > 1 ? `<sup>${m}×</sup>` : ''}` })); while (lately.children.length > (innerWidth <= 900 ? 9 : 15)) lately.lastChild.remove(); }

async function play() {
  if (busy) { rotor.hurry(); return; }
  const sum = total();
  if (sum < boot.min_bet) return;
  if (sum > hud.shown) { stopAuto(); refused({ short: true }); return; }
  busy = true; hit = -1; mult = 1; gasp = false; counter.className = 'counter live'; $$('.worth').forEach(w => w.remove()); $$('.spot').forEach(s => s.classList.remove('hit', 'swept'));
  NUMBERS.forEach(n => paintSpot(n)); $('#bet').classList.add('locked'); hud.playing++; meter.clear(); meter.say(''); sound.press(); hud.spend(sum); go.label('Skip ahead');
  const r = await post('/api/play/carnival', { spots: down });
  if (!r.ok) { hud.playing--; hud.spend(-sum); stopAuto(); ready(); refused(r); return; }
  for (const [i, stop] of r.chain.entries()) {
    const quick = turbo(), v = WHEEL[stop.segment]; gasp = false;
    sound.whoosh(true, 0.5); scene.energy = 0.3 + i * 0.25; hit = -1;
    await rotor.throw(-Math.PI / 2 - (stop.segment + stop.rest) * S, { turns: quick ? 1 : i ? 2 : 3, ms: (quick ? 1500 : i ? 4000 : 5000) + rand(-150, 250), drag: 2.7 });
    hit = wrapSegment(rotor.angle); hitT = 0;
    if (v in BOOSTS) await boost(v, r, i);
  }
  await settle(r, sum);
  hud.playing--; hud.settle(r.state); announce(r.events); addResult([r.number, r.mult]);
  await wait(turbo() || auto ? 260 : 620); ready();
  if (checkBroke()) { stopAuto(); return; }
  if (total() > hud.shown) { stopAuto(); }
  if (auto) setTimeout(() => auto && !busy && play(), turbo() ? 140 : 460);
}
const wrapSegment = a => Math.floor(wrap(-Math.PI / 2 - a) / S);

/** The wheel stopped on 2× or 7×: every number on the counter is worth more, and it goes again. */
async function boost(v, r, i) {
  const by = BOOSTS[v], at = tip(); mult *= by; lights = 'win'; scene.params = [clamp(0.5 + mult / 14), 1, 0, 0]; scene.energy = 0.9; pulse(1);
  hitStop(90); fx.shake(0.4 + by * 0.04); fx.flash('#ffcf6a', 0.26, 420); sound.tier(by > 2 ? 2 : 1); sound.cheer(by > 2); crowd(0.07, 0.7, 480, 1150); cymbal(0.2);
  fx.ring(at.x, at.y, { end: R * 1.2, width: 26, color: '#ffc62e', life: 0.9 }); fx.burst(at.x, at.y, { n: 70, kinds: ['star', 'spark', 'glow'], colors: ['#ffc62e', '#ffffff', '#ff4f7a'], speed: [160, 820], g: 320 });
  fx.pop(at.x, at.y + R * 0.3, `${mult}×`, 'big'); counter.classList.add('boost');
  $$('.worth').forEach(w => w.remove()); $$('.spot').forEach((s, k) => setTimeout(() => { s.append(el('span', { class: 'worth' }, fmtX(NUMBERS[k] * mult))); sound.coin(k + i * 4); const c = centre(s); fx.bolt(at, { x: c.x, y: c.y - c.h * 0.4 }, { color: '#ffc62e', life: 0.28, size: 2.4 }); }, 160 + k * 70));
  meter.say(`${by}×. Chips stay down, every number pays ${mult} times over.`); hang.forEach(h => h.swing.kick(rand(-1.2, 1.2)));
  await wait(turbo() ? 720 : 1500);
}

async function settle(r, sum) {
  const at = tip(), n = r.number, spot = n ? $(`[data-n="${n}"]`, counter) : null, on = down[n] || 0; counter.classList.add('called');
  sound.tone(110, { type: 'triangle', dur: 0.2, vol: 0.4, to: 48 });
  $$('.spot.on').forEach(s => s !== spot && s.classList.add('swept'));
  if (spot) { spot.classList.add('hit'); const c = centre(spot); fx.bolt(at, { x: c.x, y: c.y - c.h / 2 }, { color: COLOR[n], life: 0.3 }); fx.ring(c.x, c.y, { end: c.w * 0.95, width: 12, color: COLOR[n], squash: 0.7 }); }
  const label = r.mult > 1 && n ? `${n} at ${r.mult}×` : `${n}`;
  if (!on) { lights = 'idle'; scene.energy = 0; meter.say(n ? `${label}. Nothing on it this time.` : 'Zero. Nobody gets paid.'); await wait(turbo() ? 120 : 260); return; }
  const c = centre(spot), x = r.payout / sum; meter.say(`${label} pays ${fmt(r.payout)}`);
  if (x > 1) {
    lights = 'win'; scene.energy = clamp(0.45 + x * 0.06); pulse(0.9); if (x >= 3) { hitStop(60); cymbal(0.18); } sound.cheer(x >= 6); hang.forEach(h => h.swing.kick(rand(-1.4, 1.4)));
    fx.burst(c.x, c.y, { n: 30 + Math.min(40, x * 2), kinds: ['star', 'spark', 'glow'], colors: [COLOR[n], '#ffffff', '#ffd98a'], speed: [120, 640], g: 420 }); fx.shake(0.12 + Math.min(0.5, x * 0.02)); if (x >= 2) fx.confetti(Math.min(180, 40 + x * 8));
    const shells = x >= 14 ? 7 : x >= 5 ? 4 : n >= 14 ? 3 : 0; for (let i = 0; i < shells; i++) setTimeout(() => rocket(rand(W * 0.1, W * 0.9), rand(H * 0.12, H * 0.42), COLOR[pick(NUMBERS)]), i * 230);
    if (n >= 14 && !calm()) for (let i = 0; i < 14; i++) { const im = pick(toys); if (im.complete) fx.emit('image', { image: im, x: rand(W), y: -60, vx: rand(-40, 40), vy: rand(60, 260), g: 520, size: rand(46, 84), rot: rand(-0.5, 0.5), vr: rand(-2.5, 2.5), life: 2.4, delay: rand(1.1) }); }
  }
  await celebrate({ payout: r.payout, stake: sum, from: c, quick: true });
}
function ready() { busy = false; mult = 1; lights = 'idle'; scene.energy = 0; scene.params = [0, 1, 0, 0]; sound.score.lift = 0; counter.className = 'counter'; $$('.worth').forEach(w => w.remove()); $$('.spot').forEach(s => s.classList.remove('hit')); $('#bet').classList.remove('locked'); const text = $('#say').textContent; NUMBERS.forEach(n => paintSpot(n, $(`[data-n="${n}"]`, counter).classList.contains('swept'))); paintCounter(); if (text) meter.say(text); }
function stopAuto() { auto = false; autoLed.set(false); }

start(boot.world, { game: boot.game, onPress: play });
build(); scene.fps = 45; scene.params = [0, 1, 0, 0];
hand = [5, 10, 25, 100, 500].includes(prefs.get('carnival-hand')) ? prefs.get('carnival-hand') : 5;
const saved = prefs.get('carnival'), legal = o => o && Object.entries(o).every(([k, v]) => NUMBERS.includes(+k) && Number.isInteger(v) && v > 0);
down = legal(saved) && Object.keys(saved).length ? { ...saved } : { 3: 5, 14: 5 }; if (total() > hud.shown) down = {};
toggle('Turbo', { on: turbo(), change: v => prefs.set('turbo', v), title: 'Shorter spins' });
const autoLed = toggle('Auto', { change: v => { auto = v; if (v && !busy) play(); }, title: 'Spin the same bets again and again' });
document.addEventListener('refilled', () => { down = {}; undo.length = 0; paintCounter(); });
await Promise.all([document.fonts.load('40px "Lalezar Tabular"'), document.fonts.load('40px "Logo carnival"', 'CARNIVAL SIX')]);
layout(); ready(); paintCounter(); boot.history.slice(-15).forEach(addResult);
meter.say('Chips go on the numbers. 2× and 7× send the wheel round again.');
new ResizeObserver(layout).observe($('#space')); addEventListener('resize', layout);

setOdds('How Carnival Six pays', () => `
  <p>The wheel has ${N} segments of equal size. A number pays itself times the chips on it, so 10 chips on 14 pay 140. Chips on any other number are lost.</p>
  <table><tr><th>Number</th><th>Segments</th><th>Lands</th><th>Pays</th></tr>${NUMBERS.map(n => `<tr><td>${n}</td><td>${counts[n]}</td><td>${pct(counts[n] / N)}</td><td>${fmtX(n)}</td></tr>`).join('')}<tr><td>0</td><td>${counts[0]}</td><td>${pct(counts[0] / N)}</td><td>Nothing</td></tr>${Object.entries(BOOSTS).map(([k, m]) => `<tr><td>${m}× boost</td><td>${counts[k]}</td><td>${pct(counts[k] / N)}</td><td>Spins again</td></tr>`).join('')}</table>
  <p>On a boost the chips stay down and the wheel goes again, with every number worth 2 or 7 times as much. Up to ${STACK} boosts can stack in one round, and the spin after that always lands on a number or a 0.</p>
  <p>Every number returns the same ${pct(boot.rules.return, 1)} over the long run, boosts included. Low numbers pay little and often, high ones the other way round.</p>`);
$('.fair').append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Odds`, style: 'right:18px;top:0' }));
