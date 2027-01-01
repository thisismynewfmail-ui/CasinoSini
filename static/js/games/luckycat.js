// Lucky Cat. Festival pachinko: the server draws every throw of the ball, and the board
// plays them out. Land on AGAIN and the cat throws the ball back at twice the multiplier.
import { $, $$, boot, icon, fmtX, pct, clamp, lerp, rand, pick, TAU, prefs, calm } from '../core/util.js';
import { onFrame, Spring, ease, sleep } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, go, meter, setOdds, scene, pulse } from '../core/shell.js';
import { Body, table, choice, tape, rain, oddsButton, pointer } from '../core/drop.js';

const { modes, rows: ROWS, odds, chain: CHAIN } = boot.rules;
const N = ROWS + 1, MID = ROWS / 2;
const METAL = ['#dfe8ff', '#8fe6ff', '#ffd25a', '#ff9a3d', '#ff5f6f', '#ff6fdc', '#fff0a8'];   // the ball heats up with every AGAIN
const WHEELS = [[2, 1], [4, 1], [4, 3], [6, 3], [8, 2], [8, 6]];
const PAPER = [['#ff5f6f', '#ffd25a', '#5fd0ff', '#ffffff'], ['#ff8fc0', '#ffffff', '#b78aff', '#ffd25a'], ['#5fe0b0', '#ffffff', '#ff9a3d', '#ff5f8f']];
const hz = n => 440 * 2 ** ((n - 69) / 12), KOTO = [0, 1, 5, 7, 10];
const string = n => hz(62 + 12 * Math.floor(n / 5) + KOTO[((n % 5) + 5) % 5]);
let mode = 'festival';
const pockets = () => modes[mode].pockets;

// ---- The machine ----
let bx, by, BW, BH, f, head, cx, half, rail, sign, top, foot, gap, rowH, y0, pinR, ballR, pocketH, archH, gate, still = null, lamps = [];
let pins = [], wheels = [], cups = [], bulbs = [];
const balls = [], petals = [];
const view = table('#table', layout), neko = $('#neko');

function layout({ x, y, w, h, phone }) {
  const over = phone ? 68 : 4;                                     // on a phone the cat looks over the top
  BH = h - over - 4; BW = Math.min(w - (phone ? 0 : 20), BH * (phone ? 1.02 : 0.96));
  bx = x + w / 2 - BW / 2; by = y + over; f = clamp(BW * 0.034, 11, 22); head = phone ? 46 : 64;
  cx = bx + BW / 2; rail = clamp(BW * 0.045, 15, 27); half = BW / 2 - f; top = by + head; foot = by + BH - f;
  pocketH = phone ? 48 : 62; archH = Math.min(half * 0.66, BH * 0.27);
  gap = (half - rail) * 2 / (N + 0.3); rowH = (foot - pocketH - top - rail) / (ROWS + 0.95);
  pinR = clamp(gap * 0.098, 2.7, 5.6); ballR = clamp(gap * 0.2, 5.4, 11); gate = { x: cx, y: top + rail * 1.05 }; y0 = top + rail + rowH * 1.12;
  const isWheel = new Set(WHEELS.map(String));
  pins = []; wheels = [];
  for (let r = 0; r < ROWS; r++) for (let k = -6; k <= r + 6; k++) {
    const px = cx + (k - r / 2) * gap, py = y0 + r * rowH, e = top + archH - py;
    const wide = e > 0 ? half * Math.sqrt(Math.max(0, 1 - (e / archH) ** 2)) : half;
    if (Math.abs(px - cx) > wide - rail - pinR * 2.4) continue;
    if (isWheel.has(`${r},${k}`)) wheels.push({ r, k, x: px, y: py, a: rand(TAU), v: 0, ink: PAPER[wheels.length % PAPER.length] });
    else pins.push({ r, k, x: px, y: py, hit: 0, live: k >= 0 && k <= r });
  }
  cups = Array.from({ length: N }, (_, k) => ({ x: cx + (k - MID) * gap, dip: cups[k]?.dip ?? new Spring(0, 300, 14), glow: 0 }));
  sign = Math.min(BW * (phone ? 0.4 : 0.46), 290); const inner = sign / 2 + 5, step = (half - inner) / 3;
  lamps = Array.from({ length: CHAIN }, (_, i) => ({ x: cx + (i < 3 ? -half + step * (i + 0.5) : inner + step * (i - 2.5)), y: by + head * 0.54, on: 0, s: Math.min(step * 0.46, head * 0.36) }));
  const o = f * 0.5, side = foot - top - archH, curve = Math.PI * Math.sqrt(((half + o) ** 2 + (archH + o) ** 2) / 2), all = side * 2 + curve, count = Math.round(all / (phone ? 25 : 34));
  bulbs = Array.from({ length: count }, (_, i) => { const d = (i + 0.5) / count * all; if (d < side) return [cx - half - o, foot - d]; if (d > side + curve) return [cx + half + o, top + archH + d - side - curve]; const a = Math.PI + (d - side) / curve * Math.PI; return [cx + (half + o) * Math.cos(a), top + archH + (archH + o) * Math.sin(a)]; });
  still = view.layer(paintStill);
  placeCat(phone);
}
const pinAt = (r, k) => pins.find(p => p.r === r && p.k === k), wheelAt = (r, k) => wheels.find(w => w.r === r && w.k === k);
const arch = (q, inset) => { const a = half - inset; q.beginPath(); q.moveTo(cx - a, foot); q.lineTo(cx - a, top + archH); q.ellipse(cx, top + archH, a, archH - inset, 0, Math.PI, TAU); q.lineTo(cx + a, foot); q.closePath(); };
const brass = (q, x0, y0_, x1, y1) => { const c = q.createLinearGradient(x0, y0_, x1, y1); [[0, '#fff6cf'], [0.2, '#ffd667'], [0.45, '#b76d10'], [0.6, '#ffe490'], [0.82, '#d08a1c'], [1, '#7a4206']].forEach(([o, k]) => c.addColorStop(o, k)); return c; };

function paintStill(q) {
  const box = (i, r) => { q.beginPath(); q.roundRect(bx + i, by + i, BW - i * 2, BH - i * 2, r); };
  q.shadowColor = 'rgba(0,0,0,.7)'; q.shadowBlur = 50; q.shadowOffsetY = 20; q.fillStyle = '#4b0520'; box(0, f * 1.5); q.fill(); q.shadowColor = 'transparent'; q.shadowBlur = 0; q.shadowOffsetY = 0;
  const red = q.createLinearGradient(bx, by, bx + BW, by + BH); [[0, '#ff6b7f'], [0.14, '#d41f45'], [0.5, '#8f0b2f'], [0.8, '#c81a42'], [1, '#5e0620']].forEach(([o, c]) => red.addColorStop(o, c));
  q.fillStyle = red; box(0, f * 1.5); q.fill(); q.lineWidth = 2.5; q.strokeStyle = brass(q, bx, by, bx + BW, by + BH); box(3, f * 1.35); q.stroke(); q.globalAlpha = 0.5; q.lineWidth = 1.2; box(7, f * 1.1); q.stroke(); q.globalAlpha = 1;
  // The field: night blue under a pattern of waves
  const sky = q.createLinearGradient(0, top, 0, foot); sky.addColorStop(0, '#241058'); sky.addColorStop(0.5, '#4a1462'); sky.addColorStop(1, '#14083a');
  q.fillStyle = sky; arch(q, 0); q.fill(); q.save(); arch(q, 0); q.clip();
  const s = gap * 0.92; q.lineWidth = 1.1;
  for (let j = 0, yy = top; yy < foot + s; yy += s * 0.5, j++) for (let xx = cx - half - s + (j % 2 ? s : 0); xx < cx + half + s * 2; xx += s * 2) { q.fillStyle = j % 2 ? '#2c1160' : '#33125f'; q.beginPath(); q.arc(xx, yy + s, s, 0, TAU); q.globalAlpha = 0.5; q.fill(); q.strokeStyle = '#ff9ac8'; for (const k of [0.94, 0.68, 0.42]) { q.globalAlpha = 0.085; q.beginPath(); q.arc(xx, yy + s, s * k, Math.PI, TAU); q.stroke(); } }
  q.globalAlpha = 1;
  const warm = q.createRadialGradient(cx, top + archH * 0.8, 0, cx, top + archH * 0.8, half * 1.25); warm.addColorStop(0, 'rgba(255,120,170,.34)'); warm.addColorStop(0.6, 'rgba(255,90,140,.06)'); warm.addColorStop(1, 'rgba(10,0,40,.55)'); q.fillStyle = warm; q.fillRect(cx - half, top, half * 2, foot - top);
  for (const side of [-1, 1]) branch(q, cx + side * (half - rail * 1.2), top + archH * 1.15, side, rowH);
  q.restore();
  // The rail a ball climbs: up the right side and over the top to the bell
  const lane = o => { q.beginPath(); q.moveTo(cx + half - o, foot); q.lineTo(cx + half - o, top + archH); q.ellipse(cx, top + archH, half - o, archH - o, 0, 0, -Math.PI / 2 + 0.07, true); };
  q.lineCap = 'round'; q.strokeStyle = 'rgba(10,0,30,.6)'; q.lineWidth = rail; lane(rail * 0.55); q.stroke();
  q.strokeStyle = brass(q, cx, top, cx + half, foot); q.lineWidth = 3; lane(rail * 1.08); q.stroke();
  q.lineWidth = 4; arch(q, 1); q.stroke(); q.globalAlpha = 0.35; q.strokeStyle = '#fff3c4'; q.lineWidth = 1; arch(q, 4); q.stroke(); q.globalAlpha = 1;
  for (const p of pins) {
    q.fillStyle = 'rgba(0,0,20,.5)'; q.beginPath(); q.arc(p.x + 1.5, p.y + pinR * 0.9, pinR * 1.05, 0, TAU); q.fill();
    const c = q.createRadialGradient(p.x - pinR * 0.4, p.y - pinR * 0.45, 0, p.x, p.y, pinR); c.addColorStop(0, '#fffbe6'); c.addColorStop(0.45, '#ffcf56'); c.addColorStop(1, '#8a4e08'); q.fillStyle = c; q.beginPath(); q.arc(p.x, p.y, pinR, 0, TAU); q.fill();
  }
  // Name board
  const size = Math.min(sign / 5.7, head * 0.68), ty = by + head * 0.53, wide = sign;
  q.fillStyle = '#2a0418'; q.beginPath(); q.roundRect(cx - wide / 2, by + head * 0.13, wide, head * 0.78, head * 0.22); q.fill(); q.strokeStyle = brass(q, cx - wide / 2, by, cx + wide / 2, by + head); q.lineWidth = 2.5; q.stroke();
  q.font = `${size}px "Logo luckycat"`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round';
  const ink = q.createLinearGradient(0, ty - size * 0.5, 0, ty + size * 0.5); ink.addColorStop(0, '#fffdf0'); ink.addColorStop(0.5, '#ffd25a'); ink.addColorStop(1, '#ff7d4a');
  q.shadowColor = '#ff5f8f'; q.shadowBlur = size * 0.5; q.lineWidth = size * 0.16; q.strokeStyle = '#8d0a2b'; q.strokeText('Lucky Cat', cx, ty + 1); q.shadowBlur = 0; q.fillStyle = ink; q.fillText('Lucky Cat', cx, ty + 1); q.shadowColor = 'transparent';
}
function branch(q, x, y, side, u) {
  q.save(); q.translate(x, y); q.scale(-side, 1); q.globalAlpha = 0.62; q.strokeStyle = '#2b0d2a'; q.lineCap = 'round';
  for (const [w, pts] of [[u * 0.15, [0, 0, u * 0.9, -u * 0.5, u * 1.9, -u * 0.35]], [u * 0.08, [u * 0.8, -u * 0.44, u * 1.1, -u * 1.1, u * 1.7, -u * 1.4]]]) { q.lineWidth = w; q.beginPath(); q.moveTo(pts[0], pts[1]); q.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]); q.stroke(); }
  for (const [a, b, z] of [[0.5, -0.5, 0.2], [0.95, -0.28, 0.23], [1.35, -0.58, 0.19], [1.85, -0.3, 0.24], [1.12, -1.02, 0.18], [1.62, -1.42, 0.22], [1.4, -1.12, 0.16]]) blossom(q, a * u, b * u, z * u, a * 7);
  q.restore();
}
function blossom(q, x, y, r, a) { q.save(); q.translate(x, y); q.rotate(a); for (let i = 0; i < 5; i++) { q.rotate(TAU / 5); q.fillStyle = i % 2 ? '#ffc2da' : '#ffe1ec'; q.beginPath(); q.ellipse(0, -r * 0.62, r * 0.42, r * 0.56, 0, 0, TAU); q.fill(); } q.fillStyle = '#ff6f9c'; q.beginPath(); q.arc(0, 0, r * 0.2, 0, TAU); q.fill(); q.restore(); }

// ---- The ball's way through ----
const quick = () => (prefs.get('turbo') ? 0.55 : 1);
const lanePoint = k => {                                          // along the rail, 0 at the plunger, 1 at the bell
  const o = rail * 0.55, up = foot - pocketH * 0.5 - (top + archH), turn = (half - o) * 1.3, d = k * (up + turn);
  if (d < up) return [cx + half - o, foot - pocketH * 0.5 - d];
  const a = (d - up) / turn * (Math.PI / 2 - 0.07); return [cx + (half - o) * Math.cos(a), top + archH - (archH - o) * Math.sin(a)];
};
let tempo = 1, roll = 0, plunge = new Spring(0, 420, 13), ding = new Spring(0, 90, 2.6), lead = 0, leadHold = 0, party = 0, flash = 0, lastTick = 0;

function press() {
  const [x, y] = lanePoint(0), b = new Body(x, y, { color: METAL[0], turns: 0, mult: 1, row: 0, k: 0, long: 12 });
  plunge.value = 1; plunge.v = -30;
  b.ride(k => lanePoint(1 - (1 - k) ** 1.9), 0.78 * quick()); b.then = ring; balls.push(b);
  sound.noise({ dur: 0.07, vol: 0.28, f: 900, q: 1.2 }); sound.tone(150, { type: 'triangle', dur: 0.12, vol: 0.3, to: 70 }); sound.noise({ at: 0.03, dur: 0.6 * quick(), vol: 0.05, f: 2600, fTo: 5200, q: 6, pan: 0.5 });
  return b;
}
const release = (r, b) => { b.r = r; };

/** Top of the rail: the ball rings the bell and drops in, once the house has answered. */
function ring(b) {
  if (!b.r) { b.ride(k => [gate.x + 8 + Math.sin(k * 9) * 3, gate.y + Math.sin(k * 14) * 2], 0.1); return; }
  ding.kick(b.turns ? -9 : 9); sound.bell(hz(88 + b.turns * 2), { dur: 0.7, vol: 0.1, ratio: 2.76, wet: 0.35 }); sound.bell(hz(95 + b.turns * 2), { dur: 0.5, vol: 0.05, ratio: 2.76, wet: 0.35 });
  Object.assign(b, { row: 0, k: 0, path: b.r.throws[b.turns].path }); b.trail = [];
  drop(b, 0.2, 1);
}

/** Hop to whatever waits in the next row, or into a pocket after the last. */
function drop(b, T, lift) {
  const r = b.row, k = b.k, x = cx + (k - r / 2) * gap, y = y0 + r * rowH;
  if (r === ROWS) { b.then = pocketed; b.hop(cups[k].x + rand(-1, 1) * gap * 0.12, foot - pocketH * 0.55, T * pace(b), lift); return; }
  const w = wheelAt(r, k);
  b.then = w ? spinoff : strike;
  b.hop(x + rand(-1, 1) * gap * 0.03, y - ballR - (w ? gap * 0.44 : pinR), T * pace(b), lift);
}
const pace = b => quick() * Math.max(0.62, 0.9 ** b.turns);                                   // each throw comes down a little faster
const turnAt = b => (b.path[b.row] ? 1 : -1);
const hopeful = b => b.turns > 0 && b.path && b.row >= ROWS - 2 && b.row < ROWS && pockets().slice(b.k, b.k + ROWS - b.row + 1).includes(null);

function strike(b) {
  const p = pinAt(b.row, b.k), dir = turnAt(b);
  tick(p, b); b.turn = dir * rand(8, 16); b.k += dir > 0 ? 1 : 0; b.row++;
  const side = pinAt(b.row - 1, b.k - (dir > 0 ? 0 : 1));             // the pin next door, for a rattle on the way past
  if (side && Math.random() < 0.42) { b.then = q => { tick(side, q, true); drop(q, 0.15, rowH * 0.12); }; b.hop(p.x + dir * (gap - pinR - ballR), p.y + rowH * 0.1, 0.075 * pace(b), rowH * 0.07); }
  else drop(b, 0.2, rowH * rand(0.2, 0.42));
}
function tick(p, b, soft) {
  p.hit = 1;
  const t = performance.now(), pan = clamp((p.x - cx) / half, -1, 1);
  if (t - lastTick > 16) { lastTick = t; sound.bell(rand(2500, 3500), { dur: 0.06, vol: soft ? 0.035 : 0.05, ratio: 1.41, pan }); if (!soft) sound.tone(string(p.r + b.turns * 2), { type: 'triangle', dur: 0.5, vol: 0.085, attack: 0.002, lp: 3400, lpTo: 500, pan, wet: 0.25 }); }
  if (!calm() && balls.length < 9) fx.burst(p.x, p.y, { n: 3, colors: ['#ffe9a8', '#ffffff'], speed: [30, 150], life: [0.1, 0.25], size: [1, 2.2] });
}

/** A windmill catches the ball and carries it round to the side it was always going to leave on. */
function spinoff(b) {
  const w = wheelAt(b.row, b.k), dir = turnAt(b), R = gap * 0.44 + ballR * 0.8;
  w.v = dir * 24; sound.noise({ dur: 0.3, vol: 0.1, f: 1100, fTo: 2600, q: 2, pan: clamp((w.x - cx) / half, -1, 1) }); sound.tone(string(b.row + 5), { type: 'triangle', dur: 0.4, vol: 0.09, lp: 2600, wet: 0.3 }); sound.tone(string(b.row + 7), { type: 'triangle', at: 0.06, dur: 0.4, vol: 0.07, lp: 2600, wet: 0.3 });
  b.k += dir > 0 ? 1 : 0; b.row++;
  b.ride(k => { const a = -Math.PI / 2 + dir * ease.inQuad(k) * 1.75; return [w.x + Math.cos(a) * R, w.y + Math.sin(a) * R]; }, 0.2 * pace(b));
  b.then = q => drop(q, 0.15, 1);
}

function pocketed(b) {
  const c = cups[b.k], pay = pockets()[b.k], at = { x: c.x, y: foot - pocketH };
  c.dip.kick(260); c.glow = 1;
  if (pay == null) return again(b, c);
  const total = b.r.pay, more = b.turns ? `${fmtX(pay)} at ×${b.mult}` : fmtX(pay);
  sound.slot(total); meter.say(total > 1 ? more : `${more} back`);
  fx.burst(at.x, at.y, { n: total >= 5 ? 46 : total > 1 ? 18 : 6, kinds: total > 1 ? ['star', 'spark', 'glow'] : ['spark'], colors: [b.color, '#ffffff', '#ffd25a'], angle: -Math.PI / 2, spread: 1.5, speed: [90, 330 + Math.min(460, total * 22)], g: 560 });
  if (total > 1) { fx.ring(at.x, at.y, { end: gap * (1.6 + Math.min(4, total * 0.2)), width: 12, color: b.color, squash: 0.5 }); cat.cheer(total >= 5 ? 2600 : 1100); }
  if (total >= 5) { party = 1; flash = 0.7; fx.shake(Math.min(0.7, 0.2 + total * 0.02)); pulse(1); sound.cheer(total >= 15); firework(3 + Math.min(5, Math.floor(total / 5))); }
  finish(b, at); return false;
}

/** AGAIN: the cat beckons, the multiplier doubles and the ball goes back up. */
function again(b, c) {
  const n = ++b.turns, at = { x: c.x, y: foot - pocketH * 0.4 }, golden = n === CHAIN;
  b.mult *= 2; b.color = METAL[n]; b.trail = [];
  cat.beckon(); pulse(0.5 + n * 0.08); flash = Math.max(flash, 0.2 + n * 0.1); fx.shake(0.12 + n * 0.05);
  drum(n); jingle(); if (n >= 3) mew(n);
  fx.ring(at.x, at.y, { end: gap * (2.2 + n * 0.5), width: 14, color: METAL[n] }); fx.burst(at.x, at.y, { n: 20 + n * 7, kinds: ['star', 'spark', 'glow'], colors: [METAL[n], '#ffffff', '#ff5f8f'], angle: -Math.PI / 2, spread: 1.7, speed: [140, 560 + n * 50], g: 500 });
  banner?.remove(); banner = fx.pop(cx, y0 + rowH * 3.4, `<b>${golden ? 'Golden Cat' : 'Again'}</b>×${b.mult}`, 'again');
  lead = Math.max(lead, n); leadHold = 1.4; lamps[n - 1].on = 1.6;
  if (golden) { gold(b, at); return false; }
  const x0 = c.x, yy = foot - pocketH * 0.5, side = x0 < cx ? -1 : x0 > cx ? 1 : pick([-1, 1]);
  b.ride(k => [x0 + Math.sin(k * 60) * 1.2, yy + ease.outQuad(k) * 5], 0.34 * quick());                 // sinks in for a moment, then up it goes
  b.then = q => {
    sound.whoosh(true, 0.5 * quick()); sound.tone(300, { dur: 0.45 * quick(), vol: 0.13, to: 1500, wet: 0.3 }); fx.ring(x0, yy, { end: gap * 1.4, width: 9, color: q.color });
    q.long = 24; q.ride(k => { const e = ease.inOut(k), u = 1 - e, px = x0 + side * (half - rail * 2 - Math.abs(x0 - cx)) * 1.3; return [u * u * x0 + 2 * u * e * px + e * e * gate.x, u * u * yy + 2 * u * e * (top + archH * 0.5) + e * e * gate.y]; }, 0.62 * quick());
    q.then = z => { z.long = 12; ring(z); };
  };
}
let banner = null;
async function gold(b, at) {
  cat.gold(true); cat.cheer(5200); party = 1; flash = 1; sound.fanfare(3); fx.confetti(160); firework(9);
  lamps.forEach((l, i) => setTimeout(() => { l.on = 1.6; }, i * 90));
  meter.say(`Six in a row. The cat pays ×${b.mult}.`);
  await sleep(1300); finish(b, at); await sleep(5200); cat.gold(false);
}
function finish(b, at) {
  const x = b.r.pay; note(fmtX(x), x >= 10 ? '#ffc940' : x > 1 ? '#ff9ab8' : x >= 0.5 ? '#a99be0' : '#8a86a8');
  drops.land(b.r, at);
}

// ---- Sounds of the fair ----
function drum(n) { sound.tone(118, { dur: 0.55, vol: 0.6, to: 46, wet: 0.35 }); sound.noise({ dur: 0.08, vol: 0.2, type: 'lowpass', f: 900 }); for (let i = 0; i < Math.min(3, n); i++) sound.tone(150, { at: 0.16 + i * 0.11, dur: 0.2, vol: 0.3, to: 78, wet: 0.25 }); [0, 2, 4, 5].forEach((k, i) => sound.tone(string(n * 2 + k + 3), { type: 'triangle', at: i * 0.06, dur: 0.7, vol: 0.12, attack: 0.002, lp: 4200, lpTo: 700, wet: 0.35 })); }
function jingle() { for (let i = 0; i < 5; i++) sound.bell(rand(3000, 4300), { at: i * 0.07, dur: 0.22, vol: 0.045, ratio: 2.9, pan: 0.4, wet: 0.2 }); }
function mew(n) { const k = 1 + n * 0.03; sound.tone(540 * k, { type: 'sawtooth', at: 0.3, dur: 0.15, attack: 0.03, vol: 0.05, to: 930 * k, lp: 1900, q: 4, pan: 0.5 }); sound.tone(930 * k, { type: 'sawtooth', at: 0.42, dur: 0.24, attack: 0.01, vol: 0.05, to: 500 * k, lp: 1700, lpTo: 800, q: 4, pan: 0.5 }); }

/** Rockets over the water, either side of the machine, to answer a win. */
async function firework(n) {
  for (let i = 0; i < (calm() ? 2 : n); i++) {
    const left = i % 2 === 0, x = view.phone ? rand(view.W) : left ? rand(0.04, 0.3) * view.W : rand(0.7, 0.96) * view.W, y = rand(0.1, 0.34) * view.H, c = pick(['#ff5f6f', '#ffd25a', '#6fc8ff', '#ff7fd0', '#8dffb8']);
    sound.tone(420, { dur: 0.45, vol: 0.035, to: 1500, pan: left ? -0.6 : 0.6 });
    fx.comet({ x: x + rand(-30, 30), y: view.H * 0.72 }, { x, y }, { color: '#ffd9a0', ms: 460, size: 20, bend: 24 }).then(() => {
      sound.boom(0.35); flash = Math.max(flash, 0.35);
      fx.ring(x, y, { end: 150, width: 5, color: c }); fx.burst(x, y, { n: 46, kinds: ['spark'], colors: [c, '#ffffff'], speed: [180, 430], g: 150, drag: 1.5, life: [0.7, 1.5], size: [1.5, 3.5] }); fx.burst(x, y, { n: 16, kinds: ['star'], colors: [c, '#fff3c4'], speed: [60, 360], g: 110, drag: 1.4, life: [0.9, 1.8] });
    });
    await sleep(rand(170, 380));
  }
}

// ---- The cat ----
const cat = {
  timers: {},
  on(name, ms) { neko.classList.remove(name); void neko.offsetWidth; neko.classList.add(name); clearTimeout(this.timers[name]); this.timers[name] = setTimeout(() => neko.classList.remove(name), ms); },
  beckon() { this.on('beckon', 900); }, cheer(ms) { this.on('happy', ms); },
  gold(v) { neko.classList.toggle('gold', v); },
  look(x, y) { if (!this.pupils || !this.at) return; const dx = x - this.at.x, dy = y - this.at.y, l = Math.hypot(dx, dy) || 1, k = Math.min(1, l / 260); this.px = lerp(this.px ?? 0, dx / l * 7.5 * k, 0.16); this.py = lerp(this.py ?? 0, dy / l * 6 * k, 0.16); this.pupils.setAttribute('transform', `translate(${this.px.toFixed(1)} ${this.py.toFixed(1)})`); },
};
function placeCat(phone) {
  if (phone) { const w = 138, o = neko.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 }; neko.style.cssText = `width:${w}px;height:74px;left:${cx - w / 2 - o.left}px;top:${by - 74 - o.top}px`; } else neko.style.cssText = '';
  const r = neko.getBoundingClientRect(), s = r.width / 300; cat.at = { x: r.left + 150 * s, y: r.top + 122 * s };
}
fetch('/static/img/luckycat/cat.svg').then(r => r.text()).then(t => { neko.innerHTML = t; cat.pupils = $('#nk-pupils'); placeCat(view.phone); });
(function blink() { setTimeout(() => { neko.classList.add('blink'); setTimeout(() => neko.classList.remove('blink'), 130); blink(); }, rand(2400, 6000)); })();

// ---- Drawing ----
function lantern(g, x, y, s, on, text, golden) {
  const lit = clamp(on), c = golden ? '#ffc940' : '#ff4f3a';
  if (lit > 0.02) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, lit * 0.9 + Math.max(0, on - 1)); const z = s * (5 + Math.max(0, on - 1) * 5); g.drawImage(fx.glowSprite(c), x - z / 2, y - z / 2, z, z); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  const b = g.createRadialGradient(x, y + s * 0.1, 0, x, y, s * 1.15); b.addColorStop(0, lit > 0.5 ? '#fff6c8' : '#7c3040'); b.addColorStop(0.55, lit > 0.5 ? c : '#5a1830'); b.addColorStop(1, lit > 0.5 ? (golden ? '#c8780f' : '#a8141c') : '#35081f');
  g.fillStyle = b; g.beginPath(); g.ellipse(x, y, s, s * 0.92, 0, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(40,0,16,.35)'; g.lineWidth = 1; for (const k of [-0.5, -0.17, 0.17, 0.5]) { g.beginPath(); g.ellipse(x, y + k * s, s * Math.sqrt(1 - k * k) * 0.99, s * 0.1, 0, 0, Math.PI); g.stroke(); }
  g.fillStyle = '#2a0410'; g.fillRect(x - s * 0.42, y - s * 1.08, s * 0.84, s * 0.2); g.fillRect(x - s * 0.42, y + s * 0.88, s * 0.84, s * 0.2);
  g.font = `${s * (text.length > 2 ? 0.86 : 0.98)}px "Lalezar Tabular"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = lit > 0.5 ? '#3a0412' : '#c98a9c'; g.fillText(text, x, y + s * 0.1);
}
function windmill(g, w, now) {
  const r = gap * 0.47;
  g.save(); g.translate(w.x, w.y); g.fillStyle = 'rgba(0,0,24,.35)'; g.beginPath(); g.arc(2, 5, r * 0.95, 0, TAU); g.fill(); g.rotate(w.a);
  for (let i = 0; i < 8; i++) { g.rotate(TAU / 8); const c = w.ink[i % 4]; g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(r * 0.1, -r * 0.75, r * 0.62, -r * 0.78); g.quadraticCurveTo(r * 0.55, -r * 0.3, 0, 0); g.fill(); g.fillStyle = 'rgba(40,0,50,.25)'; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(r * 0.42, -r * 0.5, r * 0.62, -r * 0.78); g.quadraticCurveTo(r * 0.55, -r * 0.3, 0, 0); g.fill(); }
  g.fillStyle = '#ffd25a'; g.beginPath(); g.arc(0, 0, r * 0.19, 0, TAU); g.fill(); g.fillStyle = '#fff6cf'; g.beginPath(); g.arc(-r * 0.05, -r * 0.06, r * 0.07, 0, TAU); g.fill(); g.restore();
}
const paw = (g, x, y, s) => { g.beginPath(); g.ellipse(x, y + s * 0.24, s * 0.42, s * 0.34, 0, 0, TAU); g.fill(); for (const [a, b] of [[-0.44, -0.1], [-0.15, -0.37], [0.15, -0.37], [0.44, -0.1]]) { g.beginPath(); g.ellipse(x + a * s, y + b * s, s * 0.145, s * 0.185, a * 0.6, 0, TAU); g.fill(); } };
const SHADE = ['#ffc940', '#ff8f5a', '#ff6fa0', '#b07cff', '#6f86ff', '#5a6ad0'];

function drawPockets(g, now, front) {
  const size = clamp(gap * 0.4, 12.5, 22), list = pockets();
  for (const [k, c] of cups.entries()) {
    const pay = list[k], again_ = pay == null, y = foot - pocketH + c.dip.value, w = gap * 0.92, l = c.x - w / 2, color = again_ ? '#ff3d6e' : SHADE[MID - Math.abs(k - MID)];
    if (!front) {
      const beat = again_ ? 0.32 + 0.22 * Math.sin(now * 4.6) : 0.1, a = Math.min(1, beat + c.glow);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = a; const z = gap * (2.1 + c.glow * 1.8); g.drawImage(fx.glowSprite(color), c.x - z / 2, y - z * 0.3, z, z);
      if (c.glow > 0.02) { const h = rowH * 5, b = g.createLinearGradient(0, y - h, 0, y); b.addColorStop(0, fx.rgba(color, 0)); b.addColorStop(1, fx.rgba(color, 0.75 * c.glow)); g.globalAlpha = 1; g.fillStyle = b; g.fillRect(l, y - h, w, h); }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#0d0322'; g.beginPath(); g.ellipse(c.x, y + 5, w * 0.48, pocketH * 0.13, 0, 0, TAU); g.fill(); g.strokeStyle = color; g.lineWidth = 2; g.stroke(); continue;
    }
    const cup = () => { g.beginPath(); g.moveTo(l, y + 4); g.bezierCurveTo(l + w * 0.05, y + pocketH * 0.24, l + w * 0.95, y + pocketH * 0.24, l + w, y + 4); g.lineTo(l + w, foot - 2); g.lineTo(l, foot - 2); g.closePath(); };
    const s = g.createLinearGradient(l, 0, l + w, 0); s.addColorStop(0, '#ffffff'); s.addColorStop(0.09, color); s.addColorStop(0.7, color); s.addColorStop(1, '#2c0630'); g.fillStyle = s; cup(); g.fill();
    const d = g.createLinearGradient(0, y, 0, foot); d.addColorStop(0, 'rgba(255,255,255,.35)'); d.addColorStop(0.35, 'rgba(255,255,255,0)'); d.addColorStop(1, 'rgba(30,0,40,.6)'); g.fillStyle = d; g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (again_) { g.fillStyle = '#fff'; paw(g, c.x, y + pocketH * 0.46, gap * 0.5 * (1 + 0.07 * Math.sin(now * 4.6))); g.font = `${size * 0.9}px "Lalezar Tabular"`; g.fillStyle = '#ffe9a8'; g.fillText('×2', c.x, y + pocketH * 0.83); }
    else { const t = gap < 34 ? String(pay) : fmtX(pay); g.font = `${size}px "Lalezar Tabular"`; g.fillStyle = 'rgba(255,255,255,.4)'; g.fillText(t, c.x, y + pocketH * 0.6 + 1); g.fillStyle = '#25042c'; g.fillText(t, c.x, y + pocketH * 0.6); }
  }
}

function steel(g, x, y, r, color) {
  const c = g.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.05, x, y, r * 1.05); c.addColorStop(0, '#ffffff'); c.addColorStop(0.28, color); c.addColorStop(0.72, '#6d7493'); c.addColorStop(0.9, '#2a2c44'); c.addColorStop(1, '#8e96b8');
  g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}

function draw(now) {
  const g = view.begin(), { W, H } = view;
  if (!still) return;
  for (const p of petals) { g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.scale(1, Math.cos(now * p.s + p.a)); g.globalAlpha = 0.75; g.fillStyle = p.c; g.beginPath(); g.ellipse(0, 0, p.r, p.r * 0.62, 0, 0, TAU); g.fill(); g.restore(); }
  g.globalAlpha = 1; g.drawImage(still, 0, 0, W, H);
  for (const [i, l] of lamps.entries()) lantern(g, l.x, l.y, l.s, l.on, `×${2 ** (i + 1)}`, i === CHAIN - 1);
  g.globalCompositeOperation = 'lighter';
  for (const [i, [x, y]] of bulbs.entries()) { const on = lead ? ((i - Math.floor(now * 18)) % 6 + 6) % 6 < 3 : party ? Math.floor(now * 4.4 + i) % 2 === 0 : Math.floor(now * 1.5 + i) % 2 === 0, z = f * (on ? 2.3 : 1.2); g.globalAlpha = on ? 1 : 0.4; g.drawImage(fx.glowSprite(lead ? METAL[lead] : i % 3 ? '#ffc56a' : '#ff8fb8'), x - z / 2, y - z / 2, z, z); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  for (const w of wheels) windmill(g, w, now);
  // The bell the ball rings on its way in
  g.save(); g.translate(gate.x, gate.y - rail * 0.62); g.rotate(ding.value * 0.5); const br = rail * 0.5, c = g.createLinearGradient(-br, 0, br, 0); c.addColorStop(0, '#fff3c4'); c.addColorStop(0.4, '#ffc940'); c.addColorStop(1, '#a35d08'); g.fillStyle = c; g.beginPath(); g.moveTo(-br * 0.9, br * 1.05); g.quadraticCurveTo(-br * 0.75, -br * 0.3, 0, -br * 0.35); g.quadraticCurveTo(br * 0.75, -br * 0.3, br * 0.9, br * 1.05); g.closePath(); g.fill(); g.fillStyle = '#7a4206'; g.beginPath(); g.arc(0, br * 1.2, br * 0.24, 0, TAU); g.fill(); g.restore();
  g.globalCompositeOperation = 'lighter';
  for (const p of pins) {
    let lit = p.hit; if (pointer.live > 0) { const d = Math.hypot(p.x - pointer.x, p.y - pointer.y); if (d < gap * 3) lit += 0.55 * pointer.live * Math.exp(-((d / (gap * 1.3)) ** 2)); }
    if (lit < 0.03) continue; const z = pinR * (8 + 9 * lit); g.globalAlpha = Math.min(1, lit); g.drawImage(fx.glowSprite('#ffb84a'), p.x - z / 2, p.y - z / 2, z, z);
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  drawPockets(g, now, false);
  // Plunger, with the next ball sitting on it
  const [lx, ly] = lanePoint(0), pull = plunge.value * 12; g.fillStyle = '#c9cfe6'; g.fillRect(lx - 2.5, ly + ballR + pull, 5, pocketH * 0.5); g.fillStyle = '#ff4f6e'; g.beginPath(); g.roundRect(lx - ballR, ly + ballR + pull - 2, ballR * 2, 5, 2); g.fill();
  if (Math.abs(plunge.value) < 0.5) steel(g, lx, ly + pull + Math.sin(now * 3) * 0.6, ballR, METAL[0]);
  for (const b of balls) {
    g.globalCompositeOperation = 'lighter'; const n = b.trail.length;
    b.trail.forEach((q, i) => { const a = (i + 1) / n, z = ballR * (b.turns ? 4.6 : 2.9) * a; g.globalAlpha = (b.turns ? 0.34 : 0.2) * a; g.drawImage(fx.glowSprite(b.color), q[0] - z / 2, q[1] - z / 2, z, z); });
    if (b.turns) { const z = ballR * (6 + b.turns * 0.8 + Math.sin(now * 20)); g.globalAlpha = 0.9; g.drawImage(fx.glowSprite(b.color), b.x - z / 2, b.y - z / 2, z, z); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; steel(g, b.x, b.y, ballR, b.color);
  }
  drawPockets(g, now, true);
  for (const b of balls) if (b.turns) { const s = clamp(gap * 0.42, 15, 24), side = b.x > cx + half * 0.62 ? -1 : 1; g.font = `${s}px "Lalezar Tabular"`; g.textAlign = side > 0 ? 'left' : 'right'; g.textBaseline = 'middle'; g.lineWidth = 5; g.lineJoin = 'round'; g.strokeStyle = 'rgba(40,0,24,.9)'; const tx = b.x + side * ballR * 1.5, ty = b.y - ballR * 0.9; g.strokeText(`×${b.mult}`, tx, ty); g.fillStyle = b.color; g.fillText(`×${b.mult}`, tx, ty); }
}

// ---- Every frame ----
onFrame((raw, now, real) => {
  const close = balls.length <= 5 && !calm() ? balls.filter(hopeful).sort((a, b) => b.turns - a.turns)[0] : null;
  tempo = lerp(tempo, close ? Math.max(0.34, 0.62 - close.turns * 0.06) : 1, 1 - Math.exp(-real * 12));
  if (close && (roll -= real) < 0) { roll = 0.062; sound.tone(148, { dur: 0.07, vol: 0.07 + close.turns * 0.025, to: 92, wet: 0.15 }); }
  const dt = raw * tempo;
  plunge.step(real); ding.step(real);
  for (const p of pins) p.hit = p.hit > 0.01 ? p.hit * Math.exp(-dt * 6) : 0;
  for (const w of wheels) { const breeze = 0.5 + (pointer.live && Math.hypot(pointer.x - w.x, pointer.y - w.y) < gap * 1.6 ? 9 * pointer.live : 0); w.v = lerp(w.v, Math.sign(w.v || 1) * breeze, 1 - Math.exp(-dt * 1.5)); w.a += w.v * dt; }
  for (const c of cups) { c.dip.step(dt); c.glow *= Math.exp(-dt * 3); }
  for (let i = balls.length - 1; i >= 0; i--) { const b = balls[i]; if (!b.step(dt, q => q.then(q))) balls.splice(balls.indexOf(b), 1); }
  const most = balls.reduce((m, b) => Math.max(m, b.turns), 0);
  leadHold = Math.max(0, leadHold - real); if (most >= lead || !leadHold) lead = most;
  lamps.forEach((l, i) => { l.on = lerp(l.on, lead > i ? 1 : 0, 1 - Math.exp(-real * 5)); });
  party = Math.max(0, party - real / 8); flash = Math.max(0, flash - real * 1.4);
  while (petals.length < (calm() ? 5 : 16)) petals.push({ x: rand(view.W || innerWidth), y: petals.grown ? -20 : rand(innerHeight), vx: rand(-26, -8), vy: rand(16, 42), a: rand(TAU), s: rand(1, 2.6), r: rand(3.5, 7), c: pick(['#ffc2da', '#ffe1ec', '#ff9dbf']) });
  petals.grown = true;
  for (let i = petals.length - 1; i >= 0; i--) { const p = petals[i]; p.x += (p.vx + Math.sin(now * p.s) * 24) * dt; p.y += p.vy * dt; p.a += dt * 0.7; if (p.y > view.H + 20 || p.x < -20) petals.splice(i, 1); }
  const star = balls.filter(b => b.r).sort((a, b) => b.turns - a.turns || b.row - a.row)[0];
  if (star) cat.look(star.x, star.y); else if (pointer.live > 0.1) cat.look(pointer.x, pointer.y); else cat.look((cat.at?.x ?? 0) + Math.sin(now * 0.5) * 200, (cat.at?.y ?? 0) + 60);
  scene.params = [Math.min(1, party + lead * 0.1), flash, 0, 0]; scene.energy = clamp(lead * 0.12 + party * 0.4, 0, 0.9); sound.score.lift = clamp(balls.length * 0.08 + lead * 0.2);
  draw(now);
});

// ---- Playing ----
start(boot.world, { game: boot.game, onPress: () => drops.drop() });
scene.fps = 60;
go.label('Launch', '', icon('cat'));
const drops = rain({ url: '/api/play/luckycat', ask: () => ({ mode }), choices: $('#mode'), press, release, gap: 105, most: 16, pace: () => (prefs.get('turbo') ? 300 : 620), cancel: b => { const i = balls.indexOf(b); if (i >= 0) balls.splice(i, 1); } });
const note = tape($('#tape'), 5);

choice($('#mode'), 'cat-mode', modes, 'festival', v => {
  mode = v; const m = modes[v], n = m.pockets.filter(p => p == null).length;
  $$('#mode button').forEach(b => { b.lastElementChild.textContent = pct(modes[b.dataset.v].again, 0); });
  $('#mode-note').innerHTML = `<b>${n}</b> AGAIN pocket${n > 1 ? 's' : ''}, hit on <b>${pct(m.again, 0)}</b> of throws. Six in a row pays <b>×${2 ** CHAIN}</b>.`;
  cups.forEach((c, i) => { c.dip.kick(i % 2 ? 90 : 140); c.glow = 0.6; }); wheels.forEach(w => { w.v = rand(8, 16) * pick([1, -1]); });
});
meter.say('Land on a paw and the cat throws it back at double');
oddsButton('.triple');
setOdds('How Lucky Cat pays', () => { const m = modes[mode]; return `
  <p>At each of the ${ROWS} rows the ball goes left or right with equal chance. AGAIN doubles the ball's multiplier and sends it back to the top. Six AGAINs in a row end the chain and pay ×${2 ** CHAIN}.</p>
  <table><tr><th>Pocket</th><th>Chance</th>${Object.values(modes).map(x => `<th>${x.name}</th>`).join('')}</tr>${Array.from({ length: MID + 1 }, (_, k) => `<tr><td>${k === MID ? 'Middle' : k === 0 ? 'Outside' : `${k} in from outside`}</td><td>${pct(k === MID ? odds[k] : odds[k] * 2)}</td>${Object.values(modes).map(x => `<td>${x.pockets[k] == null ? 'Again' : fmtX(x.pockets[k])}</td>`).join('')}</tr>`).join('')}</table>
  <div><h3>Chains on ${m.name}</h3><table><tr><th>AGAIN in a row</th><th>Chance</th><th>Multiplier</th></tr>${Array.from({ length: CHAIN }, (_, i) => `<tr><td>${i + 1}</td><td>${pct(m.again ** (i + 1))}</td><td>×${2 ** (i + 1)}</td></tr>`).join('')}</table></div>
  <p>Long-run return: ${Object.values(modes).map(x => `${pct(x.return)} on ${x.name}`).join(', ')}.</p>`; });

await Promise.all([document.fonts.load('20px "Lalezar Tabular"'), document.fonts.load('40px "Logo luckycat"', 'LuckyCat')]);
view.fit();
