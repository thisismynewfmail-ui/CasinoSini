// Genie's Gold. The server decides a spin; this draws it: real reel strips on
// springs, wilds that land mid-spin, neon paylines and the free-spin feature.
import { $, $$, boot, el, icon, fmt, fmtX, rand, pick, clamp, lerp, TAU, centre, prefs, calm, pct, esc } from '../core/util.js';
import { onFrame, wait, ease, clock } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, hud, bet, go, meter, toggle, celebrate, bigWin, announce, refused, setOdds, openOdds, checkBroke, Odometer, scene, pulse, get, post } from '../core/shell.js';
import { AutoPlay, Drum, act, exact, flourish, loadArt, makeSprites, offscreen, pour, tally } from '../core/reels.js';
import { Djinn, risesFrom } from './geniesgold-djinn.js';

const { strips, lines: LINES, pays, pools, jackpots, power_cost: POWER } = boot.rules;
const COLS = 5, ROWS = 3, N = strips[0].length;
const IDS = [...Object.keys(pays), 'wild', 'scatter'];
const GLOW = { club: '#2dff9a', diamond: '#48b6ff', heart: '#ff4a6e', spade: '#b866ff', scorpion: '#ffb340', sword: '#a8c4ff', idol: '#ffd25a', chest: '#ffa63a', lamp: '#ffd25a', wild: '#ff6fb4', scatter: '#6f9bff' };
const STYLE = { club: 'sway', diamond: 'turn', heart: 'beat', spade: 'tilt', scorpion: 'strike', sword: 'slash', idol: 'gleam', chest: 'burst', lamp: 'smoke', wild: 'smoke', scatter: 'gleam' };
const NAME = { club: 'Club', diamond: 'Diamond', heart: 'Heart', spade: 'Spade', scorpion: 'Scorpion', sword: 'Scimitar', idol: 'Crown', chest: 'Chest', lamp: 'Lamp' };
const LINE_COLORS = ['#27e9ff', '#ff3d9a', '#35f39a', '#ffc940', '#b78aff', '#ff8a3c', '#4f9bff', '#ff5f6e', '#8dff5a', '#ff9be0'];

// ---------------------------------------------------------------------------
// Drawing the machine
// ---------------------------------------------------------------------------

const box = $('#machine'), canvas = $('#reels'), g = canvas.getContext('2d');
let D = 1, W = 0, H = 0, cw = 0, ch = 0, rx = 0, ry = 0, frame = null, bulbs = [];
let images = {}, sprites = {};

const reels = Array.from({ length: COLS }, (_, c) => new Drum(c, N));
let stuck = [];                         // wilds thrown onto the glass: {c, r, t}
let shownLines = [], lineAt = 0, focus = -1, dim = 0, lights = 'idle';

const rr = (q, x, y, w, h, r) => { q.beginPath(); q.roundRect(x, y, w, h, r); };

function layout() {
  const bw = box.clientWidth, bh = box.clientHeight;
  if (!bw || !bh) return;
  D = Math.min(2, devicePixelRatio || 1);
  const edge = clamp(bw * 0.034, 15, 34), crown = clamp(bh * 0.095, 34, 62);
  let w = (bw - edge * 2 - 4) / COLS, h = (bh - edge * 2 - crown - 8) / ROWS;
  h = Math.min(h, w * 1.36); w = Math.min(w, h * 1.16);
  cw = w; ch = h; rx = edge; ry = edge + crown;
  W = cw * COLS + edge * 2; H = ch * ROWS + edge * 2 + crown;
  canvas.width = W * D; canvas.height = H * D;
  canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
  sprites = makeSprites(images, Math.min(cw * 0.97, ch * 0.99) * D, GLOW); makeFrame(edge, crown);
  $('#feature').style.top = `${canvas.offsetTop + H - edge * 0.5}px`;
}

function makeFrame(edge, crown) {
  frame = offscreen(W * D, H * D);
  const q = frame.getContext('2d'); q.scale(D, D);
  const x = edge * 0.5, y = ry - edge * 0.5, w = W - edge, h = ch * ROWS + edge, rad = edge * 0.9;
  const gold = q.createLinearGradient(0, y - edge, W, y + h + edge);
  [[0, '#fff3c4'], [0.12, '#ffd45f'], [0.3, '#c8780f'], [0.46, '#ffe08a'], [0.6, '#f2a024'], [0.78, '#8c4704'], [0.9, '#ffd45f'], [1, '#b9650b']].forEach(([o, c]) => gold.addColorStop(o, c));
  const band = (width, style, inset = 0) => { rr(q, x + inset, y + inset, w - inset * 2, h - inset * 2, rad - inset); q.lineWidth = width; q.strokeStyle = style; q.stroke(); };
  q.shadowColor = 'rgba(0,0,0,.65)'; q.shadowBlur = 34; q.shadowOffsetY = 14; band(edge, '#2c1202'); q.shadowColor = 'transparent';
  band(edge * 0.92, gold); band(edge * 0.5, '#4a2002'); band(edge * 0.42, '#1a0a2c');
  band(1.5, 'rgba(255,246,208,.9)', -edge * 0.42); band(1.5, 'rgba(255,232,160,.75)', edge * 0.27); band(1.5, 'rgba(90,40,0,.9)', edge * 0.45);

  // Corner stars, each with a stone set in it
  const star = (sx, sy, r, stone) => {
    q.save(); q.translate(sx, sy);
    for (const [k, fill] of [[1.16, '#2c1202'], [1, gold]]) for (const a of [0, Math.PI / 4]) { q.save(); q.rotate(a); q.fillStyle = fill; q.fillRect(-r * k * 0.78, -r * k * 0.78, r * k * 1.56, r * k * 1.56); q.restore(); }
    const s = q.createRadialGradient(-r * 0.2, -r * 0.25, 0, 0, 0, r * 0.62); s.addColorStop(0, '#fff'); s.addColorStop(0.3, stone[0]); s.addColorStop(1, stone[1]);
    q.fillStyle = '#4a2002'; q.beginPath(); q.arc(0, 0, r * 0.66, 0, TAU); q.fill(); q.fillStyle = s; q.beginPath(); q.arc(0, 0, r * 0.54, 0, TAU); q.fill(); q.restore();
  };
  const r0 = edge * 0.72, ruby = ['#ff5a78', '#7a0420'], jade = ['#45f0b0', '#04573a'];
  star(x, y, r0, ruby); star(x + w, y, r0, ruby); star(x, y + h, r0, jade); star(x + w, y + h, r0, jade);

  // Name plate
  const pw = Math.min(W * 0.62, crown * 7.2), ph = crown * 1.12, px = W / 2 - pw / 2, py = y - edge * 0.5 - ph * 0.66;
  const plate = k => { q.beginPath(); q.moveTo(px + ph * 0.4 - k, py - k); q.quadraticCurveTo(W / 2, py - ph * 0.34 - k, px + pw - ph * 0.4 + k, py - k); q.quadraticCurveTo(px + pw - ph * 0.12 + k, py + ph * 0.42, px + pw + k * 1.4, py + ph * 0.5); q.quadraticCurveTo(px + pw - ph * 0.12 + k, py + ph * 0.58, px + pw - ph * 0.4 + k, py + ph + k); q.lineTo(px + ph * 0.4 - k, py + ph + k); q.quadraticCurveTo(px + ph * 0.12 - k, py + ph * 0.58, px - k * 1.4, py + ph * 0.5); q.quadraticCurveTo(px + ph * 0.12 - k, py + ph * 0.42, px + ph * 0.4 - k, py - k); q.closePath(); };
  q.shadowColor = 'rgba(0,0,0,.6)'; q.shadowBlur = 18; q.shadowOffsetY = 7; plate(5); q.fillStyle = '#2c1202'; q.fill(); q.shadowColor = 'transparent';
  plate(3); q.fillStyle = gold; q.fill();
  const inner = q.createLinearGradient(0, py, 0, py + ph); inner.addColorStop(0, '#7a1740'); inner.addColorStop(1, '#2c0524');
  plate(-3); q.fillStyle = inner; q.fill(); q.lineWidth = 1.3; q.strokeStyle = '#ffe9a8aa'; plate(-6); q.stroke();
  q.font = `${ph * 0.86}px "Logo geniesgold"`; q.textAlign = 'center'; q.textBaseline = 'middle';
  const ty = py + ph * 0.47, ink = q.createLinearGradient(0, ty - ph * 0.4, 0, ty + ph * 0.4); ink.addColorStop(0, '#fffbe4'); ink.addColorStop(0.5, '#ffd45f'); ink.addColorStop(1, '#e88a12');
  q.lineJoin = 'round'; q.shadowColor = '#ffb52e'; q.shadowOffsetY = 0; q.shadowBlur = ph * 0.4 * D; q.lineWidth = 7; q.strokeStyle = '#1e0312'; q.strokeText("Genie's Gold", W / 2, ty + 1); q.shadowColor = 'transparent'; q.fillStyle = ink; q.fillText("Genie's Gold", W / 2, ty);

  // Marquee bulbs follow the middle of the frame
  bulbs = [];
  const per = 2 * (w + h), n = Math.round(per / (edge * 1.5) / 2) * 2;
  for (let i = 0; i < n; i++) {
    let d = (i + 0.5) / n * per, bx, by;
    if (d < w) [bx, by] = [x + d, y]; else if ((d -= w) < h) [bx, by] = [x + w, y + d]; else if ((d -= h) < w) [bx, by] = [x + w - d, y + h]; else [bx, by] = [x, y + h - (d - w)];
    const corner = Math.min(Math.hypot(bx - x, by - y), Math.hypot(bx - x - w, by - y), Math.hypot(bx - x, by - y - h), Math.hypot(bx - x - w, by - y - h));
    if (corner > r0 * 1.25 && !(Math.abs(bx - W / 2) < pw / 2 + 6 && by === y)) bulbs.push([bx, by, i]);
  }
  bulbs.size = edge * 0.34;
}

const cell = (c, r) => ({ x: rx + (c + 0.5) * cw, y: ry + (r + 0.5) * ch });
const onPage = (c, r) => { const b = canvas.getBoundingClientRect(), p = cell(c, r); return { x: b.left + p.x * b.width / W, y: b.top + p.y * b.height / H }; };

function drawSymbol(id, x, y, { blur = 0, k = 1, rx: sx = 1, rot = 0, dx = 0, dy = 0, glow = 0, alpha = 1 } = {}) {
  const s = sprites[id];
  if (!s) return;
  const z = s.sharp.width / D;
  if (blur > 0.5) { const h = s.blur.height / D; g.globalAlpha = alpha; g.drawImage(s.blur, x - z / 2, y - h / 2, z, h); g.globalAlpha = 1; return; }
  g.save(); g.translate(x + dx * z, y + dy * z); if (rot) g.rotate(rot); g.scale(k * sx, k);
  if (glow > 0) { g.globalAlpha = glow * alpha; g.globalCompositeOperation = 'lighter'; const q = s.glow.width / D; g.drawImage(s.glow, -q / 2, -q / 2, q, q); g.globalCompositeOperation = 'source-over'; }
  g.globalAlpha = alpha; g.drawImage(s.sharp, -z / 2, -z / 2, z, z); g.restore();
}
/** A symbol doing its own thing: what a sword, a chest or a scorpion does when it wins. */
function perform(id, x, y, t, now, glow = 0.8 + 0.2 * Math.sin(now * 6)) {
  drawSymbol(id, x, y, { ...act(STYLE[id], t), glow });
  flourish(g, STYLE[id], x, y, sprites[id].sharp.width / D, t, GLOW[id], sprites[id].sharp);
}

function draw(dt, now) {
  if (!frame) return;
  g.setTransform(D, 0, 0, D, 0, 0);
  g.clearRect(0, 0, W, H);
  const ww = cw * COLS, hh = ch * ROWS, wish = scene.params[0];
  rr(g, rx - 2, ry - 2, ww + 4, hh + 4, 10);
  const back = g.createLinearGradient(0, ry, 0, ry + hh);
  back.addColorStop(0, wish ? '#02262b' : '#0d0730'); back.addColorStop(0.5, wish ? '#07494a' : '#241058'); back.addColorStop(1, wish ? '#021c22' : '#0a0526');
  g.fillStyle = back; g.fill();
  g.save(); g.clip();

  for (const reel of reels) {
    const x0 = rx + reel.c * cw;
    if (reel.hot > 0.01) {
      const heat = g.createLinearGradient(x0, 0, x0 + cw, 0), a = reel.hot * (0.5 + 0.2 * Math.sin(now * 9));
      heat.addColorStop(0, `rgba(255,201,64,${a})`); heat.addColorStop(0.5, `rgba(255,120,40,${a * 0.28})`); heat.addColorStop(1, `rgba(255,201,64,${a})`);
      g.fillStyle = heat; g.fillRect(x0, ry, cw, hh);
    }
    const speed = Math.abs(reel.v), blur = clamp((speed - 9) / 10), base = Math.floor(reel.pos);
    for (let k = -1; k <= ROWS; k++) {
      const idx = ((base + k) % N + N) % N, y = ry + (base + k - reel.pos + 0.5) * ch, r = Math.round(base + k - reel.pos);
      if (y < ry - ch * 0.7 || y > ry + hh + ch * 0.7) continue;
      const resting = reel.mode === 'rest';
      if (resting && stuck.some(w => w.c === reel.c && w.r === r)) continue;
      const i = reel.c * 3 + r, id = strips[reel.c][idx], x = x0 + cw / 2, calmNow = resting && !winners.size;
      if (resting && winners.has(i)) perform(id, x, y, now - wonAt + reel.c * 0.12, now);
      else if (calmNow && solo.i === i && now - solo.t < 1.15) perform(id, x, y, now - solo.t, now, 0.5 * Math.sin((now - solo.t) / 1.15 * Math.PI));
      else drawSymbol(id, x, y, { blur, alpha: resting ? 1 - dim * 0.68 : 1, k: calmNow && hover === i ? 1.09 : 1, glow: calmNow && hover === i ? 0.5 : 0 });
    }
  }
  for (const w of stuck) {
    w.t += dt;
    const p = cell(w.c, w.r), k = ease.outBack(clamp(w.t / 0.32)), won = winners.has(w.c * 3 + w.r);
    g.fillStyle = wish ? 'rgba(20,120,110,.85)' : 'rgba(70,24,120,.9)'; rr(g, p.x - cw / 2 + 3, p.y - ch / 2 + 3, cw - 6, ch - 6, 10); g.fill();
    g.lineWidth = 2.5; g.strokeStyle = `rgba(77,255,208,${0.6 + 0.4 * Math.sin(now * 6)})`; g.stroke();
    if (won) perform('wild', p.x, p.y, now - wonAt + w.c * 0.12, now, 0.95);
    else drawSymbol('wild', p.x, p.y, { k: lerp(2, 1, k), glow: 0.55, alpha: winners.size ? 1 - dim * 0.5 : 1 });
  }

  // The curve of the drums
  const shade = g.createLinearGradient(0, ry, 0, ry + hh);
  shade.addColorStop(0, 'rgba(4,1,20,.88)'); shade.addColorStop(0.13, 'rgba(4,1,20,.16)'); shade.addColorStop(0.3, 'rgba(4,1,20,0)'); shade.addColorStop(0.7, 'rgba(4,1,20,0)'); shade.addColorStop(0.87, 'rgba(4,1,20,.16)'); shade.addColorStop(1, 'rgba(4,1,20,.88)');
  g.fillStyle = shade; g.fillRect(rx, ry, ww, hh);
  for (let c = 1; c < COLS; c++) { const x = rx + c * cw; g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(x - 2.5, ry, 5, hh); g.fillStyle = 'rgba(255,212,95,.75)'; g.fillRect(x - 0.9, ry, 1.8, hh); }
  drawLines(now);
  g.restore();

  g.drawImage(frame, 0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  const z = bulbs.size;
  for (const [x, y, i] of bulbs) {
    const on = lights === 'spin' ? ((i - Math.floor(now * 15)) % 5 + 5) % 5 < 2 : lights === 'win' ? Math.floor(now * 4.4 + i) % 2 === 0 : Math.floor(now * 1.3 + i) % 2 === 0;
    const a = on ? 1 : 0.16;
    g.globalAlpha = a; g.drawImage(fx.glowSprite(wish ? '#4dffd0' : lights === 'win' && i % 3 === 0 ? '#ff6fb4' : '#ffc14a'), x - z * 2.1, y - z * 2.1, z * 4.2, z * 4.2);
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}

function trace(line, k, color, now, strong) {
  const pts = [{ x: rx, y: cell(0, line.rows[0]).y }, ...line.rows.slice(0, line.count).map((r, c) => cell(c, r))];
  if (line.count === COLS) pts.push({ x: rx + cw * COLS, y: cell(4, line.rows[4]).y });
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  g.lineJoin = g.lineCap = 'round'; g.setLineDash([len * k, len * 2]);
  const path = () => { g.beginPath(); g.moveTo(pts[0].x, pts[0].y); pts.slice(1).forEach(p => g.lineTo(p.x, p.y)); };
  const hum = 0.86 + 0.14 * Math.sin(now * 23 + line.line);
  g.globalCompositeOperation = 'lighter';
  for (const [w, a, c] of [[20, 0.13, color], [11, 0.26, color], [5.5, 0.95, color], [2.2, 1, '#ffffff']]) { g.globalAlpha = a * hum * (strong ? 1 : 0.62); g.lineWidth = w * clamp(cw / 130, 0.6, 1.15); g.strokeStyle = c; path(); g.stroke(); }
  g.setLineDash([]); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}
function drawLines(now) {
  if (!shownLines.length) return;
  shownLines.forEach((l, i) => {
    if (focus >= 0 && focus !== i) return;
    trace(l, clamp((clock.now - lineAt - (focus < 0 ? i * 0.07 : 0)) / 0.34), LINE_COLORS[l.line % LINE_COLORS.length], now, focus >= 0 || shownLines.length < 4);
  });
  if (focus >= 0) {
    const l = shownLines[focus], p = cell(1, l.rows[1]), k = ease.outBack(clamp((clock.now - lineAt - 0.1) / 0.3));
    g.font = `${ch * 0.34 * k}px "Lalezar Tabular"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = 'rgba(10,2,30,.92)';
    const text = exact(l.pay * lineBet); g.strokeText(text, p.x, p.y + ch * 0.24); g.fillStyle = '#fff3c4'; g.fillText(text, p.x, p.y + ch * 0.24);
  }
}

// ---------------------------------------------------------------------------
// Moving the reels
// ---------------------------------------------------------------------------

let winners = new Set(), lineBet = 10, hum = null, cycle = 0, glint = 0, wonAt = 0, hover = null;
const solo = { i: -1, t: -9, next: 1.5 };      // between spins, one symbol at a time shows off

onFrame((dt, now) => {
  reels.forEach(r => r.step(dt));
  if (!busy && !calm() && (solo.next -= dt) < 0) { solo.next = rand(1.5, 2.8); solo.t = now; solo.i = Math.floor(rand(COLS * ROWS)); }
  dim = lerp(dim, winners.size ? 1 : 0, 1 - Math.exp(-dt * 9));
  if (shownLines.length > 1 && !spinning) { cycle += dt; if (cycle > 1.15) { cycle = 0; focus = (focus + 1) % shownLines.length; lineAt = clock.now; describe(shownLines[focus]); } }
  if (!spinning && (glint -= dt) < 0 && !calm()) {
    glint = rand(0.5, 1.5);
    const c = Math.floor(rand(COLS)), r = Math.floor(rand(ROWS)), p = onPage(c, r);
    fx.emit('star', { x: p.x + rand(-cw, cw) * 0.25, y: p.y + rand(-ch, ch) * 0.25, size: rand(16, 34), life: 0.7, color: '#fff0b8', seed: rand(9) });
  }
  draw(dt, now);
});

function spinUp(fast) {
  spinning = true; lights = 'spin'; winners = new Set(); shownLines = []; focus = -1; stuck = [];
  reels.forEach(r => r.spin(r.c * (fast ? 0.015 : 0.05), fast ? 40 : 32));
  hum = sound.reels();
}

let slam = false;
/** Bring the reels to rest on the server's stops, left to right. */
async function spinDown(spin, { fast = false } = {}) {
  const began = clock.now; slam = false;
  let scatters = 0, riser = null;
  for (const r of reels) {
    const tease = scatters >= 2 && !slam && !fast;            // two are already down: this reel could be the one
    if (tease) { r.want = 1; riser ??= sound.riser(); scene.energy = 0.5; meter.say(scatters === 2 ? 'One more wish sets the genie free' : 'And another'); }
    const due = fast ? 0.1 + r.c * 0.05 : 0.5 + r.c * 0.17;
    while (!slam && clock.now - began < due) await wait(16);
    if (tease) { let t = 0; while (!slam && t < 1.25) { await wait(50); t += 0.05; } }
    await r.land(spin.stops[r.c]);
    const here = [0, 1, 2].filter(k => spin.grid[r.c][k] === 'scatter'), a = onPage(r.c, 2);
    sound.reelStop(r.c, fast); djinn.watch(onPage(r.c, 1), 500);
    if (!calm()) fx.burst(a.x, a.y + ch * 0.5, { n: 7, colors: ['#ffd45f', '#fff0b8'], angle: -Math.PI / 2, spread: 2.6, speed: [60, 240], life: [0.2, 0.45], size: [1, 2.6] });
    if (here.length) {
      scatters += here.length; sound.scatter(scatters);
      here.forEach(k => { const p = onPage(r.c, k); djinn.watch(p, 1100); fx.ring(p.x, p.y, { color: '#6f9bff', end: ch * 0.95, width: 12 }); fx.burst(p.x, p.y, { n: 18, kinds: ['star', 'spark'], colors: ['#9cc0ff', '#ffffff', '#ffc940'], speed: [80, 330], g: 120 }); });
      fx.shake(0.1); if (scatters >= 3) djinn.cheer(); else if (scatters === 2) djinn.gasp();
    }
    r.want = 0;
  }
  if (riser) { riser.stop(0.05); meter.say(scatters >= 3 ? `${scatters} wishes` : ''); }
  scene.energy = 0; hum?.stop(); hum = null;
  await wait(fast ? 50 : 130);
  spinning = false; lights = 'idle';
}

const describe = l => meter.say(`Line ${l.line + 1} pays ${exact(l.pay * lineBet)}`);
function showLines(spin, mult = 1) {
  if (!spin.lines.length) return;
  shownLines = spin.lines.map(l => ({ ...l, rows: LINES[l.line], pay: l.pay * mult })).sort((a, b) => b.pay - a.pay);
  lineAt = wonAt = clock.now; focus = shownLines.length > 1 ? -1 : 0; cycle = 0; lights = 'win';
  winners = new Set(shownLines.flatMap(l => l.rows.slice(0, l.count).map((r, c) => c * 3 + r)));
  shownLines.slice(0, 8).forEach((_, i) => setTimeout(() => sound.line(i), i * 70));
  if (shownLines.length === 1) describe(shownLines[0]); else meter.say(`${shownLines.length} winning lines`);
  for (const k of winners) { const p = onPage(Math.floor(k / 3), k % 3); fx.burst(p.x, p.y, { n: 5, kinds: ['star'], colors: ['#fff0b8', '#ffc940'], speed: [20, 130], g: 0, life: [0.4, 0.9] }); }
}
const heart = () => { const b = canvas.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height * 0.56 }; };

// ---------------------------------------------------------------------------
// The genie
// ---------------------------------------------------------------------------

const djinn = new Djinn($('#djinn'));
djinn.host.addEventListener('pointerdown', () => { djinn.wink(); sound.genie(); });

async function blessing(cells, quick) {
  const own = !quick;
  if (own) { djinn.host.classList.add('cast'); djinn.wear('laugh', 1600); sound.genie(); scene.energy = 0.8; meter.say("Genie's Blessing"); await wait(620); }
  await Promise.all(cells.map(async ([c, r], i) => {
    await wait(i * (quick ? 60 : 190));
    const palm = djinn.hand(i % 2), hand = palm.on && own ? palm : { x: heart().x, y: canvas.getBoundingClientRect().top };
    if (own) djinn.cast(onPage(c, r), i % 2);
    sound.whoosh(true, 0.3);
    await fx.comet(hand, onPage(c, r), { color: i % 2 ? '#ffc940' : '#2ee6c0', ms: quick ? 260 : 430, size: 46 });
    stuck.push({ c, r, t: 0 });
    const p = onPage(c, r);
    sound.scatter(i + 1); fx.shake(0.16); fx.ring(p.x, p.y, { color: '#4dffd0', end: ch, width: 14 });
    fx.burst(p.x, p.y, { n: 26, kinds: ['star', 'spark', 'glow'], colors: ['#4dffd0', '#ffffff', '#ff6fb4'], speed: [80, 420], g: 260 });
  }));
  if (own) { await wait(160); djinn.host.classList.remove('cast'); scene.energy = 0; }
}

// ---------------------------------------------------------------------------
// Playing
// ---------------------------------------------------------------------------

let spinning = false, busy = false, power = false, fastFeature = false;
const signs = Object.fromEntries($$('.sign').map(s => [s.dataset.tier, { node: s, odo: new Odometer($('.odo', s), pools[s.dataset.tier], 2) }]));
const showPools = p => Object.entries(p).forEach(([t, v]) => signs[t].odo.set(v));
const turbo = () => prefs.get('turbo');
const spout = () => { const b = canvas.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.bottom - 14, w: b.width * 0.62 }; };
const auto = new AutoPlay(() => play(), () => !busy);
const stake = () => (power ? Math.floor(bet.value * POWER + 0.5) : bet.value);
const face = () => go.label(busy ? 'Stop' : 'Spin', '', busy ? '' : icon('spin'));

async function play() {
  if (busy) { if (auto.left) auto.stop(); slam = true; fastFeature = true; return; }
  if (stake() > hud.shown) { auto.stop(); refused({ short: true }); return; }
  busy = true; bet.lock(true); hud.playing++; meter.clear(); meter.say(''); lineBet = bet.value;
  const cost = stake(), fast = turbo();
  sound.press(); hud.spend(cost); spinUp(fast); djinn.nod(); face();
  const asked = clock.now, r = await post('/api/play/geniesgold', { bet: bet.value, power });
  if (!r.ok) {
    hud.playing--; hud.spend(-cost); hum?.stop(); auto.stop();
    reels.forEach(q => q.back());
    spinning = false; lights = 'idle'; busy = false; bet.lock(false); face();
    if (r.wish) await feature(r.wish); else refused(r);
    return;
  }
  showPools(r.pools);
  if (clock.now - asked < 0.12) await wait(fast ? 20 : 140);
  if (r.wilds.length) await blessing(r.wilds);
  await spinDown(r, { fast });
  if (r.lines.length) {
    showLines(r);
    const x = r.lines_paid / cost;
    if (x >= 3) djinn.cheer();
    await wait(fast || auto.left ? 240 : 420);
    if (x >= 5 && x < 15) pour(spout(), 20 + x * 3, 800);
    await celebrate({ payout: r.lines_paid, stake: cost, from: heart(), quick: fast || auto.left > 0 });
    if (x >= 15) pour(spout(), clamp(x * 2, 50, 140), 1400);
  }
  if (r.jackpot) await jackpot(r.jackpot, cost);
  hud.playing--; hud.settle(r.state); announce(r.events);
  if (r.wish) { await wait(500); await feature(r.wish, r.scatters); }
  busy = false; bet.lock(false); face();
  if (checkBroke()) { auto.stop(); return; }
  auto.next({ payout: r.payout, cost, paused: !!(r.wish || r.jackpot) });
}

async function jackpot({ tier, amount }, cost) {
  const s = signs[tier], at = centre(s.node), level = ['mini', 'minor', 'major', 'grand'].indexOf(tier);
  s.node.classList.add('hit'); djinn.cheer();
  sound.fanfare(3); fx.ring(at.x, at.y, { end: 420, width: 24, color: '#ffc940' });
  fx.burst(at.x, at.y, { n: 70, kinds: ['spark', 'star', 'glow'], colors: ['#ffc940', '#ffffff', '#ff6fb4'], speed: [150, 800] });
  await wait(900);
  await bigWin(amount, cost, { title: `${tier.toUpperCase()} JACKPOT`, tier: level });
  pour(spout(), 150, 1700); await hud.earn(amount, heart());
  s.node.classList.remove('hit');
}

// ---- Free spins ----

/** The WISH moons leave the reels, meet, and become the lamp. */
async function summon(cells) {
  const mid = { x: innerWidth / 2, y: innerHeight * 0.4 };
  sound.genie(); djinn.cheer(); pulse(0.8); scene.params = [0.6, 0, 0, 0];
  await Promise.all(cells.map(async ([c, r], i) => {
    await wait(i * 130); const p = onPage(c, r);
    sound.scatter(i + 1); fx.ring(p.x, p.y, { color: '#9cc0ff', end: ch * 1.1, width: 14 });
    await fx.comet(p, mid, { color: i % 2 ? '#9cc0ff' : '#ffc940', ms: 680, size: 70, bend: 200 });
    sound.bell(523 * 2 ** (i * 4 / 12), { dur: 0.8, vol: 0.14, wet: 0.5 }); fx.ring(mid.x, mid.y, { color: '#ffffff', end: 130 + i * 60, width: 12 });
  }));
  fx.flash('#4dffd0', 0.3, 500); fx.shake(0.3);
  fx.burst(mid.x, mid.y, { n: 60, kinds: ['star', 'glow', 'spark'], colors: ['#4dffd0', '#ffc940', '#9cc0ff', '#ffffff'], speed: [100, 700], g: 120, life: [0.5, 1.2] });
}

function choose(offer) {
  return new Promise(resolve => {
    const node = el('div', { class: 'wishes', role: 'dialog', 'aria-label': 'Choose a wish', 'data-keys': true });
    const how = { plenty: ['Steady', 'More spins, more chances'], power: ['Bold', 'Fewer spins, bigger hits'], magic: ['Lively', 'Wilds land on every spin'] };
    node.innerHTML = `<div class="vision" aria-hidden="true"><img class="v-genie" src="/static/img/genie.svg" alt=""><img class="v-lamp" src="/static/img/lamp.svg" alt=""></div><h2>Make a wish</h2><p>All three are worth the same on average. Pick how you want to play it.</p><div class="three">${offer.options.map((o, i) => `
      <button class="wish" data-id="${o.id}" style="--i:${i}"><img src="/static/img/lamp.svg" alt=""><b>${esc(o.name)}</b><strong>${o.spins}</strong><em>${o.wilds ? 'free spins, all with wilds' : `free spins at ${o.mult}×`}</em><span>${how[o.id][0]}. ${how[o.id][1]}.</span></button>`).join('')}</div>`;
    document.body.append(node); scene.params = [1, 0, 0, 0];
    const lamp = $('.v-lamp', node), genie = $('.v-genie', node);
    const smoke = onFrame(() => { if (calm() || Math.random() > 0.55) return; const c = centre(lamp); if (c.w) fx.emit('smoke', { x: c.x - c.w * 0.36 + rand(-5, 5), y: c.y - c.h * 0.1, vx: rand(-16, 60), vy: rand(-170, -70), drag: 0.5, size: 20, end: rand(90, 170), life: rand(0.8, 1.5), alpha: 0.5, color: Math.random() < 0.5 ? '#1fd6b0' : '#8c5bff', vr: rand(-1, 1) }); });
    (async () => {
      sound.noise({ dur: 0.7, vol: 0.1, f: 900, q: 0.7, attack: 0.2 }); await wait(520);
      const c = centre(lamp); if (c.w) { fx.ring(c.x, c.y, { end: 260, width: 18, color: '#4dffd0' }); fx.burst(c.x, c.y, { n: 30, kinds: ['star', 'glow'], colors: ['#4dffd0', '#ffc940', '#ffffff'], speed: [60, 420], g: -60 }); }
      sound.genie(); risesFrom(genie); await wait(300); node.classList.add('open'); await wait(450);
      if (node.isConnected) $('.wish', node).focus({ preventScroll: true });
    })();
    $$('.wish', node).forEach(b => b.addEventListener('click', () => {
      if (node.classList.contains('leaving')) return;
      const c = centre(b); smoke();
      b.classList.add('chosen'); node.classList.add('leaving');
      sound.genie(); sound.fanfare(2); fx.ring(c.x, c.y, { end: innerWidth * 0.7, width: 26, life: 0.9, color: '#4dffd0' });
      fx.burst(c.x, c.y, { n: 90, kinds: ['star', 'glow', 'spark'], colors: ['#4dffd0', '#ffc940', '#ffffff'], speed: [120, 900], g: 200, life: [0.5, 1.3] });
      setTimeout(() => node.remove(), 900);
      resolve(b.dataset.id);
    }));
  });
}

async function feature(offer, cells = []) {
  busy = true; bet.lock(true); fastFeature = false; lineBet = offer.bet;
  await summon(cells);
  const wish = await choose(offer), rule = offer.options.find(o => o.id === wish);
  hud.playing++;
  const r = await post('/api/play/geniesgold/wish', { wish });
  if (!r.ok) { hud.playing--; busy = false; bet.lock(false); face(); refused(r); return; }
  scene.params = [1, 0, 0, 0]; sound.score.lift = 1;
  const bar = $('#feature'); bar.hidden = false;
  $('#f-name').textContent = r.wish === 'magic' ? 'Wish of Magic' : rule.name; $('#f-rule').textContent = rule.wilds ? 'Wilds' : `${rule.mult}×`;
  let paid = 0, count = rule.spins; meter.clear(); tally.clear(); face();
  await wait(700);
  for (const [i, s] of r.spins.entries()) {
    $('#f-count').textContent = `${i + 1} of ${count}`;
    const fast = fastFeature || turbo();
    spinUp(fast); await wait(fast ? 60 : 200);
    if (s.wilds.length) await blessing(s.wilds, true);
    await spinDown(s, { fast });
    paid += s.pay;
    if (s.lines.length) {
      showLines(s, rule.mult); sound.win(Math.min(5, 1 + Math.floor(s.pay)));
      if (s.pay >= 5) { const c = heart(); djinn.cheer(); fx.fountain(c.x, c.y, 26); fx.shake(0.3); pulse(0.9); fx.pop(c.x, c.y, `+${fmt(s.pay * r.bet)}`, 'big'); }
      tally.to(Math.floor(paid * r.bet + 1e-9), 320, paid <= 1);
    }
    if (s.extra) { count += s.extra; $('#f-count').textContent = `${i + 1} of ${count}`; const c = heart(); sound.rankUp(); fx.confetti(70); fx.pop(c.x, c.y, `+${s.extra} spins`, 'big'); await wait(900); }
    await wait(s.lines.length ? (fast ? 260 : 760) : fast ? 70 : 220);
  }
  await wait(400);
  shownLines = []; winners = new Set();
  bar.hidden = true;
  if (r.payout > r.bet) {
    const x = r.payout / r.bet;
    await bigWin(r.payout, r.bet, { title: 'WISH GRANTED', tier: x >= 100 ? 3 : x >= 40 ? 2 : x >= 15 ? 1 : 0, note: `${r.spins.length} free spins` });
    if (x >= 15) pour(spout(), clamp(x * 1.5, 50, 140), 1400);
    await hud.earn(r.payout, heart());
  } else { meter.say(r.payout ? 'A small wish, granted' : 'The wish came up empty'); await celebrate({ payout: r.payout, stake: r.bet, from: heart() }); }
  scene.params = [0, 0, 0, 0]; sound.score.lift = 0;
  hud.playing--; hud.settle(r.state); announce(r.events);
  busy = false; bet.lock(false); face();
}

// ---------------------------------------------------------------------------
// Start-up
// ---------------------------------------------------------------------------

start(boot.world, { game: boot.game, onPress: play });
toggle('Turbo', { on: turbo(), change: v => prefs.set('turbo', v), title: 'Faster reels' });
toggle('Power', { change: v => { power = v; meter.say(v ? `Power: ${fmt(stake())} chips a spin. The genie visits 1 spin in ${boot.rules.power_blessing_in}, and jackpot odds double.` : ''); }, title: 'Half a bet more for far more blessings' });
$('#toggles').append(auto.led);
bet.onchange = () => { if (power) meter.say(`Power: ${fmt(stake())} chips a spin`); };
face();
if (!boot.open) meter.say('Three wishes free the genie');

setOdds("How Genie's Gold pays", () => `
  <div><h3>At a bet of ${fmt(bet.value)}</h3><div class="pays">${Object.entries(pays).reverse().map(([id, p]) => `<div><img src="/static/img/slots/${id}.svg" alt="${id}"><div>${p.map((v, i) => `<small>${i + 3} <b>${exact(v * bet.value)}</b></small>`).reverse().join('')}</div></div>`).join('')}</div></div>
  <div><h3>Lines</h3><p>20 lines, paid left to right from the first reel. The genie is wild and stands in for everything except WISH.</p></div>
  <div><h3>Genie's Blessing</h3><p>On about 1 spin in ${boot.rules.blessing_in} the genie turns two or three symbols wild before the reels stop. With Power on it's 1 in ${boot.rules.power_blessing_in}, for half a bet more.</p></div>
  <div><h3>Free spins</h3><p>Three or more WISH symbols, about 1 spin in ${boot.rules.wish_in}. You choose the kind. Three more WISH symbols during free spins add 3 spins.</p></div>
  <div><h3>Jackpots</h3><table><tr><th>Jackpot</th><th>Now</th><th>Odds per spin</th><th>Smallest bet</th></tr>${Object.entries(jackpots).map(([t, j]) => `<tr><td>${t[0].toUpperCase() + t.slice(1)}</td><td>${signs[t].odo.text}</td><td>1 in ${fmt(j.base_odds)}</td><td>${fmt(j.min_bet)}</td></tr>`).join('')}</table><p>${boot.rules.feed}% of every spin goes into the four pools.</p></div>
  <div><h3>Return</h3><p>Lines and features return 95.2% of what's bet over the long run, with jackpots on top.</p></div>`);
$('.slots').append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Pays`, style: 'right:auto;left:18px;top:0' }));

canvas.addEventListener('pointermove', e => {
  const b = canvas.getBoundingClientRect(), c = Math.floor(((e.clientX - b.left) * W / b.width - rx) / cw), r = Math.floor(((e.clientY - b.top) * H / b.height - ry) / ch), i = c >= 0 && c < COLS && r >= 0 && r < ROWS ? c * 3 + r : null;
  if (i === hover) return;
  hover = i;
  if (i == null || busy) return;
  const id = stuck.some(w => w.c === c && w.r === r) ? 'wild' : strips[c][((Math.round(reels[c].pos) + r) % N + N) % N]; sound.hover();
  meter.say(id === 'scatter' ? 'Three wishes set the genie free' : id === 'wild' ? 'The genie stands in for any symbol but a wish' : `${NAME[id]}: ${pays[id].map((p, k) => `${k + 3} for ${exact(p * bet.value)}`).join(', ')}`);
});
canvas.addEventListener('pointerleave', () => { hover = null; if (!busy) meter.say(''); });

await Promise.all([loadArt('slots', IDS).then(r => { images = r; }), djinn.wake(), document.fonts.load('40px "Logo geniesgold"', "Genie's Gold"), document.fonts.load('40px "Lalezar Tabular"')]);
layout();
new ResizeObserver(layout).observe(box);
setInterval(async () => { if (!busy && !document.hidden) { const r = await get('/api/geniesgold/jackpots'); if (r.ok && !busy) showPools(r.pools); } }, 15000);
if (boot.open) feature(boot.open);
