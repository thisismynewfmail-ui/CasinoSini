// What the spinning games share: how a wheel runs down to an exact stop, how a flapper
// rides its pegs, a drum roll that follows the real speed, and how gold and bulbs are painted.
import { TAU, clamp, lerp, rand } from './util.js';
import { onFrame } from './loop.js';
import { sound } from './audio.js';
import { glowSprite } from './fx.js';

export const wrap = a => ((a % TAU) + TAU) % TAU;

/** Share of a spin covered after a share `k` of its time: a push, then a long run-down. Ends exactly at 1. */
export function coast(k, push = 0.07, drag = 2.5) {
  if (k <= 0) return 0;
  if (k >= 1) return 1;
  const total = push / 2 + (1 - push) / (drag + 1);
  if (k < push) return (k / 2 - push / TAU * Math.sin(Math.PI * k / push)) / total;
  return (push / 2 + (1 - push) / (drag + 1) * (1 - (1 - (k - push) / (1 - push)) ** (drag + 1))) / total;
}

/** Something that turns: idles on its own, and can be thrown to stop at an exact angle. */
export class Rotor {
  constructor(angle = 0, idle = 0) { Object.assign(this, { angle, idle, omega: 0, run: null, rate: 1, want: 1 }); }
  /** Stop at `rest` (any angle; whole turns are added). Resolves when it does. */
  throw(rest, { turns = 5, ms = 5600, dir = 1, push, drag } = {}) {
    const gap = dir > 0 ? wrap(rest - this.angle) : -wrap(this.angle - rest);
    return new Promise(done => { this.rate = this.want = 1; this.run = { from: this.angle, to: this.angle + gap + dir * turns * TAU, t: 0, ms, push, drag, done }; });
  }
  /** Run the rest of the spin faster. It still stops in the same place. */
  hurry(rate = 3.4) { this.want = rate; }
  get progress() { return this.run ? this.run.t / this.run.ms : 1; }
  step(dt) {
    const was = this.angle, r = this.run;
    if (r) {
      this.rate = lerp(this.rate, this.want, 1 - Math.exp(-dt * 7));
      r.t = Math.min(r.ms, r.t + dt * 1000 * this.rate);
      this.angle = lerp(r.from, r.to, coast(r.t / r.ms, r.push, r.drag));
      if (r.t >= r.ms) { this.run = null; r.done(); }
    } else this.angle += this.idle * dt;
    this.omega = dt ? (this.angle - was) / dt : 0;
    return this.angle;
  }
}

/**
 * A flapper held against a ring of pegs. Each frame it is given the wheel's phase in pegs
 * (a whole number is a peg right at the tip). Slow pegs bend it until it slips; fast ones hold it over.
 * `a` runs -1..1, positive in the direction of travel.
 */
export class Flapper {
  constructor({ reach = 0.22, stiff = 620, damp = 15 } = {}) { Object.assign(this, { reach, stiff, damp, a: 0, v: 0, phase: null }); }
  step(dt, phase, onPeg) {
    const was = this.phase ?? phase, speed = dt ? (phase - was) / dt : 0, dir = Math.sign(speed) || this.dir || 1;
    this.phase = phase; this.dir = dir;
    const passed = Math.abs(Math.floor(phase) - Math.floor(was)), x = (phase - Math.round(phase)) * dir, near = Math.abs(x) < this.reach;
    if (Math.abs(speed) > 15) {                                  // a blur of pegs
      this.v += ((0.62 * dir + rand(-0.3, 0.3) - this.a) * 300 - this.v * 18) * dt; this.a += this.v * dt;
    } else if (near && Math.abs(speed) > 0.015 || (near && this.held)) {
      this.held = true; this.a = dir * (x + this.reach) / (2 * this.reach); this.v = 0;
    } else {
      this.held = false;
      for (let i = 0; i < 2; i++) { this.v += (-this.a * this.stiff - this.v * this.damp) * dt / 2; this.a += this.v * dt / 2; }
    }
    this.a = clamp(this.a, -1, 1);
    if (passed && onPeg) onPeg(Math.abs(speed), passed);
    return passed;
  }
}

/** Snare roll whose strokes follow `speed` (0..1): a wash at full tilt, single taps as it dies. */
export function drumRoll() {
  let phase = 0, speed = 0, live = true;
  const off = onFrame(dt => {
    if (!live) return;
    phase += dt * lerp(7, 27, clamp(speed));
    while (phase >= 1) {
      phase -= 1;
      sound.noise({ dur: 0.055, vol: lerp(0.11, 0.045, speed) * rand(0.75, 1.15), f: 1900, q: 0.55, pan: rand(-0.25, 0.25), wet: 0.15 });
      sound.tone(186, { type: 'triangle', dur: 0.04, vol: 0.035, to: 130 });
    }
  });
  return { set(v) { speed = v; }, stop() { live = false; off(); } };
}
export const cymbal = (vol = 0.2) => { sound.noise({ dur: 1.9, vol, type: 'highpass', f: 4200, wet: 0.45 }); sound.noise({ dur: 0.5, vol: vol * 0.7, f: 7000, q: 0.4, wet: 0.3 }); };

// ---- Paint ----

const METAL = {
  gold: [[0, '#fff3c4'], [0.2, '#ffd45f'], [0.42, '#a95f08'], [0.58, '#ffe08a'], [0.8, '#c8780f'], [1, '#6d3503']],
  brass: [[0, '#f7e3ae'], [0.18, '#cfa04f'], [0.4, '#6f4a17'], [0.56, '#e6c377'], [0.78, '#936425'], [1, '#3d2408']],
  steel: [[0, '#f4f7ff'], [0.2, '#aab6d8'], [0.42, '#4a5578'], [0.58, '#d5def5'], [0.8, '#7783a8'], [1, '#2a3250']],
};
export function metal(g, x0, y0, x1, y1, kind = 'gold') {
  const c = g.createLinearGradient(x0, y0, x1, y1);
  METAL[kind].forEach(([o, k]) => c.addColorStop(o, k));
  return c;
}
export const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); };
/** A star path with n points, centred on the origin. */
export function starPath(g, outer, inner, n, turn = -Math.PI / 2) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) { const r = i % 2 ? inner : outer, a = turn + i * Math.PI / n; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath();
}
export const sheet = (w, h = w) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };

/** Is bulb i of n lit? Patterns never flicker faster than about twice a second per bulb. */
export function lit(mode, i, now) {
  if (mode === 'spin') return ((i - Math.floor(now * 20)) % 8 + 8) % 8 < 3;
  if (mode === 'win') return (Math.floor(now * 4.2) + i) % 2 === 0;
  if (mode === 'slow') return ((i + Math.floor(now * 7)) % 4) === 0;
  if (mode === 'off') return false;
  return (Math.floor(now * 1.5) + i) % 2 === 0;
}
/** One bulb. Call with globalCompositeOperation 'lighter'. */
export function bulb(g, x, y, size, on, color = '#ffc56a') {
  const q = size * (on ? 1 : 0.5);
  g.globalAlpha = on ? 1 : 0.28; g.drawImage(glowSprite(color), x - q / 2, y - q / 2, q, q); g.globalAlpha = 1;
}

/** Where to screw bulbs into lettering: evenly along the middle of every stroke. Returns points around (0,0). */
export function bulbText(text, font, size, gap = size * 0.1) {
  const c = sheet(size * text.length * 0.9 + size, size * 1.7), q = c.getContext('2d', { willReadFrequently: true });
  q.font = `${size}px ${font}`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(text, c.width / 2, c.height / 2);
  const d = q.getImageData(0, 0, c.width, c.height).data, on = (x, y) => d[(y * c.width + x) * 4 + 3] > 128, pts = [];
  const free = (x, y) => pts.every(p => (p[0] - x) ** 2 + (p[1] - y) ** 2 > (gap * 0.82) ** 2);
  // Distance to the nearest edge, roughly: the centre of a stroke is where it peaks.
  const depth = (x, y) => { let r = 0; while (r < size * 0.14 && [0, 1, 2, 3, 4, 5, 6, 7].every(k => on(Math.round(x + Math.cos(k * TAU / 8) * r), Math.round(y + Math.sin(k * TAU / 8) * r)))) r++; return r; };
  const spots = [];
  for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) if (on(x, y)) { const r = depth(x, y); if (r >= 2) spots.push([x, y, r]); }
  spots.sort((a, b) => b[2] - a[2]);
  for (const [x, y] of spots) if (free(x, y)) pts.push([x, y]);
  return { points: pts.map(([x, y]) => [x - c.width / 2, y - c.height / 2]), width: q.measureText(text).width };
}
