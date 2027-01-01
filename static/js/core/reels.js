// What the reel machines share: symbol art, drums on springs, symbols blown apart,
// auto play, and a tray for the coins to pour into.
import { $, $$, el, clamp, rand, fmt, prefs, calm, TAU } from './util.js';
import { onFrame, tween, Spring, ease } from './loop.js';
import { sound } from './audio.js';
import * as fx from './fx.js';
import { hud, dialog, say, toggle } from './shell.js';

export const offscreen = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };

/** Load a folder of square SVGs as images, drawn big enough to stay sharp. */
export const loadArt = async (folder, ids, size = 320) => Object.fromEntries((await Promise.all(ids.map(id => new Promise(done => {
  const im = new Image(size, size);
  im.onload = () => done([id, im]); im.onerror = () => done(null);
  im.src = `/static/img/${folder}/${id}.svg`;
})))).filter(Boolean));

/** Each symbol three ways at one size: sharp, smeared for speed, and its glow alone. */
export function makeSprites(images, s, glow, { shadow = 0.05, blur = true } = {}) {
  const out = {};
  for (const [id, im] of Object.entries(images)) {
    const sharp = offscreen(s, s), a = sharp.getContext('2d');
    if (shadow) { a.shadowColor = 'rgba(0,0,0,.5)'; a.shadowBlur = s * shadow; a.shadowOffsetY = s * 0.03; }
    a.drawImage(im, s * 0.03, s * 0.03, s * 0.94, s * 0.94);
    out[id] = { sharp };
    if (blur) {
      const c = offscreen(s, s * 1.7), b = c.getContext('2d');
      for (let i = -18; i <= 18; i++) { b.globalAlpha = 0.062 * (1 - Math.abs(i) / 24); b.drawImage(im, s * 0.05, s * 0.37 + i * s * 0.0195, s * 0.9, s * 0.9); }
      out[id].blur = c;
    }
    const c = offscreen(s * 1.5, s * 1.5), l = c.getContext('2d');
    l.shadowColor = glow[id] || '#ffffff'; l.shadowBlur = s * 0.2; l.shadowOffsetX = s * 3;
    for (let i = 0; i < 2; i++) l.drawImage(im, s * 0.25 - s * 3, s * 0.25, s, s);
    out[id].glow = c;
  }
  return out;
}

/** One reel: winds back, runs, and knocks against its stop on a spring. */
export class Drum {
  constructor(c, length) { Object.assign(this, { c, n: length, pos: Math.floor(rand(length)), v: 0, mode: 'rest', stop: 0, landed: true, hot: 0, want: 0, spring: new Spring(0, 210, 21) }); }
  spin(delay, top) { Object.assign(this, { from: this.pos, t: -delay, top, mode: 'wind', landed: false, want: 0 }); }
  /** Come to rest with `stop` at the top of the window. Resolves at the first knock. */
  land(stop) { return new Promise(done => { this.stop = stop; this.spring.value = 3.3; this.spring.v = -this.top * 0.9; this.mode = 'land'; this.onland = done; }); }
  /** A bet that was turned down: roll back to where the reel was. */
  back() { this.stop = Math.round(this.from); this.spring.value = 2; this.spring.v = -18; this.mode = 'land'; this.onland = null; }
  step(dt) {
    this.hot += ((this.want || 0) - this.hot) * (1 - Math.exp(-dt * 8));
    if (this.mode === 'wind') { this.t += dt; this.pos = this.from + ease.outQuad(clamp(this.t / 0.13)) * 0.24; if (this.t >= 0.13) { this.mode = 'run'; this.v = 6; } }
    else if (this.mode === 'run') { this.v = Math.min(this.top, this.v + dt * 130); this.pos -= this.v * dt; }
    else if (this.mode === 'land') {
      const x = this.spring.step(dt);
      this.v = Math.abs(this.spring.v); this.pos = this.stop + x;
      if (x <= 0 && !this.landed) { this.landed = true; this.onland?.(); }
      if (this.landed && Math.abs(x) < 0.004 && Math.abs(this.spring.v) < 0.05) { this.pos = this.stop; this.v = 0; this.mode = 'rest'; }
    }
  }
}

/** Pictures blown into pieces of themselves. */
export class Shards {
  list = [];
  blow(im, x, y, size, power = 1) {
    const n = calm() ? 2 : 4, s = im.width / n, w = size / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const dx = i - (n - 1) / 2, dy = j - (n - 1) / 2;
      this.list.push({ im, sx: i * s, sy: j * s, s, w, x: x + dx * w, y: y + dy * w, vx: (dx * rand(150, 300) + rand(-70, 70)) * power, vy: (dy * rand(120, 240) - rand(60, 260)) * power, rot: 0, vr: rand(-10, 10), t: 0, life: rand(0.42, 0.78) });
    }
  }
  draw(g, dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i]; p.t += dt;
      if (p.t >= p.life) { this.list[i] = this.list[this.list.length - 1]; this.list.pop(); continue; }
      p.vy += 1500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const k = p.t / p.life, z = p.w * (1 - k * 0.5);
      g.save(); g.globalAlpha = 1 - k * k; g.translate(p.x, p.y); g.rotate(p.rot); g.drawImage(p.im, p.sx, p.sy, p.s, p.s, -z / 2, -z / 2, z, z); g.restore();
    }
  }
}

/** Auto play: one dialog and one set of stops for every machine. */
export class AutoPlay {
  left = 0; losses = 0; win = 0; floor = 0; streak = 0;
  constructor(play, free) {
    Object.assign(this, { play, free });
    this.led = toggle('Auto', { change: () => (this.left ? this.stop() : this.open()), title: 'Keep playing' });
  }
  paint() { this.led.set(this.left > 0); this.led.textContent = !this.left ? 'Auto' : this.left === Infinity ? 'Auto on' : `Auto ${this.left}`; }
  stop(why) { this.left = 0; this.paint(); if (why) say(why); }
  /** After a round: stop for one of the player's reasons, or go again. */
  next({ payout, cost, paused }) {
    if (!this.left) return;
    this.losses = payout < cost ? this.losses + 1 : 0;
    const why = this.win && payout >= this.win ? `Auto stopped: a win of ${fmt(payout)}.`
      : this.floor && hud.shown <= this.floor ? `Auto stopped: balance at ${fmt(hud.shown)}.`
      : this.streak && this.losses >= this.streak ? `Auto stopped: ${this.losses} losses in a row.`
      : paused ? 'Auto paused after the feature.' : null;
    if (why) { this.stop(why); return; }
    if (this.left !== Infinity) this.left--;
    this.paint();
    if (this.left) setTimeout(() => { if (this.left && this.free()) this.play(); }, prefs.get('turbo') ? 120 : 480);
  }
  open() {
    this.led.set(false);
    const field = (id, label, hint) => `<label class="field"><span>${label}<br><span class="muted" style="font-size:14px">${hint}</span></span><span class="bet" style="grid-template-columns:1fr;height:50px"><input id="${id}" inputmode="numeric" placeholder="Off" style="width:100%;max-width:none"></span></label>`;
    const d = dialog('Auto play', `<div class="seg" data-n>${[10, 25, 50, 100, 'No limit'].map((n, i) => `<button data-v="${n}" aria-pressed="${i === 1}">${n}</button>`).join('')}</div>
      ${field('a-win', 'Stop on a win of', 'chips or more')}${field('a-floor', 'Stop when the balance reaches', 'chips or fewer')}${field('a-loss', 'Stop after', 'losses in a row')}
      <button class="go" data-go>Start</button>`);
    let n = 25;
    $$('[data-n] button', d).forEach(b => b.addEventListener('click', () => { n = b.dataset.v === 'No limit' ? Infinity : +b.dataset.v; $$('[data-n] button', d).forEach(o => o.setAttribute('aria-pressed', String(o === b))); sound.click(); }));
    const num = id => parseInt($(`#${id}`, d).value.replace(/\D/g, ''), 10) || 0;
    $('[data-go]', d).addEventListener('click', () => {
      Object.assign(this, { left: n, losses: 0, win: num('a-win'), floor: num('a-floor'), streak: num('a-loss') });
      d.close(); this.paint(); if (this.free()) this.play();
    });
  }
}

// ---- The tray ----

let tray = null;
const faces = [];
function face(i) {
  if (!faces.length) for (let f = 0; f < 12; f++) {
    const c = offscreen(64, 64), g = c.getContext('2d'), sx = Math.max(0.16, Math.abs(Math.cos(f / 12 * Math.PI)));
    g.translate(32, 32); g.scale(sx, 1);
    g.fillStyle = '#8a4e05'; g.beginPath(); g.arc(2 / sx, 1, 27, 0, TAU); g.fill();
    const m = g.createLinearGradient(-22, -26, 20, 26); m.addColorStop(0, '#fff6cf'); m.addColorStop(0.35, '#ffd04f'); m.addColorStop(0.7, '#f5a31c'); m.addColorStop(1, '#c87408');
    g.fillStyle = m; g.beginPath(); g.arc(0, 0, 27, 0, TAU); g.fill();
    g.lineWidth = 2.4; g.strokeStyle = 'rgba(140,76,0,.55)'; g.beginPath(); g.arc(0, 0, 19, 0, TAU); g.stroke();
    g.fillStyle = 'rgba(140,76,0,.6)'; g.beginPath(); g.moveTo(0, -10); g.lineTo(9, 0); g.lineTo(0, 10); g.lineTo(-9, 0); g.fill();
    faces.push(c);
  }
  return faces[((i % 12) + 12) % 12];
}

/** Coins spill out of a slot {x, y, w} on screen, bounce, and heap up along the deck before they drain away. */
export function pour(slot, n = 60, ms = 1400) {
  if (calm()) n = Math.min(n, 12);
  const floor = ($('.deck')?.getBoundingClientRect().top ?? innerHeight - 100) + 16;
  if (!tray) {
    const canvas = el('canvas', { 'aria-hidden': 'true', style: 'position:fixed;inset:0;width:100%;height:100%;z-index:19;pointer-events:none' });
    document.body.append(canvas);
    tray = { canvas, g: canvas.getContext('2d'), coins: [], heap: {}, rest: 0 };
    const D = Math.min(2, devicePixelRatio || 1);
    tray.off = onFrame(dt => {
      const { g, coins } = tray, W = innerWidth, H = innerHeight;
      if (canvas.width !== Math.round(W * D) || canvas.height !== Math.round(H * D)) { canvas.width = W * D; canvas.height = H * D; }
      g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
      tray.rest = coins.every(c => c.still || c.delay > 0) ? tray.rest + dt : 0;
      if (tray.rest > 1.5) { tray.rest = 0; tray.heap = {}; coins.forEach(c => { c.still = false; c.floor = Infinity; c.vy = rand(-60, 0); }); }
      for (let i = coins.length - 1; i >= 0; i--) {
        const c = coins[i];
        if (c.delay > 0) { c.delay -= dt; if (c.delay > 0) continue; if (i % 3 === 0) sound.coin(Math.floor(rand(8)), (c.x / W) * 2 - 1); }
        if (!c.still) {
          c.vy += 2300 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.f += c.vf * dt;
          const bin = Math.round(c.x / 15), ground = c.floor - (c.floor === Infinity ? 0 : Math.min(54, (tray.heap[bin] || 0) * 4.4));
          if (c.y > ground && c.vy > 0) {
            c.y = ground;
            if (c.vy < 210) { c.still = true; c.f = Math.round(c.f / 12) * 12 + pickTilt(); tray.heap[bin] = (tray.heap[bin] || 0) + 1; }
            else { c.vy *= -rand(0.22, 0.42); c.vx *= 0.7; c.vf *= 0.6; }
          }
        }
        if (c.y > H + 60) { coins.splice(i, 1); continue; }
        g.save(); g.translate(c.x, c.y); g.rotate(c.still ? c.lean : c.lean * 3); g.drawImage(face(Math.floor(c.f)), -c.r, -c.r, c.r * 2, c.r * 2); g.restore();
      }
      if (!coins.length) { tray.off(); canvas.remove(); tray = null; }
    });
  }
  for (let i = 0; i < n; i++) tray.coins.push({ x: slot.x + rand(-0.5, 0.5) * slot.w, y: slot.y, vx: rand(-190, 190), vy: rand(-320, 60), r: rand(13, 19), f: rand(12), vf: rand(12, 30), lean: rand(-0.35, 0.35), delay: rand(ms) / 1000, floor: floor + rand(-5, 9), still: false });
}
const pickTilt = () => (Math.random() < 0.7 ? rand(3, 5) : 0);

// ---- How a winning symbol shows off ----
// act() moves the picture, flourish() draws over it. Both are pure functions of time,
// so any number of symbols can perform at once.

const thump = u => { u %= 1; return Math.exp(-(((u - 0.08) / 0.05) ** 2)) + 0.7 * Math.exp(-(((u - 0.27) / 0.06) ** 2)); };
const ACTS = {
  beat: t => ({ k: 1.03 + 0.13 * thump(t * 0.9) }),
  sway: t => ({ k: 1.05, rot: 0.17 * Math.sin(t * 5), dy: -0.04 * Math.abs(Math.sin(t * 5)) }),
  turn: t => { const c = Math.cos(t * 3.4); return { k: 1.06, rx: Math.sign(c || 1) * Math.max(0.1, Math.abs(c)) }; },
  tilt: t => ({ k: 1.06, rot: 0.1 * Math.sin(t * 3.2), rx: 0.9 + 0.1 * Math.cos(t * 6.4) }),
  gleam: t => ({ k: 1.06 + 0.03 * Math.sin(t * 4.2), dy: -0.02 * Math.sin(t * 4.2) }),
  slash: t => { const u = t % 1.3; return { k: 1.06, rot: -0.3 * Math.exp(-u * 7), dx: u < 0.1 ? -0.05 : 0.04 * Math.exp(-u * 6) * Math.sin(u * 44) }; },
  strike: t => { const u = t % 1.3; return { k: 1.06, rot: u < 0.2 ? 0.24 * (u / 0.2) : -0.36 * Math.exp(-(u - 0.2) * 7) * Math.cos((u - 0.2) * 17), dy: u < 0.2 ? 0.03 : -0.05 * Math.exp(-(u - 0.2) * 9) }; },
  burst: t => { const u = t % 1.15; return { k: 1.04 + 0.15 * Math.exp(-u * 8) * Math.cos(u * 21), dy: -0.05 * Math.exp(-u * 6) }; },
  smoke: t => ({ k: 1.06, rot: 0.06 * Math.sin(t * 3), dy: -0.05 - 0.03 * Math.sin(t * 2.4) }),
  fire: t => ({ k: 1.06 + 0.025 * Math.sin(t * 13) }),
  shock: t => { const u = t % 1.2; return { k: 1.02 + 0.18 * Math.exp(-u * 8) }; },
  blow: t => { const u = t % 1.3; return { k: 1.04 + 0.08 * Math.exp(-u * 5), rot: -0.14 * Math.exp(-u * 4) }; },
  drip: t => ({ k: 1.05, rot: 0.14 * Math.sin(t * 3.6) }),
};
export const act = (style, t) => { const a = (ACTS[style] || ACTS.gleam)(Math.max(0, t)); return calm() ? { k: a.k } : a; };

const veil = offscreen(2, 2), vg = veil.getContext('2d');
/** A band of light passing over a picture, and only over the picture. */
function sweep(g, im, x, y, w, h, u, alpha = 0.85) {
  if (u < 0 || u > 1) return;
  if (veil.width !== im.width || veil.height !== im.height) { veil.width = im.width; veil.height = im.height; }
  const W = im.width, H = im.height, c = (u * 1.7 - 0.35) * W;
  vg.globalCompositeOperation = 'source-over'; vg.clearRect(0, 0, W, H); vg.drawImage(im, 0, 0); vg.globalCompositeOperation = 'source-in';
  const b = vg.createLinearGradient(c - W * 0.26, 0, c + W * 0.26, H * 0.32); b.addColorStop(0, 'rgba(255,255,255,0)'); b.addColorStop(0.5, `rgba(255,255,255,${alpha})`); b.addColorStop(1, 'rgba(255,255,255,0)');
  vg.fillStyle = b; vg.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter'; g.drawImage(veil, x - w / 2, y - h / 2, w, h); g.globalCompositeOperation = 'source-over';
}
const hash = (i, n) => { const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v); };

/** s is the symbol's size on the canvas; im its sharp sprite. */
export function flourish(g, style, x, y, s, t, color, im) {
  if (calm()) return;
  const glow = (gx, gy, z, c, a) => { g.globalAlpha = clamp(a); g.drawImage(fx.glowSprite(c), gx - z / 2, gy - z / 2, z, z); };
  g.save();
  if (['gleam', 'beat', 'turn', 'tilt', 'shock'].includes(style)) sweep(g, im, x, y, s, s, (t % 1.5) / 0.6);
  if (style === 'slash') {
    const u = t % 1.3, n = Math.floor(t / 1.3) % 2 ? -1 : 1;
    if (u < 0.3) {
      const k = clamp(u / 0.12), a = 1 - clamp((u - 0.1) / 0.2);
      g.globalCompositeOperation = 'lighter'; g.translate(x, y); g.scale(n, 1); g.globalAlpha = a; g.lineCap = 'round';
      for (const [w, c] of [[0.14, color], [0.05, '#ffffff']]) { g.strokeStyle = c; g.lineWidth = s * w * (1 - k * 0.4); g.beginPath(); g.moveTo(s * 0.52, -s * 0.5); g.quadraticCurveTo(s * 0.14, s * 0.06, s * (0.52 - 1.04 * k), s * (-0.5 + 0.94 * k)); g.stroke(); }
    } else sweep(g, im, x, y, s, s, (u - 0.35) / 0.5);
  } else if (style === 'strike' || style === 'drip') {
    const T = style === 'strike' ? 1.3 : 0.95, u = t % T - (style === 'strike' ? 0.2 : 0), n = Math.floor(t / T), c = style === 'strike' ? '#8dff5a' : color;
    if (u > 0) for (let i = 0; i < 7; i++) { const v = -0.9 + 1.8 * hash(i, n), q = u * (style === 'strike' ? 1.6 : 1.1), dx = v * q * s * 0.75, dy = (-0.9 - hash(i, n + 5) * 0.7) * q * s + 2.3 * q * q * s, r = s * 0.035 * (1 - u / T); g.globalAlpha = 1 - u / T; g.fillStyle = c; g.beginPath(); g.ellipse(x + dx, y - s * 0.2 + dy, r, r * 1.5, 0, 0, TAU); g.fill(); g.fillStyle = '#ffffffaa'; g.beginPath(); g.arc(x + dx - r * 0.3, y - s * 0.2 + dy - r * 0.5, r * 0.35, 0, TAU); g.fill(); }
  } else if (style === 'burst') {
    const u = t % 1.15, n = Math.floor(t / 1.15);
    for (let i = 0; i < 8; i++) { const q = u * 1.35, dx = (-0.9 + 1.8 * hash(i, n)) * q * s * 0.8, dy = (-1.5 - hash(i, n + 3) * 0.9) * q * s * 0.8 + 2.4 * q * q * s, z = s * (0.10 + 0.05 * hash(i, n + 7)); g.globalAlpha = 1 - clamp((u - 0.7) / 0.4); g.save(); g.translate(x + dx, y - s * 0.12 + dy); g.rotate(u * 5 + i); g.drawImage(face(Math.floor(u * 26 + i * 3)), -z, -z, z * 2, z * 2); g.restore(); }
  } else if (style === 'smoke') {
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) { const u = (t * 0.5 + i / 6) % 1; glow(x + s * 0.30 + Math.sin(u * 7 + i) * s * 0.12, y - s * (0.16 + u * 0.66), s * (0.14 + u * 0.42), i % 2 ? '#2ee6c0' : '#9b6bff', 0.7 * Math.sin(u * Math.PI)); }
  } else if (style === 'fire') {
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) { const u = (t * 1.5 + i / 9) % 1, a = (i / 9 - 0.5) * s * 0.9; glow(x + a + Math.sin(t * 7 + i * 2) * s * 0.03, y + s * 0.36 - u * s * 0.62, s * 0.36 * (1 - u * 0.6), u < 0.35 ? '#ffd15c' : '#ff5a1e', 0.75 * (1 - u)); }
  } else if (style === 'shock' || style === 'blow') {
    const u = t % (style === 'shock' ? 1.2 : 1.3);
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (let i = 0; i < (style === 'blow' ? 3 : 1); i++) {
      const k = clamp((u - i * 0.13) / 0.6);
      if (k <= 0 || k >= 1) continue;
      g.globalAlpha = (1 - k) * 0.9; g.strokeStyle = i ? color : '#ffffff'; g.lineWidth = s * 0.05 * (1 - k); g.beginPath();
      if (style === 'shock') g.arc(x, y, s * (0.3 + 0.36 * k), 0, TAU); else g.arc(x - s * 0.24, y - s * 0.24, s * (0.1 + 0.42 * k), Math.PI * 0.95, Math.PI * 1.75);
      g.stroke();
    }
  }
  g.restore();
}

/** An amount to the hundredth of a chip. The house pays whole chips and carries the rest over. */
export const exact = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

/** The win meter, counting on from where it stands instead of from nothing. */
export const tally = {
  at: 0,
  clear() { this.at = 0; },
  to(n, ms = 300, cool = false) {
    const out = $('#win'), from = n > this.at ? this.at : 0;
    this.at = n; this.run?.stop(); out.className = ''; void out.offsetWidth; out.className = cool ? 'cool' : 'hit';
    this.run = tween(ms, k => { out.textContent = fmt(from + (n - from) * k); });
  },
};
