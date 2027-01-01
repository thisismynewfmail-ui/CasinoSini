// Crystal Plinko. The server draws twelve lefts and rights; the crystal bounces
// exactly that path. Any number can be falling at once, each its own bet.
import { $, $$, boot, el, icon, fmt, fmtX, pct, clamp, lerp, rand, TAU, prefs, calm } from '../core/util.js';
import { onFrame, Spring } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, hud, bet, go, meter, toggle, celebrate, announce, refused, setOdds, openOdds, checkBroke, scene, pulse, post } from '../core/shell.js';

const { tables, odds, rows: ROWS, returns } = boot.rules;
const SLOTS = ROWS + 1, MAX_FALLING = 40;
const canvas = $('#table'), g = canvas.getContext('2d');
let risk = tables[prefs.get('risk')] ? prefs.get('risk') : 'medium';
const table = () => tables[risk];

// Cool in the middle, hot at the edges
const HEAT = ['#4f8dff', '#5bb0ff', '#6de3ff', '#8f7bff', '#c26bff', '#ff5fc4', '#ffc940'];
const heat = k => HEAT[Math.min(HEAT.length - 1, Math.abs(k - ROWS / 2))];

// ---- Geometry, in page pixels ----
let W, H, D, cx, topY, gap, rowH, baseY, pegR, ballR, buckets = [];
const pegs = [];
function layout() {
  const r = $('#space').getBoundingClientRect(), phone = innerWidth <= 900;
  if (r.height < 120) return;
  W = innerWidth; H = innerHeight; D = Math.min(2, devicePixelRatio || 1);
  canvas.width = W * D; canvas.height = H * D;
  const head = phone ? 52 : 26, slotH = phone ? 34 : 46;
  const width = Math.min(r.width - (phone ? 0 : 20), (r.height - head - slotH) * 1.34);
  gap = width / SLOTS; rowH = Math.min((r.height - head - slotH - 16) / (ROWS + 0.6), gap * 1.06);
  cx = r.left + r.width / 2; topY = r.top + head + (r.height - head - slotH - 16 - rowH * (ROWS + 0.6)) * 0.5 + rowH * 0.6;
  pegR = clamp(gap * 0.11, 2.8, 8); ballR = clamp(gap * 0.215, 6, 16);
  baseY = topY + rowH * (ROWS - 1) + rowH * 0.78;
  pegs.length = 0;
  for (let row = 0; row < ROWS; row++) for (let i = 0; i < row + 3; i++) pegs.push({ row, i, x: cx + (i - (row + 2) / 2) * gap, y: topY + row * rowH, hit: 0 });
  buckets = Array.from({ length: SLOTS }, (_, k) => ({ x: cx + (k - ROWS / 2) * gap, h: slotH, dip: buckets[k]?.dip ?? new Spring(0, 320, 15), beam: 0, n: buckets[k]?.n ?? 0 }));
}
const pegAt = (row, i) => pegs[(row * (row + 5)) / 2 + i];
const slotX = k => cx + (k - ROWS / 2) * gap;

// ---- Crystals ----
const falling = [];
function release(r, staked) {
  falling.push({ r, staked, seg: -1, t: 0, x: cx, y: topY - rowH * 1.5, k: 0, spin: rand(TAU), vs: 0, trail: [], color: risk === 'high' ? '#ff6fd0' : risk === 'low' ? '#6de3ff' : '#b78aff', lag: rand(0.92, 1.1) });
}
/** One hop: leave (x0,y0) upwards, arrive at (x1,y1) after T seconds under constant gravity. */
function hop(b, x1, y1, T, lift) {
  const rise = Math.max(1, lift), drop = y1 - b.y + rise, s = (Math.sqrt(2 * rise) + Math.sqrt(2 * Math.max(1, drop))) / T;
  Object.assign(b, { x0: b.x, y0: b.y, x1, y1, T, grav: s * s, v0: -Math.sqrt(2 * rise) * s, t: 0 });
}
function advance(b) {
  const quick = prefs.get('turbo') ? 0.55 : 1;
  b.seg++;
  if (b.seg === 0) { const p = pegAt(0, 1); hop(b, p.x + rand(-1, 1) * gap * 0.04, p.y - pegR - ballR * 0.8, 0.30 * quick, 1); return; }
  if (b.seg <= ROWS) {
    const row = b.seg - 1, p = pegAt(row, b.k + 1), dir = b.r.path[row];
    p.hit = 1; b.vs = (dir ? 1 : -1) * rand(5, 11); b.k += dir;
    sound.peg(row, clamp((p.x - cx) / (gap * 6), -1, 1));
    if (!calm() && falling.length < 14) fx.burst(p.x, p.y, { n: 3, colors: [b.color, '#ffffff'], speed: [30, 150], life: [0.15, 0.35], size: [1, 2.4], g: 200 });
    if (b.seg < ROWS) { const q = pegAt(row + 1, b.k + 1); hop(b, q.x + rand(-1, 1) * gap * 0.05, q.y - pegR - ballR * 0.8, 0.225 * b.lag * quick, rowH * rand(0.22, 0.5)); }
    else hop(b, slotX(b.k) + rand(-1, 1) * gap * 0.12, baseY + buckets[0].h * 0.35, 0.25 * quick, rowH * rand(0.2, 0.4));
    return;
  }
  b.done = true; land(b);
}

let latest = null, seq = 0;
async function land(b) {
  const { slot, pay, payout, events } = b.r, k = buckets[slot], top = pay >= 5;
  k.dip.kick(260 + Math.min(700, pay * 30)); k.beam = 1; k.n++;
  addTape(pay, slot);
  sound.slot(pay);
  const at = { x: k.x, y: baseY };
  fx.burst(at.x, at.y, { n: top ? 46 : pay > 1 ? 16 : 7, kinds: pay > 1 ? ['star', 'spark', 'glow'] : ['spark'], colors: [heat(slot), '#ffffff', b.color], angle: -Math.PI / 2, spread: 1.5, speed: [90, 330 + Math.min(500, pay * 26)], g: 520 });
  if (pay >= 2) fx.ring(at.x, at.y, { end: gap * (1.6 + Math.min(4, pay * 0.14)), width: 12, color: heat(slot), squash: 0.5 });
  if (top) { fx.shake(Math.min(0.8, 0.22 + pay * 0.018)); pulse(Math.min(1, 0.4 + pay * 0.03)); }
  hud.playing--;
  if (payout > b.staked) { meter.say(`${fmtX(pay)}`); await celebrate({ payout, stake: b.staked, from: at, quick: true }); }
  else { fx.pop(at.x, at.y - 24, fmt(payout), 'small cool'); hud.set(hud.shown + payout); meter.count(payout, 120, true); meter.say(`${fmtX(pay)} back`); }
  announce(events);
  hud.settle(latest, { tokens: !falling.length });
  if (!falling.length) { if (auto && hud.shown < bet.value) stopAuto(); checkBroke(); }
}

// ---- Drawing ----
function crystal(x, y, r, turn, color) {
  const z = r * 5.4;
  g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.8; g.drawImage(fx.glowSprite(color), x - z / 2, y - z / 2, z, z); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  const n = 6, p = Array.from({ length: n }, (_, i) => { const a = turn + i * TAU / n; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; });
  for (let i = 0; i < n; i++) {
    const a = turn + (i + 0.5) * TAU / n, l = 0.5 + 0.5 * Math.cos(a + 2.2), q = p[(i + 1) % n];
    g.fillStyle = color; g.beginPath(); g.moveTo(x, y); g.lineTo(...p[i]); g.lineTo(...q); g.closePath(); g.fill();
    g.fillStyle = l > 0.5 ? `rgba(255,255,255,${(l - 0.5) * 1.5})` : `rgba(20,0,60,${(0.5 - l) * 0.95})`; g.fill();
  }
  g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.1; g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.stroke();
}

function draw(now) {
  if (!gap) return;
  g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
  const half = gap * (ROWS + 2.1) / 2, tipY = topY - rowH * 1.15;
  // Glass funnel
  const glass = g.createLinearGradient(0, tipY, 0, baseY); glass.addColorStop(0, 'rgba(150,130,255,.03)'); glass.addColorStop(1, 'rgba(110,190,255,.13)');
  g.fillStyle = glass; g.beginPath(); g.moveTo(cx - gap * 1.25, tipY); g.lineTo(cx + gap * 1.25, tipY); g.lineTo(cx + half, baseY); g.lineTo(cx - half, baseY); g.closePath(); g.fill();
  for (const s of [-1, 1]) for (const [w, a, c] of [[9, 0.14, '#6df3ff'], [2, 0.85, '#d5faff']]) { g.globalAlpha = a; g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx + s * gap * 1.25, tipY); g.lineTo(cx + s * half, baseY); g.stroke(); }
  g.globalAlpha = 1;
  // Where your crystals have landed, against where the odds say they should
  const total = buckets.reduce((s, b) => s + b.n, 0);
  if (total) for (const [k, b] of buckets.entries()) { const h = Math.min(1, b.n / total / 0.3) * rowH * 3.4; if (!h) continue; const c = g.createLinearGradient(0, baseY - h, 0, baseY); c.addColorStop(0, fx.rgba(heat(k), 0.34)); c.addColorStop(1, fx.rgba(heat(k), 0.06)); g.fillStyle = c; g.fillRect(b.x - gap * 0.42, baseY - h, gap * 0.84, h); }
  // Pegs
  const glowing = [];
  for (const p of pegs) {
    const r = pegR * (1 + p.hit * 0.55);
    const c = g.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, 0, p.x, p.y, r); c.addColorStop(0, '#ffffff'); c.addColorStop(0.5, '#a9c6ff'); c.addColorStop(1, '#3a4fa8');
    g.fillStyle = c; g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill();
    if (p.hit > 0.02) glowing.push(p);
  }
  g.globalCompositeOperation = 'lighter';
  for (const p of glowing) { const z = pegR * 13 * p.hit; g.globalAlpha = p.hit; g.drawImage(fx.glowSprite('#9f8bff'), p.x - z / 2, p.y - z / 2, z, z); }
  for (const [k, b] of buckets.entries()) if (b.beam > 0.02) { const h = rowH * 6.5, c = g.createLinearGradient(0, baseY - h, 0, baseY); c.addColorStop(0, fx.rgba(heat(k), 0)); c.addColorStop(1, fx.rgba(heat(k), 0.75 * b.beam)); g.globalAlpha = 1; g.fillStyle = c; g.fillRect(b.x - gap * 0.46, baseY - h, gap * 0.92, h); }
  // Emitter
  const e = 0.75 + 0.25 * Math.sin(now * 3), ez = gap * 3.2; g.globalAlpha = 0.55 * e; g.drawImage(fx.glowSprite('#b78aff'), cx - ez / 2, tipY - ez / 2, ez, ez);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#1b1450'; g.strokeStyle = '#d9ccff'; g.lineWidth = 2; g.beginPath(); g.ellipse(cx, tipY, gap * 1.3, gap * 0.22, 0, 0, TAU); g.fill(); g.stroke();
  // Slots
  const size = clamp(gap * 0.36, 10.5, 21);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${size}px "Lalezar Tabular"`;
  for (const [k, b] of buckets.entries()) {
    const y = baseY + 4 + b.dip.value, c = heat(k), w = gap * 0.9;
    const f = g.createLinearGradient(0, y, 0, y + b.h); f.addColorStop(0, '#ffffff'); f.addColorStop(0.14, c); f.addColorStop(1, c);
    g.fillStyle = 'rgba(4,2,24,.55)'; g.beginPath(); g.roundRect(b.x - w / 2, y + 5, w, b.h, 8); g.fill();
    g.fillStyle = f; g.beginPath(); g.roundRect(b.x - w / 2, y, w, b.h, 8); g.fill();
    g.fillStyle = 'rgba(10,0,50,.32)'; g.beginPath(); g.roundRect(b.x - w / 2, y + b.h * 0.72, w, b.h * 0.28, [0, 0, 8, 8]); g.fill();
    g.fillStyle = '#0b0330'; const v = table()[k]; g.fillText(v >= 100 || gap < 34 ? String(v) : `${v}×`, b.x, y + b.h * 0.47);
  }
  for (const b of falling) {
    b.trail.forEach((q, i) => { const a = (i + 1) / b.trail.length, z = ballR * 3.1 * a; g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.3 * a; g.drawImage(fx.glowSprite(b.color), q[0] - z / 2, q[1] - z / 2, z, z); });
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    crystal(b.x, b.y, ballR, b.spin, b.color);
  }
}

onFrame((dt, now) => {
  for (const p of pegs) p.hit = p.hit > 0.01 ? p.hit * Math.exp(-dt * 5.5) : 0;
  for (const b of buckets) { b.dip.step(dt); b.beam *= Math.exp(-dt * 3.2); }
  for (let i = falling.length - 1; i >= 0; i--) {
    const b = falling[i];
    if (b.seg < 0) advance(b);
    b.t += dt;
    // A slow frame can span more than one hop
    for (let guard = 0; b.t >= b.T && !b.done && guard < 4; guard++) { const over = b.t - b.T; b.x = b.x1; b.y = b.y1; advance(b); b.t = over; }
    if (b.done) { falling.splice(i, 1); continue; }
    b.x = lerp(b.x0, b.x1, b.t / b.T); b.y = b.y0 + b.v0 * b.t + 0.5 * b.grav * b.t * b.t; b.spin += b.vs * dt;
    b.trail.push([b.x, b.y]); if (b.trail.length > 11) b.trail.shift();
  }
  scene.energy = clamp(falling.length * 0.07, 0, 0.7); sound.score.lift = clamp(falling.length * 0.12);
  draw(now);
});

// ---- Playing ----
let lastDrop = 0, auto = false, autoTimer = null, asking = 0;
async function drop() {
  const t = performance.now();
  if (t - lastDrop < 85 || falling.length + asking >= MAX_FALLING) return;
  if (bet.value > hud.shown) { stopAuto(); if (!falling.length && !asking) refused({ short: true }); return; }
  lastDrop = t; asking++;
  const staked = bet.value, n = ++seq;
  hud.playing++; hud.spend(staked);
  const r = await post('/api/play/plinko', { bet: staked, risk });
  asking--;
  if (!r.ok) { hud.playing--; hud.spend(-staked); stopAuto(); refused(r); return; }
  if (!latest || n > latest.n) latest = { ...r.state, n };
  release(r, staked); sound.tone(520, { dur: 0.12, vol: 0.08, to: 880, wet: 0.2 });
}

function stopAuto() { if (!auto) return; auto = false; clearTimeout(autoTimer); autoLed.set(false); }
function runAuto() { if (!auto) return; if (!document.hidden) drop(); autoTimer = setTimeout(runAuto, prefs.get('turbo') ? 170 : 330); }

function setRisk(v) {
  risk = v; prefs.set('risk', v);
  const t = table(), best = t[0];
  $$('#risk button').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.v === v)); b.lastElementChild.textContent = fmtX(tables[b.dataset.v][0]); });
  $('#risk-note').innerHTML = `Outside slots pay <b>${fmtX(best)}</b>, about 1 drop in ${fmt(1 / (odds[0] * 2))}. The middle pays <b>${fmtX(t[ROWS / 2])}</b>.`;
  buckets.forEach((b, i) => { b.n = 0; b.dip.kick((i % 2 ? 90 : 130)); });
}
const tape = $('#tape');
function addTape(pay, slot) { const li = el('li', { style: `--c:${heat(slot)}` }, fmtX(pay)); tape.prepend(li); while (tape.children.length > 8) tape.lastChild.remove(); }

start(boot.world, { game: boot.game, onPress: drop });
scene.fps = 60; go.repeats = true;
go.label('Drop', '', icon('crystal'));
toggle('Turbo', { on: prefs.get('turbo'), change: v => prefs.set('turbo', v), title: 'Faster falls' });
const autoLed = toggle('Auto', { change: v => { if (v) { auto = true; runAuto(); } else stopAuto(); }, title: 'Keep dropping' });
$$('#risk button').forEach(b => b.addEventListener('click', () => { setRisk(b.dataset.v); sound.click(); }));
// Hold the button to rain crystals
let held = null;
go.node.addEventListener('pointerdown', () => { clearInterval(held); held = setTimeout(() => { held = setInterval(drop, 125); }, 300); });
for (const t of ['pointerup', 'pointerleave', 'pointercancel']) go.node.addEventListener(t, () => { clearTimeout(held); clearInterval(held); });

await document.fonts.load('20px "Lalezar Tabular"');
layout(); setRisk(risk);
new ResizeObserver(layout).observe($('#space')); addEventListener('resize', layout);
meter.say('Hold the button to let it rain');

setOdds('How Crystal Plinko pays', () => `
  <p>At each of the ${ROWS} rows the crystal goes left or right with equal chance, so the middle fills up and the edges are rare.</p>
  <table><tr><th>Slot</th><th>Chance</th><th>Low</th><th>Medium</th><th>High</th></tr>${Array.from({ length: ROWS / 2 + 1 }, (_, k) => `<tr><td>${k === ROWS / 2 ? 'Middle' : k === 0 ? 'Outside' : `${k} in from outside`}</td><td>${pct(k === ROWS / 2 ? odds[k] : odds[k] * 2)}</td><td>${fmtX(tables.low[k])}</td><td>${fmtX(tables.medium[k])}</td><td>${fmtX(tables.high[k])}</td></tr>`).join('')}</table>
  <p>Long-run return: ${pct(returns.low)} on low, ${pct(returns.medium)} on medium, ${pct(returns.high)} on high.</p>`);
$('.triple').append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Odds`, style: 'right:18px;top:0' }));
