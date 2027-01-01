// Aether Crash. The rocket climbs from the city out past the planets. The house
// holds the crash point and only says it once the flight is over.
import { $, boot, el, icon, fmt, fmtX2, clamp, lerp, rand, pick, TAU, prefs, calm, pct } from '../core/util.js';
import { onFrame, wait, ease, hitStop } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, hud, bet, go, meter, celebrate, announce, refused, say, setOdds, openOdds, checkBroke, scene, pulse, get, post } from '../core/shell.js';

const { rate: RATE, max: MAX, return: RETURN } = boot.rules;
const ZONES = [[1, 'On the pad'], [1.12, 'Over the city'], [1.5, 'Into the clouds'], [2.1, 'Stratosphere'], [3.2, 'Edge of space'], [5, 'Earth orbit'], [7.5, 'Passing the moon'], [13, 'Open space'], [19, 'The ringed world'], [30, 'Nebula'], [60, 'Deep space'], [150, 'Beyond the charts']];
const HEAT = ['#ff8f3f', '#ffb52e', '#ffd15c', '#6fd8ff', '#5f9bff', '#a88bff', '#ff6fd0', '#ff5fae'];

const canvas = $('#sky'), g = canvas.getContext('2d'), multBox = $('#mult'), multN = $('#mult-n'), zoneN = $('#zone'), stage = $('.flight');
let W = 0, H = 0, D = 1;
const art = {};
for (const k of ['rocket', 'capsule']) { art[k] = new Image(); art[k].src = `/static/img/${k}.svg`; }

// ---- Flight state ----
let mode = 'idle';                 // idle, arming, flying, out (cashed, still climbing), down
let round = null, t0 = 0, mult = 1, staked = 0, goal = null, listening = null, engine = null, beat = 0, lastWhole = 1, lastZone = '';
const ship = { x: 0, y: 0, tilt: 0, rise: 0, shown: true, throttle: 0, bob: 0 };
const pod = { on: false, x: 0, y: 0, vy: 0, t: 0 };
let fly = 0, blast = 0;

let top = 0, floor = 0;            // the stage between the bar and the deck, in page pixels
function resize() {
  const r = stage.getBoundingClientRect(), box = $('#auto-box').getBoundingClientRect();
  W = innerWidth; H = innerHeight; D = Math.min(2, devicePixelRatio || 1);
  top = r.top; floor = W <= 900 ? box.top - 6 : r.bottom;
  canvas.width = W * D; canvas.height = H * D;
}
new ResizeObserver(resize).observe(stage); addEventListener('resize', resize); resize();

const size = () => clamp(Math.min(W * 0.34, (floor - top) * 0.4), 104, 290);
const home = () => ({ x: W / 2, y: top + (floor - top) * (W <= 900 ? 0.68 : 0.64) });
const padTop = () => floor - size() * 0.10;
const page = (x, y) => ({ x, y });
const nozzle = () => { const s = size(), a = ship.tilt; return { x: ship.x - Math.sin(a) * s * 0.5, y: ship.y + Math.cos(a) * s * 0.5 }; };

// ---- Exhaust: its own pool, drawn under the rocket ----
const flames = [];
function exhaust(dt) {
  if (ship.throttle <= 0.02 || !ship.shown) return;
  const n = nozzle(), s = size(), power = ship.throttle;
  const count = calm() ? 1 : Math.round(2 + power * 3);
  for (let i = 0; i < count; i++) flames.push({ x: n.x + rand(-1, 1) * s * 0.075, y: n.y, vx: -Math.sin(ship.tilt) * 300 + rand(-34, 34), vy: (430 + power * 560) * rand(0.7, 1.15), t: 0, life: rand(0.22, 0.46), s: s * rand(0.14, 0.26) * (0.7 + power * 0.5), hue: Math.random() });
  if (!calm() && Math.random() < 0.5) flames.push({ smoke: true, x: n.x + rand(-9, 9), y: n.y + s * 0.3, vx: rand(-44, 44), vy: 260 + power * 260, t: 0, life: rand(0.9, 1.6), s: s * 0.18 });
}
const heatNow = () => HEAT[Math.min(HEAT.length - 1, Math.floor(Math.log2(Math.max(1, mult)) * 1.3))];

function render(dt, now) {
  g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
  const s = size();
  drawPad(s, now);
  exhaust(dt);
  const hot = heatNow();
  for (const pass of ['smoke', 'fire']) {
    g.globalCompositeOperation = pass === 'fire' ? 'lighter' : 'source-over';
    for (let i = flames.length - 1; i >= 0; i--) {
      const f = flames[i];
      if (!!f.smoke !== (pass === 'smoke')) continue;
      f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt;
      const k = f.t / f.life;
      if (k >= 1 || f.y > H + 200) { flames[i] = flames[flames.length - 1]; flames.pop(); continue; }
      if (f.smoke) { const z = f.s * (1 + k * 3.4); g.globalAlpha = 0.13 * (1 - k); g.fillStyle = '#b9c6ee'; g.beginPath(); g.arc(f.x, f.y, z / 2, 0, TAU); g.fill(); }
      else { const z = f.s * (1.25 - k) * 2.1; g.globalAlpha = (1 - k) * 0.85; g.drawImage(fx.glowSprite(k < 0.16 ? '#fff3c4' : f.hue < 0.5 ? hot : '#ff6a1e'), f.x - z / 2, f.y - z / 2, z, z * 1.35); }
    }
  }
  g.globalAlpha = 1;
  if (ship.shown && art.rocket.complete) {
    const n = nozzle();
    if (ship.throttle > 0.02) { const z = s * (0.95 + 0.1 * Math.sin(now * 47)) * (0.6 + ship.throttle * 0.6); g.drawImage(fx.glowSprite('#ff8f3f'), n.x - z / 2, n.y - z * 0.34, z, z); }
    g.globalCompositeOperation = 'source-over';
    g.save(); g.translate(ship.x, ship.y); g.rotate(ship.tilt);
    const w = s * 140 / 228; g.drawImage(art.rocket, -w / 2, -s / 2, w, s); g.restore();
  }
  g.globalCompositeOperation = 'source-over';
  if (pod.on) {
    pod.t += dt; const open = ease.outBack(clamp((pod.t - 0.35) / 0.5));
    pod.vy += ((open > 0.2 ? 62 : 420) - pod.vy) * (1 - Math.exp(-dt * 4)); pod.y += pod.vy * dt; pod.x += Math.sin(pod.t * 1.7) * 26 * dt + 46 * dt * Math.exp(-pod.t);
    const h = s * 0.62, w = h * 140 / 180;
    g.save(); g.translate(pod.x, pod.y); g.rotate(Math.sin(pod.t * 1.9) * 0.16);
    g.save(); g.beginPath(); g.rect(-w, -h / 2 + h * 0.68, w * 2, h * 0.4); g.clip(); g.drawImage(art.capsule, -w / 2, -h / 2, w, h); g.restore();
    if (open > 0) { g.save(); g.translate(0, h * 0.2); g.scale(open, open); g.beginPath(); g.rect(-w, -h * 0.72, w * 2, h * 0.7); g.clip(); g.drawImage(art.capsule, -w / 2, -h / 2 - h * 0.2, w, h); g.restore(); }
    g.restore();
    if (pod.y > H + s) pod.on = false;
  }
}

/** The launch pad slides away beneath the rocket as it climbs. */
function drawPad(s, now) {
  const y = padTop() + fly * s * 2.1 + ship.rise * s * 0.9;
  if (y > H + s) return;
  const x = W / 2, w = s * 1.15, lit = mode === 'arming' || ship.throttle > 0.1;
  for (const side of [-1, 1]) {                                   // gantries
    const tx = x + side * s * 0.74, h = s * 0.98;
    g.strokeStyle = '#1b2148'; g.lineWidth = s * 0.03; g.beginPath(); g.moveTo(tx - s * 0.05, y); g.lineTo(tx - s * 0.05, y - h); g.lineTo(tx + s * 0.05, y - h); g.lineTo(tx + s * 0.05, y); g.stroke();
    g.lineWidth = s * 0.014; g.beginPath(); for (let i = 0; i < 7; i++) { g.moveTo(tx - s * 0.05, y - h * i / 7); g.lineTo(tx + s * 0.05, y - h * (i + 1) / 7); g.moveTo(tx + s * 0.05, y - h * i / 7); g.lineTo(tx - s * 0.05, y - h * (i + 1) / 7); } g.stroke();
    const on = Math.sin(now * (lit ? 13 : 2.4) + side) > 0;
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = on ? 1 : 0.25; const z = s * 0.3; g.drawImage(fx.glowSprite(lit ? '#ff8f3f' : '#ff4b62'), tx - z / 2, y - h - z / 2, z, z); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  const deck = g.createLinearGradient(0, y, 0, y + s * 0.2); deck.addColorStop(0, '#59649c'); deck.addColorStop(0.16, '#262d5c'); deck.addColorStop(1, '#0c1030');
  g.fillStyle = deck; g.beginPath(); g.moveTo(x - w * 0.78, y); g.lineTo(x + w * 0.78, y); g.lineTo(x + w * 0.94, y + s * 0.13); g.lineTo(x + w * 0.94, y + s * 1.6); g.lineTo(x - w * 0.94, y + s * 1.6); g.lineTo(x - w * 0.94, y + s * 0.13); g.fill();
  for (let i = -5; i <= 5; i++) { const on = lit ? (Math.floor(now * 16) + Math.abs(i)) % 3 === 0 : (Math.floor(now * 2) + i + 10) % 2 === 0; g.fillStyle = on ? '#ffc940' : '#3a3157'; g.fillRect(x + i * w * 0.155 - s * 0.03, y + s * 0.045, s * 0.06, s * 0.026); }
}

// ---- Every frame ----
onFrame((dt, now) => {
  const h = home(), air = mode === 'flying' || mode === 'out';
  if (air) {
    if (mode === 'out') glide();
    else mult = Math.min(MAX, Math.max(1, Math.floor(Math.exp(RATE * Math.max(0, performance.now() - t0) / 1000) * 100) / 100));
    paintMult();
  }
  const a = air ? Math.log(mult) : mode === 'down' ? Math.log(mult) : 0;
  const speed = air ? clamp(0.18 + a * 0.24) : 0;
  fly += dt * (air ? 1.1 + speed * 7 : 0);
  ship.throttle = lerp(ship.throttle, mode === 'arming' ? 0.55 : air ? 0.55 + speed * 0.5 : 0, 1 - Math.exp(-dt * 7));
  const shakeAmt = air ? speed * 2.6 : mode === 'arming' ? 1.6 : 0;
  ship.tilt = lerp(ship.tilt, air ? Math.sin(now * 0.9) * 0.05 + 0.02 : 0, 1 - Math.exp(-dt * 3));
  ship.rise = lerp(ship.rise, air ? 1 : 0, 1 - Math.exp(-dt * (air ? 1.3 : 9)));
  ship.x = h.x + (air ? Math.sin(now * 0.63) * W * 0.014 : 0) + rand(-1, 1) * shakeAmt;
  ship.y = lerp(padTop() - size() * 0.485, h.y, ship.rise) + rand(-1, 1) * shakeAmt + (air ? Math.sin(now * 1.3) * 5 : 0);
  blast = Math.max(0, blast - dt * 0.9);
  scene.snap = true;
  scene.params = [lerp(scene.params[0], a, air || mode === 'down' ? 1 - Math.exp(-dt * 9) : 1 - Math.exp(-dt * 2.6)), fly, lerp(scene.params[2], speed, 1 - Math.exp(-dt * 3)), blast];
  scene.energy = air ? speed : 0;
  engine?.set(speed); sound.score.lift = air ? clamp(0.3 + speed) : 0;
  if (mode === 'flying') {
    go.label('Cash out', `${icon('chip')}<span class="n">${fmt(Math.floor(staked * mult + 0.5))}</span>`);
    if ((beat -= dt) < 0) { beat = lerp(0.9, 0.36, speed); if (mult > 1.6) sound.tone(64, { dur: 0.13, vol: 0.2 + speed * 0.16, to: 42 }); }
  }
  render(dt, now);
});

function paintMult() {
  if (mode === 'out') { zoneN.textContent = outTo > outFrom ? `The rocket flies on: ${fmtX2(mult)}` : ''; return; }
  if (mode !== 'flying') return;
  const text = fmtX2(mult);
  if (multN.textContent !== text) multN.textContent = text;
  const whole = Math.floor(mult), zone = ZONES.findLast(z => mult >= z[0])[1];
  multBox.style.setProperty('--heat', heatNow());
  if (whole > lastWhole && (whole <= 10 || whole % 5 === 0)) {
    multN.animate([{ transform: 'scale(1.16)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' });
    if (mode === 'flying') sound.milestone(Math.min(14, whole - 2));
    const c = page(ship.x, ship.y); fx.ring(c.x, c.y, { size: size() * 0.6, end: size() * 1.6, width: 9, color: heatNow(), life: 0.7 });
    pulse(0.6);
  }
  lastWhole = whole;
  if (zone !== lastZone) { lastZone = zone; zoneN.textContent = zone; zoneN.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: 'ease-out' }); }
}

// ---- Playing ----

let outFrom = 1, outTo = 1, outStart = 0, outMs = 0;
/** After a cash-out the empty rocket races on to where it was always going to end. */
function glide() {
  const k = clamp((performance.now() - outStart) / outMs);
  mult = Math.floor(Math.exp(lerp(Math.log(outFrom), Math.log(outTo), ease.inQuad(k) * 0.4 + k * 0.6)) * 100) / 100;
  if (k >= 1) { mult = outTo; explode(true); }
}

async function launch() {
  if (bet.value > hud.shown) { refused({ short: true }); return; }
  goal = readAuto();
  mode = 'arming'; staked = bet.value; go.enable(false); bet.lock(true); stage.classList.add('flying');
  hud.playing++; hud.spend(staked); meter.clear(); meter.say('');
  Object.assign(ship, { shown: true }); pod.on = false; mult = 1; lastWhole = 1; lastZone = ''; multBox.className = 'mult'; multN.textContent = '1.00×'; zoneN.textContent = 'Ignition';
  engine?.stop(0.02); engine = sound.engine(); sound.press();
  await wait(prefs.get('turbo') ? 160 : 620);
  const sent = performance.now(), r = await post('/api/play/crash/start', { bet: staked, auto: goal });
  if (!r.ok) { hud.playing--; hud.spend(-staked); land(); refused(r); if (r.open) resume(r.open); return; }
  begin(r.round, (performance.now() + sent) / 2);
}

function begin(id, at) {
  round = id; t0 = at; mode = 'flying'; go.mode(true); go.enable(true);
  sound.whoosh(true, 0.9); fx.shake(0.45);
  const n = page(nozzle().x, nozzle().y);
  if (!calm()) for (let i = 0; i < 26; i++) fx.emit('smoke', { x: n.x + rand(-60, 60), y: n.y + rand(0, 30), vx: rand(-320, 320), vy: rand(-40, 60), drag: 1.7, size: 60, end: 260, life: rand(0.8, 1.9), alpha: 0.5, color: '#a9b4dc', vr: rand(-1, 1) });
  listen(id);
}

async function listen(id) {
  listening = new AbortController();
  const r = await get(`/api/play/crash/wait?round=${id}`, { signal: listening.signal });
  if (round !== id || mode !== 'flying' || r.aborted) return;
  if (!r.ok) { if (r.offline) { await wait(600); listen(id); } else { land(); refused(r); } return; }
  settle(r);
}

async function cashOut() {
  if (mode !== 'flying') return;
  const id = round, shown = mult;
  mode = 'out'; outFrom = outTo = shown; outStart = performance.now(); outMs = 1e9;      // hold the number while the house answers
  go.enable(false); sound.press();
  const r = await post('/api/play/crash/cashout', { round: id, shown });
  listening?.abort();
  if (!r.ok) { mode = 'flying'; go.enable(true); refused(r); return; }
  settle(r);
}

async function settle(r) {
  round = null; go.mode(false); go.enable(false); go.label('Launch', '', icon('rocket'));
  addPoint(r.point);
  if (r.result === 'crash') { mult = r.point; mode = 'flying'; explode(false); finishRound(r, 1150); return; }
  // Banked: the capsule drops away while the empty rocket flies on
  mult = r.pay; outFrom = r.pay; outTo = Math.max(r.pay, r.point); outStart = performance.now();
  outMs = clamp(Math.log(outTo / outFrom) * 1500, 350, prefs.get('turbo') ? 1100 : 2600); mode = 'out';
  multBox.classList.add('out'); multN.textContent = fmtX2(r.pay);
  Object.assign(pod, { on: true, x: ship.x + size() * 0.1, y: ship.y, vy: -160, t: 0 });
  const c = page(ship.x, ship.y);
  sound.eject(); fx.ring(c.x, c.y, { end: 320, width: 18, color: '#35f39a' });
  fx.burst(c.x, c.y, { n: 34, kinds: ['spark', 'star'], colors: ['#7dffc0', '#ffffff', '#ffc940'], speed: [120, 560], g: 260 });
  meter.say(r.result === 'auto' ? `Auto cash-out at ${fmtX2(r.pay)}` : `Out at ${fmtX2(r.pay)}`);
  await celebrate({ payout: r.payout, stake: r.bet, from: page(pod.x, pod.y), quick: true });
  finishRound(r, 0);
}

async function finishRound(r, pause) {
  if (pause) await wait(pause);
  hud.playing--; hud.settle(r.state); announce(r.events);
  while (mode === 'out' || mode === 'down') await wait(60);
  land(); checkBroke();
}

function explode(empty) {
  const c = page(ship.x, ship.y), s = size();
  mode = 'down'; ship.shown = false; flames.length = 0; engine?.stop(0.03); engine = null; blast = empty ? 0.5 : 1;
  if (!empty) multN.textContent = fmtX2(mult);
  zoneN.textContent = empty ? `The rocket went at ${fmtX2(mult)}` : 'Crashed';
  multBox.className = `mult ${empty ? 'out' : 'down'}`;
  if (!empty) { hitStop(90); meter.say(`Gone at ${fmtX2(mult)}`); }
  sound.boom(empty ? 0.5 : 1); fx.shake(empty ? 0.25 : 0.95); fx.flash('#ff8a4a', empty ? 0.12 : 0.34, 420); pulse(1);
  const n = empty ? 0.5 : 1;
  fx.ring(c.x, c.y, { end: s * 3, width: 34 * n, color: '#ffd9a0', life: 0.8 }); fx.ring(c.x, c.y, { end: s * 1.9, width: 20 * n, color: '#ff6a1e', life: 0.55, squash: 0.34 });
  fx.burst(c.x, c.y, { n: 60 * n, kinds: ['spark'], colors: ['#fff3c4', '#ffb52e', '#ff6a1e'], speed: [200, 1150], g: 420, life: [0.5, 1.4], size: [2, 6] });
  fx.burst(c.x, c.y, { n: 26 * n, kinds: ['glow'], colors: ['#ff8f3f', '#ffd15c', '#ff4a2e'], speed: [40, 420], g: -60, drag: 3, life: [0.4, 1], size: [14, 40] });
  fx.burst(c.x, c.y, { n: 24 * n, kinds: ['shard'], colors: ['#dfe8ff', '#8fa4d8', '#e01f72', '#ff5a3c'], speed: [180, 820], g: 900, drag: 0.5, life: [1, 2], size: [7, 19], vr: 9 });
  if (!calm()) for (let i = 0; i < 18 * n; i++) fx.emit('smoke', { x: c.x + rand(-50, 50), y: c.y + rand(-50, 50), vx: rand(-170, 170), vy: rand(-190, 90), drag: 1.5, size: 90, end: 340, life: rand(1, 2.3), alpha: 0.55, color: pick(['#4a3a55', '#6b4a4a', '#2c2640']), vr: rand(-1, 1) });
  setTimeout(() => { if (mode === 'down') mode = 'idle'; }, prefs.get('turbo') ? 620 : empty ? 1150 : 1350);
}

function land() {
  mode = 'idle'; engine?.stop(0.1); engine = null; round = null;
  ship.shown = true; ship.rise = 0; ship.throttle = 0; fly = 0; mult = 1;
  bet.lock(false); stage.classList.remove('flying'); go.mode(false); go.enable(true); go.label('Launch', '', icon('rocket'));
  multBox.className = 'mult'; multN.textContent = '1.00×'; zoneN.textContent = 'Ready on the pad'; lastZone = '';
}

// ---- Controls ----

const auto = $('#auto');
$('#auto-down').innerHTML = icon('minus'); $('#auto-up').innerHTML = icon('plus');
const readAuto = () => { const v = parseFloat(auto.value.replace(/[^\d.]/g, '')); return v >= 1.01 ? Math.min(MAX, Math.round(v * 100) / 100) : null; };
function setAuto(v) {
  auto.value = v ? fmtX2(v) : ''; prefs.set('crash-auto', v);
  $('#auto-odds').textContent = v ? `Reaches ${fmtX2(v)} on ${pct(Math.min(1, RETURN / v))} of flights.` : 'Leave it off to call it yourself.';
}
auto.addEventListener('change', () => setAuto(readAuto())); auto.addEventListener('focus', () => auto.select());
auto.addEventListener('keydown', e => { if (e.key === 'Enter') auto.blur(); });
const STEPS = [1.2, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10, 15, 20, 25, 50, 100, 250, 500, 1000];
$('#auto-up').addEventListener('click', e => { e.preventDefault(); const v = readAuto() || 1; setAuto(STEPS.find(s => s > v) ?? MAX); sound.chip(); });
$('#auto-down').addEventListener('click', e => { e.preventDefault(); const v = readAuto(); setAuto(v ? STEPS.findLast(s => s < v) ?? null : null); sound.chip(); });

const points = $('#points');
function addPoint(p) {
  points.prepend(el('li', { class: p >= 10 ? 'high' : p >= 2 ? 'mid' : '' }, fmtX2(p)));
  while (points.children.length > 9) points.lastChild.remove();
}

start(boot.world, { game: boot.game, onPress: () => (mode === 'flying' ? cashOut() : mode === 'idle' && launch()) });
scene.fps = 60;
boot.history.slice(-9).forEach(addPoint);
setAuto(prefs.get('crash-auto') || null);
land();

function resume(open) {
  hud.playing++; staked = open.bet; goal = open.auto; stage.classList.add('flying'); bet.lock(true); ship.rise = 1;
  engine = sound.engine(); begin(open.round, performance.now() - open.elapsed * 1000);
}
if (boot.open) resume(boot.open);

setOdds('How Aether Crash pays', `
  <p>Cash out before the rocket goes and your bet is multiplied by the number on screen. The crash point is drawn by the house at launch and shown after every flight, including the ones you leave early.</p>
  <table><tr><th>Target</th><th>Reached on</th><th>Pays</th></tr>${[1.5, 2, 3, 5, 10, 25, 100].map(m => `<tr><td>${fmtX2(m)}</td><td>${pct(RETURN / m)}</td><td>${fmtX2(m)}</td></tr>`).join('')}</table>
  <p>About ${pct(1 - RETURN, 0)} of flights never leave the pad. Every target returns ${pct(RETURN, 0)} of what's bet over the long run.</p>`);
stage.append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Odds`, style: 'right:18px;top:0' }));
