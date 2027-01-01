// Neon Heist. The server plays a whole drop, cascade by cascade. This stages it:
// symbols fall in, winners are traced and blown apart, and the alarm climbs.
import { $, $$, boot, el, icon, fmt, rand, pick, clamp, lerp, TAU, prefs, calm, pct } from '../core/util.js';
import { onFrame, tween, wait, ease, hitStop, clock } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, hud, bet, go, meter, toggle, celebrate, bigWin, announce, refused, setOdds, openOdds, checkBroke, scene, pulse, post } from '../core/shell.js';
import { AutoPlay, Shards, exact, loadArt, makeSprites, offscreen, tally } from '../core/reels.js';

const { pays, ladder: LADDER, more: MORE } = boot.rules;
const COLS = 6, ROWS = 4;
const IDS = [...Object.keys(pays), 'wild', 'vault'];
const COLOR = { keycard: '#27e9ff', drill: '#ff9a2e', laser: '#ff4058', laptop: '#6f9bff', van: '#b56bff', mask: '#ff3d9a', cash: '#35f39a', diamond: '#b8efff', wild: '#ff5fb0', vault: '#27e9ff' };
const NAME = { keycard: 'Keycard', drill: 'Drill', laser: 'Laser', laptop: 'Laptop', van: 'Van', mask: 'Mask', cash: 'Cash', diamond: 'Diamond', wild: 'Wild', vault: 'Vault' };
const HEAT = ['#27e9ff', '#8f7bff', '#ff3d9a', '#ff3a6a', '#ff2a2a'];
const whole = (x, stake) => Math.floor(x * stake + 1e-9);          // what is paid; the fraction is carried over

// ---- The machine ----

const box = $('#machine'), canvas = $('#reels'), g = canvas.getContext('2d');
let D = 1, W = 0, H = 0, cw = 0, ch = 0, rx = 0, ry = 0, edge = 0, crown = 0, body = null, sign = null, images = {}, sprites = {};
let hull = null, lip = null, hullLen = 1, glass = [];
const blown = new Shards();

/** The frame's outline: a slab with its corners cut. */
function slab(pad, cut) {
  const x = rx - pad, y = ry - pad, w = cw * COLS + pad * 2, h = ch * ROWS + pad * 2, p = new Path2D();
  p.moveTo(x + cut, y); p.lineTo(x + w - cut, y); p.lineTo(x + w, y + cut); p.lineTo(x + w, y + h - cut); p.lineTo(x + w - cut, y + h); p.lineTo(x + cut, y + h); p.lineTo(x, y + h - cut); p.lineTo(x, y + cut); p.closePath();
  return p;
}

function layout() {
  const bw = box.clientWidth, bh = box.clientHeight;
  if (!bw || !bh) return;
  D = Math.min(2, devicePixelRatio || 1);
  edge = clamp(bw * 0.024, 10, 24); crown = clamp(bh * 0.125, 44, 88);
  let w = (bw - edge * 2 - 8) / COLS, h = (bh - edge * 2 - crown - 22) / ROWS;
  h = Math.min(h, w * 1.3); w = Math.min(w, h * 1.26);
  cw = w; ch = h; rx = edge + 4; ry = edge + crown;
  W = cw * COLS + edge * 2 + 8; H = ch * ROWS + edge * 2 + crown + 6;
  canvas.width = W * D; canvas.height = H * D; canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
  hull = slab(edge * 0.62, edge * 1.3); lip = slab(edge * 0.06, edge * 0.8); hullLen = 2 * (cw * COLS + ch * ROWS + edge * 2.4) - edge * 3;
  glass = Array.from({ length: COLS }, (_, c) => { const p = new Path2D(); p.roundRect(rx + c * cw + 2.5, ry + 2.5, cw - 5, ch * ROWS - 5, 9); return p; });
  sprites = makeSprites(images, Math.min(cw * 1.04, ch * 1.0) * D, COLOR, { blur: false, shadow: 0 });
  makeBody(); makeSign();
  $('#feature').style.top = `${canvas.offsetTop + H - edge * 0.9}px`;
}

function makeBody() {
  body = offscreen(W * D, H * D);
  const q = body.getContext('2d'); q.scale(D, D);
  const outer = slab(edge * 0.98, edge * 1.5);
  q.shadowColor = 'rgba(0,0,0,.75)'; q.shadowBlur = 36; q.shadowOffsetY = 14; q.fillStyle = '#0b0a22'; q.fill(outer); q.shadowColor = 'transparent';
  const steel = q.createLinearGradient(0, ry - edge, W, H); [[0, '#4a4f86'], [0.25, '#1b1c40'], [0.5, '#34386c'], [0.75, '#131330'], [1, '#3c4076']].forEach(([o, c]) => steel.addColorStop(o, c));
  q.fillStyle = steel; q.fill(outer); q.lineWidth = 1.4; q.strokeStyle = 'rgba(200,214,255,.45)'; q.stroke(outer);
  q.fillStyle = '#05051a'; q.fill(lip);
  for (let c = 0; c < COLS; c++) {
    const x = rx + c * cw, f = q.createLinearGradient(x, 0, x + cw, 0), v = q.createLinearGradient(0, ry, 0, ry + ch * ROWS);
    f.addColorStop(0, '#0a0826'); f.addColorStop(0.5, c % 2 ? '#1c1147' : '#101d4c'); f.addColorStop(1, '#0a0826');
    q.fillStyle = f; q.fill(glass[c]);
    v.addColorStop(0, 'rgba(2,2,14,.8)'); v.addColorStop(0.14, 'rgba(2,2,14,0)'); v.addColorStop(0.86, 'rgba(2,2,14,0)'); v.addColorStop(1, 'rgba(2,2,14,.8)'); q.fillStyle = v; q.fill(glass[c]);
    q.strokeStyle = 'rgba(140,170,255,.07)'; q.lineWidth = 1; for (let r = 1; r < ROWS; r++) { q.beginPath(); q.moveTo(x + cw * 0.18, ry + r * ch); q.lineTo(x + cw * 0.82, ry + r * ch); q.stroke(); }
  }
}

/** The name, as a sign on struts: once dark, once lit. */
function makeSign() {
  const make = lit => {
    const c = offscreen(W * D, (crown + edge) * D), q = c.getContext('2d'); q.scale(D, D);
    const size = Math.min(crown * 0.86, W / 7.1), y = crown * 0.52;
    q.font = `${size}px "Logo heist"`; q.textAlign = 'center'; q.textBaseline = 'middle';
    const tw = q.measureText('Neon Heist').width;
    if (!lit) {
      q.strokeStyle = '#2a2d5c'; q.lineWidth = 4; for (const s of [-0.36, 0.36]) { q.beginPath(); q.moveTo(W / 2 + tw * s, y); q.lineTo(W / 2 + tw * s, crown + edge); q.stroke(); }
      q.fillStyle = '#0a0a24'; q.strokeStyle = '#353a72'; q.lineWidth = 2; q.beginPath(); q.roundRect(W / 2 - tw / 2 - 22, y - size * 0.55, tw + 44, size * 1.08, 12); q.fill(); q.stroke();
      q.fillStyle = '#3a3f78'; q.fillText('Neon Heist', W / 2, y + size * 0.03); return c;
    }
    const neon = q.measureText('Neon ').width, x0 = W / 2 - tw / 2;
    q.textAlign = 'left';
    for (const [t, x, k] of [['Neon', x0, '#27e9ff'], ['Heist', x0 + neon, '#ff3d9a']]) {
      q.shadowColor = k; q.fillStyle = k; for (const b of [size * 0.5, size * 0.22]) { q.shadowBlur = b * D; q.fillText(t, x, y + size * 0.03); }
      q.shadowBlur = 0; const ink = q.createLinearGradient(0, y - size * 0.4, 0, y + size * 0.4); ink.addColorStop(0, '#ffffff'); ink.addColorStop(0.55, '#ffffff'); ink.addColorStop(1, k); q.fillStyle = ink; q.fillText(t, x, y + size * 0.03);
    }
    return c;
  };
  sign = { off: make(false), on: make(true) };
}

const cell = (c, r) => ({ x: rx + (c + 0.5) * cw, y: ry + (r + 0.5) * ch });
const onPage = (c, r) => { const b = canvas.getBoundingClientRect(), p = cell(c, r); return { x: b.left + p.x * b.width / W, y: b.top + p.y * b.height / H }; };
const middle = () => { const b = canvas.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height * 0.56 }; };

// ---- Symbols that fall ----
// Rows are the unit: y is where a symbol is, r is where it is going.

let live = [];
const hot = Array(COLS).fill(0), want = Array(COLS).fill(0), lit = Array(COLS).fill(0);
const put = (id, c, r, o = {}) => { const s = { id, c, r, y: r, v: 0, delay: 0, mode: 'rest', bump: 9, ...o }; live.push(s); return s; };
const at = (c, r) => live.find(s => s.c === c && s.r === r && s.mode !== 'out');

function stepSymbols(dt) {
  const G = prefs.get('turbo') ? 150 : 74;
  for (let i = live.length - 1; i >= 0; i--) {
    const s = live[i]; s.bump += dt;
    if (s.mode === 'rest') continue;
    if (s.delay > 0) { s.delay -= dt; continue; }
    s.v += G * dt; s.y += s.v * dt;
    if (s.mode === 'out') { if (s.y > ROWS + 0.7) live.splice(i, 1); continue; }
    if (s.y >= s.r && s.v > 0) {
      s.y = s.r;
      if (!s.hit) { s.hit = true; s.bump = 0; s.landed?.(); }
      if (s.v > 7) s.v *= -0.2; else { s.v = 0; s.mode = 'rest'; }
    }
  }
}

const dropOut = fast => live.forEach(s => Object.assign(s, { mode: 'out', v: 0, hit: false, delay: s.c * (fast ? 0.012 : 0.036) + (ROWS - 1 - s.r) * 0.012 }));

/** Send a reel's new symbols down. Resolves as the last one lands. */
function fall(c, ids, rows, { delay = 0, fast = false } = {}) {
  return Promise.all(ids.map((id, k) => new Promise(done => {
    const r = rows[k], n = ids.length;
    put(id, c, r, { y: r - ROWS - 0.9 - (n - 1 - k) * 0.3, v: fast ? 12 : 5, delay: delay + (n - 1 - k) * (fast ? 0.008 : 0.024), mode: 'fall', hit: false, landed: () => { land(c, r, id, k === n - 1); done(); } });
  })));
}

let vaultsSeen = 0;
function land(c, r, id, first) {
  const p = onPage(c, r);
  if (first) { thud(c); if (!calm()) fx.burst(p.x, p.y + ch * 0.45, { n: 5, colors: [HEAT[level], '#ffffff'], angle: -Math.PI / 2, spread: 2.7, speed: [50, 210], life: [0.15, 0.35], size: [1, 2.4] }); }
  if (id === 'vault') {
    vaultsSeen++; lockOn(vaultsSeen); clang(vaultsSeen); fx.shake(0.16 + vaultsSeen * 0.05);
    fx.ring(p.x, p.y, { color: '#27e9ff', end: ch * 1.1, width: 14 }); fx.burst(p.x, p.y, { n: 20, kinds: ['star', 'spark'], colors: ['#a8f6ff', '#ffffff', '#ff3d9a'], speed: [90, 380], g: 260 });
  }
}

// ---- Drawing ----

let level = 0, winners = new Set(), wins = [], winAt = 0, dim = 0, callout = null, hover = null, flicker = 1, inside = false, falling = false;

function neon(path, color, w, a = 1) {
  g.strokeStyle = color; g.lineJoin = 'round';
  for (const [k, o] of [[6, 0.09], [3, 0.2], [1, 0.95]]) { g.globalAlpha = o * a; g.lineWidth = w * k; g.stroke(path); }
  g.strokeStyle = '#ffffff'; g.globalAlpha = 0.85 * a; g.lineWidth = w * 0.34; g.stroke(path); g.globalAlpha = 1;
}

function drawSymbol(s, now) {
  const im = sprites[s.id];
  if (!im) return;
  const x = rx + (s.c + 0.5) * cw, won = winners.has(s.c * ROWS + s.r) && s.mode === 'rest', over = hover && hover.c === s.c && hover.r === s.r && s.mode === 'rest' && !winners.size;
  const sq = Math.exp(-s.bump * 11) * Math.cos(s.bump * 30) * (s.bump < 1 ? 1 : 0);
  let k = 1, y = ry + (s.y + 0.5) * ch + sq * ch * 0.05, lift = 0;
  if (won) { const t = now * 7 + s.c * 0.6; k = 1.05 + 0.055 * Math.sin(t); lift = 0.8 + 0.2 * Math.sin(t); }
  else if (over) { k = 1.1; lift = 0.55; }
  else if (s.id === 'vault' && s.mode === 'rest') { k = 1 + 0.025 * Math.sin(now * 3 + s.c); lift = 0.35 + 0.2 * Math.sin(now * 3 + s.c); }
  const w = im.sharp.width / D * k * (1 + sq * 0.14), h = im.sharp.height / D * k * (1 - sq * 0.17);
  if (lift > 0) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = lift; const z = im.glow.width / D * k; g.drawImage(im.glow, x - z / 2, y - z / 2, z, z); g.globalCompositeOperation = 'source-over'; }
  g.globalAlpha = won || s.mode !== 'rest' ? 1 : 1 - dim * 0.72;
  g.drawImage(im.sharp, x - w / 2, y - h / 2, w, h); g.globalAlpha = 1;
}

function draw(dt, now) {
  if (!body || !sign) return;
  g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
  g.drawImage(body, 0, 0, W, H);
  const heat = inside ? '#ffc940' : HEAT[level], ww = cw * COLS, hh = ch * ROWS;
  g.save(); g.clip(lip);
  g.globalCompositeOperation = 'lighter';
  for (let c = 0; c < COLS; c++) {
    hot[c] = lerp(hot[c], want[c], 1 - Math.exp(-dt * 8)); lit[c] *= Math.exp(-dt * 4);
    const x = rx + c * cw, a = hot[c] * (0.5 + 0.2 * Math.sin(now * 10)) + lit[c] * 0.35;
    if (a > 0.01) { const f = g.createLinearGradient(x, 0, x + cw, 0); const k = hot[c] > 0.1 ? '#27e9ff' : heat; f.addColorStop(0, fx.rgba(k, a)); f.addColorStop(0.5, fx.rgba(k, a * 0.2)); f.addColorStop(1, fx.rgba(k, a)); g.fillStyle = f; g.fillRect(x, ry, cw, hh); }
  }
  // A scanner crosses the glass while nothing is falling
  const sy = ry + ((now * 0.16) % 1.3 - 0.15) * hh, sc = g.createLinearGradient(0, sy - 34, 0, sy); sc.addColorStop(0, fx.rgba(heat, 0)); sc.addColorStop(1, fx.rgba(heat, falling ? 0.03 : 0.13)); g.fillStyle = sc; g.fillRect(rx, sy - 34, ww, 34); g.fillStyle = fx.rgba(heat, falling ? 0.06 : 0.35); g.fillRect(rx, sy, ww, 1.4);
  g.globalCompositeOperation = 'source-over';
  for (const s of live) if (!winners.has(s.c * ROWS + s.r)) drawSymbol(s, now);
  drawTraces(now);
  for (const s of live) if (winners.has(s.c * ROWS + s.r)) drawSymbol(s, now);
  g.restore();
  g.globalCompositeOperation = 'lighter';
  for (let c = 0; c < COLS; c++) { const a = 0.34 + hot[c] * 0.6; g.strokeStyle = c % 2 ? '#ff3d9a' : heat; g.globalAlpha = a * 0.28; g.lineWidth = 6; g.stroke(glass[c]); g.globalAlpha = a; g.lineWidth = 1.5; g.stroke(glass[c]); }
  neon(hull, heat, 3.4, 0.9 + 0.1 * Math.sin(now * 21)); neon(lip, '#ff3d9a', 1.8, 0.55);
  // Current running round the frame, faster as the alarm climbs
  g.strokeStyle = '#ffffff'; g.lineWidth = 3.4; g.lineCap = 'round'; g.globalAlpha = 0.95; g.setLineDash([hullLen * 0.045, hullLen * 0.455]); g.lineDashOffset = -now * (150 + level * 190 + (falling ? 260 : 0)); g.stroke(hull); g.setLineDash([]); g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  blown.draw(g, dt);
  const sh = (crown + edge);
  g.drawImage(sign.off, 0, 0, W, sh); g.globalCompositeOperation = 'lighter'; g.globalAlpha = flicker; g.drawImage(sign.on, 0, 0, W, sh); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  drawCallout(dt);
}

/** Every way from reel to reel, in the symbol's own colour. */
function drawTraces(now) {
  if (!wins.length) return;
  const reach = (clock.now - winAt) / (prefs.get('turbo') ? 0.14 : 0.30);
  g.save(); g.beginPath(); g.rect(rx, ry, cw * COLS * clamp(reach), ch * ROWS); g.clip();
  g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
  for (const w of wins) {
    const reels = []; w.cells.forEach(([c, r]) => (reels[c] ??= []).push(r));
    const p = new Path2D();
    reels[0].forEach(r => { const a = cell(0, r); p.moveTo(rx, a.y); p.lineTo(a.x, a.y); });
    for (let c = 1; c < reels.length; c++) for (const a of reels[c - 1]) for (const b of reels[c]) { const i = cell(c - 1, a), j = cell(c, b); p.moveTo(i.x, i.y); p.lineTo(j.x, j.y); }
    const hum = 0.85 + 0.15 * Math.sin(now * 25 + w.count);
    neon(p, COLOR[w.symbol], clamp(cw / 36, 1.8, 4.2), hum);
    for (const [c, r] of w.cells) { const b = new Path2D(); b.roundRect(rx + c * cw + 6, ry + r * ch + 6, cw - 12, ch - 12, 10); neon(b, COLOR[w.symbol], 2, hum * 0.9); }
  }
  g.restore();
}

/** The number: what the ways come to, then the alarm stamped on it. */
function drawCallout(dt) {
  const n = callout;
  if (!n) return;
  n.t += dt * (prefs.get('turbo') ? 2.1 : 1);
  const big = clamp(ch * 0.62, 34, 96), fade = n.out ? clamp(1 - (n.gone += dt) / 0.22) : 1;
  if (!fade) { callout = null; return; }
  const text = (t, x, y, s, fill, rot = 0) => { g.save(); g.translate(x, y); g.rotate(rot); g.font = `${s}px "Lalezar Tabular"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = s * 0.16; g.strokeStyle = 'rgba(6,2,24,.94)'; g.strokeText(t, 0, 0); g.fillStyle = fill; g.fillText(t, 0, 0); g.restore(); };
  g.globalAlpha = fade;
  const grow = ease.outBack(clamp(n.t / 0.2)), joined = n.mult > 1 && n.t > 0.44, k = joined ? 1 + 0.5 * Math.exp(-(n.t - 0.44) * 9) : grow;
  const gold = n.warm ? '#ffe08a' : '#dfe8ff';
  if (n.mult === 1 || joined) text(exact(n.total), n.x, n.y, big * (joined ? 1.16 : 1) * k, gold);
  else {
    text(exact(n.base), n.x - big * 0.5, n.y, big * grow, gold);
    const m = clamp((n.t - 0.16) / 0.14); if (m > 0) text(`×${n.mult}`, n.x + big * (0.32 + 0.3 * exact(n.base).length), n.y, big * lerp(2.6, 1.08, ease.outCubic(m)), HEAT[level], -0.1);
  }
  g.globalAlpha = 1;
}

onFrame((dt, now) => {
  stepSymbols(dt);
  dim = lerp(dim, winners.size ? 1 : 0, 1 - Math.exp(-dt * 12));
  flicker = calm() ? 1 : Math.sin(now * 1.7) > 0.985 || Math.sin(now * 0.61 + 2) > 0.994 ? rand(0.3, 0.9) : lerp(flicker, 1, 0.3);
  if (!busy && !calm() && Math.random() < dt * 1.1) { const p = onPage(Math.floor(rand(COLS)), Math.floor(rand(ROWS))); fx.emit('star', { x: p.x + rand(-cw, cw) * 0.25, y: p.y + rand(-ch, ch) * 0.25, size: rand(14, 30), life: 0.6, color: pick(['#a8f6ff', '#ffc3e2']), seed: rand(9) }); }
  draw(dt, now);
});

// ---- Sounds of its own ----

const thud = c => { sound.tone(150 + c * 9, { type: 'triangle', dur: 0.11, vol: 0.24, to: 62, pan: (c - 2.5) * 0.25 }); sound.noise({ dur: 0.035, vol: 0.1, f: 2100 + c * 120, pan: (c - 2.5) * 0.25 }); };
const clang = n => { [0, 7, 12].forEach((s, i) => sound.bell(330 * 2 ** ((n * 2 + s) / 12), { at: i * 0.03, dur: 1.2, vol: 0.13, ratio: 1.47, bright: 3, wet: 0.5 })); sound.tone(88, { dur: 0.34, vol: 0.42, to: 38 }); };
const chord = k => [0, 3, 7, 10, 12].forEach((s, i) => sound.bell(220 * 2 ** ((s + [0, 3, 5, 8, 12][k]) / 12), { at: i * 0.04, dur: 0.5, vol: 0.1, ratio: 2, bright: 1.4 + k * 0.4, wet: 0.3 }));
const blast = k => { sound.tone(170 + k * 20, { dur: 0.3, vol: 0.42, to: 42 }); sound.noise({ dur: 0.34, vol: 0.26, type: 'lowpass', f: 3600, fTo: 240 }); for (let i = 0; i < 5; i++) sound.bell(rand(1500, 3400), { at: rand(0.16), dur: 0.16, vol: 0.035, ratio: 2.7, pan: rand(-0.7, 0.7) }); };
const climb = k => { sound.tone(300 * 2 ** (k * 3 / 12), { type: 'sawtooth', dur: 0.24, vol: 0.07, to: 600 * 2 ** (k * 3 / 12), lp: 2600 }); sound.tone(110, { type: 'square', dur: 0.06, vol: 0.14, lp: 900 }); if (k >= 3) for (let i = 0; i < 4; i++) sound.tone(i % 2 ? 622 : 830, { type: 'square', at: 0.1 + i * 0.15, dur: 0.14, vol: 0.028, lp: 2200, wet: 0.3 }); };

// ---- Alarm, locks, the take ----

const rungs = $$('#alarm li').reverse(), locks = $$('#locks i'), take = $('#take'), haul = $('.haul');
function setLevel(k, loud) {
  const was = level; level = k;
  rungs.forEach((li, i) => { li.classList.toggle('lit', i < k); li.classList.toggle('now', i === k); });
  $('#alarm').style.setProperty('--heat', HEAT[k]); $('#alarm').classList.toggle('hot', k >= 2);
  scene.params = [k / 4, inside ? 1 : 0, 0, 0]; scene.energy = k * 0.09; sound.score.lift = clamp(k * 0.3 + (inside ? 0.4 : 0));
  if (loud && k > was) { climb(k); const b = rungs[k].getBoundingClientRect(), p = { x: b.left + b.width / 2, y: b.top + b.height / 2 }; fx.ring(p.x, p.y, { color: HEAT[k], end: b.width * 1.1, width: 12 }); fx.burst(p.x, p.y, { n: 16 + k * 5, colors: [HEAT[k], '#ffffff'], speed: [80, 360], g: 260 }); pulse(0.3 + k * 0.15); if (k >= 3) fx.shake(0.12 * k); }
}
function lockOn(n) { locks.forEach((l, i) => l.classList.toggle('on', i < n)); $('#locks').setAttribute('aria-label', `${n} of 3 vaults`); }
function log(w, mult, stake) {
  take.prepend(el('li', { style: `--c:${COLOR[w.symbol]}`, html: `<img src="/static/img/heist/${w.symbol}.svg" alt=""><div>${NAME[w.symbol]}<small>${w.count} reels, ${w.ways} way${w.ways > 1 ? 's' : ''}${mult > 1 ? ` ×${mult}` : ''}</small></div><span class="chips">${icon('chip')}${exact(w.pay * mult * stake)}</span>` }));
  while (take.children.length > 9) take.lastChild.remove();
}

// ---- One drop ----

let slam = false;
async function deal(grid, fast) {
  falling = true; vaultsSeen = 0; lockOn(0);
  const landed = []; let riser = null;
  for (let c = 0; c < COLS; c++) {
    if (vaultsSeen >= 2 && !slam && !fast) {                 // two are down and this reel could hold the third
      want[c] = 1; riser ??= sound.riser(); scene.energy = 0.5; if (vaultsSeen === 2) meter.say('One more vault opens it');
      let t = 0; while (!slam && t < 0.95) { await wait(50); t += 0.05; }
    }
    const here = fall(c, grid[c], [0, 1, 2, 3], { fast: fast || slam });
    landed.push(here);
    const soon = grid.slice(0, c + 1).filter(r => r.includes('vault')).length >= 2 && c < COLS - 1 && !slam && !fast;
    if (soon) { await Promise.all(landed); } else await wait(slam || fast ? 14 : 58);
    want[c] = 0;
  }
  await Promise.all(landed);
  riser?.stop(0.05); scene.energy = 0; falling = false;
}

/** Play every cascade of one drop. Returns the running total, in bets. */
async function cascade(turn, stake, fast, before = 0) {
  let sum = before;
  for (const [n, step] of turn.steps.entries()) {
    if (!step.wins.length) break;
    sum += step.pay;
    await showWins(step, stake, sum, fast || slam);
    await blow(step, fast || slam);
    if (level < LADDER.length - 1) setLevel(level + 1, true);
    await settleIn(step, turn.steps[n + 1].grid, fast || slam);
  }
  return sum;
}

async function showWins(step, stake, sum, fast) {
  const k = LADDER.indexOf(step.mult);
  wins = step.wins; winAt = clock.now; winners = new Set(wins.flatMap(w => w.cells.map(([c, r]) => c * ROWS + r)));
  const cells = wins.flatMap(w => w.cells), base = step.pay / step.mult;
  callout = { base: base * stake, total: step.pay * stake, mult: step.mult, warm: sum > 1, t: 0, gone: 0, x: rx + cw * COLS / 2, y: clamp(cells.reduce((s, [, r]) => s + cell(0, r).y, 0) / cells.length, ry + ch * 0.7, ry + ch * (ROWS - 0.7)) };
  haul.classList.remove('old'); [...wins].sort((a, b) => a.pay - b.pay).forEach(w => log(w, step.mult, stake));
  chord(k); if (step.mult > 1) setTimeout(() => sound.tone(95, { dur: 0.16, vol: 0.3, to: 46 }), fast ? 90 : 300);
  tally.to(whole(sum, stake), fast ? 120 : 340, sum <= 1);
  const top = wins.reduce((a, b) => (b.pay > a.pay ? b : a));
  meter.say(wins.length > 1 ? `${wins.length} wins${step.mult > 1 ? `, alarm ×${step.mult}` : ''}` : `${NAME[top.symbol]} on ${top.count} reels, ${top.ways} way${top.ways > 1 ? 's' : ''}`);
  cells.forEach(([c]) => { lit[c] = 1; });
  await wait(fast ? 250 : step.mult > 1 ? 780 : 580);
}

async function blow(step, fast) {
  const k = level, gone = new Set(step.wins.flatMap(w => w.cells.map(([c, r]) => c * ROWS + r)));
  const color = Object.fromEntries(step.wins.flatMap(w => w.cells.map(([c, r]) => [c * ROWS + r, COLOR[w.symbol]])));
  blast(k); if (!fast && step.pay >= 2) hitStop(45);
  fx.shake(clamp(0.1 + k * 0.05 + step.pay * 0.02, 0, 0.6)); pulse(clamp(0.3 + step.pay * 0.05));
  for (const i of gone) {
    const c = Math.floor(i / ROWS), r = i % ROWS, s = at(c, r), p = onPage(c, r), q = cell(c, r);
    if (s) { blown.blow(sprites[s.id].sharp, q.x, q.y, sprites[s.id].sharp.width / D, 0.8 + k * 0.14); live.splice(live.indexOf(s), 1); }
    fx.burst(p.x, p.y, { n: 9, kinds: ['spark', 'glow'], colors: [color[i], '#ffffff'], speed: [90, 430], g: 420, life: [0.2, 0.55], size: [1.4, 4] });
    if (step.pay >= 1) fx.ring(p.x, p.y, { color: color[i], end: cw * 0.85, width: 8, life: 0.4 });
  }
  if (k >= 2 && !calm()) { const m = step.wins[0].cells; for (let i = 0; i < k; i++) { const a = pick(m), b = onPage(...a), rg = rungs[Math.min(k + 1, 4)].getBoundingClientRect(); fx.bolt(b, { x: rg.left + rg.width / 2, y: rg.top + rg.height / 2 }, { color: HEAT[k], size: 2.6, life: 0.34, jag: 0.045 }); } }
  winners = new Set(); wins = []; if (callout) callout.out = true;
  await wait(fast ? 70 : 170);
}

/** What was above the gaps drops, and new symbols follow it in. */
async function settleIn(step, next, fast) {
  const gone = new Set(step.wins.flatMap(w => w.cells.map(([c, r]) => c * ROWS + r))), all = [];
  falling = true;
  for (let c = 0; c < COLS; c++) {
    const kept = [0, 1, 2, 3].filter(r => !gone.has(c * ROWS + r)), n = ROWS - kept.length;
    if (!n) continue;
    kept.map(r => at(c, r)).forEach((s, k) => { const to = n + k; if (s && to !== s.r) { s.r = to; all.push(new Promise(done => Object.assign(s, { mode: 'fall', hit: false, v: 0, delay: c * 0.012, landed: done }))); } });
    all.push(fall(c, next[c].slice(0, n), [...Array(n).keys()], { delay: 0.03 + c * 0.014, fast }));
  }
  await Promise.all(all); falling = false;
  await wait(fast ? 40 : 120);
}

// ---- Playing ----

let busy = false, hurry = false;
const turbo = () => prefs.get('turbo');
const face = () => go.label(busy ? 'Hurry' : 'Drop', '', busy ? '' : icon('mask'));
const auto = new AutoPlay(() => play(), () => !busy);

async function play() {
  if (busy) { if (auto.left) auto.stop(); slam = hurry = true; return; }
  if (bet.value > hud.shown) { auto.stop(); refused({ short: true }); return; }
  busy = true; slam = hurry = false; bet.lock(true); hud.playing++; meter.clear(); tally.clear(); meter.say(''); haul.classList.add('old');
  const stake = bet.value, fast = turbo();
  sound.press(); hud.spend(stake); dropOut(fast); sound.whoosh(false, 0.25); face();
  const asked = clock.now, r = await post('/api/play/heist', { bet: stake });
  if (!r.ok) {
    hud.playing--; hud.spend(-stake); auto.stop(); live = []; fillIdle(); busy = false; bet.lock(false); face();
    if (r.vault) await theVault(r.vault); else refused(r);
    return;
  }
  take.replaceChildren();
  if (clock.now - asked < 0.1) await wait(fast ? 30 : 130);
  await deal(r.steps[0].grid, fast);
  const sum = await cascade(r, stake, fast);
  if (r.payout) await celebrate({ payout: r.payout, stake, from: middle(), quick: fast || auto.left > 0 });
  else if (sum) { meter.clear(); tally.clear(); meter.say(`${exact(sum * stake)} of a chip, kept for next time`); }
  hud.playing--; hud.settle(r.state); announce(r.events);
  if (r.vault) { meter.say(`${r.vaults.length} vaults`); await wait(600); setLevel(0); await theVault(r.vault); }
  else if (level) { await wait(fast ? 60 : sum > 0 ? 260 : 0); setLevel(0); }
  busy = false; bet.lock(false); face();
  if (checkBroke()) { auto.stop(); return; }
  auto.next({ payout: r.payout, cost: stake, paused: !!r.vault });
}

// ---- The Vault ----

async function theVault(offer) {
  busy = true; bet.lock(true); auto.stop();
  const job = await openDoor(offer);
  if (!job) { busy = false; bet.lock(false); face(); return; }
  hud.playing++; hurry = false; face();
  const bar = $('#feature'); bar.hidden = false; take.replaceChildren(); haul.classList.remove('old');
  let count = job.won, sum = 0; meter.clear(); tally.clear(); setLevel(0);
  for (const [i, turn] of job.spins.entries()) {
    slam = hurry; const fast = hurry || turbo();
    $('#f-count').textContent = `Spin ${i + 1} of ${count}`; meter.say('');
    dropOut(fast); await wait(fast ? 90 : 240);
    await deal(turn.steps[0].grid, fast);
    sum = await cascade(turn, job.bet, fast, sum);
    if (turn.extra) { count += turn.extra; $('#f-count').textContent = `Spin ${i + 1} of ${count}`; const c = middle(); sound.rankUp(); fx.confetti(70, ['#ffc940', '#27e9ff', '#ffffff']); fx.pop(c.x, c.y, `+${turn.extra} spins`, 'big'); await wait(900); }
    await wait(fast ? 90 : turn.pay ? 420 : 240);
  }
  tally.to(job.payout, 200, job.payout <= job.bet); await wait(350); bar.hidden = true;
  if (job.payout > job.bet) {
    const x = job.payout / job.bet;
    await bigWin(job.payout, job.bet, { title: 'BIG SCORE', tier: x >= 100 ? 3 : x >= 40 ? 2 : x >= 15 ? 1 : 0, note: `${job.spins.length} free spins` });
    await hud.earn(job.payout, middle());
  } else { meter.say(job.payout ? 'The Vault was nearly bare' : 'The Vault was empty'); await celebrate({ payout: job.payout, stake: job.bet, from: middle() }); }
  inside = false; setLevel(0);
  hud.playing--; hud.settle(job.state); announce(job.events);
  busy = false; bet.lock(false); face();
}

/** The door, full screen. The dial stops on the number the server drew. */
function openDoor(offer) {
  return new Promise(resolve => {
    const room = el('div', { class: 'vaultroom', role: 'dialog', 'aria-label': 'The Vault', 'data-keys': true, html: `<canvas></canvas><div><h2>The Vault</h2><p>${offer.dial.length > 1 ? `Crack it for ${offer.dial.slice(0, -1).join(', ')} or ${offer.dial.at(-1)} free spins` : `${offer.dial[0]} free spins inside`}</p><button class="go">Crack it</button></div>` });
    document.body.append(room);
    const cv = $('canvas', room), q = cv.getContext('2d'), P = 12, labels = Array.from({ length: P }, (_, i) => offer.dial[i % offer.dial.length]);
    let w, h, d, cx, cy, R, door = null, zoom = 1.3, dial = rand(TAU), wheel = 0, bolts = 1, swing = 0, through = 0, glow = 0, shock = 0;
    const steel = (x, y, r, turn = 0) => { let s; if (q.createConicGradient) { s = q.createConicGradient(turn, x, y); [[0, '#eef3ff'], [0.07, '#8492bd'], [0.16, '#39426c'], [0.27, '#a5b2d8'], [0.38, '#4a557f'], [0.5, '#dfe6fb'], [0.58, '#7d8ab6'], [0.68, '#323a60'], [0.8, '#98a5cd'], [0.9, '#4a557f'], [1, '#eef3ff']].forEach(([o, c]) => s.addColorStop(o, c)); } else { s = q.createLinearGradient(x - r, y - r, x + r, y + r); s.addColorStop(0, '#dfe6fb'); s.addColorStop(0.5, '#4a557f'); s.addColorStop(1, '#a5b2d8'); } return s; };
    const disc = (r, fill, c = q) => { c.fillStyle = fill; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); };
    function size() { w = innerWidth; h = innerHeight; d = Math.min(2, devicePixelRatio || 1); cv.width = w * d; cv.height = h * d; cx = w / 2; R = w > h ? h * 0.285 : Math.min(w * 0.40, h * 0.325); cy = w > h ? h * 0.355 : h * 0.40; }
    size(); addEventListener('resize', size);
    const line = (c, r, lw, a = 1) => { q.globalAlpha = a; q.strokeStyle = c; q.lineWidth = lw; q.beginPath(); q.arc(0, 0, r, 0, TAU); q.stroke(); q.globalAlpha = 1; };
    const tube = (r, c, lw) => { q.globalCompositeOperation = 'lighter'; line(c, r, lw * 5, 0.12); line(c, r, lw * 2.4, 0.3); line(c, r, lw); line('#fff', r, lw * 0.35, 0.9); q.globalCompositeOperation = 'source-over'; };
    function drawDoor(now) {
      q.fillStyle = '#0a0d22'; disc(R * 1.005, '#0a0d22'); disc(R, steel(0, 0, R, 0.5)); for (let i = 0; i < 26; i++) line(i % 2 ? '#ffffff' : '#05081a', R * (0.66 + i * 0.0125), 1, i % 2 ? 0.1 : 0.22);
      for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, x = Math.cos(a) * R * 0.90, y = Math.sin(a) * R * 0.90; q.fillStyle = '#05081a'; q.beginPath(); q.arc(x, y + 2, R * 0.036, 0, TAU); q.fill(); const s = q.createRadialGradient(x - R * 0.012, y - R * 0.014, 0, x, y, R * 0.034); s.addColorStop(0, '#fff'); s.addColorStop(0.5, '#98a5cd'); s.addColorStop(1, '#2c3458'); q.fillStyle = s; q.beginPath(); q.arc(x, y, R * 0.032, 0, TAU); q.fill(); }
      tube(R * 0.80, swing ? '#ffc940' : '#27e9ff', 3.4);
      // The dial
      disc(R * 0.72, '#070a1e'); q.save(); q.rotate(dial);
      disc(R * 0.70, steel(0, 0, R * 0.7, 2)); disc(R * 0.665, '#10163a');
      for (let i = 0; i < 60; i++) { const a = i / 60 * TAU, big = i % 5 === 0; q.strokeStyle = big ? '#eaf8ff' : '#6f7fb8'; q.lineWidth = big ? 3 : 1.4; q.beginPath(); q.moveTo(Math.cos(a) * R * 0.66, Math.sin(a) * R * 0.66); q.lineTo(Math.cos(a) * R * (big ? 0.60 : 0.625), Math.sin(a) * R * (big ? 0.60 : 0.625)); q.stroke(); }
      q.textAlign = 'center'; q.textBaseline = 'middle'; labels.forEach((t, i) => { q.save(); q.rotate(i / P * TAU); q.translate(0, -R * 0.51); q.font = `${R * 0.135}px "Lalezar Tabular"`; q.fillStyle = ['#27e9ff', '#ff8ac4', '#ffe08a'][offer.dial.indexOf(t) % 3]; q.fillText(t, 0, 0); q.restore(); });
      q.restore(); tube(R * 0.42, '#ff3d9a', 2.2);
      // The pointer, then the wheel
      q.fillStyle = '#ff3d9a'; q.strokeStyle = '#fff'; q.lineWidth = 2; q.beginPath(); q.moveTo(0, -R * 0.635); q.lineTo(-R * 0.045, -R * 0.755); q.lineTo(R * 0.045, -R * 0.755); q.closePath(); q.fill(); q.stroke();
      q.save(); q.rotate(wheel); q.shadowColor = 'rgba(0,0,0,.7)'; q.shadowBlur = 14; q.shadowOffsetY = 6;
      for (let i = 0; i < 5; i++) { q.save(); q.rotate(i / 5 * TAU); const s = q.createLinearGradient(-R * 0.03, 0, R * 0.03, 0); s.addColorStop(0, '#39426c'); s.addColorStop(0.45, '#fff'); s.addColorStop(1, '#5d6a9a'); q.fillStyle = s; q.fillRect(-R * 0.027, -R * 0.36, R * 0.054, R * 0.36); const k = q.createRadialGradient(-R * 0.02, -R * 0.40, 0, 0, -R * 0.38, R * 0.062); k.addColorStop(0, '#ffd3e8'); k.addColorStop(0.4, '#ff3d9a'); k.addColorStop(1, '#7a0a44'); q.fillStyle = k; q.beginPath(); q.arc(0, -R * 0.38, R * 0.06, 0, TAU); q.fill(); q.restore(); }
      disc(R * 0.12, steel(0, 0, R * 0.12, 1)); q.restore(); disc(R * 0.055, '#06222c'); disc(R * 0.045, '#27e9ff');
    }
    const off = onFrame((dt, now) => {
      q.setTransform(d, 0, 0, d, 0, 0); q.globalAlpha = 1; q.fillStyle = '#05060f'; q.fillRect(0, 0, w, h);
      const k = zoom * (1 + ease.inCubic(through) * 4.4), sx = shock ? rand(-1, 1) * shock : 0; shock = Math.max(0, shock - dt * 40);
      q.save(); q.translate(cx + sx, cy + sx * 0.6); q.scale(k, k);
      const wall = q.createRadialGradient(0, 0, R, 0, 0, Math.max(w, h) * 0.8); wall.addColorStop(0, '#2c3460'); wall.addColorStop(0.5, '#12163a'); wall.addColorStop(1, '#05060f'); q.fillStyle = wall; q.fillRect(-w, -h, w * 2, h * 2);
      q.strokeStyle = 'rgba(0,0,0,.5)'; q.lineWidth = 3; for (let i = -6; i <= 6; i++) { q.beginPath(); q.moveTo(i * R * 0.72, -h); q.lineTo(i * R * 0.72, h); q.moveTo(-w, i * R * 0.62); q.lineTo(w, i * R * 0.62); q.stroke(); }
      q.shadowColor = '#000'; q.shadowBlur = 50; disc(R * 1.22, steel(0, 0, R * 1.2, 2.4)); q.shadowBlur = 0; disc(R * 1.15, '#0d1230');
      for (let i = 0; i < 8; i++) { q.save(); q.rotate((i + 0.5) / 8 * TAU); const s = q.createLinearGradient(0, -R * 0.05, 0, R * 0.05); s.addColorStop(0, '#59648f'); s.addColorStop(0.35, '#fff'); s.addColorStop(1, '#3a4470'); q.fillStyle = s; q.fillRect(R * 0.9, -R * 0.045, R * (0.1 + 0.16 * bolts), R * 0.09); q.restore(); }
      tube(R * 1.185, glow > 0.05 ? '#ffc940' : '#27e9ff', 3);
      if (swing > 0) {                                      // what is behind it
        q.save(); q.beginPath(); q.arc(0, 0, R, 0, TAU); q.clip();
        const v = q.createRadialGradient(0, 0, 0, 0, 0, R); v.addColorStop(0, '#fffdf0'); v.addColorStop(0.35, '#ffd968'); v.addColorStop(1, '#a35a06'); q.fillStyle = v; q.fillRect(-R, -R, R * 2, R * 2);
        for (let r = 0; r < 4; r++) for (let i = -4; i <= 4; i++) { const bw = R * 0.24, bh = R * 0.10, x = i * bw * 1.06 + (r % 2) * bw * 0.5, y = R * (0.90 - r * 0.115); q.fillStyle = r % 2 ? '#ffcf4a' : '#f5ae2a'; q.strokeStyle = '#8a4a04'; q.lineWidth = 2; q.beginPath(); q.moveTo(x - bw * 0.42, y - bh); q.lineTo(x + bw * 0.42, y - bh); q.lineTo(x + bw * 0.5, y); q.lineTo(x - bw * 0.5, y); q.closePath(); q.fill(); q.stroke(); }
        q.globalCompositeOperation = 'lighter'; for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + now * 0.25; q.fillStyle = `rgba(255,236,170,${0.13 * swing})`; q.beginPath(); q.moveTo(0, -R * 0.1); q.arc(0, -R * 0.1, R * 2, a, a + 0.18); q.fill(); } q.restore();
        q.save(); q.translate(-R, 0); q.scale(Math.max(0.05, 1 - swing * 0.9), 1 + swing * 0.07); q.translate(R, 0); drawDoor(now); q.globalAlpha = swing * 0.55; disc(R, '#03040c'); q.globalAlpha = 1; q.restore();
      } else drawDoor(now);
      q.restore();
      if (glow > 0) { q.globalCompositeOperation = 'lighter'; const l = q.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.75); l.addColorStop(0, `rgba(255,224,140,${0.62 * glow})`); l.addColorStop(0.4, `rgba(255,170,50,${0.24 * glow})`); l.addColorStop(1, 'rgba(255,150,40,0)'); q.fillStyle = l; q.fillRect(0, 0, w, h); q.globalCompositeOperation = 'source-over'; if (!calm() && Math.random() < glow * 0.7) { const a = rand(TAU); fx.emit(pick(['glow', 'star', 'coin']), { x: cx + Math.cos(a) * R * 0.5, y: cy + Math.sin(a) * R * 0.5, vx: Math.cos(a) * rand(200, 700), vy: Math.sin(a) * rand(200, 700), g: 260, size: rand(14, 34), life: rand(0.6, 1.2), color: '#ffd15c', seed: rand(16), spin: 18, drag: 0.5 }); } }
      if (through > 0) { q.fillStyle = `rgba(255,232,170,${ease.inQuad(through)})`; q.fillRect(0, 0, w, h); }
    });
    const bye = () => { off(); removeEventListener('resize', size); room.classList.add('leaving'); setTimeout(() => room.remove(), 450); };
    clang(3); sound.boom(0.4); fx.shake(0.5); shock = 16; tween(420, v => { zoom = lerp(1.3, 1, v); }, ease.outBack);
    const button = $('.go', room); button.focus({ preventScroll: true });
    let asked = false;
    button.addEventListener('click', async () => {
      if (asked) return; asked = true; room.classList.add('going'); sound.press();
      const job = await post('/api/play/heist/vault');
      if (!job.ok) { bye(); refused(job); resolve(null); return; }
      const fast = turbo(), stop = pick(labels.map((t, i) => (t === job.won ? i : -1)).filter(i => i >= 0));
      const end = -stop / P * TAU, turn = (((end - dial) % TAU) + TAU) % TAU + TAU * (fast ? 2 : 4), from = dial; let tick = 0;
      await tween(fast ? 1300 : 2900, v => { dial = from + turn * v; wheel = -dial * 0.4; const n = Math.floor(dial / TAU * 60); if (n !== tick) { tick = n; sound.noise({ dur: 0.02, vol: 0.12, f: 3400, q: 3 }); sound.tone(1250, { type: 'square', dur: 0.014, vol: 0.03 }); } }, t => 1 - (1 - t) ** 3.4);
      const t = $('h2', room); t.textContent = `${job.won} free spins`; t.classList.add('won'); $('p', room).textContent = 'In here the alarm never steps back down';
      sound.fanfare(1); fx.ring(cx, cy, { end: R * 1.7, width: 20, color: '#ffc940' }); fx.shake(0.3); await wait(fast ? 260 : 620);
      tween(700, v => { wheel -= 0.12 * (1 - v); });
      for (let i = 0; i < 8; i++) { sound.tone(210 - i * 9, { type: 'triangle', dur: 0.1, vol: 0.26, to: 80 }); sound.noise({ dur: 0.05, vol: 0.14, f: 1500 }); await wait(fast ? 30 : 62); }
      shock = 9; fx.shake(0.35); sound.boom(0.35); await tween(260, v => { bolts = 1 - v; });
      sound.noise({ dur: 1.5, vol: 0.2, type: 'lowpass', f: 260, fTo: 120, attack: 0.3 }); [0, 4, 7, 11, 14].forEach((s, i) => sound.bell(261.6 * 2 ** (s / 12), { at: 0.35 + i * 0.09, dur: 1.6, vol: 0.1, ratio: 2, bright: 0.9, wet: 0.7 }));
      tween(900, v => { glow = v; }); await tween(fast ? 700 : 1150, v => { swing = v; }, ease.inOut);
      inside = true; live = []; scene.params = [0, 1, 0, 0]; await wait(fast ? 200 : 650);
      sound.whoosh(true, 0.7); await tween(620, v => { through = v; }, ease.linear);
      bye(); pulse(1); resolve(job);
    });
  });
}

// ---- Start-up ----

/** Something worth looking at before the first drop. */
function fillIdle() {
  const show = [['mask', 'laptop', 'cash', 'drill'], ['laser', 'diamond', 'van', 'keycard'], ['cash', 'vault', 'drill', 'mask'], ['keycard', 'wild', 'laptop', 'diamond'], ['van', 'laser', 'diamond', 'cash'], ['diamond', 'mask', 'keycard', 'laser']];
  show.forEach((reel, c) => reel.forEach((id, r) => put(id, c, r)));
}

start(boot.world, { game: boot.game, onPress: play });
scene.fps = 60;
toggle('Turbo', { on: turbo(), change: v => prefs.set('turbo', v), title: 'Faster drops' });
$('#toggles').append(auto.led);
setLevel(0); face();

const reading = e => { const b = canvas.getBoundingClientRect(), c = Math.floor(((e.clientX - b.left) * W / b.width - rx) / cw), r = Math.floor(((e.clientY - b.top) * H / b.height - ry) / ch); return c >= 0 && c < COLS && r >= 0 && r < ROWS ? { c, r } : null; };
canvas.addEventListener('pointermove', e => {
  const n = reading(e);
  if (n && (!hover || n.c !== hover.c || n.r !== hover.r) && !busy) { const s = at(n.c, n.r); if (s) { sound.hover(); meter.say(s.id === 'vault' ? 'Three of these open The Vault' : s.id === 'wild' ? 'Wild stands in for anything but a vault' : `${NAME[s.id]}: ${pays[s.id].map((p, i) => `${i + 3} for ${exact(p * bet.value)}`).join(', ')}, for each way`); } }
  hover = n;
});
canvas.addEventListener('pointerleave', () => { hover = null; if (!busy) meter.say(''); });

setOdds('How Neon Heist pays', () => `
  <div><h3>At a bet of ${fmt(bet.value)}, for each way</h3><div class="ways">${Object.entries(pays).reverse().map(([id, p]) => `<div><img src="/static/img/heist/${id}.svg" alt="${NAME[id]}"><div>${p.map((v, i) => `<small>${i + 3} <b>${exact(v * bet.value)}</b></small>`).reverse().join('')}</div></div>`).join('')}</div></div>
  <div><h3>Ways</h3><p>A win is the same symbol on three or more reels in a row from the left, in any place on each reel. Every combination counts, up to ${fmt(boot.rules.ways)} of them. The hooded figure is wild on reels 2 to 5.</p></div>
  <div><h3>Cascades and the alarm</h3><p>Winning symbols are blown out, the rest drop, and new ones fall in. The first win in a drop pays ×1, then ×2, ×3, ×5, and ×8 from the fifth win on.</p></div>
  <div><h3>The Vault</h3><p>Three or more vaults, about 1 drop in ${boot.rules.vault_in}. The dial gives ${boot.rules.dial[3].join(', ')} free spins with equal chance for three vaults, ${boot.rules.dial[4].join(', ')} for four and more for five or six. Inside, the alarm never steps back down, wilds fall one and a half times as often, and three more vaults add ${MORE} spins.</p></div>
  <div><h3>Return</h3><p>${pct(boot.rules.return)} of what's bet comes back over the long run, measured over 16 million drops.</p></div>`);
$('.heist').append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Pays`, style: 'right:18px;top:0' }));

await Promise.all([loadArt('heist', IDS).then(r => { images = r; }), document.fonts.load('40px "Logo heist"', 'Neon Heist'), document.fonts.load('40px "Lalezar Tabular"')]);
layout(); fillIdle(); live.forEach((s, i) => Object.assign(s, { y: s.r - ROWS - 1, mode: 'fall', delay: 0.1 + s.c * 0.06 + (ROWS - s.r) * 0.03, landed: () => s.r === ROWS - 1 && thud(s.c) }));
new ResizeObserver(layout).observe(box);
if (boot.open) theVault(boot.open); else meter.say('Win, and the next win in the same drop pays more');
