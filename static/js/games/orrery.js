// The Orrery. The server says where each ring stops; this is the clockwork that gets there:
// three rings geared against each other, stopping from the outside in, with a beam of
// starlight that reads one more ring each time.
import { $, $$, boot, el, icon, fmtX, pct, clamp, lerp, rand, TAU, prefs, calm } from '../core/util.js';
import { onFrame, wait, hitStop } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, hud, bet, go, meter, toggle, celebrate, bigWin, announce, refused, setOdds, openOdds, checkBroke, scene, pulse, post } from '../core/shell.js';
import { Rotor, metal, disc, starPath, sheet } from '../core/wheel.js';

const { skies } = boot.rules;
const NAMES = { moon: ['Moon', 'moons'], mars: ['Mars', 'Mars'], venus: ['Venus', 'Venus'], earth: ['Earth', 'Earths'], saturn: ['Saturn', 'Saturns'], sun: ['Sun', 'suns'] };
const GLOW = { moon: '#cfdcff', mars: '#ff7a4a', venus: '#ffd9a0', earth: '#5fb4ff', saturn: '#ffc46a', sun: '#ffcf4a' };
const canvas = $('#sky'), g = canvas.getContext('2d'), cells = $$('#reading li');
let sky = skies[prefs.get('sky')] ? prefs.get('sky') : 'near';
const turbo = () => prefs.get('turbo');

// Bands from the outside in, as shares of the radius: outer edge, inner edge, size of a body, direction
const BANDS = [[0.955, 0.712, 0.072, 1], [0.690, 0.468, 0.066, -1], [0.446, 0.246, 0.055, 1]];
// Where a body and its number sit in the band, either side of the middle, and how big the number is
const SEAT = [[0.0455, 0.0475, 0.097], [0.040, 0.042, 0.085], [0.0385, 0.035, 0.075]];
const byPrize = s => Object.entries(s.aligned).sort((a, b) => b[1] - a[1]);
const rings = BANDS.map(([out, inn, size, dir], i) => ({ i, out, inn, size, dir, rotor: new Rotor(rand(TAU), dir * [0.045, 0.07, 0.11][i]), face: null, lit: 0, held: false, phase: 0 }));
const houses = i => skies[sky].rings[i], step = i => TAU / houses(i).length;

let W = 0, H = 0, D = 1, cx = 0, cy = 0, R = 0, back = null, gears = [], plate = null;
let beam = 0, beamTo = 0, beamColor = '#dfe6ff', zoom = 0, flare = 0, lens = 0;

// ---------------------------------------------------------------------------
// Bodies. Drawn at the origin, lit from below: on a ring, "below" is the sun in the middle.
// ---------------------------------------------------------------------------

function paintBody(q, body, r) {
  q.save();
  const ball = (stops, x = 0, y = 0.35) => { const f = q.createRadialGradient(x * r, y * r, r * 0.05, x * r * 0.3, y * r * 0.3, r * 1.15); stops.forEach(([o, c]) => f.addColorStop(o, c)); q.fillStyle = f; disc(q, 0, 0, r); q.fill(); };
  const shade = () => { const f = q.createRadialGradient(0, r * 0.55, r * 0.35, 0, r * 0.3, r * 1.45); f.addColorStop(0, 'rgba(0,0,10,0)'); f.addColorStop(0.62, 'rgba(2,2,22,.5)'); f.addColorStop(1, 'rgba(1,1,14,.92)'); q.fillStyle = f; disc(q, 0, 0, r * 1.005); q.fill(); const l = q.createLinearGradient(0, r, 0, r * 0.2); l.addColorStop(0, 'rgba(255,246,220,.55)'); l.addColorStop(1, 'rgba(255,246,220,0)'); q.globalCompositeOperation = 'lighter'; q.lineWidth = r * 0.09; q.strokeStyle = l; q.beginPath(); q.arc(0, 0, r * 0.94, 0.25, Math.PI - 0.25); q.stroke(); q.globalCompositeOperation = 'source-over'; };
  const clip = () => { disc(q, 0, 0, r); q.clip(); };
  const blob = (x, y, a, b, t, c) => { q.fillStyle = c; q.beginPath(); q.ellipse(x * r, y * r, a * r, b * r, t, 0, TAU); q.fill(); };
  if (body === 'dark') {
    const f = q.createRadialGradient(0, -r * 0.3, 0, 0, 0, r); f.addColorStop(0, '#02030c'); f.addColorStop(1, '#0c1030'); q.fillStyle = f; disc(q, 0, 0, r * 0.86); q.fill();
    q.strokeStyle = 'rgba(207,160,79,.55)'; q.lineWidth = r * 0.07; disc(q, 0, 0, r * 0.86); q.stroke(); q.strokeStyle = 'rgba(150,170,255,.20)'; q.lineWidth = r * 0.05; q.beginPath(); q.arc(0, 0, r * 0.7, 0.4, 2.7); q.stroke();
  } else if (body === 'sun') {
    q.globalCompositeOperation = 'lighter'; q.globalAlpha = 0.75; q.drawImage(fx.glowSprite('#ffae2e'), -r * 2.1, -r * 2.1, r * 4.2, r * 4.2); q.globalAlpha = 1; q.globalCompositeOperation = 'source-over';
    q.fillStyle = '#ffb02e'; starPath(q, r * 1.3, r * 0.92, 16); q.fill();
    ball([[0, '#fffbe6'], [0.45, '#ffe07a'], [0.8, '#ffad22'], [1, '#e06a05']], 0, 0); clip(); for (const [x, y, a] of [[-0.4, -0.2, 0.24], [0.35, 0.3, 0.3], [0.1, -0.5, 0.2]]) blob(x, y, a, a * 0.5, 0.6, 'rgba(255,255,230,.4)');
  } else if (body === 'moon') {
    ball([[0, '#f4f6ff'], [0.55, '#b7bfd8'], [1, '#5b6284']]); q.save(); clip();
    for (const [x, y, a] of [[-0.35, 0.1, 0.24], [0.3, 0.42, 0.17], [0.28, -0.3, 0.3], [-0.2, -0.55, 0.16], [-0.1, 0.55, 0.12], [0.62, 0.08, 0.13]]) { blob(x, y + 0.03, a, a, 0, 'rgba(255,255,255,.35)'); blob(x, y, a * 0.92, a * 0.92, 0, 'rgba(98,106,142,.62)'); } q.restore(); shade();
  } else if (body === 'mars') {
    ball([[0, '#ffb083'], [0.5, '#e2572b'], [1, '#77200e']]); q.save(); clip(); blob(-0.2, 0.15, 0.62, 0.2, 0.3, 'rgba(120,30,12,.6)'); blob(0.45, -0.25, 0.4, 0.17, -0.5, 'rgba(120,30,12,.55)'); blob(0.1, 0.62, 0.5, 0.1, 0, 'rgba(255,190,140,.5)'); blob(0, -0.94, 0.42, 0.2, 0, 'rgba(255,240,228,.95)'); q.restore(); shade();
  } else if (body === 'venus') {
    ball([[0, '#fff6dc'], [0.5, '#f0c684'], [1, '#8a5222']]); q.save(); clip(); for (let i = -4; i < 5; i++) { q.strokeStyle = i % 2 ? 'rgba(255,250,230,.45)' : 'rgba(176,108,46,.42)'; q.lineWidth = r * 0.13; q.beginPath(); q.moveTo(-r * 1.1, i * r * 0.25); q.bezierCurveTo(-r * 0.3, (i * 0.25 - 0.3) * r, r * 0.3, (i * 0.25 + 0.3) * r, r * 1.1, i * r * 0.25 - r * 0.1); q.stroke(); } q.restore(); shade();
  } else if (body === 'earth') {
    ball([[0, '#9fdcff'], [0.45, '#2f84e6'], [1, '#0a2670']]); q.save(); clip();
    for (const [x, y, a, b, t] of [[-0.45, -0.25, 0.34, 0.46, 0.4], [-0.25, 0.45, 0.2, 0.34, -0.3], [0.45, 0.05, 0.3, 0.42, -0.2], [0.55, -0.55, 0.4, 0.2, 0.1]]) blob(x, y, a, b, t, '#3fae5a'); blob(-0.4, -0.2, 0.16, 0.2, 0, '#c8b36a');
    for (const [x, y, a, t] of [[0.05, -0.15, 0.6, 0.25], [-0.25, 0.2, 0.42, -0.2], [0.3, 0.55, 0.45, 0.15], [0.1, -0.72, 0.4, 0]]) blob(x, y, a, 0.07, t, 'rgba(255,255,255,.78)'); q.restore(); shade();
  } else if (body === 'saturn') {
    const k = 0.74, ringHalf = top => { q.save(); q.rotate(-0.32); q.scale(1, 0.34); for (const [a, w, c] of [[1.28, 0.2, '#e9c98d'], [1.06, 0.13, '#b98d4f'], [1.47, 0.09, '#8f6a3a']]) { q.strokeStyle = c; q.lineWidth = r * w; q.beginPath(); q.arc(0, 0, r * a, top ? Math.PI : 0, top ? TAU : Math.PI); q.stroke(); } q.restore(); };
    ringHalf(true); q.save(); q.scale(k, k); ball([[0, '#fff0c8'], [0.5, '#e0ae63'], [1, '#6e4216']]); q.save(); clip(); q.rotate(-0.32); [[-0.55, 0.14, '#b5793a'], [-0.22, 0.1, '#f6d9a0'], [0.12, 0.15, '#c08a48'], [0.5, 0.12, '#f2cf92']].forEach(([y, h, c]) => { q.globalAlpha = 0.55; q.fillStyle = c; q.fillRect(-r * 1.2, y * r, r * 2.4, h * r); }); q.restore(); shade(); q.restore(); ringHalf(false);
  }
  q.restore();
}
const portraits = Object.fromEntries([...Object.keys(NAMES), 'dark'].map(b => { const c = sheet(192), q = c.getContext('2d'); q.translate(96, 96); paintBody(q, b, b === 'sun' ? 45 : 64); return [b, c]; }));
const badges = Object.fromEntries(Object.entries(portraits).map(([b, c]) => { const t = sheet(104), inset = { saturn: 4, sun: 24 }[b] ?? 18; t.getContext('2d').drawImage(c, inset, inset, 192 - inset * 2, 192 - inset * 2, 0, 0, 104, 104); return [b, t.toDataURL()]; }));
const badge = b => `<img src="${badges[b]}" alt="${b === 'dark' ? 'Dark house' : NAMES[b][0]}">`;

// ---------------------------------------------------------------------------
// The instrument
// ---------------------------------------------------------------------------

function layout() {
  const r = $('#space').getBoundingClientRect(), phone = innerWidth <= 900, head = phone ? 66 : 20, foot = $('#reading').offsetHeight + (phone ? 20 : 16);
  if (r.height < 120) return;
  W = innerWidth; H = innerHeight; D = Math.min(2, devicePixelRatio || 1);
  canvas.width = W * D; canvas.height = H * D;
  R = Math.min((r.width - 12) / 2 / 1.03, (r.height - head - foot - 22) / 2 / 1.03);
  cx = r.left + r.width / 2; cy = r.top + head + 22 + R * 1.03 + Math.max(0, (r.height - head - foot - 22 - R * 2.06) * 0.42);
  rings.forEach(paintRing); paintBack(); cutGears(phone); engrave(r, phone);
}

function writePay(q, x, y, size, ring, pay, on = 0) {
  q.font = `${size}px "Lalezar Tabular"`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round'; q.lineWidth = size * 0.28; q.strokeStyle = 'rgba(4,5,26,.95)';
  const t = ring ? `×${pay}` : fmtX(pay); q.strokeText(t, x, y); q.fillStyle = on ? '#fff3cf' : pay > 1 ? '#ffd98a' : 'rgba(214,224,255,.82)'; q.fillText(t, x, y);
}
const ENAMEL = [['#1b2470', '#0a0e36'], ['#2b1f72', '#0f0a35'], ['#123a6e', '#071733']];
function paintRing(ring) {
  const k = D * 1.2, s = Math.ceil(R * 2 * k * ring.out), list = houses(ring.i), n = list.length, seg = TAU / n, out = R * ring.out, inn = R * ring.inn, mid = (out + inn) / 2;
  ring.face = sheet(s); const q = ring.face.getContext('2d'); q.translate(s / 2, s / 2); q.scale(k, k);
  const band = (a, b) => { q.beginPath(); q.arc(0, 0, a, 0, TAU); q.arc(0, 0, b, 0, TAU, true); q.closePath(); };
  const f = q.createRadialGradient(0, 0, inn, 0, 0, out); f.addColorStop(0, ENAMEL[ring.i][1]); f.addColorStop(0.5, ENAMEL[ring.i][0]); f.addColorStop(1, ENAMEL[ring.i][1]); band(out, inn); q.fillStyle = f; q.fill();
  // Pinprick stars in the enamel
  for (let i = 0; i < n * 9; i++) { const a = rand(TAU), d = rand(inn + 4, out - 4); q.fillStyle = `rgba(200,214,255,${rand(0.12, 0.55)})`; disc(q, Math.cos(a) * d, Math.sin(a) * d, rand(0.4, 1.1) * R / 320); q.fill(); }
  // Engraved degrees
  for (let d = 0; d < 360; d += R < 220 ? 2 : 1) { const a = d / 360 * TAU, len = R * (d % 10 === 0 ? 0.026 : d % 5 === 0 ? 0.018 : 0.01); q.strokeStyle = d % 10 === 0 ? 'rgba(255,222,150,.9)' : 'rgba(214,176,108,.55)'; q.lineWidth = d % 10 === 0 ? 1.1 : 0.7; q.beginPath(); q.moveTo(Math.cos(a) * (out - R * 0.016), Math.sin(a) * (out - R * 0.016)); q.lineTo(Math.cos(a) * (out - R * 0.016 - len), Math.sin(a) * (out - R * 0.016 - len)); q.stroke(); }
  list.forEach((body, i) => {
    const a = i * seg, c = a + seg / 2;
    q.strokeStyle = 'rgba(214,176,108,.42)'; q.lineWidth = R * 0.0038; q.beginPath(); q.moveTo(Math.cos(a) * inn, Math.sin(a) * inn); q.lineTo(Math.cos(a) * out, Math.sin(a) * out); q.stroke();
    q.save(); q.rotate(c + Math.PI / 2); q.translate(0, -mid);
    const size = R * ring.size * 0.86, pay = body === 'dark' ? 0 : skies[sky].pays[ring.i][body], [down, up, text] = SEAT[ring.i];
    q.save(); q.translate(0, body === 'dark' ? 0 : down * R); paintBody(q, body, size * (body === 'sun' ? 0.92 : body === 'dark' ? 0.72 : 1)); q.restore();
    if (pay) writePay(q, 0, -up * R, text * R, ring.i, pay);
    q.restore();
  });
  for (const [rad, w] of [[out - R * 0.008, 0.016], [inn + R * 0.007, 0.014]]) { q.strokeStyle = metal(q, -out, -out, out, out, 'brass'); q.lineWidth = R * w; disc(q, 0, 0, rad); q.stroke(); q.strokeStyle = 'rgba(255,240,200,.5)'; q.lineWidth = R * 0.0022; disc(q, 0, 0, rad + R * 0.006); q.stroke(); }
  for (let i = 0; i < n; i++) { const a = i * seg; q.fillStyle = '#3d2408'; disc(q, Math.cos(a) * (out - R * 0.008), Math.sin(a) * (out - R * 0.008), R * 0.0085); q.fill(); q.fillStyle = '#ffe9b4'; disc(q, Math.cos(a) * (out - R * 0.008) - R * 0.0015, Math.sin(a) * (out - R * 0.008) - R * 0.0015, R * 0.0055); q.fill(); }
}

/** The fixed frame: outer rim, the gaps between rings, the lens housing. */
function paintBack() {
  const k = D, m = R * 1.16, s = Math.ceil(m * 2 * k); back = sheet(s); const q = back.getContext('2d'); q.translate(s / 2, s / 2); q.scale(k, k);
  q.save(); q.shadowColor = 'rgba(0,0,12,.85)'; q.shadowBlur = 46; q.shadowOffsetY = 18; q.fillStyle = metal(q, -R, -R, R, R, 'brass'); disc(q, 0, 0, R * 1.03); q.fill(); q.restore();
  q.fillStyle = '#1c1005'; disc(q, 0, 0, R * 0.992); q.fill(); q.fillStyle = metal(q, R, -R, -R, R, 'brass'); disc(q, 0, 0, R * 0.982); q.fill(); q.fillStyle = '#05061a'; disc(q, 0, 0, R * 0.962); q.fill();
  for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; q.save(); q.rotate(a); q.translate(R * 1.011, 0); q.fillStyle = '#3d2408'; disc(q, 0, 0, R * 0.011); q.fill(); q.strokeStyle = '#f7e3ae'; q.lineWidth = R * 0.003; q.beginPath(); q.moveTo(-R * 0.006, -R * 0.006); q.lineTo(R * 0.006, R * 0.006); q.stroke(); q.restore(); }
  for (const rad of [0.701, 0.457]) { q.strokeStyle = metal(q, -R, -R, R, R, 'brass'); q.lineWidth = R * 0.02; disc(q, 0, 0, R * rad); q.stroke(); }
}

/** Gears behind the frame. Each turns with the ring it drives, in proportion to its teeth. */
function cutGears(phone) {
  const cut = (teeth, r, kind) => {
    const c = sheet(r * 2.3 * D), q = c.getContext('2d'); q.scale(D, D); q.translate(r * 1.15, r * 1.15);
    const tooth = TAU / teeth, h = Math.min(r * 0.13, r * 3.4 / teeth * 1.6), path = () => { q.beginPath(); for (let i = 0; i < teeth; i++) { const a = i * tooth; for (const [o, d] of [[0, 0], [0.14, h], [0.42, h], [0.56, 0]]) q.lineTo(Math.cos(a + o * tooth) * (r + d), Math.sin(a + o * tooth) * (r + d)); } q.closePath(); };
    q.save(); q.shadowColor = 'rgba(0,0,10,.8)'; q.shadowBlur = 14; q.shadowOffsetY = 6; path(); q.fillStyle = metal(q, -r, -r, r, r, kind); q.fill(); q.restore();
    q.globalCompositeOperation = 'destination-out'; const spokes = teeth > 30 ? 6 : 5; for (let i = 0; i < spokes; i++) { const a = i / spokes * TAU, w = TAU / spokes * 0.36; q.beginPath(); q.arc(0, 0, r * 0.8, a - w, a + w); q.arc(0, 0, r * 0.34, a + w * 0.72, a - w * 0.72, true); q.closePath(); q.fill(); } q.globalCompositeOperation = 'source-over';
    q.strokeStyle = 'rgba(40,20,0,.55)'; q.lineWidth = r * 0.025; disc(q, 0, 0, r * 0.9); q.stroke(); q.strokeStyle = 'rgba(255,240,200,.35)'; disc(q, 0, 0, r * 0.86); q.stroke(); q.fillStyle = '#2a1604'; disc(q, 0, 0, r * 0.16); q.fill(); q.fillStyle = metal(q, -r * 0.1, -r * 0.1, r * 0.1, r * 0.1, kind); disc(q, 0, 0, r * 0.11); q.fill();
    return c;
  };
  // Meshing pairs: the second sits on the pitch circle of the first
  const gear = (x, y, r, teeth, ring, sign, kind = 'brass') => ({ x, y, r, teeth, ring, sign, art: cut(teeth, r, kind), ratio: (houses(ring).length * 3) / teeth, a: rand(TAU) });
  const pair = (x, y, r, t, dir, r2, t2, ring, kind) => { const d = r + r2 + Math.min(r * 0.13, r * 3.4 / t * 1.6) * 0.72; return [gear(x, y, r, t, ring, 1, kind), gear(x + Math.cos(dir) * d, y + Math.sin(dir) * d, r2, t2, ring, -1, kind === 'steel' ? 'brass' : 'steel')]; };
  const u = R * (phone ? 0.86 : 1);
  gears = [...pair(cx - u * 0.98, cy + R * 0.74, R * 0.34, 36, -2.1, R * 0.17, 18, 0), ...pair(cx + u * 0.99, cy + R * 0.72, R * 0.3, 32, -1.1, R * 0.2, 22, 1, 'steel'), ...pair(cx + u * 0.94, cy - R * 0.74, R * 0.24, 26, 0.75, R * 0.15, 16, 2), ...pair(cx - u * 0.95, cy - R * 0.7, R * 0.27, 28, 2.3, R * 0.14, 15, 1)];
}

/** The name, cut into a brass plaque: on the wall where there is room for it. */
function engrave(space, phone) {
  const p = $('.panel').getBoundingClientRect(), w = phone ? 0 : p.width, room = p.top - space.top - 26, h = Math.min(w * 0.42, room);
  plate = null; if (h < 50) return;
  const c = sheet((w + 30) * D, (h + 30) * D), q = c.getContext('2d'); q.scale(D, D); q.translate(w / 2 + 15, h / 2 + 15);
  const edge = i => { const x = w / 2 - i, y = h / 2 - i, n = h * 0.16; q.beginPath(); q.moveTo(-x + n, -y); q.lineTo(x - n, -y); q.arc(x, -y, n, Math.PI, Math.PI / 2, true); q.lineTo(x, y - n); q.arc(x, y, n, -Math.PI / 2, Math.PI, true); q.lineTo(-x + n, y); q.arc(-x, y, n, 0, -Math.PI / 2, true); q.lineTo(-x, -y + n); q.arc(-x, -y, n, Math.PI / 2, 0, true); q.closePath(); };
  q.save(); q.shadowColor = 'rgba(0,0,0,.7)'; q.shadowBlur = 14; q.shadowOffsetY = 6; q.fillStyle = metal(q, -w / 2, -h / 2, w / 2, h / 2, 'brass'); edge(0); q.fill(); q.restore();
  q.strokeStyle = 'rgba(60,32,4,.8)'; q.lineWidth = 1.6; edge(h * 0.07); q.stroke(); q.strokeStyle = 'rgba(255,244,210,.6)'; q.lineWidth = 1; edge(h * 0.085); q.stroke();
  const cutText = (t, y, size) => { q.font = `${size}px "Logo orrery"`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillStyle = 'rgba(255,246,214,.75)'; q.fillText(t, 0.8, y + 1.4); q.fillStyle = '#2b1603'; q.fillText(t, 0, y); };
  cutText('The', -h * 0.23, h * 0.22); cutText('ORRERY', h * 0.1, Math.min(h * 0.4, w * 0.19));
  for (const s of [-1, 1]) { q.save(); q.translate(s * w * 0.27, -h * 0.23); q.fillStyle = '#2b1603'; starPath(q, h * 0.075, h * 0.022, 4); q.fill(); q.restore(); }
  plate = { art: c, x: p.left - 15, y: space.top + (room - h) / 2 - 7, w: w + 30, h: h + 30 };
}

// ---- Drawing ----

const nodeAt = i => ({ x: cx, y: cy - R * (BANDS[i][0] + BANDS[i][1]) / 2 });
function drawCore(now) {
  const r = R * 0.205, z = r * (4.4 + flare * 3 + 0.16 * Math.sin(now * 2.1));
  g.fillStyle = '#05061a'; disc(g, cx, cy, R * 0.236); g.fill();
  g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.9; g.drawImage(fx.glowSprite('#ff9a2e'), cx - z / 2, cy - z / 2, z, z);
  for (let i = 0; i < 2; i++) { g.save(); g.translate(cx, cy); g.rotate((i ? -1 : 1) * now * 0.16 + i); g.globalAlpha = 0.28 + flare * 0.3; g.fillStyle = i ? '#ffd76a' : '#ff8f2e'; starPath(g, r * (1.32 + 0.1 * Math.sin(now * 3 + i) + flare * 0.5), r * 0.8, 14); g.fill(); g.restore(); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  const f = g.createRadialGradient(cx - r * 0.25, cy - r * 0.3, 0, cx, cy, r * 0.84); f.addColorStop(0, '#fffdf0'); f.addColorStop(0.4, '#ffe27a'); f.addColorStop(0.78, '#ffa51e'); f.addColorStop(1, '#d85a04'); g.fillStyle = f; disc(g, cx, cy, r * 0.84); g.fill();
  g.save(); disc(g, cx, cy, r * 0.84); g.clip(); g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 6; i++) { const a = now * 0.22 + i * 1.05, d = r * (0.3 + 0.28 * Math.sin(now * 0.5 + i * 2)); const s = r * 0.8; g.globalAlpha = 0.34; g.drawImage(fx.glowSprite('#ffe9a0'), cx + Math.cos(a) * d - s / 2, cy + Math.sin(a * 1.3) * d - s / 2, s, s); } g.restore(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.strokeStyle = metal(g, cx - r, cy - r, cx + r, cy + r, 'brass'); g.lineWidth = R * 0.013; disc(g, cx, cy, R * 0.236); g.stroke();
}

function drawBeam(now) {
  const top = cy - R * 1.08, x = cx, flick = 0.88 + 0.12 * Math.sin(now * 9), to = lerp(top, cy - R * 0.2, beam);
  // Lens housing
  const s = R * 0.115; g.save(); g.translate(x, top - s * 0.1); g.fillStyle = metal(g, -s, -s, s, s, 'brass'); g.beginPath(); g.moveTo(-s * 0.9, -s * 0.9); g.lineTo(s * 0.9, -s * 0.9); g.lineTo(s * 0.52, s * 0.9); g.lineTo(-s * 0.52, s * 0.9); g.closePath(); g.save(); g.shadowColor = 'rgba(0,0,10,.8)'; g.shadowBlur = 12; g.shadowOffsetY = 5; g.fill(); g.restore(); g.fillStyle = '#1c1005'; disc(g, 0, -s * 0.06, s * 0.58); g.fill();
  const l = g.createRadialGradient(-s * 0.16, -s * 0.24, 0, 0, 0, s * 0.56); l.addColorStop(0, '#ffffff'); l.addColorStop(0.4, '#a9c4ff'); l.addColorStop(1, '#2a45b4'); g.fillStyle = l; disc(g, 0, -s * 0.06, s * 0.48); g.fill(); g.restore();
  g.globalCompositeOperation = 'lighter';
  const z = R * (0.5 + lens * 0.5); g.globalAlpha = 0.75 + lens * 0.25; g.drawImage(fx.glowSprite('#9fb6ff'), x - z / 2, top - z / 2, z, z); g.globalAlpha = 1;
  for (const [w, a] of [[0.085, 0.1], [0.04, 0.2], [0.012, 0.75]]) { const b = g.createLinearGradient(0, top, 0, to); b.addColorStop(0, fx.rgba('#ffffff', a * flick)); b.addColorStop(0.3, fx.rgba(beamColor, a * flick)); b.addColorStop(1, fx.rgba(beamColor, a * 0.55 * flick)); g.fillStyle = b; g.fillRect(x - R * w / 2, top, R * w, to - top); }
  for (const ring of rings) if (ring.lit > 0.01) { const p = nodeAt(ring.i), q = R * (0.42 + ring.lit * 0.16) * (1 + 0.06 * Math.sin(now * 6 + ring.i)); g.globalAlpha = ring.lit * 0.5; g.drawImage(fx.glowSprite(ring.glow || '#dfe6ff'), p.x - q / 2, p.y - q / 2, q, q); g.globalAlpha = 1; }
  g.globalCompositeOperation = 'source-over';
  // The reading window over each ring
  for (const ring of rings) {
    const a = step(ring.i) / 2 * 0.94, o = R * ring.out * 0.997, n = R * ring.inn * 1.004, on = ring.lit;
    g.beginPath(); g.arc(cx, cy, o, -Math.PI / 2 - a, -Math.PI / 2 + a); g.arc(cx, cy, n, -Math.PI / 2 + a, -Math.PI / 2 - a, true); g.closePath();
    g.strokeStyle = on > 0.05 ? fx.rgba(ring.glow || '#ffffff', 0.5 + 0.5 * on) : 'rgba(223,230,255,.38)'; g.lineWidth = R * (0.006 + 0.007 * on); g.stroke();
    if (on < 0.05 || !ring.body) continue;                          // the chosen body swells under the glass
    const [down, up, text] = SEAT[ring.i], mid = (ring.out + ring.inn) / 2, k = 1 + 0.42 * on, z = R * ring.size * 0.86 * (ring.body === 'sun' ? 3.9 : 3) * k;
    g.drawImage(portraits[ring.body], cx - z / 2, cy - R * (mid - down * 0.9) - z / 2, z, z); writePay(g, cx, cy - R * (mid + up + 0.018 * on), R * text * k, ring.i, ring.pay, 1);
  }
}

let busy = false, auto = false, riser = null, turned = 0;
onFrame((dt, now) => {
  rings.forEach(ring => {
    const before = ring.rotor.angle; ring.rotor.idle = ring.held ? 0 : ring.dir * [0.045, 0.07, 0.11][ring.i]; ring.rotor.step(dt);
    const s = step(ring.i), passed = Math.floor(ring.rotor.angle / s) !== Math.floor(before / s);
    if (passed && ring.rotor.run) { const v = clamp(Math.abs(ring.rotor.omega) / 9); sound.noise({ dur: 0.014, vol: 0.05 + 0.1 * (1 - v), f: [1500, 2300, 3400][ring.i], q: 4, pan: [-0.3, 0.3, 0][ring.i] }); if (v < 0.25) sound.tone([330, 440, 587][ring.i], { type: 'triangle', dur: 0.03, vol: 0.05 }); }
    ring.lit = lerp(ring.lit, ring.held === 'lit' ? 1 : 0, 1 - Math.exp(-dt * 9));
  });
  const inner = rings[2].rotor, late = inner.run && turned === 2 ? clamp((inner.progress - 0.45) / 0.5) : 0;
  zoom = lerp(zoom, turbo() || calm() ? 0 : late, 1 - Math.exp(-dt * 3.2));
  beam = lerp(beam, beamTo, 1 - Math.exp(-dt * 8)); flare *= Math.exp(-dt * 1.6); lens = lerp(lens, inner.run ? 0.5 + 0.5 * Math.sin(now * 8) ** 2 : 0.1, 1 - Math.exp(-dt * 5));
  if (!back) return;
  g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
  if (plate) g.drawImage(plate.art, plate.x, plate.y, plate.w, plate.h);
  const z = 1 + zoom * 0.2; g.save(); g.translate(cx, cy - R * 0.55); g.scale(z, z); g.translate(-cx, -(cy - R * 0.55));
  for (const w of gears) { w.a += rings[w.ring].rotor.omega * w.sign * w.ratio * dt * 0.5; const s = w.r * 2.3; g.save(); g.translate(w.x, w.y); g.rotate(w.a); g.globalAlpha = 0.94; g.drawImage(w.art, -s / 2, -s / 2, s, s); g.restore(); }
  const m = R * 1.16; g.drawImage(back, cx - m, cy - m, m * 2, m * 2);
  const halo = g.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.5); halo.addColorStop(0, `rgba(255,190,90,${0.12 + flare * 0.3})`); halo.addColorStop(1, 'rgba(120,140,255,0)'); g.fillStyle = halo; disc(g, cx, cy, R * 1.5); g.fill();
  for (const ring of rings) {
    const o = R * ring.out, a = ring.rotor.angle, smear = Math.min(0.4, Math.abs(ring.rotor.omega) / 60) * Math.sign(ring.rotor.omega || 1), copies = Math.abs(smear) > 0.01 ? Math.min(7, 2 + Math.round(Math.abs(smear) * 40)) : 1;
    for (let i = 0; i < copies; i++) { g.save(); g.translate(cx, cy); g.rotate(a - smear * i / copies * 1.2); g.globalAlpha = 1 / (i + 1); g.drawImage(ring.face, -o, -o, o * 2, o * 2); g.restore(); }
  }
  g.globalAlpha = 1;
  // Sheen that stays put while the rings turn under it
  const gloss = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R); gloss.addColorStop(0, 'rgba(255,255,255,.15)'); gloss.addColorStop(0.32, 'rgba(255,255,255,0)'); gloss.addColorStop(0.7, 'rgba(0,0,20,.03)'); gloss.addColorStop(1, 'rgba(0,0,16,.42)'); g.fillStyle = gloss; disc(g, cx, cy, R * 0.96); g.fill();
  drawCore(now); drawBeam(now); g.restore();
  if (!calm() && Math.random() < dt * 1.5) { const a = rand(TAU); fx.emit('glow', { x: cx + Math.cos(a) * R * 0.17, y: cy + Math.sin(a) * R * 0.17, vx: Math.cos(a) * 30, vy: Math.sin(a) * 30, size: R * 0.07, life: 1.2, color: '#ffb547', alpha: 0.7 }); }
});

// ---------------------------------------------------------------------------
// Playing
// ---------------------------------------------------------------------------

const put = (i, html, cls = '') => { cells[i].innerHTML = html; cells[i].className = `${i === 3 ? 'sum ' : ''}${html ? 'in ' : ''}${cls}`; };
function clearReading() { cells.forEach((_, i) => put(i, '')); $$('#aligned li').forEach(li => li.classList.remove('close', 'hit')); $('.aligned').classList.remove('hunting'); rings.forEach(r => { r.held = false; r.body = null; }); }
const times = x => `${Math.round(x * 100) / 100}`;

async function play() {
  if (busy) { rings.forEach(r => r.rotor.hurry(3.2)); return; }
  if (bet.value > hud.shown) { stopAuto(); refused({ short: true }); return; }
  busy = true; bet.lock(true); lockSkies(true); hud.playing++; meter.clear(); meter.say(''); sound.press(); clearReading(); turned = 0;
  beamTo = 0.02; beamColor = '#dfe6ff'; scene.params = [0, 1, 0, 0];
  const staked = bet.value, quick = turbo(); hud.spend(staked); go.label('Skip ahead');
  rings.forEach(r => { r.rotor.omega = 0; });
  const r = await post('/api/play/orrery', { bet: staked, sky });
  if (!r.ok) { hud.playing--; hud.spend(-staked); stopAuto(); done(); refused(r); return; }
  sound.whoosh(true, 0.7); sound.tone(70, { dur: 0.5, vol: 0.28, to: 120 }); scene.energy = 0.3; sound.score.lift = 0.6;
  // The angle that brings the middle of the chosen house to twelve o'clock
  const ends = rings.map((ring, i) => ring.rotor.throw(-Math.PI / 2 - (r.stops[i] + 0.5) * step(i), { dir: ring.dir, turns: (quick ? [1, 1, 2] : [2, 3, 5])[i], ms: (quick ? [620, 980, 1380] : [2100, 3650, 5250])[i] + rand(-60, 60), push: 0.08, drag: 2.3 }));
  let product = 1, out = false;
  for (let i = 0; i < 3 && !out; i++) { await ends[i]; out = !settleRing(i, r); if (out) break; product *= r.pays[i]; if (i < 2) between(i, r, product); }
  riser?.stop(0.06); riser = null;
  await finish(r, staked, out);
  hud.playing--; hud.settle(r.state); announce(r.events);
  await wait(quick || auto ? 200 : 420); done();
  if (checkBroke()) stopAuto(); else if (auto) setTimeout(() => auto && !busy && play(), quick ? 120 : 460);
}

/** One ring has stopped. Returns false if it stopped on a dark house. */
function settleRing(i, r) {
  const ring = rings[i], body = r.bodies[i], p = nodeAt(i); turned = i + 1;
  sound.tone(92 - i * 8, { type: 'triangle', dur: 0.22, vol: 0.5, to: 40 }); sound.noise({ dur: 0.05, vol: 0.22, f: 1100, q: 1.2 });
  if (body === 'dark') {
    ring.held = 'dark'; beamTo = 0.14; beamColor = '#5a68a8'; put(0, badge('dark'), 'none'); scene.energy = 0; sound.score.lift = 0;
    sound.tone(174, { type: 'triangle', dur: 0.4, vol: 0.14, to: 110, wet: 0.3 }); rings.forEach(q => q.rotor.hurry(3.4)); return false;
  }
  Object.assign(ring, { held: 'lit', glow: GLOW[body], body, pay: r.pays[i] }); beamColor = i ? beamColor : GLOW[body]; beamTo = [0.3, 0.56, 1][i]; flare = 0.35 + i * 0.25;
  put(i, `${badge(body)}<b>${times(r.pays[i])}</b>`);
  [0, 7, 12].slice(0, i + 1).forEach((n, k) => sound.bell(440 * 2 ** ((n + (r.pays[i] > 1 ? 4 : 0)) / 12), { at: k * 0.05, dur: 1.2, vol: 0.13, ratio: 3.5, wet: 0.5 }));
  fx.ring(p.x, p.y, { end: R * (0.3 + 0.12 * i), width: 10, color: GLOW[body] }); fx.burst(p.x, p.y, { n: 16 + i * 8, kinds: ['star', 'spark'], colors: [GLOW[body], '#ffffff'], speed: [60, 340], g: 60 });
  fx.shake(0.08 + i * 0.05); pulse(0.35 + r.pays[i] * 0.1);
  return true;
}
/** What is still open while the next ring turns. */
function between(i, r, product) {
  const alike = i === 1 && r.bodies[0] === r.bodies[1], [, many] = NAMES[r.bodies[0]];
  if (i === 0) { meter.say(`${fmtX(product)} with two rings still turning`); return; }
  if (alike) {
    const li = $(`#aligned li[data-body="${r.bodies[0]}"]`); li.classList.add('close'); $('.aligned').classList.add('hunting');
    meter.say(`Two ${many} in line. A third pays ${fmtX(skies[sky].aligned[r.bodies[0]])}`);
  } else meter.say(`${fmtX(product)} and the inner ring is still turning`);
  if ((alike || product >= 2) && !turbo()) { riser = sound.riser(); scene.energy = 0.6; sound.score.lift = 1; }
}

async function finish(r, staked, out) {
  $('.aligned').classList.remove('hunting');
  if (out) { put(3, '0', 'flat'); meter.say('A dark house. Nothing to read.'); return; }
  const at = nodeAt(1); put(3, fmtX(r.pay), r.pay > 1 ? '' : 'flat'); flare = 1;
  if (r.aligned) { await alignment(r, staked); return; }
  if (r.pay > 1) {
    const size = clamp(r.pay / 6); if (r.pay >= 3) hitStop(60);
    meter.say(`${r.pays.map(times).join(' × ')}`); scene.energy = 0.5 + size * 0.5; pulse(0.7 + size * 0.3); sound.milestone(Math.round(r.pay) + 2); fx.shake(0.14 + size * 0.3);
    for (let i = 0; i < 3; i++) { const p = nodeAt(i); fx.burst(p.x, p.y, { n: 14 + 16 * size, kinds: ['star', 'glow', 'spark'], colors: [GLOW[r.bodies[i]], '#ffffff', '#ffcf7a'], speed: [90, 520], g: 120 }); }
    fx.ring(cx, cy, { size: R * 0.2, end: R * 1.2, width: 18, color: '#ffcf7a', life: 0.8 });
  } else meter.say('Your bet comes back');
  await celebrate({ payout: r.payout, stake: staked, from: at, quick: true });
}

async function alignment(r, staked) {
  const body = r.bodies[0], color = GLOW[body], big = r.pay >= 15;
  { const li = $(`#aligned li[data-body="${body}"]`); li.classList.remove('close'); li.classList.add('hit'); } hitStop(90); scene.params = [1, 1, 0, 0]; scene.energy = 1; pulse(1); flare = 1.6;
  sound.fanfare(big ? 3 : 1); sound.genie(); fx.shake(big ? 0.7 : 0.35); fx.flash('#ffe9b8', big ? 0.3 : 0.16, 500);
  const line = [0, 1, 2].map(nodeAt); for (let i = 0; i < 3; i++) { const p = line[i]; fx.ring(p.x, p.y, { end: R * 0.7, width: 20, color, life: 0.9 }); fx.burst(p.x, p.y, { n: 46, kinds: ['star', 'glow', 'spark'], colors: [color, '#ffffff', '#ffcf7a'], speed: [120, 760], g: 60, life: [0.6, 1.6] }); }
  for (let i = 0; i < 4; i++) setTimeout(() => { fx.bolt({ x: cx, y: cy - R * 1.08 }, { x: cx, y: cy }, { color, size: 4, life: 0.4, jag: 0.05 }); sound.scatter(i); }, i * 170);
  meter.say(`Three ${NAMES[body][1]} in line`); await wait(820);
  if (body === 'sun') await bigWin(r.payout, staked, { title: 'THREE SUNS', tier: 3, note: `Full alignment: ${fmtX(r.pay)}` });
  else if (big) await bigWin(r.payout, staked, { title: 'ALIGNMENT', tier: r.pay >= 40 ? 2 : 1, note: `Three ${NAMES[body][1]} in line: ${fmtX(r.pay)}` });
  if (big) await hud.earn(r.payout, line[1]); else await celebrate({ payout: r.payout, stake: staked, from: line[1], quick: true });
  scene.params = [0, 1, 0, 0];
}
function done() { busy = false; turned = 0; scene.energy = 0; sound.score.lift = 0; bet.lock(false); lockSkies(false); go.label('Turn', '', icon('orbit')); }

// ---- Controls ----

const lockSkies = on => $$('#skies button').forEach(b => { b.disabled = on; });
function stopAuto() { auto = false; autoLed.set(false); }
function setSky(v, first) {
  sky = v; prefs.set('sky', v); const s = skies[v];
  $$('#skies button').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.v === v)); b.lastElementChild.textContent = fmtX(skies[b.dataset.v].aligned.sun); });
  $('#sky-note').innerHTML = `Any planet keeps at least your bet. <b>${pct(1 - s.nothing, 0)}</b> of turns find one, <b>${pct(s.more, 0)}</b> pay more.`;
  $('#aligned').replaceChildren(...byPrize(s).map(([b, p]) => el('li', { 'data-body': b, html: `<span>${badge(b).repeat(3)}</span><b>${fmtX(p)}</b>` })));
  clearReading();
  if (first) return;
  // The rings are taken out and a new set dropped in, one after another
  sound.whoosh(true, 0.5);
  rings.forEach((ring, i) => setTimeout(() => { paintRing(ring); ring.rotor.angle += ring.dir * 0.4; sound.bell(520 * 2 ** (i / 4), { dur: 0.4, vol: 0.09, ratio: 2.7 }); fx.ring(cx, cy, { size: R * ring.inn, end: R * ring.out, width: 9, color: '#ffcf7a', life: 0.5 }); }, 90 + i * 120));
}

start(boot.world, { game: boot.game, onPress: play });
scene.fps = 45; scene.params = [0, 1, 0, 0];
toggle('Turbo', { on: turbo(), change: v => prefs.set('turbo', v), title: 'Faster rings' });
const autoLed = toggle('Auto', { change: v => { auto = v; if (v && !busy) play(); }, title: 'Keep turning' });
$$('#skies button').forEach(b => b.addEventListener('click', () => { if (busy || b.dataset.v === sky) return; setSky(b.dataset.v); }));
await Promise.all([document.fonts.load('40px "Lalezar Tabular"'), document.fonts.load('40px "Logo orrery"', 'The ORRERY')]);
setSky(sky, true); layout(); done(); beamTo = 1;
new ResizeObserver(layout).observe($('#space')); addEventListener('resize', layout);
meter.say('Three rings. What lines up multiplies.');

setOdds('How The Orrery pays', () => `
  <p>The rings stop from the outside in. The three multipliers in the beam are multiplied together. If all three rings show the same body, its prize for three in line is paid instead. A dark house on the outer ring ends the turn.</p>
  ${Object.entries(skies).map(([name, s]) => `<div><h3>${name[0].toUpperCase() + name.slice(1)} sky, returns ${pct(s.return)}</h3>
    <table><tr><th>Body</th><th>Outer, of 20</th><th>Middle, of 14</th><th>Inner, of 10</th><th>Three in line</th><th>Chance</th></tr>${byPrize(s).map(([b]) => { const n = s.rings.map(r => r.filter(x => x === b).length); return `<tr><td>${NAMES[b][0]}</td>${n.map((c, i) => `<td>${c} at ${fmtX(s.pays[i][b])}</td>`).join('')}<td>${fmtX(s.aligned[b])}</td><td>${pct(n[0] * n[1] * n[2] / 2800)}</td></tr>`; }).join('')}<tr><td>Dark house</td><td>${s.rings[0].filter(x => x === 'dark').length} at 0</td><td></td><td></td><td></td><td></td></tr></table>
    <p>${pct(s.more)} of turns pay more than the bet, ${pct(s.even)} give it back and ${pct(s.nothing)} find a dark house.</p></div>`).join('')}`);
$('.triple').append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Odds`, style: 'right:18px;top:0' }));
