// What the drop games share: bodies that hop or ride a curve from point to point,
// many rounds in the air at once, hold-to-rain and auto, and the settling of each.
import { $, $$, el, icon, fmt, clamp, lerp, rand, TAU, prefs } from './util.js';
import { sleep } from './loop.js';
import { sound } from './audio.js';
import * as fx from './fx.js';
import { hud, bet, go, meter, toggle, celebrate, announce, refused, checkBroke, overlayOpen, openOdds, post } from './shell.js';

const turbo = () => prefs.get('turbo');

/** Something falling. Each leg is a curve from 0 to 1; next() starts the following one. */
export class Body {
  constructor(x, y, o = {}) { Object.assign(this, { x, y, t: 0, T: 1, at: () => [x, y], spin: rand(TAU), turn: 0, trail: [], long: 11 }, o); }
  /** Rise by lift, then fall to (x1, y1) under constant gravity, arriving after T seconds. */
  hop(x1, y1, T, lift = 1) {
    const { x, y } = this, rise = Math.max(1, lift), fall = Math.max(1, y1 - y + rise), s = (Math.sqrt(2 * rise) + Math.sqrt(2 * fall)) / T, v = -Math.sqrt(2 * rise) * s;
    return this.ride(k => [lerp(x, x1, k), y + v * k * T + 0.5 * s * s * (k * T) ** 2], T);
  }
  ride(at, T) { Object.assign(this, { at, T, t: 0 }); return this; }
  /** False once there is nowhere further to go. */
  step(dt, next) {
    this.t += dt;
    for (let i = 0; this.t >= this.T && i < 5; i++) {             // a slow frame can span more than one leg
      const over = this.t - this.T;
      [this.x, this.y] = this.at(1);
      if (next(this) === false) return false;
      this.t = over;
    }
    [this.x, this.y] = this.at(clamp(this.t / this.T));
    this.spin += this.turn * dt;
    if (dt) { this.trail.push([this.x, this.y]); if (this.trail.length > this.long) this.trail.shift(); }
    return true;
  }
}

/** The full-window canvas behind the controls. layout(view) runs whenever the board's space changes. */
export function table(id, layout) {
  const canvas = $(id), view = { g: canvas.getContext('2d'), W: 0, H: 0, D: 1 };
  view.fit = () => {
    const r = $('#space').getBoundingClientRect();
    if (r.height < 120) return;
    Object.assign(view, { W: innerWidth, H: innerHeight, D: Math.min(2, devicePixelRatio || 1), x: r.left, y: r.top, w: r.width, h: r.height, phone: innerWidth <= 900 });
    canvas.width = view.W * view.D; canvas.height = view.H * view.D;
    layout(view);
  };
  /** A layer the size of the window, painted once and then only copied. */
  view.layer = paint => {
    const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
    const q = c.getContext('2d'); q.scale(view.D, view.D); paint(q); return c;
  };
  view.begin = () => { view.g.setTransform(view.D, 0, 0, view.D, 0, 0); view.g.clearRect(0, 0, view.W, view.H); return view.g; };
  new ResizeObserver(view.fit).observe($('#space')); addEventListener('resize', view.fit);
  return view;
}

/** Leans the board towards a point. page() turns a board point into a page point for the effects layer. */
export class Camera {
  constructor(view) { Object.assign(this, { view, x: 0, y: 0, z: 1, to: null }); }
  step(dt) {
    const { W, H } = this.view, t = this.to, k = 1 - Math.exp(-dt * (t ? 3.4 : 5));
    this.z = lerp(this.z, t ? t.z : 1, k);
    this.x = lerp(this.x || W / 2, t ? lerp(W / 2, t.x, 0.72) : W / 2, k); this.y = lerp(this.y || H / 2, t ? lerp(H / 2, t.y, 0.72) : H / 2, k);
  }
  apply(g) { const { W, H } = this.view; g.translate(W / 2, H / 2); g.scale(this.z, this.z); g.translate(-this.x, -this.y); }
  page(x, y) { const { W, H } = this.view; return { x: W / 2 + (x - this.x) * this.z, y: H / 2 + (y - this.y) * this.z }; }
}

/** One choice out of a few, remembered on this device. */
export function choice(box, key, options, first, change) {
  const pick = v => { prefs.set(key, v); $$('button', box).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v))); change(v); };
  $$('button', box).forEach(b => b.addEventListener('click', () => { pick(b.dataset.v); sound.click(); }));
  pick(options[prefs.get(key)] ? prefs.get(key) : first);
}

/** The strip of recent results. */
export function tape(box, most = 8) {
  return (text, color) => { box.prepend(el('li', { style: `--c:${color}` }, text)); while (box.children.length > most) box.lastChild.remove(); };
}

/**
 * The betting side of a drop game. One press is one bet, and any number can be in the air.
 *   ask()             the rest of the request for one drop
 *   press(stake)      called at once; returns what is waiting for the answer
 *   release(r, it)    the answer: let it go, and call land() when all of it is down
 *   cancel(it)        the bet was turned down
 *   choices           buttons that change the board, out of reach while anything is falling on it
 * land(r, from) pays out and returns when the payout has been shown.
 */
export function rain({ url, ask, press, release, cancel, gap = 85, pace = () => (turbo() ? 170 : 330), most = 40, room = () => true, choices, empty }) {
  let last = 0, asking = 0, auto = false, timer = null, held = null, latest = null, big = Promise.resolve();
  const air = { n: 0 }, guard = () => choices && $$('button', choices).forEach(b => { b.disabled = air.n + asking > 0; });

  async function drop() {
    const t = performance.now();
    if (t - last < gap || air.n + asking >= most || !room() || overlayOpen()) return;
    if (bet.value > hud.shown) { stop(); if (!air.n && !asking) refused({ short: true }); return; }
    if (!air.n && !asking) meter.clear();
    last = t; asking++; guard();
    const stake = bet.value, it = press(stake);
    hud.playing++; hud.spend(stake);
    const r = await post(url, { bet: stake, ...ask() });
    asking--; guard();
    if (!r.ok) { hud.playing--; hud.spend(-stake); stop(); cancel?.(it); refused(r); return; }
    if (!latest || r.state.session.rounds >= latest.session.rounds) latest = r.state;
    air.n++; guard(); release({ ...r, stake }, it);
  }

  async function land(r, from) {
    air.n--; guard();
    if (r.payout > r.stake) {
      const show = () => celebrate({ payout: r.payout, stake: r.stake, from });
      if (r.payout >= r.stake * 15) { await sleep(turbo() ? 150 : 420); await (big = big.then(show)); } else await show();
    } else { if (r.payout) fx.pop(from.x, from.y - 24, fmt(r.payout), 'small cool'); hud.set(hud.shown + r.payout); meter.count(r.payout, 120, true); }
    hud.playing--;                                    // only now: the server's balance already includes these chips
    announce(r.events); hud.settle(latest);
    if (!air.n && !asking && hud.playing <= 0) { empty?.(); if (auto && hud.shown < bet.value) stop(); checkBroke(); }
  }

  const led = toggle('Turbo', { on: turbo(), change: v => prefs.set('turbo', v), title: 'Faster falls' }) && toggle('Auto', { change: v => { auto = v; if (v) run(); else stop(); }, title: 'Keep dropping' });
  function stop() { auto = false; clearTimeout(timer); led.set(false); }
  function run() { if (!auto) return; if (!document.hidden) drop(); timer = setTimeout(run, pace()); }

  // Hold the button, or the space bar, and they keep coming
  go.repeats = true;
  go.node.addEventListener('pointerdown', () => { clearInterval(held); clearTimeout(held); held = setTimeout(() => { held = setInterval(drop, 125); }, 300); });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) go.node.addEventListener(type, () => { clearTimeout(held); clearInterval(held); });
  return { drop, land, stop, air };
}

export const oddsButton = (box, label = 'Odds', style = 'right:18px;top:0') => $(box).append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}${label}`, style }));

/** Where the pointer is, and how recently it moved: 1 just now, fading to 0. */
export const pointer = { x: -999, y: -999, live: 0, step(dt) { this.live = Math.max(0, this.live - dt * 0.8); } };
addEventListener('pointermove', e => { Object.assign(pointer, { x: e.clientX, y: e.clientY, live: 1 }); }, { passive: true });
