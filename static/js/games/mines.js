// Gem Mines. The server keeps the board; a tile only says what it was once you dig.
import { $, $$, boot, el, icon, fmt, fmtX2, pct, clamp, rand, pick, centre, prefs, calm } from '../core/util.js';
import { onFrame, wait, hitStop } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, hud, bet, go, meter, celebrate, announce, refused, setOdds, openOdds, checkBroke, toggle, scene, pulse, post } from '../core/shell.js';

const { ladders, tiles: TILES } = boot.rules;
// Richer stones the deeper you dig
const STONES = [[1, 'amber', '#ffad1f'], [4, 'emerald', '#16d47c'], [7, 'sapphire', '#3f9bff'], [11, 'ruby', '#ff3a5c'], [16, 'diamond', '#c8f0ff']];
const stone = n => STONES.findLast(s => n >= s[0]);
const ROCK = ['#2e7f7d', '#155257', '#63b5ad', '#0a2f36'];

const board = $('#board'), ladder = $('#ladder'), next = $('#next'), dig = $('#dig');
let bombs = clamp(Number(prefs.get('bombs')) || 3, 1, 24), round = null, view = null, busy = false, pulseAt = 0;

// ---- Board ----

function lay() {
  board.className = 'board'; scene.params = [0, 0, 0, 0];
  board.replaceChildren(...Array.from({ length: TILES }, (_, i) => {
    const b = el('button', { class: 'tile', style: `--n:${i}`, 'aria-label': `Tile ${i + 1}`, 'data-keys': true, html: '<span class="rock"></span><span class="hole"></span>' });
    b.addEventListener('click', () => tap(i, b));
    return b;
  }));
}
const tileAt = i => board.children[i];

function openTile(i, kind, { fresh = true } = {}) {
  const t = tileAt(i);
  t.classList.add('open'); t.classList.toggle('fresh', fresh);
  const hole = t.lastElementChild;
  if (kind === 'bomb') { t.classList.add('bomb'); hole.innerHTML = '<img src="/static/img/gems/bomb.svg" alt="Bomb">'; t.setAttribute('aria-label', `Tile ${i + 1}: bomb`); }
  else { t.classList.add('gem'); t.style.setProperty('--g', kind[2]); hole.innerHTML = `<img src="/static/img/gems/${kind[1]}.svg" alt="${kind[1]}">`; t.setAttribute('aria-label', `Tile ${i + 1}: ${kind[1]}`); }
  return t;
}
function rubble(c, n = 14) {
  fx.burst(c.x, c.y, { n, kinds: ['shard'], colors: ROCK, speed: [120, 520], g: 1500, drag: 0.6, life: [0.5, 1], size: [4, 11], vr: 12 });
  if (!calm()) for (let i = 0; i < 4; i++) fx.emit('smoke', { x: c.x + rand(-16, 16), y: c.y + rand(-10, 16), vx: rand(-70, 70), vy: rand(-70, 10), drag: 2, size: 34, end: 130, life: rand(0.4, 0.8), alpha: 0.4, color: '#7fb5b0' });
}

// ---- Readouts ----

function paint() {
  const steps = ladders[bombs], found = view ? view.gems.length : 0, left = TILES - bombs - found;
  const safe = view ? view.safe : (TILES - bombs) / TILES;
  next.innerHTML = left > 0 ? `<span>${view ? 'Next tile is a gem' : 'First tile is a gem'}</span><b>${pct(safe, 0)}</b><div class="bar"><i style="--v:${safe}"></i></div>` : '<span>Every gem found</span><b>Clean</b>';
  const from = clamp(found - 1, 0, Math.max(0, steps.length - 6));
  ladder.replaceChildren(...steps.slice(from, from + 6).map((m, k) => {
    const n = from + k + 1;
    return el('li', { class: n < found ? 'done' : n === found ? 'now' : n === found + 1 ? 'up' : '', html: `${fmtX2(m)}<small>${n} gem${n > 1 ? 's' : ''}</small>` });
  }));
  $('#bomb-n').textContent = bombs; $('#bomb-range').value = bombs; $('#bomb-range').style.setProperty('--v', `${(bombs - 1) / 23 * 100}%`);
  $$('#bombs button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.v === bombs)));
  if (round) {
    go.mode(found > 0); go.enable(found > 0);
    go.label(found ? 'Cash out' : 'Pick a tile', found ? `${icon('chip')}<span>${fmt(view.payout)}</span>` : '');
    // The cave reddens with the true chance of hitting a bomb next
    scene.params = [clamp((1 - safe - 0.12) * 1.25, 0, 0.9), 0, 0, 0]; sound.score.lift = clamp(found / 8);
  } else { go.mode(false); go.enable(true); go.label('Start digging', '', icon('gem')); sound.score.lift = 0; }
}
function setBombs(n) { if (round) return; bombs = clamp(n, 1, 24); prefs.set('bombs', bombs); paint(); }

// ---- Playing ----

async function begin() {
  if (busy) return;
  if (bet.value > hud.shown) { refused({ short: true }); return; }
  busy = true; sound.press();
  if (board.classList.contains('over')) { lay(); await wait(160); }
  hud.playing++; hud.spend(bet.value); meter.clear(); meter.say('');
  const r = await post('/api/play/mines/start', { bet: bet.value, bombs });
  busy = false;
  if (!r.ok) { hud.playing--; hud.spend(-bet.value); if (r.open) resume(r.open); else refused(r); return; }
  arm(r);
}
function arm(r) {
  round = r.round; view = r; bombs = r.bombs;
  board.classList.add('live'); dig.classList.add('locked-round'); bet.lock(true);
  meter.say('Pick any tile'); paint();
}

async function tap(i, node) {
  if (!round || busy || node.classList.contains('open')) { if (!round && !busy && !board.classList.contains('over')) { go.node.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 300 }); } return; }
  busy = true;
  const c = centre(node);
  sound.dig(); node.firstElementChild.animate([{ transform: 'translate(-3px,2px) rotate(-2deg)' }, { transform: 'translate(3px,-2px) rotate(2deg)' }, { transform: 'none' }], { duration: 130 });
  fx.burst(c.x, c.y, { n: 8, kinds: ['spark'], colors: ['#ffe9a8', '#8dfff0'], speed: [80, 300], life: [0.12, 0.3], size: [1, 3] });
  const r = await post('/api/play/mines/reveal', { round, tile: i });
  if (!r.ok) { busy = false; refused(r); return; }
  if (r.over && r.hit != null) { await wait(200); await boom(i, r); return; }
  const n = r.gems.length, kind = stone(n);
  openTile(i, kind); rubble(c);
  sound.gem(n); pulse(0.35 + Math.min(0.5, n * 0.04));
  fx.ring(c.x, c.y, { end: c.w * 1.15, width: 11, color: kind[2] });
  fx.burst(c.x, c.y, { n: 12 + n, kinds: ['star', 'spark'], colors: [kind[2], '#ffffff'], speed: [60, 300 + n * 12], g: 160, life: [0.4, 1] });
  if (n > 1 && stone(n)[1] !== stone(n - 1)[1]) { fx.shake(0.16); fx.pop(c.x, c.y - c.h * 0.4, kind[1][0].toUpperCase() + kind[1].slice(1), 'small'); }
  busy = false;
  if (r.over) { view = { ...view, gems: r.gems, payout: r.payout, pay: r.pay }; await bank(r); return; }
  view = r; paint(); meter.say(`${fmtX2(r.pay)} if you stop here`);
}

async function boom(i, r) {
  const t = openTile(i, 'bomb'), c = centre(t);
  t.classList.add('hit'); scene.params = [1, 0, 0, 0];
  sound.boom(1); hitStop(80); fx.shake(0.9); fx.flash('#ff6a3a', 0.3, 420); pulse(1);
  fx.ring(c.x, c.y, { end: c.w * 5.5, width: 30, color: '#ffd9a0', life: 0.75 });
  fx.burst(c.x, c.y, { n: 54, kinds: ['spark', 'glow'], colors: ['#fff3c4', '#ffb52e', '#ff5a1e'], speed: [180, 1000], g: 500, life: [0.4, 1.2] });
  rubble(c, 30);
  meter.say(r.gems.length ? `Bomb. ${r.gems.length} gem${r.gems.length > 1 ? 's' : ''} down with it.` : 'Bomb on the first dig');
  const far = k => Math.hypot(k % 5 - i % 5, Math.floor(k / 5) - Math.floor(i / 5));
  for (const b of r.board.filter(k => k !== i).sort((a, z) => far(a) - far(z))) {
    await wait(prefs.get('turbo') ? 25 : 85);
    const p = centre(openTile(b, 'bomb'));
    sound.tone(150 - far(b) * 9, { dur: 0.16, vol: 0.2, to: 50 }); sound.noise({ dur: 0.12, vol: 0.13, type: 'lowpass', f: 1500 }); fx.shake(0.1);
    fx.burst(p.x, p.y, { n: 12, kinds: ['spark', 'shard'], colors: ['#ff8f3f', '#ffd15c', ...ROCK], speed: [80, 420], g: 800 });
  }
  await end(r);
}

async function bank(r) {
  busy = true; board.classList.remove('live'); go.enable(false);
  const won = $$('.tile.gem', board);
  r.board.forEach(b => openTile(b, 'bomb', { fresh: false }).classList.add('spare'));
  sound.cheer(r.sweep); scene.params = [0, 0, 0, 0];
  const at = centre(board);
  won.forEach((t, k) => setTimeout(() => { const c = centre(t); sound.gem(k + 2); fx.burst(c.x, c.y, { n: 8, kinds: ['star', 'glow'], colors: [getComputedStyle(t).getPropertyValue('--g').trim(), '#ffffff'], speed: [40, 240], g: -80 }); t.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16) translateY(-8px)' }, { transform: 'scale(1)' }], { duration: 380 }); }, k * 55));
  await wait(Math.min(700, won.length * 55) + 180);
  meter.say(r.sweep ? 'Every gem on the board' : `Banked ${won.length} gem${won.length > 1 ? 's' : ''} at ${fmtX2(r.pay)}`);
  if (r.sweep) fx.confetti(140);
  await celebrate({ payout: r.payout, stake: r.bet, from: at, quick: true });
  await end(r);
}

async function end(r) {
  board.classList.remove('live'); board.classList.add('over');
  round = null; view = null; dig.classList.remove('locked-round');
  hud.playing--; hud.settle(r.state); announce(r.events);
  await wait(prefs.get('turbo') ? 120 : 420);
  bet.lock(false); busy = false; paint();
  if (r.hit != null) scene.params = [0, 0, 0, 0];
  checkBroke();
}

async function press() {
  if (busy) return;
  if (!round) { begin(); return; }
  if (!view.gems.length) return;
  busy = true; sound.press(); go.enable(false);
  const r = await post('/api/play/mines/cashout', { round });
  busy = false;
  if (!r.ok) { refused(r); go.enable(true); return; }
  bank(r);
}

function resume(open) { hud.playing++; lay(); open.gems.forEach((t, k) => openTile(t, stone(k + 1), { fresh: false })); arm(open); paint(); }

// The heartbeat speeds up as the odds get worse
onFrame(dt => {
  if (!round || !view?.gems.length) return;
  const risk = 1 - view.safe;
  if (risk < 0.2 || (pulseAt -= dt) > 0) return;
  pulseAt = 1.25 - risk * 0.75; sound.heart();
});

start(boot.world, { game: boot.game, onPress: press });
$('#bombs').append(...[1, 3, 5, 10, 24].map(n => el('button', { 'data-v': n, onclick: () => { setBombs(n); sound.click(); } }, String(n))));
$('#bomb-range').addEventListener('input', e => setBombs(+e.target.value));
lay(); paint();
const pickLed = el('button', { class: 'led', title: 'Dig a random tile' }, 'Random tile');
pickLed.addEventListener('click', () => { if (!round) { press(); return; } const open = $$('.tile:not(.open)', board); if (open.length) pick(open).click(); });
$('#toggles').append(pickLed);
board.addEventListener('keydown', e => {
  const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }[e.key], i = [...board.children].indexOf(document.activeElement);
  if (d && i >= 0) { e.preventDefault(); tileAt(clamp(i + d, 0, TILES - 1))?.focus(); }
});
if (boot.open) resume(boot.open); else meter.say('Every gem raises the multiplier. One bomb ends it.');

setOdds('How Gem Mines pays', () => `
  <p>Each gem multiplies what you can bank. The board is fixed before your first tile and shown in full when the round ends.</p>
  <table><tr><th>With ${bombs} bomb${bombs > 1 ? 's' : ''}</th><th>Chance to get there</th><th>Pays</th></tr>${ladders[bombs].slice(0, 12).map((m, i) => { let p = 1; for (let k = 0; k <= i; k++) p *= (TILES - bombs - k) / (TILES - k); return `<tr><td>${i + 1} gem${i ? 's' : ''}</td><td>${pct(p)}</td><td>${fmtX2(m)}</td></tr>`; }).join('')}</table>
  <p>Wherever you stop, the game returns about ${pct(boot.rules.return, 0)} of what's bet over the long run.</p>`);
dig.append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Odds` }));
