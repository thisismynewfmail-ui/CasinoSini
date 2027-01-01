// What every flight game shares: the climb, getting out, banking half, auto, the
// history strip and being told how it ended. A game supplies the picture and the sound.
//
// The server draws the end at launch and keeps it. This page holds a request open and
// the answer arrives the instant the flight is over.
import { $, boot, el, icon, fmt, fmtX2, clamp, lerp, pct, prefs } from './util.js';
import { onFrame, wait, ease } from './loop.js';
import { sound } from './audio.js';
import { start, hud, bet, go, meter, toggle, celebrate, announce, refused, checkBroke, scene, get, post } from './shell.js';

const { rate: RATE, max: MAX, return: EDGE, halves: HALVES } = boot.rules;
const API = `/api/play/${boot.game}`;
const HOLD = 0.16;                      // at a ramp the number waits this long, so a miss can arrive before a leap is shown

/** The multiplier after so many seconds, to the same hundredth the server uses. */
export function multiplier(seconds, ramps = []) {
  let m = Math.exp(RATE * Math.max(0, seconds));
  for (const [at, boost] of ramps) if (seconds >= at) m *= boost;
  return clamp(Math.floor(m * 100 + 1e-7) / 100, 1, MAX);
}
const climb = (t, ramps) => multiplier(ramps.some(([at]) => t >= at && t < at + HOLD) ? ramps.find(([at]) => t >= at && t < at + HOLD)[0] - 1e-4 : t, ramps);

/** mode: idle, arming, flying, out (you left, it goes on) or down. t is seconds in the air. */
export const flight = { mode: 'idle', mult: 1, t: 0, ramps: [], bet: 0, share: 1, secured: 0, round: null };

const stage = $('.flight'), box = $('#mult'), multN = $('#mult-n'), zoneN = $('#zone');
let game, t0 = 0, goal = null, listening = null, whole = 1, zone = '', busy = false, auto = false, halfBtn = null, safe = null;
const turbo = () => prefs.get('turbo');
const worth = (share = flight.share) => Math.floor(flight.bet * share * flight.mult + 1e-9);

export const mark = text => { if (text !== zone) { zone = text; zoneN.textContent = text; zoneN.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: 'ease-out' }); } };
export const show = (text, cls = '') => { if (multN.textContent !== text) multN.textContent = text; box.className = `mult ${cls}`; };

// ---- Every frame ----

function frame(dt, now, real) {
  if (flight.mode === 'flying') {
    flight.t = Math.max(0, (performance.now() - t0) / 1000);
    const was = flight.mult; flight.mult = climb(flight.t, flight.ramps);
    show(fmtX2(flight.mult));
    box.style.setProperty('--heat', game.heat(flight.mult));
    const n = Math.floor(flight.mult);
    if (n > whole) {
      if (n <= 10 || n % 5 === 0) {
        multN.animate([{ transform: 'scale(1.16)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' });
        sound.milestone(Math.min(14, n - 2)); game.step?.(n);
      }
      whole = n;
    }
    if (flight.mult > was * 1.12 && flight.mult > 1.2) multN.animate([{ transform: 'scale(1.55) rotate(-3deg)' }, { transform: 'scale(1)' }], { duration: 700, easing: 'cubic-bezier(.16,1,.3,1)' });
    mark(game.zones.findLast(z => flight.mult >= z[0])[1]);
    go.label(game.cash, `${icon('chip')}<span class="n">${fmt(worth())}</span>`);
    if (halfBtn && flight.share === 1) halfBtn.lastElementChild.lastElementChild.textContent = fmt(worth(0.5));
  }
  game.frame(dt, now, real);
}

/** ln of the multiplier while there is one: how far into the journey the picture should be. */
export const reach = () => (flight.mode === 'idle' || flight.mode === 'arming' ? 0 : Math.log(flight.mult));

// ---- A round ----

async function launch() {
  if (busy) return;
  if (bet.value > hud.shown) { stopAuto(); refused({ short: true }); return; }
  busy = true; goal = readAuto();
  Object.assign(flight, { mode: 'arming', bet: bet.value, mult: 1, t: 0, ramps: [], share: 1, secured: 0 });
  whole = 1; zone = '';
  go.enable(false); bet.lock(true); stage.classList.add('flying', 'up');
  hud.playing++; hud.spend(flight.bet); meter.clear(); meter.say(''); show('1.00×'); mark(game.arming); sound.press();
  game.arm?.();
  await wait(turbo() ? 160 : game.armMs ?? 620);
  const sent = performance.now(), r = await post(`${API}/start`, { bet: flight.bet, auto: goal });
  if (!r.ok) {
    hud.playing--; hud.spend(-flight.bet); stopAuto(); idle();
    if (r.open) resume(r.open); else refused(r);
    return;
  }
  flight.ramps = r.ramps;
  begin(r.round, (performance.now() + sent) / 2);
}

function begin(round, at, resumed = false) {
  Object.assign(flight, { mode: 'flying', round }); t0 = at; busy = true;
  document.body.classList.add('airborne');
  go.mode(true); go.enable(true); if (halfBtn) halfBtn.disabled = flight.share < 1;
  game.lift?.(resumed);
  listen(round);
}

async function listen(round) {
  listening?.abort(); listening = new AbortController();
  const r = await get(`${API}/wait?round=${round}`, { signal: listening.signal });
  if (flight.round !== round || flight.mode !== 'flying' || r.aborted) return;
  if (r.ok) { meter.say(''); settle(r); return; }
  if (!r.offline) { hud.playing--; idle(); refused(r); return; }
  meter.say('Lost the line to the casino. Trying again.');
  await wait(700); listen(round);
}

async function cashOut() {
  if (flight.mode !== 'flying') return;
  const { round, mult } = flight;
  flight.mode = 'out'; go.enable(false); if (halfBtn) halfBtn.disabled = true; sound.press(); show(fmtX2(mult), 'out');
  const r = await post(`${API}/cashout`, { round, shown: mult });
  if (r.ok) { listening?.abort(); settle(r); return; }
  flight.mode = 'flying'; go.enable(true); if (halfBtn) halfBtn.disabled = flight.share < 1;      // it never got there: still flying
  refused(r); listen(round);
}

async function bankHalf() {
  if (flight.mode !== 'flying' || flight.share < 1 || halfBtn.disabled) return;
  const { round, mult } = flight;
  halfBtn.disabled = true; sound.press(); game.halfPress?.();
  const r = await post(`${API}/cashout`, { round, shown: mult, half: true });
  if (flight.round !== round) return;
  if (!r.ok) { halfBtn.disabled = flight.mode !== 'flying'; refused(r); return; }
  if (r.result !== 'half') { listening?.abort(); settle(r); return; }
  keep(r.secured, r.pay); game.half?.(r);
}
function keep(amount, pay) {
  Object.assign(flight, { share: 0.5, secured: amount });
  halfBtn.disabled = true; halfBtn.firstElementChild.textContent = game.halfDone; halfBtn.lastElementChild.lastElementChild.textContent = fmt(amount);
  safe.hidden = false; safe.innerHTML = `${icon('chip')}<b>${fmt(amount)}</b> safe at ${fmtX2(pay)}`;
}

async function settle(r) {
  flight.round = null; document.body.classList.remove('airborne'); go.mode(false); go.enable(false); go.label(game.go, '', icon(game.icon));
  addPoint(r.point);
  if (r.result === 'crash') {
    flight.mult = r.point; flight.mode = 'down'; show(fmtX2(r.point), 'down'); mark(game.ended?.(r) ?? 'Gone');
    meter.say(r.payout ? `Gone at ${fmtX2(r.point)}. The half you sent up is yours.` : `Gone at ${fmtX2(r.point)}`);
    const over = game.crash(r);
    if (r.payout) await wait(450);
    await Promise.all([over, r.payout ? celebrate({ payout: r.payout, stake: r.bet }) : null]);
  } else {
    flight.mult = r.pay; flight.mode = 'out'; show(fmtX2(r.pay), 'out');
    meter.say(`${r.result === 'auto' ? 'Auto cash-out' : 'Out'} at ${fmtX2(r.pay)}${r.secured ? `, with ${fmt(r.secured)} already up` : ''}`);
    const from = game.out(r);
    await Promise.all([celebrate({ payout: r.payout, stake: r.bet, from }), game.away?.(r)]);
  }
  hud.playing--; hud.settle(r.state); announce(r.events);
  idle();
  if (checkBroke()) stopAuto(); else if (auto) setTimeout(() => auto && !busy && launch(), turbo() ? 180 : 520);
}

/** Runs the multiplier on from where you left to where it would have ended. */
export async function playOn(r, say, ms) {
  const from = Math.log(r.pay), to = Math.log(Math.max(r.pay, r.point)), began = performance.now();
  for (let k = 0; k < 1;) {
    await wait(0); k = clamp((performance.now() - began) / ms);
    flight.mult = Math.floor(Math.exp(lerp(from, to, ease.inQuad(k) * 0.4 + k * 0.6)) * 100) / 100;
    zoneN.textContent = say(fmtX2(flight.mult));
  }
  flight.mult = Math.max(r.pay, r.point);
}
export const afterMs = r => clamp(Math.log(Math.max(r.pay, r.point) / r.pay) * 1500, 350, turbo() ? 1000 : 2400);

function idle() {
  Object.assign(flight, { mode: 'idle', mult: 1, t: 0, round: null, ramps: [], share: 1, secured: 0 });
  busy = false; zone = ''; safe.hidden = true; if (halfBtn) halfBtn.firstElementChild.textContent = game.halfLabel;
  document.body.classList.remove('airborne'); stage.classList.remove('flying', 'up'); bet.lock(false);
  go.mode(false); go.enable(true); go.label(game.go, '', icon(game.icon)); show('1.00×'); mark(game.idle);
  game.reset?.();
}

function resume(open) {
  Object.assign(flight, { bet: open.bet, ramps: open.ramps, share: open.secured ? 0.5 : 1, mult: 1 });
  hud.playing++; bet.lock(true); stage.classList.add('flying', 'up'); goal = open.auto;
  flight.t = open.elapsed; flight.mult = climb(open.elapsed, open.ramps); whole = Math.floor(flight.mult);
  if (open.secured) keep(open.secured, open.half_pay);
  begin(open.round, performance.now() - open.elapsed * 1000, true);
}

// ---- Auto cash-out, and auto launch ----

const autoIn = $('#auto'), STEPS = [1.2, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10, 15, 20, 25, 50, 100, 250, 500, 1000];
const readAuto = () => { const v = parseFloat(autoIn.value.replace(/[^\d.]/g, '')); return v >= 1.01 ? Math.min(MAX, Math.round(v * 100) / 100) : null; };
function setAuto(v) {
  autoIn.value = v ? fmtX2(v) : ''; prefs.set(`${boot.game}-auto`, v);
  $('#auto-odds').textContent = v ? game.autoNote?.(v) ?? `Gets there ${pct(Math.min(1, EDGE / v))} of the time.` : 'Leave it off to call it yourself.';
}
let autoLed;
function stopAuto() { if (auto) { auto = false; autoLed.set(false); } }
function runAuto(on) {
  auto = on;
  if (on && !readAuto()) { setAuto(2); meter.say('Auto leaves at 2.00×'); }
  if (on && !busy) launch();
}

const points = $('#points');
function addPoint(p) {
  points.prepend(el('li', { class: p >= 10 ? 'high' : p >= 2 ? 'mid' : '' }, fmtX2(p)));
  while (points.children.length > 9) points.lastChild.remove();
}

/**
 * Run the page. The game gives: go, icon, cash, idle, arming (words); zones [[from, name]];
 * heat(mult); frame(dt, now); and its moments: arm, lift, step, halfPress, half, out (returns
 * where the chips come from), away, crash (both may return a promise), ended, reset.
 */
export function fly(spec) {
  game = spec;
  start(boot.world, { game: boot.game, onPress: () => (flight.mode === 'flying' ? cashOut() : launch()) });
  scene.fps = 60;
  toggle('Turbo', { on: turbo(), change: v => prefs.set('turbo', v), title: 'Quicker starts and endings' });
  autoLed = toggle('Auto', { change: runAuto, title: 'Launch again after every round, leaving at the auto cash-out' });
  safe = $('#safe');
  if (HALVES) {
    halfBtn = el('button', { class: 'go half', id: 'half', title: 'H', html: `<span>${game.halfLabel}</span><small>${icon('chip')}<span class="n">0</span></small>`, onclick: bankHalf });
    document.body.classList.add('halves'); go.node.before(halfBtn);
    addEventListener('keydown', e => { if (e.key.toLowerCase() === 'h' && !e.repeat && !e.target.closest('input, dialog')) bankHalf(); });
  }
  $('#auto-down').innerHTML = icon('minus'); $('#auto-up').innerHTML = icon('plus');
  autoIn.addEventListener('change', () => setAuto(readAuto())); autoIn.addEventListener('focus', () => autoIn.select());
  autoIn.addEventListener('keydown', e => { if (e.key === 'Enter') autoIn.blur(); });
  $('#auto-up').addEventListener('click', e => { e.preventDefault(); const v = readAuto() || 1; setAuto(STEPS.find(s => s > v) ?? MAX); sound.chip(); });
  $('#auto-down').addEventListener('click', e => { e.preventDefault(); const v = readAuto(); setAuto(v ? STEPS.findLast(s => s < v) ?? null : null); sound.chip(); });
  boot.history.slice(-9).forEach(addPoint);
  setAuto(prefs.get(`${boot.game}-auto`) || null);
  idle();
  onFrame(frame);
  if (boot.open) resume(boot.open);
}

const baked = new WeakMap();
/** A picture as a canvas a little larger than it will be drawn. Rasterising the SVG itself every frame is slow. */
export function sprite(im, width) {
  if (!im.complete || !im.naturalWidth) return null;
  const px = 2 ** (Math.ceil(Math.log2(Math.max(24, width * Math.min(2, devicePixelRatio || 1))) * 2) / 2), sizes = baked.get(im) || new Map();
  if (!sizes.has(px)) {
    const c = document.createElement('canvas'); c.width = Math.round(px); c.height = Math.round(px * im.naturalHeight / im.naturalWidth);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); sizes.set(px, c); baked.set(im, sizes);
  }
  return sizes.get(px);
}

/** The full-window canvas the game draws on, kept to size. layout(W, H, top, floor) gets the room between the bar and the controls. */
export function canvas(layout) {
  const node = $('#sky'), g = node.getContext('2d'), view = { node, g, W: 0, H: 0, D: 1, top: 0, floor: 0, phone: false };
  const fit = () => {
    const r = stage.getBoundingClientRect(), b = $('#auto-box').getBoundingClientRect();
    view.W = innerWidth; view.H = innerHeight; view.D = Math.min(2, devicePixelRatio || 1); view.phone = innerWidth <= 900;
    view.top = r.top; view.floor = view.phone ? b.top - 6 : r.bottom;
    node.width = view.W * view.D; node.height = view.H * view.D;
    layout?.(view);
  };
  new ResizeObserver(fit).observe(stage); addEventListener('resize', fit); fit();
  return view;
}
