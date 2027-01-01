// Nova Drop. The server draws the whole shower: every swing left or right, every split
// and every well. Comets whip past the ordinary stars and blow the novas apart.
import { $, $$, boot, icon, chips, fmt, fmtX, pct, clamp, lerp, rand, TAU, prefs, calm } from '../core/util.js';
import { onFrame, Spring, ease, hitStop } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, go, meter, setOdds, scene, pulse } from '../core/shell.js';
import { Body, Camera, table, choice, tape, rain, oddsButton, pointer } from '../core/drop.js';

const { boards, rows: ROWS } = boot.rules;
const WELLS = ROWS + 1, MID = ROWS / 2;
const HUES = ['#d98bff', '#6fe0ff', '#ffb35c', '#ff7fb8', '#8dffb8'];           // every drop has its own, so its pieces can be told apart
const WORLDS = ['#77749a', '#6f86e6', '#46bfe0', '#a884ff', '#ff6fb0', '#ffb648']; // from the middle outwards
const hz = n => 440 * 2 ** ((n - 69) / 12);
const climb = n => hz(55 + 12 * Math.floor(n / 5) + [0, 2, 4, 7, 9][n % 5]);
let sky = 'bright';

// ---- The field ----
let cx, gap, rowH, topY, gateY, wellY, titleY, R, still = null, name = null;
let stars = [], planets = [];
const waves = [], flashes = [], falling = [];
const view = table('#table', layout), cam = new Camera(view);

function layout({ x, y, w, h, phone }) {
  const strip = phone ? 56 : 0, title = phone ? 40 : 70, foot = phone ? 56 : 78, room = h - strip - title - foot;
  gap = Math.min((w - (phone ? 2 : 36)) / WELLS, room / (ROWS + 1.15) * 1.6);
  rowH = Math.min(room / (ROWS + 1.15), gap * 1.5); R = clamp(gap * 0.36, 10, 27);
  cx = x + w / 2; titleY = y + strip + title * 0.42; gateY = y + strip + title + rowH * 0.1; topY = gateY + rowH * 1.1;
  wellY = topY + rowH * (ROWS - 1) + rowH * 1.02;
  const old = stars;
  stars = Array.from({ length: ROWS }, (_, r) => Array.from({ length: r + 1 }, (_, k) => ({ x: cx + (k - r / 2) * gap, y: topY + r * rowH, hit: 0, spin: rand(TAU), turn: 0, seed: rand(99), dx: 0, dy: 0, grown: 1, near: 0, nova: old[r]?.[k]?.nova })));
  planets = Array.from({ length: WELLS }, (_, k) => ({ x: cx + (k - MID) * gap, art: planet(k), dip: planets[k]?.dip ?? new Spring(0, 260, 13), flash: 0, seed: rand(9) }));
  light(); still = view.layer(paintStill);
}
const light = () => { const on = new Set(boards[sky].novas.map(n => n.join())); stars.forEach((row, r) => row.forEach((s, k) => { s.nova = on.has(`${r},${k}`); })); };

function paintStill(q) {
  // Faint lines join each star to the two a comet can reach from it
  q.lineWidth = 1; q.strokeStyle = 'rgba(214,170,255,.11)'; q.beginPath();
  stars.forEach((row, r) => row.forEach((s, k) => { for (const d of [0, 1]) { const to = r + 1 < ROWS ? stars[r + 1][k + d] : { x: planets[k + d].x, y: wellY - R }; q.moveTo(s.x, s.y); q.lineTo(to.x, to.y); } }));
  q.stroke();
  for (let r = 0; r < ROWS; r++) for (let k = -6; k <= r + 6; k++) {              // stars nobody can reach, to fill the sky
    if (k >= 0 && k <= r) continue;
    const x = cx + (k - r / 2) * gap + Math.sin(k * 7.3 + r * 3.1) * gap * 0.3, y = topY + r * rowH + Math.cos(k * 5.1 + r) * rowH * 0.3;
    if (Math.abs(x - cx) > gap * WELLS * 0.53) continue;
    const z = 3 + 5 * Math.abs(Math.sin(k * 3.7 + r * 9.2)); q.globalAlpha = 0.5; q.drawImage(fx.glowSprite('#c9b3ff'), x - z, y - z, z * 2, z * 2);
  }
  q.globalAlpha = 1;
  // The name, with a burning star for each O
  const size = view.phone ? 30 : 50, hole = size * 0.78, parts = ['N', null, 'va Dr', null, 'p'];
  q.font = `${size}px "Logo nova"`; q.textBaseline = 'middle'; q.textAlign = 'left';
  const wide = t => (t ? q.measureText(t).width : hole), total = parts.reduce((s, t) => s + wide(t), 0);
  let x = cx - total / 2; name = { size, holes: [] };
  const ink = q.createLinearGradient(0, titleY - size * 0.45, 0, titleY + size * 0.45); ink.addColorStop(0, '#ffffff'); ink.addColorStop(0.45, '#ffd9f4'); ink.addColorStop(1, '#b06bff');
  for (const t of parts) {
    if (t) { q.shadowColor = '#c23bff'; q.shadowBlur = size * 0.5; q.fillStyle = ink; q.fillText(t, x, titleY); q.shadowBlur = size * 0.2; q.fillText(t, x, titleY); } else name.holes.push(x + hole / 2);
    x += wide(t);
  }
  q.shadowBlur = 0; q.shadowColor = 'transparent';
}

// ---- Things drawn once ----
const paint = (size, fn) => { const c = document.createElement('canvas'); c.width = c.height = size; const q = c.getContext('2d'); q.translate(size / 2, size / 2); fn(q, size / 2); return c; };
const sun = paint(192, (q, s) => { const c = q.createRadialGradient(0, 0, 0, 0, 0, s); [[0, '#fff'], [0.13, '#fff6d6'], [0.24, '#ffc45e'], [0.4, 'rgba(255,104,58,.62)'], [0.66, 'rgba(226,60,190,.2)'], [1, 'rgba(150,40,255,0)']].forEach(([o, k]) => c.addColorStop(o, k)); q.fillStyle = c; q.fillRect(-s, -s, s * 2, s * 2); });
const rays = paint(256, (q, s) => { for (let i = 0; i < 14; i++) { const l = s * (i % 2 ? 0.62 : 0.97), w = i % 2 ? 0.05 : 0.075, c = q.createLinearGradient(0, 0, l, 0); c.addColorStop(0, 'rgba(255,236,190,.95)'); c.addColorStop(0.4, 'rgba(255,140,80,.45)'); c.addColorStop(1, 'rgba(255,90,160,0)'); q.save(); q.rotate(i * TAU / 14); q.fillStyle = c; q.beginPath(); q.moveTo(0, -s * w); q.lineTo(l, 0); q.lineTo(0, s * w); q.fill(); q.restore(); } });
const glint = paint(96, (q, s) => { const c = q.createRadialGradient(0, 0, 0, 0, 0, s); c.addColorStop(0, '#fff'); c.addColorStop(0.1, 'rgba(226,214,255,.9)'); c.addColorStop(0.3, 'rgba(160,130,255,.25)'); c.addColorStop(1, 'rgba(120,90,255,0)'); q.fillStyle = c; q.fillRect(-s, -s, s * 2, s * 2); q.fillStyle = '#fff'; for (const a of [0, Math.PI / 2]) { q.save(); q.rotate(a); q.beginPath(); q.moveTo(-s * 0.9, 0); q.quadraticCurveTo(0, 0, 0, -s * 0.075); q.quadraticCurveTo(0, 0, s * 0.9, 0); q.quadraticCurveTo(0, 0, 0, s * 0.075); q.quadraticCurveTo(0, 0, -s * 0.9, 0); q.fill(); q.restore(); } });

function planet(k) {
  const out = Math.abs(k - MID), color = WORLDS[out], r = R * (out === MID ? 1 : 0.8 + 0.03 * out) * view.D;
  return paint(Math.ceil(r * 4), q => {
    const ring = (from, to) => { q.save(); q.rotate(-0.34); for (const [d, w, c] of [[1.62, 0.17, '#ffe3a1'], [1.86, 0.1, '#ff9d5c'], [1.42, 0.07, '#ffffff']]) { q.strokeStyle = c; q.lineWidth = r * w; q.beginPath(); q.ellipse(0, 0, r * d, r * d * 0.28, 0, from, to); q.stroke(); } q.restore(); };
    if (out === MID) ring(Math.PI, TAU);
    q.save(); q.beginPath(); q.arc(0, 0, r, 0, TAU); q.clip();
    q.fillStyle = color; q.fillRect(-r, -r, r * 2, r * 2); q.rotate(-0.34);
    if (out >= 2) for (let i = 0; i < 6; i++) { q.fillStyle = i % 2 ? 'rgba(255,255,255,.17)' : 'rgba(30,0,60,.16)'; const y = r * (-0.9 + i * 0.33); q.beginPath(); q.moveTo(-r, y); q.bezierCurveTo(-r * 0.3, y + r * 0.13, r * 0.3, y - r * 0.13, r, y); q.lineTo(r, y + r * 0.17); q.bezierCurveTo(r * 0.3, y + r * 0.05, -r * 0.3, y + r * 0.3, -r, y + r * 0.17); q.fill(); }
    else for (let i = 0; i < 7; i++) { const a = i * 2.4 + k, d = r * (0.15 + 0.11 * i), z = r * (0.1 + 0.07 * (i * 3 % 4)); q.fillStyle = 'rgba(20,10,50,.32)'; q.beginPath(); q.arc(Math.cos(a) * d, Math.sin(a) * d, z, 0, TAU); q.fill(); q.fillStyle = 'rgba(255,255,255,.14)'; q.beginPath(); q.arc(Math.cos(a) * d + z * 0.2, Math.sin(a) * d + z * 0.25, z * 0.84, 0, TAU); q.fill(); }
    q.rotate(0.34);
    const s = q.createRadialGradient(-r * 0.35, -r * 0.5, r * 0.1, 0, 0, r * 1.12); s.addColorStop(0, 'rgba(255,255,255,.72)'); s.addColorStop(0.35, 'rgba(255,255,255,.06)'); s.addColorStop(0.68, 'rgba(18,0,44,.34)'); s.addColorStop(1, 'rgba(8,0,26,.9)'); q.fillStyle = s; q.fillRect(-r, -r, r * 2, r * 2); q.restore();
    q.strokeStyle = fx.rgba(color, 0.9); q.lineWidth = r * 0.06; q.beginPath(); q.arc(0, 0, r, Math.PI * 1.02, Math.PI * 1.72); q.stroke();
    if (out === MID) ring(0, Math.PI);
  });
}

// ---- Comets ----
let ready = 1, flash = 0, hue = 0, lastChime = 0;
const quick = () => (prefs.get('turbo') ? 0.56 : 1);

function press() {
  ready = 0;
  const b = new Body(cx, gateY, { color: HUES[hue++ % HUES.length], size: clamp(gap * 0.2, 7, 14), lag: 1, long: 22 });
  b.ride(k => [cx + Math.sin(k * 700) * 1.5, gateY + Math.sin(k * 460) * 1.5], 30);                  // shudders at the gate until the house answers
  falling.push(b);
  sound.tone(240, { dur: 0.3, vol: 0.13, to: 1400, attack: 0.02, wet: 0.35 }); sound.noise({ dur: 0.4, vol: 0.09, f: 900, fTo: 5200, q: 0.8, wet: 0.3 });
  const c = cam.page(cx, gateY); fx.ring(c.x, c.y, { end: gap * 1.5, width: 9, color: b.color, life: 0.45 });
  return b;
}

function release(r, b) {
  const d = { r, sky, hue: b.color, comets: 1, left: 1, paid: 0, prize: 0, best: { pay: -1, x: cx, y: wellY } };
  live.push(d); Object.assign(b, { trail: [], d, node: r.comet, i: 0, row: 0, star: 0 });
  aim(b); show();
}

/** Set off for whatever is next on this comet's line: past a star, into a nova, or down to a planet. */
function aim(b, thrown = 0) {
  const { node } = b, x0 = b.x, y0 = b.y, s = b.row < ROWS ? stars[b.row][b.star] : null;
  let x1, y1;
  if (b.i < node.path.length) { b.dir = node.path[b.i] ? 1 : -1; x1 = s.x + b.dir * gap * 0.2; y1 = s.y; b.then = passStar; }
  else if (node.split) { x1 = s.x; y1 = s.y; b.then = split; s.near = 1; }
  else { x1 = planets[node.well].x + rand(-1, 1) * R * 0.3; y1 = wellY - R * 0.3; b.then = arrive; }
  const fall = y1 - y0, ax = thrown ? x0 + thrown * gap * 0.68 : x0, ay = thrown ? y0 - rowH * 0.22 : y0 + fall * 0.5, by = y1 - fall * 0.5;
  b.ride(k => { const u = 1 - k, a = u * u * u, c = 3 * u * u * k, e = 3 * u * k * k, f = k * k * k; return [a * x0 + c * ax + (e + f) * x1, a * y0 + c * ay + e * by + f * y1]; }, 0.2 * Math.sqrt(Math.max(0.5, fall / rowH)) * b.lag * quick());
}

function passStar(b) {
  const s = stars[b.row][b.star], t = performance.now();
  s.hit = Math.max(s.hit, 1); s.turn = b.dir * 10;
  if (t - lastChime > 24) { lastChime = t; sound.bell(climb(6 + b.row + (b.d.comets % 3)), { dur: 0.4, vol: 0.045 / Math.sqrt(Math.max(1, falling.length / 3)), ratio: 3.5, bright: 1, pan: clamp((s.x - cx) / (gap * 6), -1, 1), wet: 0.4 }); }
  b.star += b.dir > 0 ? 1 : 0; b.row++; b.i++; aim(b);
}

/** A nova goes: one comet in, two out. */
function split(b) {
  const s = stars[b.row][b.star], d = b.d, at = cam.page(s.x, s.y), n = ++d.comets;
  d.left++; s.grown = 0.12; s.near = 0; s.hit = 2;
  for (const [i, dir] of [[0, -1], [1, 1]]) {
    const c = new Body(s.x, s.y, { color: d.hue, size: Math.max(b.size * 0.95, 5.5), lag: rand(0.84, 1.18), long: 22, d, node: b.node.split[i], i: 0, row: b.row + 1, star: b.star + i });
    aim(c, dir); falling.push(c);
  }
  if (waves.length > 9) waves.shift();
  waves.push({ x: s.x, y: s.y, t: 0 }); flashes.push({ x: s.x, y: s.y, t: 0, c: d.hue });
  const deep = Math.min(1, n / 14);
  flash = Math.max(flash, 0.3 + deep * 0.6); pulse(0.35 + deep * 0.6); fx.shake(0.14 + deep * 0.2);
  if (falling.length <= 4 && quick() === 1) hitStop(46);
  const busy = falling.length > 9;
  if (!busy) fx.ring(at.x, at.y, { end: gap * 2.2, width: 14, color: '#ffe0b0', life: 0.5 });
  fx.ring(at.x, at.y, { end: gap * (busy ? 2 : 3.1), width: busy ? 5 : 8, color: d.hue, life: busy ? 0.5 : 0.75 });
  fx.burst(at.x, at.y, { n: falling.length > 20 ? 9 : 24, kinds: ['star', 'spark', 'glow'], colors: ['#fff3d0', '#ff9a4a', d.hue], speed: [90, 620], g: 60, drag: 2.2, life: [0.3, 0.9] });
  // The pitch climbs with every extra comet
  sound.tone(170, { dur: 0.42, vol: 0.34, to: 34 }); sound.noise({ dur: 0.5, vol: 0.15, type: 'lowpass', f: 3200, fTo: 160, wet: 0.5 });
  [0, 2, 4].forEach((k, i) => sound.bell(climb(Math.min(24, n + 1) + k), { at: i * 0.035, dur: 1, vol: 0.12 - i * 0.025, ratio: 2, bright: 1.6, pan: clamp((s.x - cx) / (gap * 6), -1, 1), wet: 0.5 }));
  const rung = boards[d.sky].showers.findLast(([need]) => n >= need);
  if (rung && rung[1] > d.prize) { d.prize = rung[1]; reward(d, n); }
  show(d);
  return false;
}

let banner = null;
function reward(d, n) {
  const step = boards[d.sky].showers.findIndex(([need]) => n === need), at = cam.page(cx, gateY + rowH * 2.4);
  sound.milestone(4 + step * 3); sound.win(2 + step); fx.shake(0.2 + step * 0.1); pulse(0.8);
  banner?.remove(); banner = fx.pop(at.x, at.y, `${n} comets<br>+${fmtX(d.prize)}`, 'rung');
  fx.ring(at.x, at.y, { end: gap * (5 + step * 2), width: 20, color: '#ffb35c', life: 0.8 });
  fx.burst(at.x, at.y, { n: 24 + step * 14, kinds: ['star', 'glow'], colors: ['#ffc940', '#ffffff', d.hue], speed: [120, 620], g: 200 });
}

function arrive(b) {
  const d = b.d, k = b.node.well, pay = boards[d.sky].wells[k], p = planets[k], at = cam.page(p.x, wellY), color = WORLDS[Math.abs(k - MID)];
  p.dip.kick(160 + Math.min(600, pay * 70)); p.flash = 1; d.paid += pay; d.left--;
  if (pay > d.best.pay) d.best = { pay, x: p.x, y: wellY };
  sound.tone(pay >= 1 ? 520 : pay ? 330 : 180, { type: 'triangle', dur: 0.16, vol: pay >= 1 ? 0.18 : 0.09, to: pay >= 1 ? 880 : pay ? 420 : 110, wet: 0.2 });
  fx.burst(at.x, at.y - R * 0.6, { n: pay >= 1 ? 26 : pay ? 8 : 4, kinds: pay >= 1 ? ['star', 'spark', 'glow'] : ['spark'], colors: [color, '#ffffff', d.hue], angle: -Math.PI / 2, spread: 2, speed: [60, 260 + Math.min(500, pay * 40)], g: 420, life: [0.25, 0.7] });
  if (pay >= 1) { sound.win(pay >= 10 ? 5 : 2); fx.ring(at.x, at.y, { end: gap * (1.3 + Math.min(4, pay * 0.16)), width: 12, color }); fx.pop(at.x, at.y - R * 2, `+${fmt(pay * d.r.stake)}`, pay >= 5 ? '' : 'small'); }
  if (pay >= 5) { fx.shake(Math.min(0.7, 0.25 + pay * 0.02)); flash = 1; pulse(1); }
  show(d);
  if (!d.left) finish(d);
  return false;
}

function finish(d) {
  live.splice(live.indexOf(d), 1);
  const at = cam.page(d.best.x, d.best.y), x = d.r.pay;
  note(fmtX(x), x >= 10 ? '#ffc940' : x > 1 ? '#ff8fc8' : x >= 0.5 ? '#a884ff' : '#77749a');
  meter.say(`${d.comets === 1 ? '1 comet' : `${d.comets} comets`}, ${fmtX(x)}${x > 1 ? '' : ' back'}`);
  drops.land(d.r, at); show(live.length ? undefined : d, !live.length);
}

// ---- The shower: how many comets this drop has become, and what that has earned ----
const live = [], box = $('#shower');
let shown = null, counted = 0;
function show(d, over) {
  // With several drops up at once, follow the biggest
  shown = over ? d : live.reduce((a, b) => (!a || b.comets > a.comets ? b : a), null) || d || shown;
  if (!shown) return;
  const n = shown.comets, c = $('#count');
  if (n !== counted) { c.textContent = n; c.classList.remove('up'); void c.offsetWidth; c.classList.add('up'); counted = n; }
  $('#count-word').textContent = n === 1 ? 'comet' : 'comets';
  box.style.setProperty('--hot', shown.hue); box.classList.toggle('live', !over);
  let from = 1;
  $$('#rungs li').forEach((li, i) => { const need = boards[shown.sky].showers[i][0]; li.style.setProperty('--v', clamp((n - from) / (need - from))); li.classList.toggle('won', n >= need); from = need; });
  const sum = over ? shown.r.payout : Math.floor((shown.paid + shown.prize) * shown.r.stake + 1e-9);
  $('#sum').innerHTML = `<span>This drop</span>${chips(sum, sum > shown.r.stake ? '' : 'cool')}`;
}

// ---- Drawing ----
const put = (g, art, x, y, size, turn = 0) => { if (!turn) { g.drawImage(art, x - size / 2, y - size / 2, size, size); return; } g.save(); g.translate(x, y); g.rotate(turn); g.drawImage(art, -size / 2, -size / 2, size, size); g.restore(); };

function draw(now, dt) {
  const g = view.begin();
  if (!still) return;
  g.save(); cam.apply(g); g.drawImage(still, 0, 0, view.W, view.H);
  g.globalCompositeOperation = 'lighter';
  for (const h of name.holes) { const z = name.size * (1.5 + 0.08 * Math.sin(now * 3 + h) + flash * 0.8); put(g, rays, h, titleY, z * 1.2, now * 0.5); put(g, sun, h, titleY, z); }

  for (const row of stars) for (const s of row) {
    // Blasts shove the stars outward, and the pointer draws them in
    let dx = 0, dy = 0;
    for (const w of waves) { const vx = s.x - w.x, vy = s.y - w.y, l = Math.hypot(vx, vy) || 1, a = 15 * (1 - w.t / 0.7) * Math.exp(-(((l - w.t * 760) / (gap * 0.9)) ** 2)); dx += vx / l * a; dy += vy / l * a; if (a > 3) s.hit = Math.max(s.hit, a / 15); }
    let pull = 0;
    if (pointer.live > 0) { const vx = pointer.x - s.x, vy = pointer.y - s.y, l = Math.hypot(vx, vy) || 1; pull = pointer.live * Math.exp(-((l / (gap * 1.7)) ** 2)); dx += vx / l * 7 * pull; dy += vy / l * 7 * pull; }
    s.hit *= Math.exp(-dt * 4.5); s.turn *= Math.exp(-dt * 2.2); s.spin += s.turn * dt; s.grown = Math.min(1, s.grown + dt * 0.95); s.near *= Math.exp(-dt * 1.5);
    const x = s.x + dx, y = s.y + dy;
    if (s.nova) {
      const k = ease.outBack(s.grown), z = gap * (1.28 + 0.07 * Math.sin(now * 3.4 + s.seed) + 0.5 * s.near * (0.8 + 0.2 * Math.sin(now * 40)) + 0.22 * pull) * k;
      g.globalAlpha = 0.85; put(g, rays, x, y, z * (1.5 + 0.12 * Math.sin(now * 2.3 + s.seed)), now * 0.35 + s.seed); g.globalAlpha = 1; put(g, sun, x, y, z * 1.25);
    } else { g.globalAlpha = Math.min(1, 0.62 + 0.26 * Math.sin(now * 1.7 + s.seed) + s.hit); put(g, glint, x, y, gap * (0.5 + 0.55 * Math.min(1.4, s.hit) + 0.2 * pull), s.spin); }
  }
  const share = 1 / Math.sqrt(Math.max(1, flashes.length * 0.7));
  for (const f of flashes) { const k = f.t / 0.42, z = gap * (2.4 + 5 * k); g.globalAlpha = share * (1 - k) ** 2; put(g, fx.glowSprite('#ffd9a8'), f.x, f.y, z * 1.5); put(g, rays, f.x, f.y, z * 1.3, f.x + k); }
  g.globalAlpha = 1; drawGate(g, now);
  for (const b of falling) comet(g, b, now);
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  drawWells(g, now);
  g.restore();
}

/** A comet is a white-hot head and a tail that tapers along the way it came. */
function comet(g, b, now) {
  const t = b.trail, n = t.length;
  if (n > 2) {
    const left = [], right = [];
    for (let i = 0; i < n; i++) {
      const a = t[Math.max(0, i - 1)], c = t[Math.min(n - 1, i + 1)], dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy) || 1, s = b.size * 0.62 * (i / (n - 1)) ** 1.4;
      left.push([t[i][0] - dy / l * s, t[i][1] + dx / l * s]); right.push([t[i][0] + dy / l * s, t[i][1] - dx / l * s]);
    }
    const c = g.createLinearGradient(t[0][0], t[0][1], b.x, b.y); c.addColorStop(0, fx.rgba(b.color, 0)); c.addColorStop(0.55, fx.rgba(b.color, 0.5)); c.addColorStop(1, 'rgba(255,255,255,.95)');
    g.fillStyle = c; g.globalAlpha = 0.95; g.beginPath(); left.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); right.reverse().forEach(q => g.lineTo(...q)); g.fill();
  }
  const z = b.size * (4.9 + 0.5 * Math.sin(now * 31 + b.lag * 40)); g.globalAlpha = 1; put(g, fx.glowSprite(b.color), b.x, b.y, z); put(g, fx.glowSprite('#ffffff'), b.x, b.y, z * 0.46);
}

function drawGate(g, now) {
  const c = HUES[hue % HUES.length], near = pointer.live * clamp(1 - Math.hypot(pointer.x - cx, pointer.y - gateY) / (gap * 5)), s = ease.outBack(clamp(ready));
  for (let i = 0; i < 3; i++) { g.save(); g.translate(cx, gateY); g.rotate(now * (0.9 + i * 0.35 + near * 3) + i * 2.1); g.scale(1, 0.36 + i * 0.1); g.globalAlpha = 0.5; g.strokeStyle = i % 2 ? '#ffb35c' : c; g.lineWidth = 2.4; g.beginPath(); g.arc(0, 0, gap * (0.52 + i * 0.13), 0, TAU * 0.68); g.stroke(); g.restore(); }
  g.globalAlpha = 1; put(g, fx.glowSprite(c), cx, gateY, gap * (1.5 + 0.12 * Math.sin(now * 4) + near * 0.5) * s); put(g, fx.glowSprite('#ffffff'), cx, gateY, gap * 0.62 * s);
}

function drawWells(g, now) {
  const size = clamp(gap * 0.36, 13, 23), pays = boards[sky].wells;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${size}px "Lalezar Tabular"`; g.lineJoin = 'round';
  for (const [k, p] of planets.entries()) {
    const c = WORLDS[Math.abs(k - MID)], y = wellY + p.dip.value + Math.sin(now * 1.1 + p.seed) * 1.6, v = pays[k];
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, (v ? 0.34 : 0.14) + p.flash); put(g, fx.glowSprite(c), p.x, y, R * (4.2 + p.flash * 2.6)); g.globalCompositeOperation = 'source-over'; g.globalAlpha = v ? 1 : 0.72;
    put(g, p.art, p.x, y, p.art.width / view.D);
    g.globalAlpha = 1; const text = gap < 40 ? String(v) : fmtX(v), ty = wellY + R + size * 0.95;
    g.lineWidth = 5; g.strokeStyle = 'rgba(10,0,26,.85)'; g.strokeText(text, p.x, ty); g.fillStyle = v ? (v >= 1 ? '#ffe9b0' : '#f0e4ff') : '#8f87b3'; g.fillText(text, p.x, ty);
  }
}

// ---- Every frame ----
onFrame((dt, now, real) => {
  ready = Math.min(1, ready + real * 5); flash = Math.max(0, flash - real * 1.5);
  for (let i = waves.length - 1; i >= 0; i--) if ((waves[i].t += dt) > 0.7) waves.splice(i, 1);
  for (let i = flashes.length - 1; i >= 0; i--) if ((flashes[i].t += dt) > 0.42) flashes.splice(i, 1);
  for (const p of planets) { p.dip.step(dt); p.flash *= Math.exp(-dt * 4); }
  for (let i = falling.length - 1; i >= 0; i--) { const b = falling[i]; if (!b.step(dt, q => q.then(q))) falling.splice(falling.indexOf(b), 1); }
  if (falling.length && falling.length < 9 && !calm() && Math.random() < dt * 34) { const b = falling[Math.floor(rand(falling.length))], c = cam.page(b.x, b.y); fx.emit('star', { x: c.x + rand(-6, 6), y: c.y + rand(-6, 6), vy: -30, size: rand(9, 22), life: 0.5, color: b.color, seed: rand(9) }); }
  // Lean in on a shower once it has grown
  const big = shown && live.includes(shown) && shown.comets >= 8 && !calm() ? falling.filter(b => b.d === shown) : [];
  cam.to = big.length ? { x: lerp(cx, big.reduce((s, b) => s + b.x, 0) / big.length, 0.6), y: Math.min(wellY, big.reduce((s, b) => s + b.y, 0) / big.length + rowH), z: view.phone ? 1.06 : 1.14 } : null; cam.step(real);
  scene.params = [clamp(falling.length / 16), flash, 0, 0]; scene.energy = clamp(falling.length * 0.035, 0, 0.6); sound.score.lift = clamp(falling.length * 0.1);
  draw(now, dt);
});

// ---- Playing ----
start(boot.world, { game: boot.game, onPress: () => drops.drop() });
scene.fps = 60;
go.label('Drop', '', icon('comet'));
const drops = rain({ url: '/api/play/nova', ask: () => ({ board: sky }), choices: $('#board'), press, release, gap: 110, most: 14, room: () => falling.length < 80, pace: () => (prefs.get('turbo') ? 420 : 900), cancel: b => { const i = falling.indexOf(b); if (i >= 0) falling.splice(i, 1); } });
const note = tape($('#tape'), 5);

choice($('#board'), 'nova-sky', boards, 'bright', v => {
  sky = v; const b = boards[v], top = b.showers.at(-1);
  light(); stars.flat().forEach(s => { s.grown = s.nova ? rand(-0.5, 0.2) : 1; });
  $$('#board button').forEach(n => { n.lastElementChild.textContent = boards[n.dataset.v].novas.length; });
  $('#board-note').innerHTML = `<b>${b.novas.length}</b> novas. A drop becomes <b>${b.average.toFixed(1)}</b> comets on average, <b>${b.most}</b> at most.`;
  $('#rungs').innerHTML = b.showers.map(([need, prize]) => `<li><small>${need} comets</small><b>+${fmtX(prize)}</b></li>`).join('');
  $$('#rungs small').forEach((n, i) => { if (innerWidth <= 900) n.textContent = b.showers[i][0]; });
  shown = null; counted = 0; $('#count').textContent = 1; $('#count-word').textContent = 'comet'; $('#sum').innerHTML = `<span>This drop</span>${chips(0, 'cool')}`; box.classList.remove('live');
  if (!boot.seen) { boot.seen = true; meter.say('Hit a nova and the comet splits in two'); } else meter.say(`${top[0]} comets from one drop pays ${fmtX(top[1])} on top`);
});
oddsButton('.triple');
setOdds('How Nova Drop pays', () => { const b = boards[sky]; return `
  <p>At every star the comet swings left or right with equal chance. At a nova it does both: one comet becomes two. Each comet pays the planet it reaches, and the number of comets from one drop earns a shower prize on top.</p>
  <div><h3>Shower prizes, ${b.name}</h3><table><tr><th>Comets</th><th>Chance</th><th>Adds</th></tr>${b.showers.map(([need, prize], i) => `<tr><td>${need} or more</td><td>${pct(b.reach[i])}</td><td>${fmtX(prize)}</td></tr>`).join('')}</table><p>The highest prize reached is the one paid.</p></div>
  <div><h3>Planets, ${b.name}</h3><table><tr><th>Planet</th><th>Comets per drop</th><th>Pays</th></tr>${Array.from({ length: MID + 1 }, (_, k) => `<tr><td>${k === MID ? 'Middle' : k === 0 ? 'Outside' : `${k} in from outside`}</td><td>${(b.rates[k] * (k === MID ? 1 : 2)).toFixed(3)}</td><td>${fmtX(b.wells[k])}</td></tr>`).join('')}</table></div>
  <p>Long-run return: ${Object.values(boards).map(x => `${pct(x.return)} on ${x.name}`).join(', ')}.</p>`; });

await Promise.all([document.fonts.load('20px "Lalezar Tabular"'), document.fonts.load('40px "Logo nova"', 'NovaDrop')]);
view.fit();
