// The effects layer: one canvas over the whole page for sparks, coins, smoke,
// shockwaves and confetti, plus screen shake, flashes and floating numbers.
import { $, el, TAU, rand, pick, clamp, lerp, calm } from './util.js';
import { onFrame, ease, clock } from './loop.js';

const MAX = 1500;
const canvas = $('#fx');
const ctx = canvas?.getContext('2d');
const parts = [];
let W = 0, H = 0, D = 1, dirty = false;

function resize() {
  if (!canvas) return;
  W = innerWidth; H = innerHeight; D = Math.min(2, devicePixelRatio || 1);
  canvas.width = W * D; canvas.height = H * D;
}
addEventListener('resize', resize);
resize();

// ---- Sprites, drawn once and reused ----

export const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
const cache = new Map();
function sprite(key, size, paint) {
  let c = cache.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = size;
    paint(c.getContext('2d'), size); cache.set(key, c);
  }
  return c;
}
export const glowSprite = color => sprite(`g${color}`, 96, (g, s) => {
  const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.12, rgba(color, 0.95));
  r.addColorStop(0.38, rgba(color, 0.28)); r.addColorStop(1, rgba(color, 0));
  g.fillStyle = r; g.fillRect(0, 0, s, s);
});
const starSprite = color => sprite(`s${color}`, 96, (g, s) => {
  g.translate(s / 2, s / 2);
  const r = g.createRadialGradient(0, 0, 0, 0, 0, s / 2);
  r.addColorStop(0, rgba(color, 0.7)); r.addColorStop(0.3, rgba(color, 0.12)); r.addColorStop(1, rgba(color, 0));
  g.fillStyle = r; g.fillRect(-s / 2, -s / 2, s, s);
  g.fillStyle = '#fff';
  for (const [a, len] of [[0, 46], [Math.PI / 2, 46], [Math.PI / 4, 18], [-Math.PI / 4, 18]]) {
    g.save(); g.rotate(a); g.beginPath();
    g.moveTo(-len, 0); g.quadraticCurveTo(0, 0, 0, -4); g.quadraticCurveTo(0, 0, len, 0);
    g.quadraticCurveTo(0, 0, 0, 4); g.quadraticCurveTo(0, 0, -len, 0); g.fill(); g.restore();
  }
});
const smokeSprite = color => sprite(`m${color}`, 128, (g, s) => {
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, d = i ? s * 0.16 : 0, x = s / 2 + Math.cos(a) * d, y = s / 2 + Math.sin(a) * d, q = s * 0.33;
    const r = g.createRadialGradient(x, y, 0, x, y, q);
    r.addColorStop(0, rgba(color, 0.2)); r.addColorStop(1, rgba(color, 0));
    g.fillStyle = r; g.fillRect(0, 0, s, s);
  }
});

const COIN_FRAMES = 16;
const coins16 = [];
function coinFrame(i) {
  if (!coins16.length) for (let f = 0; f < COIN_FRAMES; f++) {
    const c = document.createElement('canvas'); c.width = c.height = 96;
    const g = c.getContext('2d'), a = (f / COIN_FRAMES) * Math.PI, sx = Math.max(0.1, Math.abs(Math.cos(a)));
    const lean = Math.sin(a) * 8 * Math.sign(Math.cos(a) || 1);
    g.translate(48, 48);
    g.save(); g.translate(lean, 0); g.scale(sx, 1); g.fillStyle = '#9a5b07';
    g.beginPath(); g.arc(0, 0, 40, 0, TAU); g.fill(); g.restore();
    g.save(); g.scale(sx, 1);
    const face = g.createLinearGradient(-36, -40, 30, 40);
    face.addColorStop(0, '#fff6cf'); face.addColorStop(0.35, '#ffd04f'); face.addColorStop(0.7, '#f5a31c'); face.addColorStop(1, '#c87408');
    g.fillStyle = face; g.beginPath(); g.arc(0, 0, 40, 0, TAU); g.fill();
    g.lineWidth = 4; g.strokeStyle = '#ffefb0'; g.beginPath(); g.arc(0, 0, 37, 0, TAU); g.stroke();
    g.lineWidth = 3; g.strokeStyle = 'rgba(140,76,0,.55)'; g.beginPath(); g.arc(0, 0, 29, 0, TAU); g.stroke();
    g.fillStyle = 'rgba(140,76,0,.6)'; g.beginPath(); g.moveTo(0, -17); g.lineTo(15, 0); g.lineTo(0, 17); g.lineTo(-15, 0); g.fill();
    g.fillStyle = 'rgba(255,244,200,.85)'; g.beginPath(); g.moveTo(0, -17); g.lineTo(-15, 0); g.lineTo(-9, 0); g.lineTo(0, -10); g.fill();
    g.restore(); coins16.push(c);
  }
  return coins16[((i % COIN_FRAMES) + COIN_FRAMES) % COIN_FRAMES];
}

// ---- Particles ----

const ADD = new Set(['glow', 'spark', 'star', 'ring', 'bolt']);

export function emit(kind, o) {
  if (parts.length < MAX) parts.push({
    kind, x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 0, t: 0, life: 1, delay: 0, size: 10, end: 0,
    rot: 0, vr: 0, color: '#ffffff', alpha: 1, ...o,
  });
}

const between = r => (Array.isArray(r) ? rand(r[0], r[1]) : r);
const some = n => Math.max(1, Math.round(calm() ? n * 0.3 : n));

export function burst(x, y, o = {}) {
  const { n = 24, kinds = ['spark'], colors = ['#ffffff'], speed = [120, 520], angle = -Math.PI / 2,
    spread = TAU, g = 500, drag = 1.6, life = [0.4, 1], size = [2, 5], r = 0, vr = 6 } = o;
  for (let i = some(n); i--;) {
    const a = angle + rand(-spread / 2, spread / 2), v = between(speed), kind = pick(kinds), d = rand(r);
    emit(kind, { x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g, drag,
      life: between(life), size: between(size) * (kind === 'glow' ? 5 : kind === 'star' ? 7 : 1), color: pick(colors),
      rot: rand(TAU), vr: rand(-vr, vr), seed: rand(99) });
  }
}

export const ring = (x, y, o = {}) => emit('ring', { x, y, size: 8, end: 260, life: 0.55, width: 10, ...o });

/** Coins thrown up and out, falling under gravity. */
export function fountain(x, y, n = 40, o = {}) {
  for (let i = some(n); i--;) {
    const a = -Math.PI / 2 + rand(-1, 1) * (o.spread ?? 0.75), v = rand(0.55, 1) * (o.speed ?? 1050);
    emit('coin', { x: x + rand(-1, 1) * (o.width ?? 30), y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 1700, drag: 0.25,
      life: 2.6, size: rand(20, 42), rot: rand(-0.5, 0.5), vr: rand(-2, 2), spin: rand(14, 30) * pick([1, -1]), seed: rand(16),
      delay: rand(o.over ?? 0.25) });
  }
}

export function confetti(n = 120, colors = ['#ff3d9a', '#27e9ff', '#ffc940', '#35f39a', '#ffffff']) {
  for (let i = some(n); i--;) {
    const left = i % 2 === 0, a = left ? rand(-1.35, -0.75) : rand(-2.4, -1.8), v = rand(700, 1500);
    emit('confetti', { x: left ? -10 : W + 10, y: H * rand(0.55, 0.85), vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 620, drag: 1.5,
      life: rand(2.2, 3.6), size: rand(7, 13), color: pick(colors), rot: rand(TAU), vr: rand(-5, 5), seed: rand(9), delay: rand(0.2) });
  }
}

/** Coins fly from a win to the balance; each(i) fires as every coin lands. */
export function fly(from, to, n = 10, { each, done, size = 26, gap = 42 } = {}) {
  const count = Math.max(1, Math.min(n, calm() ? 4 : 22));
  let landed = 0;                                          // they don't all arrive in the order they left
  for (let i = 0; i < count; i++) {
    const a = rand(TAU), d = rand(24, 90);
    emit('coin', { x: from.x, y: from.y, size: size * rand(0.8, 1.1), life: 0.72 + rand(0.12), delay: i * gap / 1000, spin: rand(12, 22), seed: rand(16),
      path: { a: from, b: { x: from.x + Math.cos(a) * d, y: from.y + Math.sin(a) * d - 60 }, c: { x: lerp(from.x, to.x, 0.5) + rand(-120, 120), y: Math.min(from.y, to.y) - 40 }, d: to },
      then() { each?.(landed++, count); if (landed === count) done?.(); } });
  }
}

/** A glowing comet that arcs from one point to another. Resolves on arrival. */
export function comet(from, to, { color = '#ffc940', ms = 520, size = 34, bend = 120 } = {}) {
  return new Promise(resolve => emit('glow', {
    x: from.x, y: from.y, size, hold: true, color, life: ms / 1000, trail: color,
    path: { a: from, b: { x: from.x + rand(-bend, bend), y: from.y + rand(-bend, bend * 0.4) }, c: { x: to.x + rand(-bend, bend) * 0.5, y: to.y - bend }, d: to },
    then: resolve,
  }));
}

/** An electric arc between two points. */
export const bolt = (from, to, o = {}) => emit('bolt', { x: from.x, y: from.y, tx: to.x, ty: to.y, life: 0.3, size: 3, jag: 0.14, seed: rand(99), color: '#27e9ff', ...o });

function along(p, k) {
  const { a, b, c, d } = p, u = 1 - k, w = [u ** 3, 3 * u * u * k, 3 * u * k * k, k ** 3];
  return [a.x * w[0] + b.x * w[1] + c.x * w[2] + d.x * w[3], a.y * w[0] + b.y * w[1] + c.y * w[2] + d.y * w[3]];
}

function draw(p, k) {
  const fade = k < 0.08 ? k / 0.08 : 1 - clamp((k - 0.6) / 0.4);
  switch (p.kind) {
    case 'glow': {
      const s = p.hold ? p.size : lerp(p.size, p.end || 0, k);
      ctx.globalAlpha = p.alpha * (p.hold ? 1 : fade);
      ctx.drawImage(glowSprite(p.color), p.x - s / 2, p.y - s / 2, s, s);
      break;
    }
    case 'spark': {
      ctx.globalAlpha = p.alpha * (1 - k);
      ctx.strokeStyle = p.color; ctx.lineWidth = p.size * (1 - k * 0.7); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); ctx.stroke();
      break;
    }
    case 'star': {
      const s = p.size * Math.sin(Math.min(1, k * 1.05) * Math.PI) * (0.8 + 0.2 * Math.sin(p.t * 26 + p.seed));
      if (s <= 0) break;
      ctx.globalAlpha = p.alpha;
      ctx.drawImage(starSprite(p.color), p.x - s / 2, p.y - s / 2, s, s);
      break;
    }
    case 'ring': {
      const e = ease.outCubic(k);
      ctx.globalAlpha = p.alpha * (1 - k);
      ctx.strokeStyle = p.color; ctx.lineWidth = Math.max(0.5, p.width * (1 - e));
      ctx.beginPath(); ctx.ellipse(p.x, p.y, lerp(p.size, p.end, e), lerp(p.size, p.end, e) * (p.squash ?? 1), 0, 0, TAU); ctx.stroke();
      break;
    }
    case 'coin': {
      ctx.globalAlpha = p.path ? 1 : k > 0.85 ? (1 - k) / 0.15 : 1;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.drawImage(coinFrame(Math.floor(p.seed + p.t * p.spin)), -p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
      break;
    }
    case 'smoke': {
      const s = lerp(p.size, p.end || p.size * 3, ease.outQuad(k));
      ctx.globalAlpha = p.alpha * (1 - k) * Math.min(1, k * 10);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.drawImage(smokeSprite(p.color), -s / 2, -s / 2, s, s); ctx.restore();
      break;
    }
    case 'shard': {
      ctx.globalAlpha = p.alpha * fade;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.t * 9 + p.seed));
      const s = p.size;
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.moveTo(-s, -s * 0.6); ctx.lineTo(s * 0.8, -s * 0.9); ctx.lineTo(s, s * 0.5); ctx.lineTo(-s * 0.5, s); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.beginPath(); ctx.moveTo(-s, -s * 0.6); ctx.lineTo(s * 0.8, -s * 0.9); ctx.lineTo(0, 0); ctx.fill();
      ctx.restore();
      break;
    }
    case 'confetti': {
      ctx.globalAlpha = k > 0.8 ? (1 - k) / 0.2 : 1;
      ctx.save(); ctx.translate(p.x + Math.sin(p.t * 5 + p.seed) * 9, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.t * 11 + p.seed));
      ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size / 1.5); ctx.restore();
      break;
    }
    case 'bolt': {
      const dx = p.tx - p.x, dy = p.ty - p.y, len = Math.hypot(dx, dy) || 1, n = clamp(Math.round(len / 24), 3, 24), now = Math.floor(p.t * 24);
      ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = p.color; ctx.beginPath(); ctx.moveTo(p.x, p.y);
      for (let i = 1; i <= n; i++) {
        const u = i / n, r = Math.sin(i * 91.7 + now * 37.3 + p.seed) * Math.sin(u * Math.PI) ** 0.5 * p.jag * Math.min(len, 320);
        ctx.lineTo(p.x + dx * u - dy / len * r, p.y + dy * u + dx / len * r);
      }
      for (const [w, a, c] of [[5, 0.16, p.color], [2, 0.6, p.color], [0.7, 1, '#ffffff']]) { ctx.globalAlpha = a * (1 - k); ctx.lineWidth = p.size * w; ctx.strokeStyle = c; ctx.stroke(); }
      break;
    }
    case 'image': {
      const s = lerp(p.size, p.end || p.size, k);
      ctx.globalAlpha = p.path ? 1 : fade;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.drawImage(p.image, -s / 2, -s / 2, s, s); ctx.restore();
    }
  }
}

onFrame((dt, now, real) => {
  stepShake(real);
  if (!ctx) return;
  if (!parts.length) { if (dirty) { ctx.clearRect(0, 0, canvas.width, canvas.height); dirty = false; } return; }
  dirty = true;
  ctx.setTransform(D, 0, 0, D, 0, 0);
  ctx.clearRect(0, 0, W, H);
  let add = false;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    if (p.delay > 0) { p.delay -= dt; continue; }
    p.t += dt;
    if (p.t >= p.life) {
      parts[i] = parts[parts.length - 1]; parts.pop();
      p.then?.();
      continue;
    }
    const k = p.t / p.life;
    if (p.path) {
      [p.x, p.y] = along(p.path, ease.inOut(k) * 0.35 + ease.inCubic(k) * 0.65);
      if (p.trail && dt) { emit('glow', { x: p.x, y: p.y, size: p.size * 0.8, life: 0.42, color: p.trail, alpha: 0.7 }); if (Math.random() < 0.4) emit('star', { x: p.x + rand(-9, 9), y: p.y + rand(-9, 9), vy: 50, size: rand(8, 22), life: 0.5, color: p.trail, seed: rand(9) }); }
    } else {
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.y > H + 120) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
    }
    p.rot += p.vr * dt;
    const wants = ADD.has(p.kind);
    if (wants !== add) { ctx.globalCompositeOperation = wants ? 'lighter' : 'source-over'; add = wants; }
    draw(p, k);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
});

export const busy = () => parts.length;

// ---- Screen ----

let trauma = 0, seed = rand(1000);
const shaken = () => document.querySelectorAll('[data-shake]');
export function shake(amount = 0.4) { if (!calm()) trauma = clamp(trauma + amount); }
function stepShake(dt) {
  if (trauma <= 0) return;
  trauma = Math.max(0, trauma - dt * 1.7);
  const m = trauma ** 2, t = clock.now * 31 + seed;
  const wob = a => Math.sin(t * a) * 0.6 + Math.sin(t * a * 2.3 + 1.7) * 0.4;
  const css = trauma ? `translate3d(${wob(1.1) * 24 * m}px,${wob(1.37) * 20 * m}px,0) rotate(${wob(0.83) * 1.5 * m}deg)` : '';
  shaken().forEach(n => { n.style.transform = css; });
}

let flashNode, lastFlash = 0;
/** A wash of light. Never more than about twice a second, and never full white. */
export function flash(color = '#ffffff', alpha = 0.35, ms = 320) {
  const t = performance.now();
  if (t - lastFlash < 420) return;
  lastFlash = t;
  flashNode ??= document.body.appendChild(el('div', { class: 'flash', 'aria-hidden': true }));
  flashNode.style.background = color;
  flashNode.animate([{ opacity: Math.min(0.45, alpha) * (calm() ? 0.3 : 1) }, { opacity: 0 }], { duration: ms, easing: 'ease-out' });
}

/** A number that floats up from a point and fades. */
export function pop(x, y, html, cls = '') {
  const n = el('div', { class: `pop ${cls}`, html, style: `left:${x}px;top:${y}px` });
  document.body.append(n);
  n.addEventListener('animationend', () => n.remove(), { once: true });
  return n;
}
