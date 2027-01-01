// The dragon behind the reels: a neck on a curve, a head on springs, an eye that
// follows things, smoke, and fire. Everything here is for show; dragon.js says when.
import { clamp, lerp, rand, TAU, calm, prefs } from '../core/util.js';
import { Spring, tween, wait, ease, onFrame } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { offscreen } from '../core/reels.js';

// Points on head.svg and jaw.svg, which share one 440 x 320 frame
const PIVOT = { x: 290, y: 176 }, HINGE = { x: 252, y: 198 }, JOINT = { x: 344, y: 190 }, MOUTH = { x: 60, y: 204 }, NOSE = { x: 60, y: 138 }, EYE = { x: 200, y: 127 };
const SEGMENTS = 26;

export class Beast {
  awake = 0; temper = 0;                    // temper is what awake is heading for
  lid = new Spring(0.16, 90, 13); jaw = new Spring(0, 130, 13); tilt = new Spring(0, 42, 9);
  x = new Spring(0, 34, 8); y = new Spring(0, 34, 8); flames = []; look = null; puff = 1.5; blink = 3; stare = 0; fury = 0; at = null;

  constructor(canvas) {
    this.canvas = canvas; this.g = canvas.getContext('2d');
    const load = name => new Promise(done => { const i = new Image(1100, 800); i.onload = () => done(i); i.onerror = () => done(null); i.src = `/static/img/dragon/${name}.svg`; });
    this.ready = Promise.all([load('head'), load('jaw')]).then(([head, jaw]) => { this.head = head; this.jawArt = jaw; this.hide = makeHide(); });
    addEventListener('pointermove', e => { this.pointer = { x: e.clientX, y: e.clientY }; }, { passive: true });
    addEventListener('pointerdown', e => { if (this.at && Math.hypot(e.clientX - this.at.x, e.clientY - this.at.y) < this.size * 0.3 && !e.target.closest('button, a, input, dialog')) this.snort(); });
  }

  /** Where it lives: the head's resting place, its width, and where the neck comes from, in page pixels. */
  settle({ x, y, size, base }) {
    const D = Math.min(2, devicePixelRatio || 1);
    if (!this.size) { this.x.value = x; this.y.value = y; }
    Object.assign(this, { home: { x, y }, size, base, D });
    this.canvas.width = innerWidth * D; this.canvas.height = innerHeight * D;
    const k = size / 440 * D;                                         // both pieces at exactly the size they are shown
    for (const [art, name] of [[this.head, 'skull'], [this.jawArt, 'chin']]) if (art) { const c = this[name] = offscreen(440 * k, 320 * k); c.getContext('2d').drawImage(art, 0, 0, c.width, c.height); }
  }

  /** A point of the head's frame, on the page. */
  page(p) {
    const s = this.size / 440, a = this.tilt.value, dx = (p.x - PIVOT.x) * s, dy = (p.y - PIVOT.y) * s;
    return { x: this.x.value + dx * Math.cos(a) - dy * Math.sin(a), y: this.y.value + dx * Math.sin(a) + dy * Math.cos(a) };
  }
  mouth() { return this.page({ x: MOUTH.x, y: MOUTH.y + this.jaw.value * 46 }); }

  step(dt, now) {
    if (!this.home) return;
    this.awake = lerp(this.awake, this.temper, 1 - Math.exp(-dt * 2.4)); this.stare = Math.max(0, this.stare - dt * 0.35); this.fury = Math.max(0, this.fury - dt * 1.2);
    const a = this.awake, see = this.look || this.pointer || { x: this.home.x - this.size, y: this.home.y + this.size }, eye = this.page(EYE);
    const away = { x: clamp((see.x - eye.x) / 500, -1, 1), y: clamp((see.y - eye.y) / 420, -1, 1) };
    this.x.target = (this.at?.hold ?? this.home).x + Math.sin(now * 0.62) * this.size * (0.012 + a * 0.012) + away.x * this.size * 0.035;
    this.y.target = (this.at?.hold ?? this.home).y + Math.sin(now * (1.05 + a * 0.5)) * this.size * 0.016 - a * this.size * 0.085 + away.y * this.size * 0.03;
    this.tilt.target = (this.lean ?? 0) + clamp(Math.atan2(see.y - eye.y, eye.x - see.x), -0.5, 0.9) * -0.16 * (see.x < eye.x + 60 ? 1 : 0.3) + Math.sin(now * 0.8) * 0.014;
    this.x.step(dt); this.y.step(dt); this.tilt.step(dt);
    if ((this.blink -= dt) < 0) { this.blink = rand(2.6, 6); this.shut = 0.13; }
    this.shut = Math.max(0, (this.shut || 0) - dt);
    this.lid.target = this.shut > 0 ? 0 : clamp(0.17 + this.stare * 0.62 + a * 0.9 + this.fury * 0.2, 0, 1.08); this.lid.step(dt);
    this.jaw.target = this.open ?? (a * 0.10 + 0.03 * Math.sin(now * 1.05) * a + 0.02); this.jaw.step(dt);
    if ((this.puff -= dt) < 0) { this.puff = a > 0.5 ? rand(0.5, 1) : rand(2.2, 3.4); this.smoke(a > 0.5 ? 4 : 3, 0.28 + a * 0.15); }
    this.at = { ...this.page({ x: 190, y: 160 }), hold: this.at?.hold };
  }

  smoke(n, alpha = 0.35) {
    const p = this.page(NOSE);
    if (!calm()) for (let i = 0; i < n; i++) fx.emit('smoke', { x: p.x + rand(-4, 4), y: p.y, vx: rand(-70, -18), vy: rand(-62, -24), drag: 0.7, size: this.size * 0.05, end: this.size * rand(0.20, 0.38), life: rand(1.2, 2.2), alpha, color: this.awake > 0.5 ? '#7a3a34' : '#6b5560', vr: rand(-0.6, 0.6), delay: i * 0.09 });
  }

  draw(now) {
    const { g, D } = this;
    if (!this.skull || !this.home) return;
    g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight);
    const s = this.size / 440, a = this.tilt.value, j = this.page(JOINT), b = this.base, L = Math.hypot(b.x - j.x, b.y - j.y);
    const P = [{ x: b.x, y: b.y }, { x: b.x + L * 0.10 + Math.sin(now * 0.5) * this.size * 0.03, y: b.y - L * 0.72 }, { x: j.x + Math.cos(a + 0.42) * L * 0.40, y: j.y + Math.sin(a + 0.42) * L * 0.40 - L * 0.10 }, j];
    const pts = Array.from({ length: SEGMENTS + 1 }, (_, i) => { const t = i / SEGMENTS, u = 1 - t, w = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3]; return { x: P.reduce((m, p, k) => m + p.x * w[k], 0), y: P.reduce((m, p, k) => m + p.y * w[k], 0) }; });
    g.lineJoin = 'round';
    for (let i = 1; i <= SEGMENTS; i++) {
      const p = pts[i], q = pts[i - 1], th = Math.atan2(p.y - q.y, p.x - q.x), t = i / SEGMENTS, swell = 1 + 0.035 * Math.sin(now * 2.1 - t * 5), r = this.size * lerp(0.205, 0.128, t ** 0.8) * swell;
      g.save(); g.translate(p.x, p.y); g.rotate(th);
      if (i % 2 === 0) { const h = r * lerp(0.95, 0.62, t); g.fillStyle = '#1a0303'; g.beginPath(); g.moveTo(-r * 0.42, r * 0.78); g.lineTo(-r * 0.62, r + h); g.lineTo(r * 0.34, r * 0.82); g.fill(); g.fillStyle = '#d9bd98'; g.beginPath(); g.moveTo(-r * 0.30, r * 0.8); g.lineTo(-r * 0.52, r + h * 0.82); g.lineTo(r * 0.2, r * 0.84); g.fill(); }
      const w = r * 2.5, k = w / this.hide.width; g.drawImage(this.hide, -r * 0.62, -this.hide.height * k / 2, w, this.hide.height * k);
      g.restore();
    }
    // Head: lower jaw first, then the heat in its throat, then the skull over the hinge
    g.save(); g.translate(this.x.value, this.y.value); g.rotate(a); g.scale(s, s); g.translate(-PIVOT.x, -PIVOT.y);
    const o = this.jaw.value;
    const lip = (x, y) => { const dx = x - HINGE.x, dy = y - HINGE.y; return [HINGE.x + dx * Math.cos(o) + dy * Math.sin(o), HINGE.y - dx * Math.sin(o) + dy * Math.cos(o)]; }, near = lip(150, 212), root = lip(240, 226);
    g.fillStyle = '#2b0406'; g.beginPath(); g.moveTo(262, 186); g.lineTo(158, 190); g.quadraticCurveTo(206, lerp(196, near[1], 0.45), near[0], near[1]); g.lineTo(root[0], root[1]); g.closePath(); g.fill();
    g.save(); g.translate(HINGE.x, HINGE.y); g.rotate(-o); g.translate(-HINGE.x, -HINGE.y); g.drawImage(this.chin, 0, 0, 440, 320); g.restore();
    const hot = clamp(this.awake * 0.35 + this.fury);
    if (hot > 0.02) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = hot; const z = 150 + 46 * this.fury + 12 * Math.sin(now * 31); g.drawImage(fx.glowSprite('#ff7a1e'), 196 - z / 2, 204 + o * 34 - z / 2, z, z); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
    g.drawImage(this.skull, 0, 0, 440, 320);
    this.drawEye(g, now);
    g.restore();
    this.drawFire(g);
  }

  drawEye(g, now) {
    const e = this.page(EYE), see = this.look || this.pointer || { x: e.x - 300, y: e.y + 200 }, d = Math.hypot(see.x - e.x, see.y - e.y) || 1, a = this.tilt.value, k = clamp(d / 160);
    const wx = (see.x - e.x) / d * k, wy = (see.y - e.y) / d * k, px = (wx * Math.cos(a) + wy * Math.sin(a)) * 13, py = (-wx * Math.sin(a) + wy * Math.cos(a)) * 5, o = clamp(this.lid.value, 0, 1.1);
    g.save(); g.translate(EYE.x, EYE.y); g.rotate(-0.12);
    g.fillStyle = '#7a1009'; g.beginPath(); g.moveTo(-38, 7); g.quadraticCurveTo(-6, -24, 36, 1); g.quadraticCurveTo(0, 24, -38, 7); g.fill();
    if (o > 0.03) {
      g.save(); g.beginPath(); g.moveTo(-37, 6); g.quadraticCurveTo(-6, 5 - 27 * o, 35, 2); g.quadraticCurveTo(0, 5 + 18 * Math.min(1, o * 1.4), -37, 6); g.clip();
      const ir = g.createRadialGradient(px, py, 2, px, py, 36); ir.addColorStop(0, '#fffbd0'); ir.addColorStop(0.35, '#ffd23a'); ir.addColorStop(0.75, '#ff7a1e'); ir.addColorStop(1, '#a32204'); g.fillStyle = ir; g.fillRect(-44, -30, 88, 62);
      g.fillStyle = '#0a0102'; g.beginPath(); g.ellipse(px, py, lerp(8, 4.4, clamp(this.awake + this.stare)), 17, 0, 0, TAU); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(px - 9, py - 6, 4.2, 0, TAU); g.fill();
      g.fillStyle = 'rgba(20,0,0,.35)'; g.fillRect(-44, -30, 88, 14); g.restore();
    }
    g.strokeStyle = '#1a0303'; g.lineWidth = 4.5; g.beginPath(); g.moveTo(-38, 7); g.quadraticCurveTo(-6, 5 - 28 * Math.max(0.12, o), 36, 1); g.stroke();
    if (this.awake > 0.3 || this.fury > 0.1) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = clamp(this.awake * 0.55 + this.fury * 0.5) * (0.85 + 0.15 * Math.sin(now * 7)); g.drawImage(fx.glowSprite('#ffae2e'), -58, -58, 116, 116); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
    g.restore();
  }

  drawFire(g) {
    if (!this.flames.length && !this.target) return;
    g.globalCompositeOperation = 'lighter';
    if (this.target) {
      const m = this.mouth(), t = this.target, dx = t.x - m.x, dy = t.y - m.y, len = Math.hypot(dx, dy) || 1, n = clamp(Math.ceil(len / this.size * (calm() ? 9 : 24)), 7, 40);
      for (let i = n; i >= 0; i--) {
        const u = i / n, w = Math.sin(u * 9 - performance.now() * 0.045) * this.size * 0.022 * u, z = this.size * (0.085 + 0.25 * u ** 1.3) * rand(0.86, 1.14);
        g.globalAlpha = 0.95 - u * 0.3; g.drawImage(fx.glowSprite(u < 0.3 ? '#fff6cf' : u < 0.66 ? '#ffc93a' : '#ff7a1e'), m.x + dx * u - dy / len * w - z / 2, m.y + dy * u + dx / len * w - z / 2, z, z);
      }
      const z = this.size * rand(0.5, 0.62); g.globalAlpha = 0.75; g.drawImage(fx.glowSprite('#ff6a1e'), t.x - z / 2, t.y - z / 2, z, z);
    }
    for (const f of this.flames) {
      const k = f.t / f.life, z = lerp(f.a, f.b, ease.outQuad(k));
      g.globalAlpha = (1 - k) ** 1.2 * 0.9; g.drawImage(fx.glowSprite(k < 0.18 ? '#fff6cf' : k < 0.45 ? '#ffc93a' : k < 0.75 ? '#ff7a1e' : '#c8260a'), f.x - z / 2, f.y - z / 2, z, z);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  burn(dt) {
    for (let i = this.flames.length - 1; i >= 0; i--) { const f = this.flames[i]; f.t += dt; if (f.t >= f.life) { this.flames[i] = this.flames[this.flames.length - 1]; this.flames.pop(); continue; } f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 1 - dt * 0.9; f.vy = f.vy * (1 - dt * 0.9) - 120 * dt; }
    if (!this.target) return;
    const m = this.mouth(), dx = this.target.x - m.x, dy = this.target.y - m.y, len = Math.hypot(dx, dy) || 1, v = len / 0.30;
    for (let i = calm() ? 2 : Math.ceil(dt * 420); i--;) { const s = rand(-0.11, 0.11), c = Math.cos(s), n = Math.sin(s), ux = dx / len, uy = dy / len, q = v * rand(0.75, 1.15); this.flames.push({ x: m.x + rand(-5, 5), y: m.y + rand(-5, 5), vx: (ux * c - uy * n) * q, vy: (ux * n + uy * c) * q, t: 0, life: rand(0.26, 0.44), a: this.size * 0.06, b: this.size * rand(0.20, 0.38) }); }
  }

  // ---- What it does ----

  growl(deep = 1) {
    for (let i = 0; i < 3; i++) sound.tone(64 - i * 7, { type: 'sawtooth', at: i * 0.03, dur: 0.7 * deep, vol: 0.11, to: 38, lp: 420, lpTo: 130, detune: i * 14, wet: 0.35 });
    sound.noise({ dur: 0.7 * deep, vol: 0.12, type: 'lowpass', f: 420, fTo: 140, attack: 0.1 });
  }
  snort() { this.stare = 1; this.fury = Math.max(this.fury, 0.4); this.smoke(7, 0.5); this.growl(0.8); sound.noise({ dur: 0.3, vol: 0.18, f: 700, fTo: 260, q: 0.7 }); this.y.kick(-this.size * 0.5); }
  notice(at) { this.look = at; this.stare = Math.min(1, this.stare + 0.45); clearTimeout(this.forget); this.forget = setTimeout(() => { this.look = null; }, 900); }

  async roar() {
    this.temper = 1; this.stare = 1; this.fury = 1; this.open = 0.62; this.lean = 0.30; this.y.kick(-this.size * 1.3);
    for (let i = 0; i < 4; i++) { sound.tone(150 - i * 18, { type: 'sawtooth', at: i * 0.04, dur: 1.7, vol: 0.12, to: 46, lp: 1500, lpTo: 220, detune: rand(-30, 30), wet: 0.5 }); sound.noise({ at: i * 0.05, dur: 1.6, vol: 0.15, f: 520 + i * 260, fTo: 160, q: 0.8, attack: 0.12, wet: 0.5 }); }
    fx.shake(0.8); this.smoke(10, 0.55);
    const m = this.mouth(); for (let i = 0; i < 3; i++) setTimeout(() => fx.ring(m.x, m.y, { end: this.size * (1.1 + i * 0.4), width: 16, color: '#ff8a3c', life: 0.8 }), i * 130);
    for (let t = 0; t < 1.05; t += 0.03) { await wait(30); this.fury = 1; this.tilt.kick(rand(-0.5, 0.5)); }
    this.open = undefined; this.lean = undefined;
  }

  /** Spit a ball of fire at a point. Resolves as it lands. */
  async spit(at, color = '#ffb02e') {
    this.look = at; this.stare = 1; this.fury = 0.8; this.open = 0.5; this.lean = clamp((at.y - this.y.value) / 900, -0.1, 0.34) * -1;
    await wait(prefs.get('turbo') ? 50 : 130);
    sound.noise({ dur: 0.3, vol: 0.24, f: 480, fTo: 1900, q: 0.8 }); sound.tone(120, { dur: 0.22, vol: 0.2, to: 58 });
    const m = this.mouth(); fx.burst(m.x, m.y, { n: 12, kinds: ['glow'], colors: ['#ffd15c', '#ff6a1e'], angle: Math.atan2(at.y - m.y, at.x - m.x), spread: 0.7, speed: [120, 420], g: -60, life: [0.2, 0.5], size: [5, 12] });
    setTimeout(() => { this.open = undefined; }, 140);
    await fx.comet(m, at, { color, ms: prefs.get('turbo') ? 230 : 360, size: this.size * 0.20, bend: 50 });
    this.look = null; this.lean = undefined;
  }

  /** Breathe along a list of points. each(i) fires as the flame reaches each one. */
  async breathe(points, each, ms = 130) {
    this.open = 0.66; this.fury = 1; this.stare = 1;
    const roar = sound.hold((c, out, hiss) => { const n = c.createBufferSource(); n.buffer = hiss; n.loop = true; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 620; f.Q.value = 0.5; n.connect(f).connect(out); return { nodes: [n], vol: 0.42, attack: 0.06 }; });
    const keep = onFrame(() => { this.fury = 1; });
    await wait(150);
    for (const [i, p] of points.entries()) {
      const from = this.target || p;
      this.look = p; this.lean = clamp((p.y - this.y.value) / 1100, -0.08, 0.30) * -1;
      const go = tween(ms, k => { this.target = { x: lerp(from.x, p.x, k), y: lerp(from.y, p.y, k) }; }, ease.linear);
      await go; each?.(i);
    }
    await wait(120);
    this.target = null; keep(); roar.stop(0.12); this.open = undefined; this.look = null; this.lean = undefined;
  }
}

/** One band of the neck: scutes on the throat side, scales over the back. */
function makeHide() {
  const W = 250, H = 210, c = offscreen(W, H), g = c.getContext('2d'), cy = H / 2, R = 100;
  const shape = new Path2D(); shape.ellipse(W * 0.44, cy, 74, R, 0, 0, TAU);
  const tube = g.createLinearGradient(0, cy - R, 0, cy + R); [[0, '#5a1808'], [0.14, '#c8541e'], [0.34, '#e0391f'], [0.6, '#a31410'], [1, '#2e0305']].forEach(([o, k]) => tube.addColorStop(o, k));
  g.fillStyle = '#1a0303'; g.save(); g.translate(0, 0); g.fill(shape); g.restore(); g.save(); g.clip(shape); g.fillStyle = tube; g.fillRect(0, 4, W, H - 8);
  for (let y = cy - R * 0.42, row = 0; y < cy + R * 1.05; y += 19, row++) for (let x = W * 0.86 - (row % 2) * 13; x > -20; x -= 26) {
    const l = 1 - Math.abs((y - cy + R * 0.15) / R);
    g.fillStyle = l > 0.8 ? '#ef4a2c' : l > 0.55 ? '#cf2c18' : l > 0.3 ? '#9c1610' : '#5c0a0a'; g.strokeStyle = 'rgba(44,3,4,.85)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x + 12, y - 11); g.quadraticCurveTo(x - 20, y - 11, x - 21, y); g.quadraticCurveTo(x - 20, y + 11, x + 12, y + 11); g.closePath(); g.fill(); g.stroke();
    if (l > 0.5) { g.strokeStyle = 'rgba(255,196,164,.45)'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(x + 4, y - 7); g.quadraticCurveTo(x - 13, y - 7, x - 15, y - 1); g.stroke(); }
  }
  const belly = g.createLinearGradient(0, cy - R, 0, cy - R * 0.4); belly.addColorStop(0, '#6b3a16'); belly.addColorStop(0.5, '#e6b070'); belly.addColorStop(1, '#a8662c');
  for (let x = W; x > 0; x -= 37) { g.fillStyle = belly; g.strokeStyle = '#3a1406'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, cy - R - 6); g.lineTo(x, cy - R * 0.46); g.quadraticCurveTo(x - 20, cy - R * 0.30, x - 42, cy - R * 0.50); g.lineTo(x - 42, cy - R - 6); g.closePath(); g.fill(); g.stroke(); }
  g.restore();
  return c;
}
