// Fortune Wheel. The server picks a segment; the wheel is then wound to stop
// there, with a spring-loaded flapper that every peg really hits on the way.
import { $, $$, boot, el, icon, fmt, fmtX, pct, clamp, lerp, rand, TAU, prefs, calm } from '../core/util.js';
import { onFrame, wait, ease } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, hud, bet, go, meter, toggle, celebrate, announce, refused, setOdds, openOdds, checkBroke, scene, pulse, post } from '../core/shell.js';

const { wheels, returns } = boot.rules;
const PAINT = { 0: ['#2c1b45', '#170c2b'], 1: ['#3f79ff', '#1a3bb0'], 1.2: ['#2db4ff', '#0d5fb5'], 1.5: ['#a45cff', '#5418b8'], 1.6: ['#a45cff', '#5418b8'], 2: ['#ff4f9a', '#a80f58'], 3: ['#2fe08c', '#067a45'], 5: ['#ffcf4a', '#d07a06'], 10: ['#ffcf4a', '#d07a06'] };
const canvas = $('#stagecraft'), g = canvas.getContext('2d');
let kind = wheels[prefs.get('wheel')] ? prefs.get('wheel') : 'classic';
const segs = () => wheels[kind], N = 20, S = TAU / N;

let W, H, D, cx, cy, R, face = null;
let angle = rand(TAU), omega = 0, spin = null, zoom = 0, lights = 'idle', hit = -1, hitT = 0, dark = 0;
const flap = { a: 0, v: 0 };

function layout() {
  const r = $('#space').getBoundingClientRect(), phone = innerWidth <= 900;
  if (r.height < 120) return;
  W = innerWidth; H = innerHeight; D = Math.min(2, devicePixelRatio || 1);
  canvas.width = W * D; canvas.height = H * D;
  const room = phone ? 62 : 0;
  R = Math.min((r.width - 40) / 2 / 1.1, (r.height - room - 46) / 2 / 1.1);
  cx = r.left + r.width / 2; cy = r.top + room + 26 + R * 1.1;
  paintFace();
}

/** The wheel itself, drawn once per size and then only turned. */
function paintFace() {
  const s = Math.ceil(R * 2 * D); face = document.createElement('canvas'); face.width = face.height = s;
  const q = face.getContext('2d'); q.translate(s / 2, s / 2); q.scale(D, D);
  segs().forEach((pay, i) => {
    const a = i * S, [hi, lo] = PAINT[pay], top = pay === Math.max(...segs());
    const f = q.createRadialGradient(0, 0, R * 0.15, 0, 0, R); f.addColorStop(0, lo); f.addColorStop(0.72, hi); f.addColorStop(1, lo);
    q.fillStyle = f; q.beginPath(); q.moveTo(0, 0); q.arc(0, 0, R * 0.985, a, a + S); q.closePath(); q.fill();
    const sh = q.createLinearGradient(Math.cos(a) * R, Math.sin(a) * R, Math.cos(a + S) * R, Math.sin(a + S) * R); sh.addColorStop(0, 'rgba(255,255,255,.16)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.26)');
    q.fillStyle = sh; q.fill();
    q.strokeStyle = 'rgba(255,221,140,.75)'; q.lineWidth = Math.max(1.2, R * 0.0065); q.beginPath(); q.moveTo(Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2); q.lineTo(Math.cos(a) * R * 0.985, Math.sin(a) * R * 0.985); q.stroke();
    q.save(); q.rotate(a + S / 2); q.translate(R * 0.76, 0); q.rotate(Math.PI / 2);
    q.font = `${R * (pay ? (top ? 0.155 : 0.125) : 0.085)}px "Lalezar Tabular"`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round';
    const text = pay ? fmtX(pay) : '0';
    q.fillStyle = pay ? '#fff' : 'rgba(210,195,255,.42)';
    if (pay) { q.lineWidth = R * 0.03; q.strokeStyle = 'rgba(20,0,40,.5)'; q.strokeText(text, 0, 0); }
    q.fillText(text, 0, 0);
    if (top) { q.fillStyle = '#fff6cf'; for (const dx of [-0.09, 0, 0.09]) { q.beginPath(); for (let k = 0; k < 10; k++) { const rr = (k % 2 ? 0.014 : 0.032) * R, t = k * Math.PI / 5 - Math.PI / 2; q.lineTo(dx * R * 0.72 + Math.cos(t) * rr, R * 0.14 + Math.sin(t) * rr); } q.fill(); } }
    q.restore();
  });
  const gloss = q.createLinearGradient(-R, -R, R, R); gloss.addColorStop(0, 'rgba(255,255,255,.0)'); gloss.addColorStop(1, 'rgba(0,0,0,.22)'); q.fillStyle = gloss; q.beginPath(); q.arc(0, 0, R * 0.985, 0, TAU); q.fill();
}

// Which segment is under the pointer at the top, for any angle
const under = a => Math.floor((((-Math.PI / 2 - a) % TAU) + TAU) % TAU / S);

const gold = (x0, y0, x1, y1) => { const c = g.createLinearGradient(x0, y0, x1, y1); [[0, '#fff3c4'], [0.2, '#ffd45f'], [0.42, '#a95f08'], [0.58, '#ffe08a'], [0.8, '#c8780f'], [1, '#6d3503']].forEach(([o, k]) => c.addColorStop(o, k)); return c; };

function draw(now) {
  if (!face) return;
  g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
  if (dark > 0.01) { g.fillStyle = `rgba(6,0,10,${dark * 0.6})`; g.fillRect(0, 0, W, H); }
  const z = 1 + zoom * 0.34;                         // lean in on the pointer as it slows
  g.save(); g.translate(cx, cy - R * 1.02); g.scale(z, z); g.translate(-cx, -(cy - R * 1.02) + zoom * R * 0.05);
  // Spill of light behind the wheel
  const halo = g.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.75); halo.addColorStop(0, `rgba(255,180,80,${0.3 + scene.energy * 0.3})`); halo.addColorStop(1, 'rgba(255,120,60,0)'); g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 1.75, 0, TAU); g.fill();
  // Stand
  g.fillStyle = '#1a0512'; g.beginPath(); g.moveTo(cx - R * 0.16, cy); g.lineTo(cx - R * 0.5, cy + R * 1.32); g.lineTo(cx + R * 0.5, cy + R * 1.32); g.lineTo(cx + R * 0.16, cy); g.fill();
  g.strokeStyle = gold(cx - R * 0.5, cy, cx + R * 0.5, cy + R); g.lineWidth = R * 0.03; g.stroke();
  // Rim
  g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 40; g.shadowOffsetY = 18; g.fillStyle = gold(cx - R, cy - R, cx + R, cy + R); g.beginPath(); g.arc(cx, cy, R * 1.115, 0, TAU); g.fill(); g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0;
  g.fillStyle = '#3a0716'; g.beginPath(); g.arc(cx, cy, R * 1.088, 0, TAU); g.fill(); g.fillStyle = gold(cx + R, cy - R, cx - R, cy + R); g.beginPath(); g.arc(cx, cy, R * 1.012, 0, TAU); g.fill();
  // Face, smeared across the distance it covers in one frame
  const smear = Math.min(0.5, Math.abs(omega) / 60), copies = smear > 0.012 ? Math.min(9, 2 + Math.round(smear * 46)) : 1;
  for (let i = 0; i < copies; i++) { g.save(); g.translate(cx, cy); g.rotate(angle - smear * i / copies * 1.25); g.globalAlpha = 1 / (i + 1); g.drawImage(face, -R, -R, R * 2, R * 2); g.restore(); }
  g.globalAlpha = 1;
  if (hit >= 0) {
    const a = angle + hit * S, p = 0.5 + 0.5 * Math.sin(hitT * 9), won = segs()[hit] > 0;
    g.globalCompositeOperation = 'lighter'; g.fillStyle = won ? `rgba(255,255,255,${0.14 + 0.3 * p})` : 'rgba(160,120,255,.10)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R * 0.985, a, a + S); g.fill(); g.globalCompositeOperation = 'source-over';
    if (won) { g.strokeStyle = '#fff6cf'; g.lineWidth = R * 0.014; g.stroke(); }
  }
  // Pegs on the segment edges
  for (let i = 0; i < N; i++) { const a = angle + i * S, x = cx + Math.cos(a) * R * 0.955, y = cy + Math.sin(a) * R * 0.955, r = R * 0.021; g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.arc(x, y + r * 0.5, r * 1.1, 0, TAU); g.fill(); const c = g.createRadialGradient(x - r * 0.4, y - r * 0.4, 0, x, y, r); c.addColorStop(0, '#fff'); c.addColorStop(0.5, '#ffd76a'); c.addColorStop(1, '#8c4704'); g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  // Hub
  g.fillStyle = gold(cx - R * 0.2, cy - R * 0.2, cx + R * 0.2, cy + R * 0.2); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 20; g.beginPath(); g.arc(cx, cy, R * 0.185, 0, TAU); g.fill(); g.shadowColor = 'transparent';
  const core = g.createRadialGradient(cx - R * 0.04, cy - R * 0.05, 0, cx, cy, R * 0.145); core.addColorStop(0, '#ffb3c4'); core.addColorStop(0.35, '#ff2f5e'); core.addColorStop(1, '#5a0520'); g.fillStyle = core; g.beginPath(); g.arc(cx, cy, R * 0.14, 0, TAU); g.fill();
  g.save(); g.translate(cx, cy); g.rotate(angle); g.fillStyle = '#ffe9a8'; g.beginPath(); for (let k = 0; k < 16; k++) { const rr = (k % 2 ? 0.045 : 0.105) * R, t = k * Math.PI / 8; g.lineTo(Math.cos(t) * rr, Math.sin(t) * rr); } g.fill(); g.restore();
  // Bulbs
  const B = 40; g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < B; i++) {
    const a = i / B * TAU - Math.PI / 2, x = cx + Math.cos(a) * R * 1.05, y = cy + Math.sin(a) * R * 1.05;
    const on = lights === 'spin' ? ((i - Math.floor(now * 22)) % 8 + 8) % 8 < 3 : lights === 'win' ? Math.floor(now * 4.4 + i) % 2 === 0 : lights === 'slow' ? ((i + Math.floor(now * 7)) % 4) === 0 : Math.floor(now * 1.6 + i) % 2 === 0;
    const q = R * 0.17 * (on ? 1 : 0.55); g.globalAlpha = on ? 1 : 0.3; g.drawImage(fx.glowSprite(lights === 'win' && i % 3 === 0 ? '#ff5fae' : '#ffc56a'), x - q / 2, y - q / 2, q, q);
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  // Flapper
  g.save(); g.translate(cx, cy - R * 1.155); g.rotate(flap.a);
  g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 14; g.shadowOffsetY = 6; g.fillStyle = '#4a0614'; g.beginPath(); g.moveTo(-R * 0.078, -R * 0.03); g.quadraticCurveTo(0, -R * 0.12, R * 0.078, -R * 0.03); g.lineTo(R * 0.012, R * 0.225); g.lineTo(-R * 0.012, R * 0.225); g.closePath(); g.fill(); g.shadowColor = 'transparent';
  const red = g.createLinearGradient(-R * 0.07, 0, R * 0.07, 0); red.addColorStop(0, '#ff8a9c'); red.addColorStop(0.45, '#ff2f55'); red.addColorStop(1, '#9c0a28'); g.fillStyle = red; g.beginPath(); g.moveTo(-R * 0.062, -R * 0.028); g.quadraticCurveTo(0, -R * 0.1, R * 0.062, -R * 0.028); g.lineTo(R * 0.006, R * 0.2); g.lineTo(-R * 0.006, R * 0.2); g.closePath(); g.fill();
  g.fillStyle = gold(-R * 0.04, -R * 0.04, R * 0.04, R * 0.04); g.beginPath(); g.arc(0, -R * 0.022, R * 0.036, 0, TAU); g.fill(); g.restore();
  g.restore();
}

// ---- Motion ----
const TURN = { slow: 5600, fast: 2000 };
onFrame((dt, now) => {
  const before = angle;
  if (spin) {
    spin.t = Math.min(spin.ms, spin.t + dt * 1000);
    const k = spin.t / spin.ms, lead = 0.045;
    // A short wind-back, then a long coast that dies away like a real wheel
    const p = k < lead ? -0.006 * Math.sin(k / lead * Math.PI) : 1 - (1 - (k - lead) / (1 - lead)) ** 3.35;
    angle = lerp(spin.from, spin.to, p);
    const late = clamp((k - 0.66) / 0.34);
    zoom = lerp(zoom, spin.quick || calm() ? 0 : ease.inOut(late), 1 - Math.exp(-dt * 6)); dark = lerp(dark, spin.quick ? 0 : late * 0.8, 1 - Math.exp(-dt * 5));
    lights = k > 0.72 ? 'slow' : 'spin';
    if (k >= 1) { const done = spin.done; spin = null; done(); }
  } else {
    if (!busy) angle += dt * 0.05;
    zoom = lerp(zoom, 0, 1 - Math.exp(-dt * 3.4)); dark = lerp(dark, 0, 1 - Math.exp(-dt * 4));
  }
  omega = dt ? (angle - before) / dt : 0;
  // Every segment edge that passes the top is a peg striking the flapper
  const edge = a => Math.floor((a + Math.PI / 2) / S);
  const passed = Math.abs(edge(angle) - edge(before));
  if (passed && busy) {
    flap.v -= Math.min(26, 7 + Math.abs(omega) * 2.2) * Math.sign(omega || 1);
    sound.peg2(clamp(Math.abs(omega) / 14));
    if (Math.abs(omega) < 3.2 && !calm()) { const q = tip(); fx.burst(q.x, q.y, { n: 4, colors: ['#fff3c4', '#ffb52e'], speed: [50, 220], life: [0.12, 0.3], size: [1, 2.6] }); }
  }
  flap.v += (-flap.a * 620 - flap.v * 17) * dt; flap.a = clamp(flap.a + flap.v * dt, -0.95, 0.5);
  hitT += dt; draw(now);
});
const tip = () => ({ x: cx, y: cy - R * 0.95 });

// ---- Playing ----
let busy = false, auto = false;
async function play() {
  if (busy) { if (spin && spin.t < spin.ms * 0.8) spin.t = Math.max(spin.t, spin.ms * 0.62); return; }
  if (bet.value > hud.shown) { stopAuto(); refused({ short: true }); return; }
  busy = true; hit = -1; bet.lock(true); lockWheels(true); hud.playing++; meter.clear(); meter.say(''); sound.press();
  const staked = bet.value, quick = prefs.get('turbo'); hud.spend(staked); go.label('Skip ahead');
  const r = await post('/api/play/wheel', { bet: staked, wheel: kind });
  if (!r.ok) { hud.playing--; hud.spend(-staked); stopAuto(); done(); refused(r); return; }
  const rest = -Math.PI / 2 - (r.segment + r.rest) * S;                     // the angle that puts this segment under the pointer
  const turns = quick ? 2 : 5;
  const to = angle + turns * TAU + ((((rest - angle) % TAU) + TAU) % TAU);
  sound.whoosh(true, 0.5); scene.energy = 0.35; sound.score.lift = 0.8;
  await new Promise(ok => { spin = { from: angle, to, t: 0, ms: (quick ? TURN.fast : TURN.slow) + rand(-200, 300), quick, done: ok }; });
  await land(r, staked);
  hud.playing--; hud.settle(r.state); announce(r.events);
  await wait(quick || auto ? 260 : 620); done();
  if (checkBroke()) stopAuto(); else if (auto) setTimeout(() => auto && !busy && play(), quick ? 120 : 420);
}

async function land(r, staked) {
  hit = under(angle); hitT = 0;
  const li = $(`#legend li[data-pay="${r.pay}"]`); li?.classList.add('hit'); setTimeout(() => li?.classList.remove('hit'), 1900);
  const at = tip(), [hi] = PAINT[r.pay];
  if (r.pay > 1) {
    lights = 'win'; scene.energy = clamp(0.4 + r.pay * 0.1); pulse(0.9); meter.say(`${fmtX(r.pay)}`);
    fx.ring(at.x, at.y, { end: R * 1.1, width: 22, color: hi, life: 0.8 });
    fx.burst(at.x, at.y, { n: 40, kinds: ['star', 'spark', 'glow'], colors: [hi, '#fff3c4', '#ffffff'], speed: [120, 620], g: 380 });
    if (r.pay >= 2) { sound.cheer(r.pay >= 5); fx.confetti(r.pay >= 5 ? 190 : 80); fx.shake(0.16 + r.pay * 0.04); }
    await celebrate({ payout: r.payout, stake: staked, from: at, quick: true });
  } else if (r.payout) { lights = 'idle'; meter.say('Even money. Your bet comes back.'); await celebrate({ payout: r.payout, stake: staked, from: at, quick: true }); }
  else { lights = 'idle'; meter.say('Nothing on this one'); sound.tone(196, { type: 'triangle', dur: 0.32, vol: 0.14, to: 130, wet: 0.2 }); }
}
function done() { busy = false; scene.energy = 0; sound.score.lift = 0; lights = 'idle'; bet.lock(false); lockWheels(false); go.label('Spin', '', icon('spin')); }

const lockWheels = on => $$('#wheels button').forEach(b => { b.disabled = on; });
function stopAuto() { auto = false; autoLed.set(false); }
function setWheel(v) {
  kind = v; prefs.set('wheel', v); hit = -1;
  const list = segs(), count = {}; list.forEach(p => { count[p] = (count[p] || 0) + 1; });
  $$('#wheels button').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.v === v)); b.lastElementChild.textContent = fmtX(Math.max(...wheels[b.dataset.v])); });
  const wins = list.filter(p => p > 1).length / N;
  $('#wheel-note').innerHTML = `<b>${pct(wins, 0)}</b> of this wheel pays more than your bet.`;
  $('#legend').replaceChildren(...Object.keys(count).map(Number).sort((a, b) => b - a).map(p => el('li', { 'data-pay': p, style: `--c:${PAINT[p][0]}`, html: `<i></i>${p ? fmtX(p) : '0'}<small>${pct(count[p] / N, 0)}</small>` })));
  if (R) paintFace();
}

start(boot.world, { game: boot.game, onPress: play });
scene.fps = 60;
toggle('Turbo', { on: prefs.get('turbo'), change: v => prefs.set('turbo', v), title: 'Shorter spins' });
const autoLed = toggle('Auto', { change: v => { auto = v; if (v && !busy) play(); }, title: 'Keep spinning' });
$$('#wheels button').forEach(b => b.addEventListener('click', () => { if (busy) return; setWheel(b.dataset.v); sound.whoosh(true, 0.35); angle += 0.5; }));
await document.fonts.load('40px "Lalezar Tabular"');
layout(); setWheel(kind); done();
new ResizeObserver(layout).observe($('#space')); addEventListener('resize', layout);
meter.say('Twenty segments. One spin.');

setOdds('How the Fortune Wheel pays', () => `
  <p>Each wheel has 20 segments of equal size, so the odds are simply how many of each there are.</p>
  ${Object.entries(wheels).map(([name, list]) => { const c = {}; list.forEach(p => { c[p] = (c[p] || 0) + 1; }); return `<div><h3>${name[0].toUpperCase() + name.slice(1)}, returns ${pct(returns[name])}</h3><table><tr><th>Pays</th><th>Segments</th><th>Chance</th></tr>${Object.keys(c).map(Number).sort((a, b) => b - a).map(p => `<tr><td>${p ? fmtX(p) : 'Nothing'}</td><td>${c[p]}</td><td>${pct(c[p] / N, 0)}</td></tr>`).join('')}</table></div>`; }).join('')}`);
$('.triple').append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Odds`, style: 'right:18px;top:0' }));
