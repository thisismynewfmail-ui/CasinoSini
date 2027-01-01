// The genie beside the machine: he breathes, blinks, watches what you do and what
// lands, and has opinions about it. geniesgold.js tells him what is happening.
import { clamp, rand, calm } from '../core/util.js';
import { onFrame, Spring, ease, tween } from '../core/loop.js';
import * as fx from '../core/fx.js';

const FACES = ['grin', 'oh', 'laugh'];

export class Djinn {
  parts = {}; face = 'grin'; until = 0; seen = null; pointer = null; blink = 2; lid = 0; brow = new Spring(0, 160, 14);
  hx = new Spring(0, 60, 11); hy = new Spring(0, 60, 11); left = new Spring(0, 90, 10); right = new Spring(0, 90, 10); raise = [null, null]; t = 0;

  constructor(host) { this.host = host; addEventListener('pointermove', e => { this.pointer = { x: e.clientX, y: e.clientY }; }, { passive: true }); }

  async wake() {
    try { this.host.innerHTML = await (await fetch('/static/img/geniesgold/genie.svg')).text(); } catch { return; }       // the plain picture stays
    for (const id of ['tail', 'armL', 'armR', 'head', 'pupils', 'lids', 'brows', ...FACES]) this.parts[id] = this.host.querySelector(`#gn-${id}`);
    let held = 0; onFrame((dt, now) => { held += dt; if (held > 0.03) { this.step(held, now); held = 0; } });      // thirty times a second is plenty for a face
  }

  /** Where a point of the drawing is on the page. */
  page(x, y) { const r = this.host.getBoundingClientRect(); return { x: r.left + x / 400 * r.width, y: r.top + y / 520 * r.height, on: r.width > 0 && getComputedStyle(this.host).opacity > 0.5 }; }
  hand(side) { return this.page(side ? 330 : 70, 124 - Math.abs(side ? this.right.value : this.left.value) * 1.4); }

  watch(point, ms = 700) { this.seen = point; clearTimeout(this.forget); this.forget = setTimeout(() => { this.seen = null; }, ms); }
  wear(face, ms = 1200) { this.face = face; this.until = this.t + ms / 1000; }
  lift(l, r, ms) { this.raise = [l, r]; clearTimeout(this.lower); this.lower = setTimeout(() => { this.raise = [null, null]; }, ms); }

  cheer() { this.wear('laugh', 1700); this.brow.target = -4; this.lift(34, -34, 1300); this.hy.kick(-60); this.host.classList.remove('cheer'); void this.host.offsetWidth; this.host.classList.add('cheer'); const p = this.page(200, 60); if (p.on) fx.burst(p.x, p.y, { n: 18, kinds: ['star', 'glow'], colors: ['#ffc940', '#4dffd0', '#ffffff'], speed: [60, 320], g: 120 }); }
  gasp() { this.wear('oh', 1500); this.brow.target = -7; this.lift(16, -16, 1100); }
  nod() { this.wear('grin', 500); this.hy.kick(70); this.brow.target = -3; }
  wink() { this.winking = 0.32; this.wear('laugh', 700); }
  /** Point at a cell with the nearer hand, and make light in it. */
  cast(point, side) { this.watch(point, 900); this.brow.target = 4; this.lift(side ? null : 40, side ? -40 : null, 520); }

  step(dt, now) {
    this.t = now;
    const p = this.parts;
    if (!p.head) return;
    const r = this.host.getBoundingClientRect(), eye = { x: r.left + r.width / 2, y: r.top + r.height * 0.27 }, to = this.seen || this.pointer || { x: eye.x - 300, y: eye.y + 80 };
    const dx = clamp((to.x - eye.x) / 420, -1, 1), dy = clamp((to.y - eye.y) / 360, -1, 1);
    this.hx.target = dx; this.hy.target = dy; this.hx.step(dt); this.hy.step(dt);
    if (now > this.until) { this.face = 'grin'; this.brow.target = 0; }
    this.brow.step(dt);
    for (const f of FACES) p[f].setAttribute('opacity', f === this.face ? 1 : 0);
    const big = this.face === 'oh' ? 0.82 : 1;
    p.pupils.setAttribute('transform', `translate(${this.hx.value * 5.2} ${this.hy.value * 3.4}) translate(200 140) scale(${big}) translate(-200 -140)`);
    if ((this.blink -= dt) < 0) { this.blink = rand(1.8, 5.2); this.lid = 0.13; }
    this.lid -= dt; this.winking = (this.winking || 0) - dt;
    p.lids.setAttribute('opacity', this.lid > 0 ? 1 : 0);
    if (this.winking > 0) { p.lids.setAttribute('opacity', 1); p.lids.style.clipPath = 'inset(0 50% 0 0)'; } else p.lids.style.clipPath = '';
    p.brows.setAttribute('transform', `translate(0 ${this.brow.value})`);
    const bob = calm() ? 0 : 1;
    p.head.setAttribute('transform', `translate(${this.hx.value * 7} ${this.hy.value * 4 + Math.sin(now * 1.9) * 1.6 * bob}) rotate(${this.hx.value * 4 + Math.sin(now * 1.1) * 1.2 * bob} 200 206)`);
    this.left.target = this.raise[0] ?? Math.sin(now * 1.5) * 4 * bob; this.right.target = this.raise[1] ?? -Math.sin(now * 1.5 + 0.8) * 4 * bob;
    p.armL.setAttribute('transform', `rotate(${this.left.step(dt)} 146 246)`); p.armR.setAttribute('transform', `rotate(${this.right.step(dt)} 254 246)`);
    p.tail.setAttribute('transform', `translate(200 316) skewX(${Math.sin(now * 1.3) * 5 * bob}) scale(1 ${1 + Math.sin(now * 2) * 0.012 * bob}) translate(-200 -316)`);
    if (bob && r.width && Math.random() < dt * 3 && getComputedStyle(this.host).opacity > 0.5) { const h = this.hand(Math.random() < 0.5); fx.emit('star', { x: h.x + rand(-16, 16), y: h.y + rand(-16, 16), vy: -24, size: rand(8, 20), life: 0.8, color: Math.random() < 0.5 ? '#ffc940' : '#4dffd0', seed: rand(9) }); }
  }
}

/** He comes out of the lamp: used when the wishes are granted. */
export const risesFrom = (node, ms = 900) => tween(ms, k => { node.style.transform = `translateY(${(1 - k) * 38}%) scale(${0.12 + 0.88 * k})`; node.style.opacity = Math.min(1, k * 2.2); }, ease.outBack);
