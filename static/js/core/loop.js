// One frame loop for everything that moves, with slow motion and hit-stop.

const subs = new Set();
let running = false, last = 0, scale = 1, scaleEnd = 0, frozen = 0;
export const clock = { now: 0, dt: 0, real: 0, fps: 60 };

function frame(t) {
  if (!subs.size) { running = false; return; }
  requestAnimationFrame(frame);
  const raw = (t - last) / 1000;
  last = t;
  clock.real = Math.min(0.05, Math.max(0, raw));
  if (raw > 0 && raw < 0.5) clock.fps += (1 / raw - clock.fps) * 0.04;
  clock.dt = clock.real * (t < frozen ? 0 : t < scaleEnd ? scale : 1);
  clock.now += clock.dt;
  for (const fn of subs) fn(clock.dt, clock.now, clock.real);
}

export function onFrame(fn) {
  subs.add(fn);
  if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  return () => subs.delete(fn);
}

/** Freeze everything for a beat, so an impact lands. */
export const hitStop = ms => { frozen = performance.now() + ms; };
export const slowMo = (rate, ms) => { scale = rate; scaleEnd = performance.now() + ms; };

export const ease = {
  linear: t => t,
  inQuad: t => t * t,
  outQuad: t => 1 - (1 - t) ** 2,
  inCubic: t => t ** 3,
  outCubic: t => 1 - (1 - t) ** 3,
  inOut: t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  outQuint: t => 1 - (1 - t) ** 5,
  outExpo: t => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  outBack: t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
  inBack: t => 2.7 * t ** 3 - 1.7 * t * t,
  outElastic: t => (t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1),
};

/** Calls step(eased, linear) every frame; resolves true at the end, false if stopped. */
export function tween(ms, step, easing = ease.outCubic) {
  let stop;
  const done = new Promise(resolve => {
    let t = 0;
    const off = onFrame(dt => {
      t += dt * 1000;
      const k = ms > 0 ? Math.min(1, t / ms) : 1;
      step(easing(k), k);
      if (k >= 1) { off(); resolve(true); }
    });
    stop = () => { off(); resolve(false); };
  });
  done.stop = stop;
  return done;
}

export const wait = ms => tween(ms, () => {}, ease.linear);
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export class Spring {
  constructor(value = 0, stiffness = 170, damping = 14) {
    Object.assign(this, { value, target: value, v: 0, k: stiffness, c: damping });
  }
  step(dt) {
    // Two substeps keep stiff springs stable on slow frames.
    for (let i = 0; i < 2; i++) {
      const h = dt / 2;
      this.v += ((this.target - this.value) * this.k - this.v * this.c) * h;
      this.value += this.v * h;
    }
    return this.value;
  }
  kick(v) { this.v += v; }
}
