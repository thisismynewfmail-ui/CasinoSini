// Temple Climb. One tall canvas: every floor is a smaller copy of the one below, and
// the camera leans in as the explorer climbs, so each floor fills the stage in turn.
// The traps are set before the first step; the server says what each door was.
import { $, $$, boot, el, icon, fmt, fmtX2, pct, clamp, lerp, rand, pick, TAU, prefs, calm } from '../core/util.js';
import { onFrame, tween, wait, ease, Spring, hitStop } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, hud, bet, go, meter, toggle, celebrate, announce, refused, setOdds, openOdds, checkBroke, scene, pulse, post } from '../core/shell.js';

const { levels, floors: FLOORS, return: RETURN } = boot.rules;
const GLYPHS = ['Sun', 'Moon', 'Eye', 'Serpent'];
const Q = 0.93, DOOR = 0.56, HERO = 0.43;            // floor-to-floor shrink; door and explorer heights, in floors
const up = f => (1 - Q ** f) / (1 - Q);
const canvas = $('#temple'), g = canvas.getContext('2d'), stage = $('#climbing'), space = $('#space'), doorBox = $('#doors');
const idol = Object.assign(new Image(), { src: '/static/img/temple/idol.svg' });

let level = levels[prefs.get('temple')] ? prefs.get('temple') : 'medium';
let round = null, view = null, busy = false, ended = null;
const turbo = () => prefs.get('turbo'), quick = ms => (turbo() ? ms * 0.5 : ms);

// ---------------------------------------------------------------------------
// Stone, painted once per size and difficulty
// ---------------------------------------------------------------------------

let W, H, D, cx, top, tall, head = 0, Z0 = 0, hw, gap, dw, KX = 1, art = null;
const off = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const tint = (a, b, t, l = 1) => { const p = rgb(a), q = rgb(b); return `rgb(${p.map((v, i) => clamp(Math.round((v + (q[i] - v) * t) * l), 0, 255))})`; };
const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const soft = (() => { const cache = {}; return color => (cache[color] ??= (() => { const c = off(128, 128), q = c.getContext('2d'), r = q.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, fx.rgba(color, 0.85)); r.addColorStop(0.35, fx.rgba(color, 0.34)); r.addColorStop(1, fx.rgba(color, 0)); q.fillStyle = r; q.fillRect(0, 0, 128, 128); return c; })()); })();
const grain = (() => { const c = off(256, 256), q = c.getContext('2d'), r = seeded(77); for (let k = 0; k < 2600; k++) { const s = r() ** 3 * 22 + 1; q.fillStyle = r() < 0.5 ? `rgba(0,0,0,${r() * 0.16})` : `rgba(255,250,214,${r() * 0.11})`; q.beginPath(); q.ellipse(r() * 256, r() * 256, s, s * (0.3 + r() * 0.7), r() * 3, 0, TAU); q.fill(); } return c; })();

function layout() {
  const r = space.getBoundingClientRect(), o = stage.getBoundingClientRect(), phone = innerWidth <= 900;
  if (r.height < 120) return;
  W = innerWidth; H = innerHeight; D = Math.min(2, devicePixelRatio || 1);
  canvas.width = W * D; canvas.height = H * D;
  // On a phone the controls above the tower come and go, so measure from the stage, not the gap they leave
  head = phone ? 62 : 0; cx = r.left + r.width / 2; top = o.top + (phone ? 40 : 4); tall = o.bottom - top;
  const z = tall / (phone ? 2.7 : 2.5), n = levels[level].doors;
  hw = Math.min(1.7, (phone ? W / 2 + 4 : r.width / 2 + 24) / z); KX = phone ? 1.55 : 1.16;
  gap = Math.min(0.86, hw * (phone ? 1.86 : 1.78) / n); dw = Math.min(0.46, gap * 0.68);
  if (z !== Z0 || !art || art.key !== `${hw}${n}`) { Z0 = z; paint(`${hw}${n}`); }
}

function blocks(q, x0, y0, w, h, row, base, l, r, moss = 0) {
  q.save(); q.beginPath(); q.rect(x0, y0, w, h); q.clip();
  q.fillStyle = tint(base, '#000000', 0.72); q.fillRect(x0, y0, w, h);
  for (let y = y0; y < y0 + h; y += row) for (let x = x0 - r() * row * 1.8; x < x0 + w;) {
    const bw = row * (1.35 + r() * 1.5), e = row * 0.05, shade = l * (0.8 + r() * 0.36);
    q.fillStyle = tint(base, '#33502c', moss * r() * 0.8, shade); q.beginPath(); q.roundRect(x + e, y + e, bw - 2 * e, row - 2 * e, row * 0.13); q.fill();
    q.fillStyle = 'rgba(255,250,212,.16)'; q.fillRect(x + e * 2.4, y + e, bw - 4.8 * e, row * 0.09);
    q.fillStyle = 'rgba(0,0,0,.28)'; q.fillRect(x + e, y + row * 0.83, bw - 2 * e, row * 0.12);
    if (r() < 0.22) { q.strokeStyle = 'rgba(0,0,0,.34)'; q.lineWidth = row * 0.035; q.beginPath(); let a = x + bw * r(), b = y + e; q.moveTo(a, b); for (let k = 0; k < 4; k++) { a += (r() - 0.5) * row * 0.5; b += row * 0.24; q.lineTo(a, b); } q.stroke(); }
    x += bw;
  }
  q.globalCompositeOperation = 'overlay'; q.globalAlpha = 0.9; const p = q.createPattern(grain, 'repeat'); p.setTransform(new DOMMatrix([1 / Z0 / D * 1.6, 0, 0, 1 / Z0 / D * 1.6, r(), r()])); q.fillStyle = p; q.fillRect(x0, y0, w, h);
  q.restore();
}
/** Lines cut into stone: a dark groove with light catching its lower edge. */
function carve(q, w, path, ink = 'rgba(14,16,4,.72)') {
  q.lineWidth = w; q.lineCap = q.lineJoin = 'round';
  q.save(); q.translate(w * 0.28, w * 0.5); q.strokeStyle = 'rgba(255,250,210,.32)'; q.beginPath(); path(q); q.stroke(); q.restore();
  q.strokeStyle = ink; q.beginPath(); path(q); q.stroke();
}
const portal = (q, x, w, h) => { q.beginPath(); q.moveTo(x - w / 2, 0); q.lineTo(x - w * 0.43, -h * 0.94); q.quadraticCurveTo(x - w * 0.42, -h, x - w * 0.34, -h); q.lineTo(x + w * 0.34, -h); q.quadraticCurveTo(x + w * 0.42, -h, x + w * 0.43, -h * 0.94); q.lineTo(x + w / 2, 0); q.closePath(); };
function glyph(q, k, r) {
  if (k === 0) { q.moveTo(r * 0.46, 0); q.arc(0, 0, r * 0.46, 0, TAU); for (let i = 0; i < 12; i++) { const a = i * TAU / 12, l = i % 2 ? 0.84 : 1; q.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62); q.lineTo(Math.cos(a) * r * l, Math.sin(a) * r * l); } q.moveTo(-r * 0.15, -r * 0.05); q.lineTo(-r * 0.15, r * 0.02); q.moveTo(r * 0.15, -r * 0.05); q.lineTo(r * 0.15, r * 0.02); q.moveTo(-r * 0.16, r * 0.2); q.quadraticCurveTo(0, r * 0.3, r * 0.16, r * 0.2); }
  if (k === 1) { q.moveTo(r * 0.3, -r * 0.82); q.bezierCurveTo(-r * 1.1, -r * 0.9, -r * 1.1, r * 0.9, r * 0.3, r * 0.82); q.bezierCurveTo(-r * 0.36, r * 0.44, -r * 0.36, -r * 0.44, r * 0.3, -r * 0.82); q.moveTo(r * 0.62, -r * 0.2); q.lineTo(r * 0.62, r * 0.2); q.moveTo(r * 0.42, 0); q.lineTo(r * 0.82, 0); }
  if (k === 2) { q.moveTo(-r, 0); q.quadraticCurveTo(0, -r * 0.92, r, 0); q.quadraticCurveTo(0, r * 0.92, -r, 0); q.moveTo(r * 0.34, 0); q.arc(0, 0, r * 0.34, 0, TAU); q.moveTo(r * 0.08, 0); q.arc(0, 0, r * 0.08, 0, TAU); for (const s of [-0.55, 0, 0.55]) { q.moveTo(s * r, -r * (0.66 + 0.2 * (s === 0))); q.lineTo(s * r * 1.25, -r * (0.92 + 0.12 * (s === 0))); } }
  if (k === 3) { q.moveTo(r * 0.92, -r * 0.5); for (let i = 0; i <= 40; i++) { const a = i / 40 * 4.3 * Math.PI, d = r * (0.95 - i / 40 * 0.8); q.lineTo(Math.cos(a - 0.5) * d, Math.sin(a - 0.5) * d); } q.moveTo(r * 0.92, -r * 0.5); q.lineTo(r * 1.06, -r * 0.74); q.moveTo(r * 0.92, -r * 0.5); q.lineTo(r * 1.16, -r * 0.5); }
}
const STONE = i => tint('#6f7c52', '#a9854e', clamp(i / 6), lerp(0.86, 1.12, i / 9)).replace(/rgb\((\d+),(\d+),(\d+)\)/, (_, r, v, b) => `#${[r, v, b].map(n => (+n).toString(16).padStart(2, '0')).join('')}`);

function paint(key) {
  const z = Z0 * D, n = levels[level].doors, w = (hw * 2 + 0.7) * z;
  art = { key, z, floors: [], slabs: [], glows: [], ferns: [] };
  for (let i = 0; i < FLOORS; i++) {
    const c = off(w, 1.32 * z), q = c.getContext('2d'), r = seeded(i * 97 + 13), base = STONE(i), moss = clamp(1 - i / 5.5);
    q.translate(w / 2, 1.06 * z); q.scale(z, z);
    blocks(q, -hw, -1.0, hw * 2, 1.0, 0.125, base, 0.62, r, moss * 0.8);
    for (const s of [-1, 1]) {                                     // corner buttresses, each topped by a serpent's head
      q.save(); q.scale(s, 1); blocks(q, hw - 0.17, -0.86, 0.21, 0.86, 0.17, base, 0.9, r, moss);
      q.fillStyle = tint(base, '#ffffff', 0.12); q.beginPath(); q.moveTo(hw - 0.2, -0.86); q.lineTo(hw + 0.08, -0.86); q.quadraticCurveTo(hw + 0.2, -0.8, hw + 0.15, -0.7); q.lineTo(hw + 0.02, -0.68); q.lineTo(hw - 0.2, -0.72); q.fill();
      q.fillStyle = '#1b1606'; q.beginPath(); q.arc(hw + 0.05, -0.79, 0.022, 0, TAU); q.fill(); q.fillStyle = '#b6e03a'; q.beginPath(); q.arc(hw + 0.053, -0.793, 0.009, 0, TAU); q.fill(); carve(q, 0.012, p => { p.moveTo(hw - 0.02, -0.715); p.lineTo(hw + 0.14, -0.745); }); q.restore();
    }
    carve(q, 0.014, p => { for (let x = -hw + 0.24; x < hw - 0.3; x += 0.15) { p.moveTo(x, -0.70); p.lineTo(x, -0.785); p.lineTo(x + 0.1, -0.785); p.lineTo(x + 0.1, -0.73); p.lineTo(x + 0.05, -0.73); p.lineTo(x + 0.05, -0.755); } });
    const shade = q.createLinearGradient(0, -1, 0, 0); shade.addColorStop(0.12, 'rgba(2,6,2,.72)'); shade.addColorStop(0.42, 'rgba(2,6,2,.06)'); shade.addColorStop(1, 'rgba(2,6,2,.30)'); q.fillStyle = shade; q.fillRect(-hw, -1, hw * 2, 1);
    for (let d = 0; d < n; d++) {                                  // door frames
      const x = (d - (n - 1) / 2) * gap;
      q.save(); q.translate(x, 0);
      q.fillStyle = 'rgba(0,0,0,.45)'; portal(q, 0.02, dw + 0.17, DOOR + 0.085); q.fill();
      q.save(); portal(q, 0, dw + 0.15, DOOR + 0.08); q.clip(); blocks(q, -dw, -DOOR - 0.1, dw * 2, DOOR + 0.1, 0.105, base, 1.16, r, moss * 0.5); q.restore();
      q.fillStyle = tint(base, '#ffffff', 0.16, 1.05); q.beginPath(); q.roundRect(-dw / 2 - 0.1, -DOOR - 0.145, dw + 0.2, 0.085, 0.015); q.fill(); q.fillStyle = 'rgba(0,0,0,.3)'; q.fillRect(-dw / 2 - 0.1, -DOOR - 0.078, dw + 0.2, 0.018);
      carve(q, 0.011, p => { for (let k = -2; k <= 2; k++) { p.moveTo(k * dw * 0.2 - 0.022, -DOOR - 0.118); p.lineTo(k * dw * 0.2, -DOOR - 0.09); p.lineTo(k * dw * 0.2 + 0.022, -DOOR - 0.118); } });
      q.fillStyle = '#060803'; portal(q, 0, dw, DOOR); q.fill(); q.restore();
    }
    // The step you stand on, and the riser that carries the number
    const walk = q.createLinearGradient(0, -0.05, 0, 0.03); walk.addColorStop(0, tint(base, '#000000', 0.34)); walk.addColorStop(1, tint(base, '#ffffff', 0.14)); q.fillStyle = walk; q.beginPath(); q.moveTo(-hw - 0.02, -0.05); q.lineTo(hw + 0.02, -0.05); q.lineTo(hw + 0.09, 0.03); q.lineTo(-hw - 0.09, 0.03); q.fill();
    blocks(q, -hw - 0.09, 0.03, hw * 2 + 0.18, 0.19, 0.19, base, 0.92, r, moss * 0.9);
    q.fillStyle = 'rgba(255,252,220,.34)'; q.fillRect(-hw - 0.09, 0.03, hw * 2 + 0.18, 0.012);
    for (let k = 0; k < 26 * moss; k++) {                            // moss and creepers, thinning out with height
      const x = lerp(-hw - 0.06, hw + 0.06, r()), l = 0.03 + r() * 0.07; q.fillStyle = tint('#3f7a2c', '#7fbf3a', r(), 0.75); q.beginPath(); q.ellipse(x, 0.035, 0.02 + r() * 0.05, l * 0.55, 0, 0, TAU); q.fill();
    }
    for (let k = 0; k < 7 * moss; k++) {
      const d = Math.floor(r() * (n + 1)), x0 = clamp((d - n / 2) * gap + (r() - 0.5) * 0.1, -hw + 0.06, hw - 0.06), len = 0.25 + r() * 0.5;
      q.strokeStyle = '#2f5a22'; q.lineWidth = 0.012; q.beginPath(); q.moveTo(x0, -0.84); for (let t = 0; t <= 1; t += 0.1) q.lineTo(x0 + Math.sin(t * 7 + k) * 0.02, -0.84 + t * len); q.stroke();
      for (let t = 0.05; t < 1; t += 0.09) { q.fillStyle = tint('#3d8a2e', '#a4dc4a', r(), 0.85); q.beginPath(); q.ellipse(x0 + Math.sin(t * 7 + k) * 0.02 + (r() - 0.5) * 0.05, -0.84 + t * len, 0.026, 0.013, r() * 3, 0, TAU); q.fill(); }
    }
    art.floors.push(c);
  }
  for (let k = 0; k < 4; k++) {                                      // door slabs and their carved signs
    const c = off((dw + 0.06) * z, (DOOR + 0.06) * z), q = c.getContext('2d'); q.scale(z, z); q.translate(dw / 2 + 0.03, DOOR + 0.03);
    blocks(q, -dw / 2 - 0.02, -DOOR - 0.02, dw + 0.04, DOOR + 0.04, 0.6, '#94875c', 0.94, seeded(k * 7 + 5));
    const r = Math.min(dw * 0.34, 0.15); q.save(); q.translate(0, -DOOR * 0.55); q.fillStyle = 'rgba(0,0,0,.20)'; q.beginPath(); q.arc(0, 0, r * 1.34, 0, TAU); q.fill(); carve(q, 0.012, p => { p.moveTo(r * 1.34, 0); p.arc(0, 0, r * 1.34, 0, TAU); }); carve(q, 0.019, p => glyph(p, k, r)); q.restore();
    carve(q, 0.012, p => { p.moveTo(-dw * 0.34, -0.05); p.lineTo(dw * 0.34, -0.05); p.moveTo(-dw * 0.3, -DOOR + 0.05); p.lineTo(dw * 0.3, -DOOR + 0.05); });
    art.slabs.push(c);
    const l = off(r * 4.4 * z, r * 4.4 * z), m = l.getContext('2d'); m.scale(z, z); m.translate(r * 2.2, r * 2.2); m.lineCap = m.lineJoin = 'round'; m.shadowColor = '#b6e03a'; m.shadowBlur = 0.07 * z; m.strokeStyle = '#eaffa6'; m.lineWidth = 0.021; for (let t = 0; t < 2; t++) { m.beginPath(); glyph(m, k, r); m.stroke(); }
    art.glows.push({ c: l, r });
  }
  // Summit: a shrine open to the sky
  { const c = off(w, 1.5 * z), q = c.getContext('2d'), r = seeded(991), base = '#c9a25c'; q.translate(w / 2, 1.26 * z); q.scale(z, z);
    for (const s of [-1, 1]) { q.save(); q.scale(s, 1); blocks(q, 0.5, -0.92, 0.17, 0.92, 0.15, base, 0.96, r); q.fillStyle = '#e8c987'; q.beginPath(); q.roundRect(0.46, -0.99, 0.25, 0.08, 0.015); q.fill(); q.beginPath(); q.roundRect(0.47, -0.04, 0.23, 0.05, 0.01); q.fill(); q.restore(); }
    q.fillStyle = '#d8b46a'; q.beginPath(); q.moveTo(-0.84, -0.98); q.lineTo(-0.66, -1.12); q.lineTo(0.66, -1.12); q.lineTo(0.84, -0.98); q.fill(); blocks(q, -0.58, -1.24, 1.16, 0.13, 0.13, base, 1.08, r); carve(q, 0.014, p => { for (let x = -0.6; x < 0.6; x += 0.13) { p.moveTo(x, -1.01); p.lineTo(x + 0.05, -1.08); p.lineTo(x + 0.1, -1.01); } });
    blocks(q, -0.25, -0.26, 0.5, 0.27, 0.09, base, 1.06, r); q.fillStyle = '#f0d596'; q.beginPath(); q.roundRect(-0.3, -0.3, 0.6, 0.06, 0.012); q.fill();
    const walk = q.createLinearGradient(0, -0.05, 0, 0.03); walk.addColorStop(0, '#8d6a34'); walk.addColorStop(1, '#f2dca4'); q.fillStyle = walk; q.globalCompositeOperation = 'destination-over'; q.beginPath(); q.moveTo(-hw, -0.05); q.lineTo(hw, -0.05); q.lineTo(hw + 0.09, 0.03); q.lineTo(-hw - 0.09, 0.03); q.fill(); q.globalCompositeOperation = 'source-over';
    blocks(q, -hw - 0.09, 0.03, hw * 2 + 0.18, 0.19, 0.19, base, 0.98, r); q.fillStyle = 'rgba(255,252,220,.4)'; q.fillRect(-hw - 0.09, 0.03, hw * 2 + 0.18, 0.012); art.summit = c; }
  // Plinth, with room for the name
  { const c = off(w * 1.24, 1.1 * z), q = c.getContext('2d'), r = seeded(313); q.translate(w * 0.62, 0); q.scale(z, z); blocks(q, -hw - 0.16, 0, hw * 2 + 0.32, 0.74, 0.19, STONE(0), 0.74, r, 0.9); blocks(q, -hw - 0.3, 0.7, hw * 2 + 0.6, 0.4, 0.2, STONE(0), 0.6, r, 1); q.fillStyle = 'rgba(255,252,220,.22)'; q.fillRect(-hw - 0.3, 0.7, hw * 2 + 0.6, 0.012); const s = q.createLinearGradient(0, 0, 0, 0.14); s.addColorStop(0, 'rgba(0,0,0,.6)'); s.addColorStop(1, 'rgba(0,0,0,0)'); q.fillStyle = s; q.fillRect(-hw - 0.16, 0, hw * 2 + 0.32, 0.14); art.plinth = c; }
  for (let v = 0; v < 3; v++) {                                      // undergrowth
    const s = 1.1 * z, c = off(s, s * 0.8), q = c.getContext('2d'), r = seeded(v * 31 + 7); q.translate(s / 2, s * 0.78); q.scale(s, s);
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k - 4.5) * 0.3 + (r() - 0.5) * 0.2, len = 0.36 + r() * 0.34, bend = (k - 4.5) * 0.07, lit = r(); q.strokeStyle = tint('#123d1c', '#2f7a2c', lit); q.lineWidth = 0.008;
      let px = 0, py = 0; for (let t = 0.06; t <= 1; t += 0.055) { const b = a + bend * t * 3, x = Math.cos(b) * len * t, y = Math.sin(b) * len * t + t * t * 0.1; q.beginPath(); q.moveTo(px, py); q.lineTo(x, y); q.stroke(); const ll = 0.11 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)); for (const side of [-1, 1]) { const e = b + side * 0.95; q.fillStyle = tint('#0c2f17', side < 0 ? '#4fa83a' : '#2a7330', 0.35 + lit * 0.65, 0.9); q.beginPath(); q.ellipse(x + Math.cos(e) * ll * 0.5, y + Math.sin(e) * ll * 0.5, ll * 0.56, 0.014, e, 0, TAU); q.fill(); } px = x; py = y; } }
    art.ferns.push(c);
  }
}

// ---------------------------------------------------------------------------
// State that moves
// ---------------------------------------------------------------------------

const cam = { f: new Spring(0, 46, 12.5), out: new Spring(1, 30, 10.5) };
let doors = [], lit = [], bits = [], trap = null, vine = null, hover = -1, crown = 0, birds = { x: 2, y: 0, t: 0 }, danger = 0;
const hat = { on: false };
const hero = { x: 0, y: 0, s: 1, face: 1, pose: 'idle', t: 0, spin: 0, alpha: 1, fall: null, torch: true };
const at = (f, x, y = 0) => ({ x: x * Q ** f, y: up(f) + y * Q ** f, s: Q ** f });
const doorX = d => (d - (levels[level].doors - 1) / 2) * gap;
const blank = () => { doors = Array.from({ length: FLOORS }, () => Array.from({ length: levels[level].doors }, () => ({ open: 0, want: 0, kind: '', hot: 0, shake: 0, mine: false }))); };

function frameNow() {
  const sc = Z0 / Q ** cam.f.value, so = (tall - head) / (W <= 900 ? 9 : 8.75), k = clamp(cam.out.value, -0.05, 1.05), S = Math.exp(lerp(Math.log(sc), Math.log(so), k));
  const mid = top + tall / 2, a = up(cam.f.value) + (tall * 0.235) / sc, b = (tall / 2 - 1.06 * so) / so, v = lerp(a, b, k);
  return { S, y0: mid + v * S, kx: lerp(1, KX, clamp(k)), k: clamp(k) };
}
let V = { S: 1, y0: 0, kx: 1, k: 1 };
const X = x => cx + x * V.S * V.kx, Y = y => V.y0 - y * V.S;
const onPage = (f, x, y) => { const p = at(f, x, y); return { x: X(p.x), y: Y(p.y) }; };
const heroAt = (dy = 0.5) => ({ x: X(hero.x), y: Y(hero.y + HERO * dy * hero.s) });

function bit(kind, o) { if (bits.length < 260) bits.push({ kind, x: 0, y: 0, vx: 0, vy: 0, g: 0, t: 0, life: 1, size: 0.05, rot: rand(TAU), vr: rand(-6, 6), color: '#8a7a50', ...o }); }
function rubble(f, x, y, n, o = {}) {
  const p = at(f, x, y), c = STONE(f);
  for (let i = calm() ? n * 0.4 : n; i > 0; i--) bit('chip', { x: p.x + rand(-1, 1) * (o.w ?? 0.15) * p.s, y: p.y + rand(-0.04, 0.04), vx: rand(-1, 1) * (o.v ?? 1), vy: rand(0.2, 1.5) * (o.v ?? 1), g: 4.2, life: rand(0.5, 1.1), size: rand(0.012, 0.045) * p.s, color: tint(c, '#000000', rand(0.1, 0.5)) });
  for (let i = calm() ? 1 : n / 4; i > 0; i--) bit('dust', { x: p.x + rand(-1, 1) * (o.w ?? 0.15) * p.s, y: p.y, vx: rand(-0.4, 0.4), vy: rand(0, 0.3), life: rand(0.6, 1.3), size: rand(0.16, 0.34) * p.s, color: '#b8b08a' });
}

// ---------------------------------------------------------------------------
// The explorer
// ---------------------------------------------------------------------------

const INK = '#170d07', C = { skin: '#eab488', hat: '#a1642f', band: '#3c2210', scarf: '#ff4b3e', shirt: '#f0e2b8', vest: '#7f5a2e', legs: '#66763e', boot: '#402615', bag: '#b9803c', hair: '#4a2a14' };
function posed(p, t) {
  const s = Math.sin, c = Math.cos, r = t * 15;
  switch (p) {
    case 'run': return { lean: 0.15, bob: -Math.abs(s(r)) * 0.03, legs: [[s(r) * 0.95, s(r) * 0.95 - 0.25 - 1.25 * Math.max(0, c(r))], [-s(r) * 0.95, -s(r) * 0.95 - 0.25 - 1.25 * Math.max(0, -c(r))]], arms: [[1.1, 2.5], [s(r) * 0.9, s(r) * 0.9 + 1.2]] };
    case 'jump': return { lean: 0.08, bob: 0, legs: [[1.05, -0.35], [-0.5, -1.35]], arms: [[2.3, 2.8], [-2.3, -2.7]] };
    case 'climb': return { lean: 0.02, bob: 0, legs: [[0.9 + s(r) * 0.5, -0.5], [0.9 - s(r) * 0.5, -0.5]], arms: [[2.7 + s(r) * 0.3, 2.9], [2.7 - s(r) * 0.3, 2.9]] };
    case 'fall': return { lean: 0, bob: 0, legs: [[0.9 + s(t * 21) * 0.5, 0.2], [-0.9 + s(t * 17) * 0.5, -0.3]], arms: [[2 + s(t * 24) * 0.7, 2.4], [-2 + s(t * 20) * 0.7, -2.4]] };
    case 'swing': return { lean: -0.1, bob: 0, legs: [[1.25, 0.75], [1.0, 0.45]], arms: [[3.0, 3.1], [3.2, 3.1]] };
    case 'cheer': return { lean: 0, bob: -Math.abs(s(t * 7)) * 0.08, legs: [[0.25, 0.05], [-0.25, -0.05]], arms: [[2.55, 2.95], [-2.55, -2.95]] };
    case 'brace': return { lean: -0.12 + s(t * 40) * 0.015, bob: 0.01, legs: [[0.4, 0.1], [-0.45, -0.2]], arms: [[1.4, 1.9], [1.1, 1.7]] };
    default: return { lean: 0.01, bob: s(t * 2.3) * 0.006, legs: [[0.1, 0.02], [-0.12, -0.04]], arms: [[0.85, 2.35 + s(t * 2.3) * 0.06], [-0.28, 0.25 + s(t * 2.3) * 0.05]] };
  }
}
function drawHero(now) {
  const o = hero; if (o.alpha <= 0.01) return;
  const h = HERO * o.s * V.S, x = X(o.x), y = Y(o.y), P = posed(o.pose, o.t);
  if (!o.fall) { g.globalAlpha = 0.45 * o.alpha; g.fillStyle = '#000'; g.beginPath(); g.ellipse(x, y + h * 0.01, h * 0.2, h * 0.035, 0, 0, TAU); g.fill(); }
  g.save(); g.globalAlpha = o.alpha; g.translate(x, y - h * 0.45); g.rotate(o.spin); g.translate(0, h * 0.45); g.scale(h * o.face, h);
  g.lineCap = g.lineJoin = 'round';
  const hip = [0, -0.35 + P.bob], neck = [P.lean * 0.9, -0.615 + P.bob], head = [P.lean * 1.15 + 0.02, -0.755 + P.bob], hands = [];
  const limb = (from, [a, b], l1, l2, w, color, tip, tw, ink) => {
    const kx = from[0] + Math.sin(a) * l1, ky = from[1] + Math.cos(a) * l1, ex = kx + Math.sin(b) * l2, ey = ky + Math.cos(b) * l2;
    g.strokeStyle = ink ? INK : color; g.lineWidth = w + (ink ? 0.045 : 0); g.beginPath(); g.moveTo(...from); g.lineTo(kx, ky); g.lineTo(ex, ey); g.stroke();
    g.fillStyle = ink ? INK : tip; g.beginPath(); g.ellipse(ex + (tw > 0.05 ? 0.02 : 0), ey, tw + (ink ? 0.023 : 0), tw * (tw > 0.05 ? 0.66 : 1) + (ink ? 0.023 : 0), 0, 0, TAU); g.fill();
    return [ex, ey];
  };
  const trail = o.fall ? -1 : o.pose === 'run' ? 1.5 : 0.75;
  for (const ink of [true, false]) {
    const k = ink ? 0.045 : 0, c = n => (ink ? INK : C[n]);
    limb([neck[0] - 0.02, neck[1] + 0.03], P.arms[1], 0.13, 0.13, 0.072, C.vest, C.skin, 0.038, ink);
    limb([hip[0] - 0.02, hip[1]], P.legs[1], 0.165, 0.155, 0.095, '#4f5d30', C.boot, 0.062, ink);
    g.strokeStyle = c('scarf'); g.lineWidth = 0.05 + k; g.beginPath(); g.moveTo(neck[0] - 0.03, neck[1] + 0.005); for (let i = 1; i <= 5; i++) g.lineTo(neck[0] - 0.03 - i * 0.052 * trail, neck[1] + 0.005 + i * 0.016 * (2 - trail) + Math.sin(now * 11 - i * 0.9) * 0.014 * i * 0.5); g.stroke();
    g.strokeStyle = c('vest'); g.lineWidth = 0.19 + k; g.beginPath(); g.moveTo(...hip); g.lineTo(neck[0], neck[1] + 0.06); g.stroke();
    if (!ink) { g.strokeStyle = C.shirt; g.lineWidth = 0.07; g.beginPath(); g.moveTo(hip[0] + 0.045, hip[1] - 0.02); g.lineTo(neck[0] + 0.045, neck[1] + 0.05); g.stroke(); g.strokeStyle = C.bag; g.lineWidth = 0.026; g.beginPath(); g.moveTo(neck[0] + 0.07, neck[1] + 0.02); g.lineTo(hip[0] - 0.09, hip[1] - 0.02); g.stroke(); }
    g.fillStyle = c('bag'); g.beginPath(); g.roundRect(hip[0] - 0.17 - k / 2, hip[1] - 0.08 - k / 2, 0.12 + k, 0.13 + k, 0.03); g.fill();
    limb([hip[0] + 0.02, hip[1]], P.legs[0], 0.165, 0.155, 0.1, C.legs, C.boot, 0.064, ink);
    g.fillStyle = c('skin'); g.beginPath(); g.ellipse(head[0], head[1], 0.112 + k / 2, 0.118 + k / 2, 0, 0, TAU); g.fill();
    if (!ink) { g.fillStyle = C.hair; g.beginPath(); g.ellipse(head[0] - 0.06, head[1] - 0.01, 0.06, 0.1, 0.2, 0, TAU); g.fill(); g.fillStyle = C.skin; g.beginPath(); g.ellipse(head[0] + 0.03, head[1] + 0.01, 0.085, 0.1, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(head[0] + 0.115, head[1] + 0.025, 0.024, 0.02, 0, 0, TAU); g.fill(); g.fillStyle = '#1a0e06'; g.beginPath(); g.ellipse(head[0] + 0.06, head[1] - 0.002, 0.015, o.pose === 'fall' ? 0.03 : 0.022, 0, 0, TAU); g.fill(); g.strokeStyle = '#8a4526'; g.lineWidth = 0.013; g.beginPath(); if (o.pose === 'fall') g.arc(head[0] + 0.07, head[1] + 0.065, 0.02, 0, TAU); else { g.moveTo(head[0] + 0.045, head[1] + 0.058); g.quadraticCurveTo(head[0] + 0.07, head[1] + 0.075, head[0] + 0.095, head[1] + 0.052); } g.stroke(); }
    if (!hat.on) topper(head[0], head[1] - 0.06, k, c);
    hands[0] = limb([neck[0] + 0.02, neck[1] + 0.035], P.arms[0], 0.13, 0.13, 0.076, C.shirt, C.skin, 0.042, ink);
  }
  if (o.torch && !o.fall && o.pose !== 'swing' && o.pose !== 'cheer') {
    const [hx, hy] = hands[0]; g.strokeStyle = INK; g.lineWidth = 0.05; g.beginPath(); g.moveTo(hx - 0.01, hy + 0.06); g.lineTo(hx + 0.035, hy - 0.13); g.stroke(); g.strokeStyle = '#8a5a2c'; g.lineWidth = 0.028; g.stroke();
    g.globalCompositeOperation = 'lighter'; const f = 0.9 + 0.14 * Math.sin(now * 23); g.drawImage(soft('#ff9a3c'), hx - 0.66, hy - 0.86, 1.4, 1.4); g.drawImage(fx.glowSprite('#ff9a2e'), hx - 0.085 * f, hy - 0.33 * f, 0.24, 0.27 * f);
  }
  if (o.pose === 'cheer' && idol.complete) { const [hx, hy] = hands[0]; g.scale(o.face, 1); g.globalCompositeOperation = 'lighter'; g.drawImage(soft('#ffc940'), -0.8, hy - 0.95, 1.6, 1.6); g.globalCompositeOperation = 'source-over'; g.drawImage(idol, -0.22, hy - 0.4, 0.44, 0.44); }
  g.restore(); g.globalAlpha = 1;
}
function topper(x, y, k, c) {
  g.fillStyle = c('hat'); g.beginPath(); g.ellipse(x + 0.01, y, 0.2 + k / 2, 0.036 + k / 2, -0.06, 0, TAU); g.fill();
  g.beginPath(); g.moveTo(x - 0.12 - k / 2, y); g.quadraticCurveTo(x - 0.12 - k / 2, y - 0.14 - k / 2, x - 0.03, y - 0.135 - k / 2); g.quadraticCurveTo(x + 0.01, y - 0.11 - k / 2, x + 0.05, y - 0.14 - k / 2); g.quadraticCurveTo(x + 0.13 + k / 2, y - 0.13 - k / 2, x + 0.13 + k / 2, y); g.fill();
  if (!k) { g.strokeStyle = C.band; g.lineWidth = 0.03; g.beginPath(); g.moveTo(x - 0.113, y - 0.022); g.quadraticCurveTo(x, y - 0.008, x + 0.122, y - 0.022); g.stroke(); }
}

// ---------------------------------------------------------------------------
// Drawing the climb
// ---------------------------------------------------------------------------

function torch(x, y, u, on, now, seed) {
  g.strokeStyle = '#120d05'; g.lineWidth = u * 0.034; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y + u * 0.1); g.lineTo(x, y); g.stroke();
  g.strokeStyle = '#7a5a2c'; g.lineWidth = u * 0.02; g.stroke(); g.fillStyle = '#4b3a1c'; g.beginPath(); g.moveTo(x - u * 0.035, y - u * 0.012); g.lineTo(x + u * 0.035, y - u * 0.012); g.lineTo(x + u * 0.018, y + u * 0.03); g.lineTo(x - u * 0.018, y + u * 0.03); g.fill();
  if (on < 0.02) return;
  const f = 0.86 + 0.1 * Math.sin(now * 13 + seed * 7) + 0.06 * Math.sin(now * 29 + seed * 3), sway = Math.sin(now * 7 + seed * 5) * u * 0.012;
  g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.62 * on * f; const z = u * 1.05; g.drawImage(soft('#ff8a2e'), x - z / 2, y - z / 2 - u * 0.06, z, z);
  for (const [w, h, c, a] of [[0.046, 0.19, '#ff6a1e', 0.9], [0.032, 0.135, '#ffb52e', 1], [0.018, 0.075, '#fff3b0', 1]]) { g.globalAlpha = a * on; g.fillStyle = c; g.beginPath(); g.moveTo(x - u * w, y - u * 0.015); g.quadraticCurveTo(x - u * w * 1.35, y - u * h * 0.45, x + sway, y - u * h * f * (0.5 + on * 0.5)); g.quadraticCurveTo(x + u * w * 1.35, y - u * h * 0.45, x + u * w, y - u * 0.015); g.quadraticCurveTo(x, y + u * 0.025, x - u * w, y - u * 0.015); g.fill(); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}

function drawFloor(i, now) {
  const u = Q ** i * V.S, yb = Y(up(i)); if (yb < -u * 0.3 || yb - u * 1.1 > H + 20) return;
  const b = art.floors[i], k = u / art.z, w = b.width * k * V.kx, h = b.height * k, n = levels[level].doors, on = lit[i];
  g.drawImage(b, cx - w / 2, yb - 1.06 * u, w, h);
  const dark = 1 - on; if (dark > 0.03) { g.fillStyle = `rgba(3,8,6,${0.5 * dark})`; const ww = (hw * 2 + 0.18) * u * V.kx; g.fillRect(cx - ww / 2, yb - u, ww, u * 1.22); }
  doors[i].forEach((d, j) => {
    const x = cx + doorX(j) * u * V.kx, W2 = dw * u * V.kx, H2 = DOOR * u, sx = d.shake ? Math.sin(now * 70 + j) * u * 0.006 * d.shake : 0;
    if (d.open > 0.004) {
      g.save(); g.translate(x, yb); portal(g, 0, W2, H2); g.clip();
      if (d.kind === 'trap') { const r = g.createRadialGradient(0, -H2 * 0.5, 0, 0, -H2 * 0.5, H2 * 0.75); r.addColorStop(0, '#8e1a0c'); r.addColorStop(1, '#150302'); g.fillStyle = r; g.fillRect(-W2, -H2, W2 * 2, H2); skull(0, -H2 * 0.52, Math.min(W2, H2) * 0.3, d.hit ? '#ffd0b0' : '#c9684a'); }
      else if (d.kind) { const r = g.createRadialGradient(0, -H2 * 0.42, 0, 0, -H2 * 0.42, H2 * 0.8); r.addColorStop(0, '#fffbe0'); r.addColorStop(0.35, '#ffcf52'); r.addColorStop(1, '#8a4506'); g.fillStyle = r; g.fillRect(-W2, -H2, W2 * 2, H2); g.fillStyle = 'rgba(120,62,4,.5)'; for (let s = 0; s < 5; s++) g.fillRect(-W2 * (0.42 - s * 0.05), -H2 * (0.02 + s * 0.1), W2 * (0.84 - s * 0.1), H2 * 0.035); }
      else { g.fillStyle = '#050603'; g.fillRect(-W2, -H2, W2 * 2, H2); }
      g.restore();
    }
    if (d.open < 0.985) {
      g.save(); g.translate(x + sx, yb); portal(g, 0, W2, H2); g.clip(); const s = art.slabs[j % 4], sw = s.width * k * V.kx, sh = s.height * k; g.drawImage(s, -sw / 2, -sh + 0.03 * u - d.open * H2, sw, sh);
      const sh2 = g.createLinearGradient(0, -H2, 0, -H2 * 0.55); sh2.addColorStop(0, 'rgba(0,0,0,.6)'); sh2.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sh2; g.fillRect(-W2, -H2, W2 * 2, H2 * 0.5);
      if (d.hot > 0.02) { const { c, r } = art.glows[j % 4], z = c.width * k; g.globalCompositeOperation = 'lighter'; g.globalAlpha = d.hot; g.drawImage(c, -z / 2 * V.kx, -H2 * 0.55 - z / 2 - d.open * H2, z * V.kx, z); g.globalAlpha = 1; }
      g.restore();
    }
    if (d.open > 0.05 && d.kind === 'safe') { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.5 * d.open * (d.mine ? 1 : 0.5); const z = u * 1.15; g.drawImage(soft('#ffc040'), x - z / 2 * V.kx, yb - H2 * 0.45 - z / 2, z * V.kx, z); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
    if (d.mine && d.open > 0.3) { g.strokeStyle = d.hit ? '#ff6a4a' : '#d9ff6a'; g.globalAlpha = d.open; g.lineWidth = Math.max(1.5, u * 0.018); g.save(); g.translate(x, yb); portal(g, 0, W2 * 1.03, H2 * 1.01); g.stroke(); g.restore(); g.globalAlpha = 1; }
  });
  for (let j = 0; j <= n; j++) torch(cx + clamp((j - n / 2) * gap, -hw + 0.1, hw - 0.1) * u * V.kx, yb - 0.4 * u, u, on, now, i * 5 + j);
}
function skull(x, y, r, color) { g.fillStyle = color; g.beginPath(); g.arc(x, y - r * 0.15, r * 0.72, 0, TAU); g.roundRect(x - r * 0.4, y + r * 0.2, r * 0.8, r * 0.55, r * 0.12); g.fill(); g.fillStyle = '#150302'; for (const s of [-1, 1]) { g.beginPath(); g.arc(x + s * r * 0.28, y - r * 0.1, r * 0.19, 0, TAU); g.fill(); } for (let i = -1; i <= 1; i++) g.fillRect(x + i * r * 0.22 - r * 0.03, y + r * 0.45, r * 0.06, r * 0.3); }

/** The pay carved into a step: dark until you stand on it, then it burns. */
function number(i, now) {
  const u = Q ** i * V.S, y = Y(up(i)) + u * 0.128; if (y < -20 || y > H + 20) return;
  const floor = view ? view.floor : ended ? ended.floor : -1, here = i <= floor, next = view && i === floor + 1, text = fmtX2(levels[level].ladder[i - 1]);
  g.font = `${u * lerp(0.165, 0.2, V.k)}px "Lalezar Tabular"`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (here || next) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = here ? 0.55 : 0.28 + 0.16 * Math.sin(now * 5); const z = u * 1.3; g.drawImage(soft(here ? '#b6e03a' : '#ffb84a'), cx - z, y - z * 0.3, z * 2, z * 0.6); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  g.fillStyle = 'rgba(8,10,2,.8)'; g.fillText(text, cx, y - u * 0.009); g.fillStyle = 'rgba(255,252,220,.3)'; g.fillText(text, cx, y + u * 0.01);
  g.fillStyle = here ? '#f0ffb0' : next ? '#ffe2a0' : V.k > 0.5 ? '#e9e6bd' : '#3a3d22'; g.fillText(text, cx, y);
}

function drawTrap(now) {
  if (!trap) return;
  const { kind, f, x, dir, t } = trap, u = Q ** f * V.S, y0 = Y(up(f)), px = cx + x * u;
  if (kind === 'darts') for (let k = 0; k < 4; k++) {
    const side = k % 2 ? 1 : -1, p = clamp((t - 0.04 * k) / 0.17), y = y0 - u * (0.17 + 0.075 * k); if (p <= 0 || t > 0.6) continue;
    const dx = lerp(side * hw * 1.02, x + side * 0.05, p) * u + cx; g.save(); g.translate(dx, y); g.scale(-side, 1); g.globalAlpha = 1 - clamp((t - 0.3) / 0.3);
    g.strokeStyle = '#1a0e06'; g.lineWidth = u * 0.022; g.beginPath(); g.moveTo(-u * 0.2, 0); g.lineTo(0, 0); g.stroke(); g.strokeStyle = '#caa46a'; g.lineWidth = u * 0.012; g.stroke(); g.fillStyle = '#dfe8ef'; g.beginPath(); g.moveTo(u * 0.045, 0); g.lineTo(-u * 0.01, -u * 0.02); g.lineTo(-u * 0.01, u * 0.02); g.fill(); g.fillStyle = '#ff5a3c'; g.beginPath(); g.moveTo(-u * 0.2, 0); g.lineTo(-u * 0.25, -u * 0.03); g.lineTo(-u * 0.17, 0); g.lineTo(-u * 0.25, u * 0.03); g.fill(); g.restore(); g.globalAlpha = 1;
  }
  if (kind === 'spikes') { const h = ease.outBack(clamp(t / 0.09)) * 0.36 * (1 - clamp((t - 1.1) / 0.3)); for (let k = -3; k <= 3; k++) { const a = px + k * u * 0.075, hh = h * (1 - Math.abs(k) * 0.07), m = g.createLinearGradient(a - u * 0.03, 0, a + u * 0.03, 0); m.addColorStop(0, '#f4f8ff'); m.addColorStop(0.5, '#9fb0c4'); m.addColorStop(1, '#3d4756'); g.fillStyle = m; g.beginPath(); g.moveTo(a - u * 0.03, y0 + u * 0.01); g.lineTo(a, y0 - u * hh); g.lineTo(a + u * 0.03, y0 + u * 0.01); g.fill(); } }
  if (kind === 'boulder') {
    const grow = ease.outCubic(clamp(t / 0.28)), roll = Math.max(0, t - 0.24), r = u * lerp(0.12, 0.31, grow), dx = dir * (roll * 1.5 + roll * roll * 2.4), edge = hw + 0.05, fall = Math.max(0, Math.abs(x + dx) - edge), bx = cx + (x + dx) * u, by = y0 - r + u * 0.02 + fall * fall * u * 2.2;
    g.save(); g.translate(bx, by); g.rotate(dx / 0.31); const m = g.createRadialGradient(-r * 0.3, -r * 0.4, 0, 0, 0, r * 1.05); m.addColorStop(0, '#c8bd8c'); m.addColorStop(0.5, '#7d7450'); m.addColorStop(1, '#2c2916'); g.fillStyle = m; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); g.lineWidth = r * 0.06; g.strokeStyle = 'rgba(10,10,2,.55)'; g.beginPath(); g.moveTo(-r * 0.7, -r * 0.2); g.lineTo(-r * 0.1, r * 0.1); g.lineTo(r * 0.2, -r * 0.5); g.moveTo(-r * 0.1, r * 0.1); g.lineTo(r * 0.1, r * 0.75); g.moveTo(r * 0.5, r * 0.3); g.lineTo(r * 0.8, r * 0.05); g.stroke(); g.restore();
    if (Math.random() < 0.6) rubble(f, clamp(x + dx, -hw, hw), 0.02, 2, { v: 0.6 });
  }
  if (kind === 'hole') { const o = clamp(t / 0.14); g.fillStyle = '#040602'; g.beginPath(); const n = 12; for (let i = 0; i <= n; i++) g.lineTo(px + lerp(-0.27, 0.27, i / n) * u, y0 - u * 0.05 + (i % 2) * u * 0.02); for (let i = n; i >= 0; i--) g.lineTo(px + lerp(-0.24, 0.24, i / n) * u, y0 + u * (0.05 + 0.15 * o) - (i % 2) * u * 0.035); g.fill(); }
}

function draw(now) {
  g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
  if (!art) return;
  V = frameNow();
  const S = V.S;
  if (V.k > 0.2 && birds.t > 0) { g.strokeStyle = `rgba(8,20,14,${0.8 * V.k})`; g.lineWidth = 2.2; g.lineCap = 'round'; for (let b = 0; b < 5; b++) { const x = cx + (birds.x + (b % 3) * 0.05 + b * 0.018) * W * 0.6, y = top + tall * (0.16 + birds.y + Math.abs(b - 2) * 0.016), w = 8 + b % 2 * 2, fl = Math.sin(now * 9 + b) * 4; g.beginPath(); g.moveTo(x - w, y - fl); g.quadraticCurveTo(x - w * 0.4, y - 2, x, y); g.quadraticCurveTo(x + w * 0.4, y - 2, x + w, y - fl); g.stroke(); } }
  // Light pouring from the summit
  { const s = at(9, 0, 0.5), x = X(s.x), y = Y(s.y), u = s.s * S, p = 0.55 + 0.1 * Math.sin(now * 1.3) + crown; g.save(); g.globalCompositeOperation = 'lighter'; const b = g.createLinearGradient(0, y - u * 9, 0, y + u * 0.3); b.addColorStop(0, 'rgba(255,214,110,0)'); b.addColorStop(1, `rgba(255,214,110,${0.34 * p})`); g.fillStyle = b; g.beginPath(); g.moveTo(x - u * 0.3, y + u * 0.3); g.lineTo(x - u * (0.75 + crown), y - u * 9); g.lineTo(x + u * (0.75 + crown), y - u * 9); g.lineTo(x + u * 0.3, y + u * 0.3); g.fill(); const z = u * (4 + crown * 3); g.globalAlpha = Math.min(1, p); g.drawImage(soft('#ffc040'), x - z / 2, y - z / 2, z, z); g.restore(); }
  const q = art.plinth, k = S / art.z, pw = q.width * k * V.kx; g.drawImage(q, cx - pw / 2, Y(0) + 0.2 * S, pw, q.height * k);
  for (let i = 0; i < FLOORS; i++) { drawFloor(i, now); if (i) number(i, now); }
  { const u = Q ** 9 * S, y = Y(up(9)), c = art.summit, kk = u / art.z, w = c.width * kk * V.kx; if (y > -u) { g.drawImage(c, cx - w / 2, y - 1.26 * u, w, c.height * kk); number(9, now); if (hero.pose !== 'cheer' && idol.complete) { const z = u * 0.56, b = Math.sin(now * 1.7) * u * 0.012; g.drawImage(idol, cx - z / 2, y - u * 0.3 - z * 0.92 + b, z, z); } } }
  title(now);
  drawTrap(now);
  if (vine) { const p = heroAt(1.02); g.strokeStyle = '#17300f'; g.lineWidth = S * hero.s * 0.03; g.beginPath(); g.moveTo(cx + vine.x * S, Y(vine.y)); g.lineTo(p.x, p.y); g.stroke(); g.strokeStyle = '#5f9a34'; g.lineWidth = S * hero.s * 0.016; g.stroke(); }
  for (const b of bits) {
    const a = 1 - b.t / b.life, x = X(b.x), y = Y(b.y), s = b.size * S;
    if (b.kind === 'dust') { g.globalAlpha = 0.34 * a; const z = s * (1 + (1 - a) * 1.8); g.drawImage(soft(b.color), x - z / 2, y - z / 2, z, z); }
    else { g.globalAlpha = Math.min(1, a * 2); g.save(); g.translate(x, y); g.rotate(b.rot); g.fillStyle = b.color; if (b.kind === 'leaf') { g.beginPath(); g.ellipse(0, 0, s, s * 0.4, 0, 0, TAU); g.fill(); } else { g.beginPath(); g.moveTo(-s, -s * 0.6); g.lineTo(s * 0.7, -s); g.lineTo(s, s * 0.5); g.lineTo(-s * 0.4, s * 0.9); g.fill(); } g.restore(); }
  }
  g.globalAlpha = 1;
  drawHero(now);
  if (hat.on) { const c = n => C[n]; g.save(); g.translate(X(hat.x), Y(hat.y)); g.rotate(hat.r); const h = HERO * hat.s * S; g.scale(h, h); topper(0, 0, 0.045, () => INK); topper(0, 0, 0, c); g.restore(); }
  // Mist half way, and the undergrowth you leave behind
  if (!calm()) for (let i = 0; i < 7; i++) { const h = 2.3 + i * 0.66, y = Y(h), u = S * (1.1 + i * 0.06); if (y < -u || y > H + u) continue; const x = cx + Math.sin(now * 0.07 * (1 + i % 3) + i * 2.1) * W * 0.34; g.globalAlpha = 0.13 + 0.05 * Math.sin(now * 0.5 + i); g.drawImage(soft('#dff3e6'), x - u * 1.9, y - u * 0.42, u * 3.8, u * 0.84); }
  g.globalAlpha = 1;
  for (let i = 0; i < 7; i++) { const side = i % 2 ? 1 : -1, c = art.ferns[i % 3], s = S * lerp(1.05, 1.7, V.k) * (0.8 + (i * 37 % 10) * 0.05), x = cx + side * (hw * V.kx + 0.12 + (i >> 1) * 0.42) * S * 0.98 + Math.sin(now * 0.8 + i) * 2, y = Y(0) + S * lerp(0.9, 1.12, V.k) + (i % 3) * 6; if (y - s > H + 40) continue; g.save(); g.translate(x, y); g.scale(side, 1); g.rotate(Math.sin(now * 0.7 + i * 1.3) * 0.02); g.drawImage(c, -s / 2, -s * 0.78, s, s * 0.8); g.restore(); }
  const foot = g.createLinearGradient(0, top + tall - 70, 0, top + tall + 60); foot.addColorStop(0, 'rgba(3,8,5,0)'); foot.addColorStop(1, 'rgba(3,8,5,.9)'); g.fillStyle = foot; g.fillRect(0, top + tall - 70, W, H);
}

function title(now) {
  const S = V.S, y = Y(0) + S * lerp(0.47, 0.5, V.k), w = (hw * 2 + 0.1) * S * V.kx; if (y > H + S) return;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `100px "Logo temple"`; const size = Math.min(Math.min(w, W * 0.97) * 0.94 / g.measureText('Temple Climb').width * 100, S * 0.46); g.font = `${size}px "Logo temple"`;
  const glow = 0.5 + 0.14 * Math.sin(now * 1.6); g.globalCompositeOperation = 'lighter'; g.globalAlpha = glow * 0.55; g.drawImage(soft('#b6e03a'), cx - w * 0.56, y - size * 1.1, w * 1.12, size * 2.2); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgba(5,8,0,.85)'; g.fillText('Temple Climb', cx, y - size * 0.045); g.fillStyle = 'rgba(255,255,220,.35)'; g.fillText('Temple Climb', cx, y + size * 0.04);
  const ink = g.createLinearGradient(0, y - size * 0.4, 0, y + size * 0.4); ink.addColorStop(0, '#f6ffc8'); ink.addColorStop(1, '#a6d52c'); g.fillStyle = ink; g.fillText('Temple Climb', cx, y);
}

// ---------------------------------------------------------------------------
// Every frame
// ---------------------------------------------------------------------------

let strideAt = 0;
onFrame((dt, now) => {
  const climbing = !!view, floor = view ? view.floor : 0;
  cam.f.step(dt); cam.out.step(dt);
  hero.t += dt;
  if (hero.fall) { const o = hero.fall; o.vy -= 5.2 * dt; hero.x += o.vx * dt; hero.y += o.vy * dt; hero.spin += o.w * dt; }
  if (hat.on) { hat.vy += (-0.34 - hat.vy) * (1 - Math.exp(-dt * 2.6)); hat.y += hat.vy * dt; hat.x += (hat.vx + Math.sin(now * 3.4) * 0.34) * dt; hat.r = Math.sin(now * 3.4) * 0.4; }
  if (trap) trap.t += dt;
  for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t >= b.life) { bits[i] = bits[bits.length - 1]; bits.pop(); continue; } b.vy -= b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.vr * dt; if (b.kind === 'leaf') b.x += Math.sin(now * 2 + b.rot) * 0.1 * dt; }
  doors.forEach((row, f) => row.forEach((d, j) => {
    if (d.wait > 0) d.wait -= dt; else d.open = lerp(d.open, d.want, 1 - Math.exp(-dt * (d.want ? 11 : 16)));
    d.hot = lerp(d.hot, climbing && f === floor && !busy ? (j === hover ? 1 : 0.16 + 0.1 * Math.sin(now * 3 + j * 1.4)) : d.shake ? 1 : 0, 1 - Math.exp(-dt * 12));
  }));
  for (let i = 0; i < FLOORS; i++) lit[i] = lerp(lit[i] ?? 1, !climbing || i <= floor ? 1 : 0.07, 1 - Math.exp(-dt * (climbing && i > floor ? 5 : 7)));
  crown = lerp(crown, hero.pose === 'cheer' ? 1.3 : 0, 1 - Math.exp(-dt * 3));
  danger = lerp(danger, trap ? 1 : 0, 1 - Math.exp(-dt * 6));
  if (!calm()) {
    birds.t -= dt; birds.x += dt * 0.13; if (birds.t < -6) birds = { x: -1.1, y: rand(0.16), t: 18 };
    if (Math.random() < dt * 1.5) bit('leaf', { x: rand(-2.4, 2.4) * (1 + cam.out.value), y: up(cam.f.value) + rand(0.4, 2.2) * (1 + cam.out.value * 2), vx: rand(-0.16, 0.06), vy: -0.16, g: 0, life: 4, size: rand(0.02, 0.035) * (1 + cam.out.value), color: pick(['#6fae3a', '#a4cf4a', '#3f7a2c']), vr: 1.5 });
  }
  if (hero.pose === 'run' && (strideAt -= dt) < 0) { strideAt = 0.1; sound.noise({ dur: 0.04, vol: 0.09, f: rand(700, 1100), q: 1.2 }); bit('dust', { x: hero.x, y: hero.y + 0.02, vx: -hero.face * 0.3, vy: 0.1, life: 0.45, size: 0.12 * hero.s, color: '#c9c09a' }); }
  scene.snap = true;
  scene.params = [clamp(Math.max(0, cam.f.value) / 9) * (1 - clamp(cam.out.value)) + (ended?.summit ? clamp(cam.out.value) * 0.96 : 0), danger * 0.8, 0, 1];
  draw(now); placeDoors();
});

/** Invisible buttons over the live doors, so mouse, touch and keyboard all work. */
function placeDoors() {
  const on = view && !busy && round;
  doorBox.toggleAttribute('data-off', !on);
  if (!view || doorBox.children.length !== levels[level].doors) return;
  const o = stage.getBoundingClientRect(), u = Q ** view.floor * V.S, yb = Y(up(view.floor));
  [...doorBox.children].forEach((b, j) => { const w = Math.min(gap, dw + 0.22) * u * V.kx, h = (DOOR + 0.16) * u; b.style.width = `${w}px`; b.style.height = `${h}px`; b.style.transform = `translate(${cx + doorX(j) * u * V.kx - w / 2 - o.left}px,${yb - h - o.top}px)`; });
}
function makeDoors() {
  doorBox.replaceChildren(...levels[level].ladder.slice(0, levels[level].doors).map((_, j) => {
    const b = el('button', { 'data-keys': true, 'aria-label': `${GLYPHS[j]} door` });
    b.addEventListener('click', () => choose(j));
    for (const [t, v] of [['pointerenter', j], ['focus', j], ['pointerleave', -1], ['blur', -1]]) b.addEventListener(t, () => { if (v >= 0 && v !== hover && round && !busy) { sound.tone(300 + j * 60, { type: 'triangle', dur: 0.05, vol: 0.06 }); hero.face = Math.sign(doorX(j) * Q ** view.floor - hero.x) || hero.face; } hover = v; });
    return b;
  }));
}

// ---------------------------------------------------------------------------
// Moving the explorer
// ---------------------------------------------------------------------------

const stand = (f, x = 0) => Object.assign(hero, { ...at(f, x, 0.012), pose: 'idle', spin: 0, alpha: 1, fall: null, torch: true });
function run(f, x) { const a = hero.x, b = x * Q ** f, d = Math.abs(b - a) / Q ** f; if (d < 0.02) return Promise.resolve(); hero.face = Math.sign(b - a); hero.pose = 'run'; return tween(quick(clamp(90 + d * 330, 130, 520)), k => { hero.x = lerp(a, b, k); }, ease.linear).then(() => { hero.pose = 'idle'; }); }
function leap(to, lift, ms, pose = 'jump') { const a = { ...hero }; hero.pose = pose; return tween(ms, k => { hero.x = lerp(a.x, to.x, k); hero.y = lerp(a.y, to.y, k) + lift * 4 * k * (1 - k); hero.s = lerp(a.s, to.s, k); }, ease.linear); }

function ignite(f) {
  sound.noise({ dur: 0.5, vol: 0.16, f: 420, fTo: 1900, q: 0.7, attack: 0.05, wet: 0.3 }); sound.tone(58, { dur: 0.5, vol: 0.3, to: 44 });
  for (let j = 0; j <= levels[level].doors; j++) { const p = onPage(f, clamp((j - levels[level].doors / 2) * gap, -hw + 0.1, hw - 0.1), 0.45); setTimeout(() => fx.burst(p.x, p.y, { n: 6, kinds: ['spark', 'glow'], colors: ['#ffb52e', '#ff6a1e', '#fff3b0'], speed: [40, 210], g: -160, life: [0.25, 0.6], size: [1, 3] }), j * 50); }
  rubble(f, 0, 0.8, 14, { w: hw, v: 0.35 }); fx.shake(0.14);
}

// ---------------------------------------------------------------------------
// Playing
// ---------------------------------------------------------------------------

async function begin() {
  if (busy) return;
  if (bet.value > hud.shown) { refused({ short: true }); return; }
  busy = true; ended = null; sound.press(); sound.whoosh(true, 0.7);
  hud.playing++; hud.spend(bet.value); meter.clear(); meter.say('');
  go.enable(false); doors.forEach(r => r.forEach(d => Object.assign(d, { want: 0, mine: false, hit: false, wait: 0 }))); trap = null; vine = null; hat.on = false;
  stand(0); hero.pose = 'cheer'; hero.pose = 'idle'; camera(0);
  const r = await post('/api/play/temple/start', { bet: bet.value, level });
  if (!r.ok) { busy = false; hud.playing--; hud.spend(-bet.value); cam.out.target = 1; paintPanel(); if (r.open) resume(r.open); else refused(r); return; }
  await wait(quick(280)); blank(); arm(r); ignite(0);
  await wait(quick(240)); busy = false; paintPanel();
}
function camera(f) { const k = turbo() ? 2.1 : 1; Object.assign(cam.f, { target: f, k: 46 * k, c: 12.5 * Math.sqrt(k) }); Object.assign(cam.out, { target: 0, k: 30 * k, c: 10.5 * Math.sqrt(k) }); }
function arm(r) { round = r.round; view = r; stage.classList.add('live'); bet.lock(true); makeDoors(); meter.say(r.floor ? '' : 'Pick a door'); paintPanel(); }

async function choose(j) {
  if (!round || busy) return;
  const f = view.floor, d = doors[f][j], x = doorX(j);
  busy = true; hover = -1; go.enable(false); sound.click(); d.hot = 1;
  const asked = post('/api/play/temple/step', { round, door: j });
  await run(f, x);
  d.shake = 1; hero.pose = 'brace'; hero.face = 1;
  sound.noise({ dur: quick(0.5), vol: 0.26, type: 'lowpass', f: 260, fTo: 480, attack: 0.08 }); rubble(f, x, DOOR, 6, { w: dw / 2, v: 0.3 });
  const [r] = await Promise.all([asked, wait(quick(360))]);
  d.shake = 0;
  if (!r.ok) { hero.pose = 'idle'; busy = false; paintPanel(); refused(r); return; }
  d.mine = true; d.want = 1;
  if (r.over && r.hit != null) { await caught(f, j, r); return; }
  await climb(f, j, r);
}

async function climb(f, j, r) {
  const d = doors[f][j], x = doorX(j), p = onPage(f, x, DOOR * 0.5), n = f + 1;
  d.kind = 'safe'; d.open = 0.35;
  sound.bell(330 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19][f] / 12), { dur: 1, vol: 0.17, wet: 0.5 }); sound.bell(660 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19][f] / 12), { at: 0.07, dur: 1.1, vol: 0.11, ratio: 3.5, wet: 0.6 }); sound.noise({ dur: 0.22, vol: 0.2, type: 'lowpass', f: 900, fTo: 200 });
  fx.ring(p.x, p.y, { end: V.S * Q ** f * 0.55, width: 12, color: '#ffd76a' }); fx.burst(p.x, p.y, { n: 16 + f * 3, kinds: ['star', 'spark', 'glow'], colors: ['#ffd76a', '#fff6c8', '#b6e03a'], speed: [70, 360 + f * 26], g: 200 }); pulse(0.4 + f * 0.05);
  if (r.over) { view = { ...view, ...r, floor: n, pay: r.pay, payout: r.payout }; } else view = r;
  // In through the light, out on to the step above
  const inside = at(f, x, 0.03); hero.torch = false;
  await tween(quick(170), k => { hero.s = Q ** f * (1 - 0.2 * k); hero.y = lerp(at(f, 0, 0.012).y, inside.y + 0.05, k); hero.alpha = 1 - ease.inQuad(k); }, ease.linear);
  camera(n); paintPanel(); if (!r.over) meter.say(`${fmtX2(r.pay)} if you stop here`);
  await wait(quick(120));
  Object.assign(hero, at(f, x, 0.62), { alpha: 1, torch: true });
  await leap(at(n, x, 0.012), 0.34 * Q ** f, quick(330), 'climb');
  rubble(n, x, 0.02, 5, { v: 0.5 }); sound.noise({ dur: 0.08, vol: 0.2, f: 520, q: 0.9 }); hero.pose = 'idle';
  if (r.over) { await summit(r); return; }
  ignite(n); sound.score.lift = clamp(n / 8);
  await run(n, x * 0.25); hero.face = 1;
  busy = false; paintPanel();
}

const TRAPS = ['darts', 'spikes', 'boulder', 'hole'];
async function caught(f, j, r) {
  const d = doors[f][j], x = doorX(j), kind = TRAPS[(j + f + r.traps[f].length) % 4], s = Q ** f, dir = x > 0 || (!x && Math.random() < 0.5) ? 1 : -1;
  Object.assign(d, { kind: 'trap', hit: true, want: kind === 'boulder' ? 1 : 0.9 });
  hero.pose = 'brace'; hero.torch = false; sound.tone(160, { type: 'sawtooth', dur: 0.24, vol: 0.14, to: 70, lp: 800 });
  await wait(quick(150));
  trap = { kind, f, x, dir, t: 0 }; const c = onPage(f, x, 0.2);
  const hit = (vx, vy, w) => {
    hero.pose = 'fall'; hero.t = 0; hero.fall = { vx: vx * s, vy: vy * s, w }; Object.assign(hat, { on: true, x: hero.x, y: hero.y + HERO * 0.9 * s, s, vx: -vx * 0.16 * s, vy: 1.3 * s, r: 0 });
    hitStop(70); fx.shake(0.72); pulse(0.9); fx.flash('#ff7a3a', 0.24, 360); sound.boom(0.55); const p = heroAt(); fx.ring(p.x, p.y, { end: V.S * s * 0.9, width: 22, color: '#ffd9a0' }); fx.burst(p.x, p.y, { n: 26, kinds: ['spark', 'star'], colors: ['#fff3c4', '#ffb52e', '#ff6a3a'], speed: [120, 640], g: 500 });
  };
  if (kind === 'darts') { for (let k = 0; k < 4; k++) setTimeout(() => sound.noise({ dur: 0.1, vol: 0.2, type: 'highpass', f: 2600, fTo: 6000 }), k * 40); await wait(190); hit(-dir * 0.9, 1.3, -dir * 9); }
  if (kind === 'spikes') { sound.bell(1400, { dur: 0.3, vol: 0.12, ratio: 1.7, bright: 4 }); sound.noise({ dur: 0.14, vol: 0.3, type: 'highpass', f: 1800 }); await wait(60); rubble(f, x, 0, 10); hit(dir * 1.1, 2.5, dir * 8); }
  if (kind === 'boulder') { const roar = sound.hold((ctx, out, hiss) => { const n = ctx.createBufferSource(), b = ctx.createBiquadFilter(); n.buffer = hiss; n.loop = true; b.type = 'lowpass'; b.frequency.value = 170; n.connect(b).connect(out); return { nodes: [n], vol: 0.85 }; }); fx.shake(0.3); await wait(260); hit(dir * 2.3, 0.9, dir * 11); setTimeout(() => roar.stop(0.3), quick(700)); }
  if (kind === 'hole') { sound.noise({ dur: 0.7, vol: 0.4, type: 'lowpass', f: 900, fTo: 120 }); rubble(f, x, 0, 26, { w: 0.24, v: 0.7 }); fx.shake(0.35); await wait(110); hit(0.05 * dir, 0.5, 2.6 * dir); }
  meter.say(f ? `${{ darts: 'Darts', spikes: 'Spikes', boulder: 'A boulder', hole: 'The step gave way' }[kind]} on floor ${f + 1}` : { darts: 'Darts, right at the door', spikes: 'Spikes on the first floor', boulder: 'A boulder behind the first door', hole: 'The first step gave way' }[kind]);
  hud.playing--; hud.settle(r.state); announce(r.events);
  await wait(quick(820)); sound.noise({ dur: 0.3, vol: 0.2, type: 'lowpass', f: 300, fTo: 80 });
  await close(r);
}

async function bank(r) {
  const f = r.floor, s = Q ** f, dir = hero.x > 0 ? -1 : 1, from = { ...hero };
  sound.cheer(false); hero.face = dir; go.enable(false);
  const c = heroAt(); fx.ring(c.x, c.y, { end: 260, width: 16, color: '#35f39a' }); fx.burst(c.x, c.y, { n: 30, kinds: ['star', 'spark'], colors: ['#7dffc0', '#ffc940', '#ffffff'], speed: [100, 520], g: 260 });
  // Out on a vine, with the takings
  vine = { x: from.x + dir * 0.9 * s, y: from.y + 2.5 * s }; hero.pose = 'swing'; hero.torch = false; sound.whoosh(true, 0.7);
  const L = Math.hypot(vine.x - from.x, vine.y - from.y - HERO * s), a0 = Math.atan2(from.x - vine.x, vine.y - from.y - HERO * s);
  const swing = tween(quick(900), k => { const a = lerp(a0, -a0 * 2.9, k); hero.x = vine.x + Math.sin(a) * L; hero.y = vine.y - Math.cos(a) * L - HERO * s; hero.spin = -a * 0.8; }, ease.inOut);
  meter.say(`Banked floor ${f} at ${fmtX2(r.pay)}`);
  const paid = celebrate({ payout: r.payout, stake: r.bet, from: c, quick: true });
  await Promise.all([swing, paid]); hero.alpha = 0; vine = null;
  hud.playing--; hud.settle(r.state); announce(r.events);
  await close(r);
}

async function summit(r) {
  await run(FLOORS, 0); hero.face = 1; await wait(quick(120));
  hero.pose = 'cheer'; hero.t = 0; scene.energy = 0.9; pulse(1); sound.score.lift = 1;
  const c = heroAt(1.1); sound.fanfare(3); sound.genie(); fx.shake(0.5);
  for (let i = 0; i < 3; i++) setTimeout(() => fx.ring(c.x, c.y, { end: Math.max(W, H) * 0.6, width: 26, color: ['#ffd76a', '#fff6c8', '#b6e03a'][i], life: 1 }), i * 190);
  fx.burst(c.x, c.y, { n: 90, kinds: ['star', 'glow', 'spark'], colors: ['#ffd76a', '#ffffff', '#b6e03a'], speed: [120, 900], g: 220, life: [0.6, 1.6] }); fx.confetti(170);
  meter.say('The summit. The idol is yours.');
  await wait(1100); await celebrate({ payout: r.payout, stake: r.bet, from: c });
  hud.playing--; hud.settle(r.state); announce(r.events); scene.energy = 0;
  await close(r);
}

/** Pull back, throw every door open, and be ready for the next climb. */
async function close(r) {
  round = null; view = null; ended = r; trap = null; stage.classList.remove('live'); doorBox.replaceChildren(); sound.score.lift = 0;
  Object.assign(cam.out, { target: 1, k: 34, c: 11.5 }); cam.f.target = Math.max(0, r.floor);
  r.traps.forEach((row, f) => doors[f].forEach((d, j) => { d.kind = row.includes(j) ? 'trap' : 'safe'; d.mine = r.path[f] === j || (f === r.floor && r.hit === j); d.hit = f === r.floor && r.hit === j; d.want = 1; d.wait = 0.16 + f * 0.05; }));
  if (!r.summit) stand(0);
  bet.lock(false); busy = false; paintPanel();
  sound.noise({ dur: 0.6, vol: 0.12, type: 'lowpass', f: 300, fTo: 700 });
  checkBroke();
}

async function press() {
  if (busy) return;
  if (!round) { begin(); return; }
  if (!view.floor) return;
  busy = true; sound.press(); go.enable(false);
  const r = await post('/api/play/temple/cashout', { round });
  if (!r.ok) { busy = false; refused(r); paintPanel(); return; }
  bank(r);
}

// ---------------------------------------------------------------------------
// Readouts
// ---------------------------------------------------------------------------

function paintPanel() {
  const L = levels[level], safe = (L.doors - L.traps) / L.doors, floor = view?.floor ?? 0, next = L.ladder[floor];
  $$('#levels button').forEach(b => { const o = levels[b.dataset.v]; b.setAttribute('aria-pressed', String(b.dataset.v === level)); b.lastElementChild.textContent = fmtX2(o.ladder.at(-1)).replace('.00', ''); });
  $('#level-note').innerHTML = `<b>${L.doors - L.traps} of ${L.doors}</b> doors on every floor ${L.doors - L.traps > 1 ? 'are' : 'is'} safe. The summit pays <b>${fmtX2(L.ladder.at(-1))}</b>.`;
  $('#ahead').innerHTML = `<div><span>${view ? 'Next door is safe' : 'Each door is safe'}</span><b>${pct(safe, 0)}</b><div class="bar"><i style="--v:${safe}"></i></div></div>${next ? `<div class="top"><span>${view ? (floor + 1 === FLOORS ? 'The summit' : `Floor ${floor + 1}`) : 'First floor'} pays</span><b>${fmtX2(next)}</b></div>` : ''}`;
  if (round) {
    go.mode(floor > 0); go.enable(floor > 0 && !busy);
    go.label(floor ? 'Cash out' : 'Pick a door', floor ? `${icon('chip')}<span>${fmt(view.payout)}</span>` : '');
  } else { go.mode(false); go.enable(!busy); go.label('Climb', '', icon('temple')); }
}
function setLevel(v) {
  if (round || busy) return;
  level = v; prefs.set('temple', v); ended = null; blank(); layout(); stand(0); paintPanel(); sound.noise({ dur: 0.4, vol: 0.2, type: 'lowpass', f: 260, fTo: 500 }); fx.shake(0.12);
}
function resume(open) {
  hud.playing++; level = open.level; blank(); layout();
  open.path.forEach((j, f) => Object.assign(doors[f][j], { open: 1, want: 1, kind: 'safe', mine: true }));
  arm(open); stand(open.floor); cam.f.value = cam.f.target = open.floor; camera(open.floor); meter.say(open.floor ? `${fmtX2(open.pay)} if you stop here` : 'Pick a door'); paintPanel();
}

start(boot.world, { game: boot.game, onPress: press });
scene.fps = 60;
toggle('Turbo', { on: turbo(), change: v => prefs.set('turbo', v), title: 'Quicker steps' });
const any = el('button', { class: 'led', title: 'Take a random door', onclick: () => { if (!round) press(); else if (!busy) choose(Math.floor(rand(levels[level].doors))); } }, 'Random door');
$('#toggles').append(any);
$$('#levels button').forEach(b => b.addEventListener('click', () => { if (b.dataset.v !== level) setLevel(b.dataset.v); else sound.click(); }));
addEventListener('keydown', e => {
  const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!d || !round || e.target.closest('input, dialog')) return;
  e.preventDefault(); const list = [...doorBox.children], i = list.indexOf(document.activeElement);
  list[i < 0 ? (d > 0 ? 0 : list.length - 1) : clamp(i + d, 0, list.length - 1)]?.focus();
});
await Promise.all([document.fonts.load('40px "Logo temple"', 'Temple Climb'), document.fonts.load('40px "Lalezar Tabular"')]);
blank(); layout(); stand(0); paintPanel();
new ResizeObserver(layout).observe(space); addEventListener('resize', layout);
if (boot.open) resume(boot.open); else meter.say('Nine floors. One door on each.');

setOdds('How Temple Climb pays', () => `
  <p>Every floor has the same doors and the same number of traps, set for all nine floors before your first step. They are all opened when the climb ends.</p>
  <table><tr><th>${level[0].toUpperCase() + level.slice(1)}</th><th>Chance to get there</th><th>Pays</th></tr>${levels[level].ladder.map((m, i) => `<tr><td>${i === FLOORS - 1 ? 'Summit' : `Floor ${i + 1}`}</td><td>${pct(((levels[level].doors - levels[level].traps) / levels[level].doors) ** (i + 1))}</td><td>${fmtX2(m)}</td></tr>`).join('')}</table>
  <table><tr><th>Difficulty</th><th>Safe doors</th><th>Summit</th></tr>${Object.entries(levels).map(([k, l]) => `<tr><td>${k[0].toUpperCase() + k.slice(1)}</td><td>${l.doors - l.traps} of ${l.doors}</td><td>${fmtX2(l.ladder.at(-1))}</td></tr>`).join('')}</table>
  <p>Wherever you stop, the game returns about ${pct(RETURN, 0)} of what's bet over the long run.</p>`);
stage.append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Odds`, style: 'right:18px;top:0' }));
