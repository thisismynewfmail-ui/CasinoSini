// The lobby: a walk down the Strip, and below it everything the house has for you tonight.
import { $, $$, boot, el, icon, chips, fmt, fmtX, esc, ago, clamp, centre, pick, prefs, calm } from './core/util.js';
import { onFrame, sleep, wait } from './core/loop.js';
import { sound } from './core/audio.js';
import * as fx from './core/fx.js';
import { start, hud, announce, refused, say, overlayOpen, genieRises, Odometer, scene, pulse, get, post } from './core/shell.js';
import { loadWorld } from './core/scene.js';
import { Street } from './core/street.js';

const { games, families, records, user } = boot;
let floor = boot.floor;
const open = new Set(boot.open);
const strip = $('#strip'), venue = $('#venue'), dock = $('#dock');
const street = new Street(games, { families });
let here = -1, leaving = false, outdoors = true, lastTouch = performance.now();

const face = p => p.avatar_ts ? `<img class="ava" src="/api/user/avatar/${encodeURIComponent(p.username)}?v=${p.avatar_ts}" alt="">` : `<span class="ava">${esc((p.name || p.username || '?')[0].toUpperCase())}</span>`;
const nameOf = id => games.find(g => g.id === id)?.name ?? '';

// ---------------------------------------------------------------------------
// The venue in front of you
// ---------------------------------------------------------------------------

function show(i) {
  if (i === here) return;
  const g = games[i], r = records[g.id], first = here < 0;
  here = i; prefs.set('venue', g.id);
  document.body.style.cssText = g.style;
  strip.dataset.panel = i % 2 ? 'right' : 'left';
  $('#v-kind').textContent = families[g.family];
  const h = $('#v-name'); h.textContent = g.name; h.style.fontFamily = `"Logo ${g.id}", var(--sign)`; fit(h); document.fonts.load(`60px "Logo ${g.id}"`, g.name).then(() => fit(h));
  $('#v-tag').textContent = g.tagline;
  $('#v-facts').innerHTML = r?.plays ? `<div><dt>Your best win</dt><dd>${chips(r.best)}</dd></div><div><dt>Best multiplier</dt><dd>${fmtX(r.best_pay)}</dd></div><div><dt>Rounds</dt><dd>${fmt(r.plays)}</dd></div>` : '';
  const next = floor.trophies.find(t => t.game === g.id && !t.won);
  $('#v-goal').innerHTML = next ? `${icon(next.icon)}<span><b>${esc(next.name)}</b> ${esc(next.how)}</span>${chips(next.reward).replace('</svg>', '</svg>+')}` : '';
  $('#play').innerHTML = `${icon('play')}<span>${open.has(g.id) ? 'Back to your round' : 'Play'}</span>`;
  venue.classList.remove('in'); void venue.offsetWidth; venue.classList.add('in');
  $$('button', dock).forEach((b, k) => b.setAttribute('aria-current', String(k === i)));
  const b = $$('button', dock)[i]; dock.scrollTo({ left: b.offsetLeft - dock.clientWidth / 2 + b.clientWidth / 2, behavior: first || calm() ? 'auto' : 'smooth' });
  clearTimeout(show.music); show.music = setTimeout(listen, first ? 0 : 650);
}
/** The venue's own music, heard from the pavement. */
async function listen() { if (here >= 0 && !leaving) { const w = await loadWorld(games[here].world).catch(() => null); if (w && sound.score.theme !== w.music) sound.score.play(w.music); } }

function fit(h) {
  h.style.fontSize = '';
  const size = parseFloat(getComputedStyle(h).fontSize), over = h.scrollWidth / h.clientWidth;
  if (over > 1) h.style.fontSize = `${size / over * 0.985}px`;
}
addEventListener('resize', () => fit($('#v-name')));

function walk(i, { quiet = false } = {}) {
  i = clamp(i, 0, games.length - 1);
  if (leaving || (i === street.to && i === here)) return;
  if (!quiet) { const far = Math.abs(i - street.u); sound.whoosh(i > street.u, clamp(0.3 + far * 0.08, 0.3, 1)); }
  street.walk(i); show(i);
}

async function enter(i) {
  if (leaving) return;
  leaving = true;
  const g = games[i]; show(i);
  document.head.append(el('link', { rel: 'prefetch', href: `/game/${g.id}` }));
  document.body.classList.add('entering');
  sound.press(); sound.step(false); sound.whoosh(true, 1.1); sound.neon(); scrollTo({ top: 0, behavior: 'smooth' });
  const c = centre($('#play')); fx.ring(c.x, c.y, { end: 340, width: 20, color: g.colors[0] }); fx.burst(c.x, c.y, { n: 40, kinds: ['spark', 'star'], colors: [g.colors[0], g.colors[1], '#ffffff'], speed: [120, 720], g: 200 });
  if (street.ok) { await street.enter(i); sound.boom(0.35); }
  sessionStorage.setItem('left-by', g.id);
  location.href = `/game/${g.id}`;
}

// ---- The dock: every game, a tap away ----

const blocks = [...new Set(games.map(g => g.family))];
dock.append(...blocks.map(key => {
  const list = games.filter(g => g.family === key), label = families[key];
  return el('div', { class: 'fam' }, el('span', {}, label), el('div', {}, ...list.map(g => {
    const i = games.indexOf(g), img = el('img', { src: `/static/img/emblems/${g.id}.svg`, alt: '', draggable: 'false' });
    img.onerror = () => img.replaceWith(el('b', {}, g.name[0]));
    const b = el('button', { style: g.style, 'aria-label': g.name, title: g.name }, img);
    b.addEventListener('click', () => (i === here && Math.abs(street.u - i) < 0.3 ? enter(i) : walk(i)));
    b.addEventListener('pointerenter', () => street.hover(i)); b.addEventListener('pointerleave', () => street.hover(here));
    return b;
  })));
}));

$('#prev').addEventListener('click', () => walk(here - 1)); $('#next').addEventListener('click', () => walk(here + 1));
$('#play').addEventListener('click', () => enter(here));
$('#surprise').addEventListener('click', async () => {
  const to = pick(games.map((_, i) => i).filter(i => Math.abs(i - here) > Math.min(2, games.length / 3)));
  sound.toggle(true); street.walk(to); sound.whoosh(to > here, 1);
  const buttons = $$('button', dock); let lit = here;
  const off = onFrame(() => { const k = clamp(Math.round(street.u), 0, games.length - 1); if (k !== lit) { buttons[lit].classList.remove('pass'); lit = k; buttons[k].classList.add('pass'); sound.peg2(clamp(Math.abs(street.v) / 10)); } });
  venue.classList.remove('in');
  await sleep(calm() ? 100 : 650 + Math.abs(to - here) * 45);
  off(); buttons.forEach(b => b.classList.remove('pass')); here = -1; show(to);
  const c = centre(buttons[to]); fx.ring(c.x, c.y, { end: 130, color: games[to].colors[0] }); sound.scatter(1);
});

// ---- Walking: keys, swipe, trackpad, and tapping a building ----

const atTop = () => scrollY < innerHeight * 0.5;
addEventListener('keydown', e => {
  if (e.target.closest('input, dialog') || overlayOpen() || !atTop() || e.metaKey || e.ctrlKey) return;
  const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (d) { e.preventDefault(); walk(here + d); }
  if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('button, a') && !e.repeat) { e.preventDefault(); enter(here); }
});
let drag = null;
strip.addEventListener('pointerdown', e => { if (!e.target.closest('button, a, .dock')) drag = { x: e.clientX, y: e.clientY, u: street.to, on: false, id: e.pointerId, at: performance.now() }; });
addEventListener('pointermove', e => {
  lastTouch = performance.now();
  if (drag && e.pointerId === drag.id) {
    const dx = e.clientX - drag.x;
    if (!drag.on && Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(e.clientY - drag.y)) drag.on = true;
    if (drag.on) street.to = clamp(drag.u - dx / (innerWidth * (innerWidth < 900 ? 0.55 : 0.3)), -0.3, games.length - 0.7);
    return;
  }
  if (e.pointerType === 'mouse' && atTop() && !leaving) { const over = e.target.closest?.('button, a, .dock') ? -1 : street.hit(e.clientX, e.clientY); street.hover(over < 0 ? here : over); strip.style.cursor = over >= 0 ? 'pointer' : ''; }
}, { passive: true });
addEventListener('pointerup', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null;
  if (d.on) { const flick = (e.clientX - d.x) / Math.max(60, performance.now() - d.at); const to = Math.round(clamp(street.to - clamp(flick * 0.9, -1, 1) * 0.5, 0, games.length - 1)); street.walk(to); sound.whoosh(to >= d.u, 0.35); show(to); return; }
  const i = street.hit(e.clientX, e.clientY);
  if (i >= 0) { if (i === here) enter(i); else walk(i); }
});
addEventListener('pointercancel', () => { if (drag?.on) street.walk(Math.round(street.to)); drag = null; });
let rolled = 0;
strip.addEventListener('wheel', e => { if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; e.preventDefault(); rolled += e.deltaX; if (Math.abs(rolled) > 90) { walk(here + Math.sign(rolled)); rolled = 0; } }, { passive: false });
for (const t of ['pointerdown', 'keydown', 'wheel']) addEventListener(t, () => { lastTouch = performance.now(); }, { passive: true });

// ---- Scrolling lifts the camera over the rooftops ----

const more = $('#more');
onFrame(dt => {
  const want = clamp(scrollY / (innerHeight * 0.85));
  street.lift += (want - street.lift) * (1 - Math.exp(-dt * 7)); street.dim = street.lift;
  document.documentElement.style.setProperty('--lift', street.lift.toFixed(3));
  scene.fps = street.lift > 0.95 ? 24 : 60;
  if ((want > 0.6) === outdoors) { outdoors = want <= 0.6; if (outdoors) listen(); else loadWorld('city').then(w => !outdoors && sound.score.play(w.music)); }
  if (!calm() && !leaving && !overlayOpen() && atTop() && !document.hidden && performance.now() - lastTouch > 15000) { lastTouch = performance.now() - 6500; walk((here + 1) % games.length, { quiet: true }); }
});

// ---------------------------------------------------------------------------
// Tonight
// ---------------------------------------------------------------------------

function paintBonus() {
  const b = floor.bonus, today = Math.min(b.available ? b.streak : b.streak - 1, 6);
  $('#bonus').innerHTML = `<h3>On the house</h3><ol class="week">${b.track.map((n, i) => `<li class="${i < today || (!b.available && i === today) ? 'done' : i === today ? 'now' : ''}" style="--i:${i}"><small>${i === 6 ? 'Night 7+' : `Night ${i + 1}`}</small><span class="stack">${'<i></i>'.repeat(2 + i)}</span><b>${n}</b></li>`).join('')}</ol>
    ${b.available ? `<button class="go" id="claim">Take ${fmt(b.amount)} chips</button>` : `<p>Taken for tonight. Tomorrow is ${chips(b.track[Math.min(b.streak, 6)])}</p>`}`;
  $('#claim')?.addEventListener('click', e => claimBonus(e.currentTarget));
  const gift = $('#gift'); gift.hidden = !b.available; $('i', gift).textContent = fmt(b.amount);
}
async function claimBonus(from) {
  from.disabled = true;
  const at = centre(from), r = await post('/api/daily_bonus');
  if (!r.ok) { say(r.error); from.disabled = false; return; }
  sound.fanfare(1); pulse(1); fx.shake(0.3); fx.ring(at.x, at.y, { end: 420, width: 24, color: '#ffc940' });
  fx.fountain(at.x, at.y, 60, { width: at.w * 0.6 }); fx.confetti(70); fx.pop(at.x, at.y - 30, `+${fmt(r.amount)}`, 'big');
  floor.bonus = r.bonus; paintBonus(); paintReady();
  await hud.earn(r.amount, at); hud.settle(r.state);
}
$('#gift').addEventListener('click', e => claimBonus(e.currentTarget));

function paintLamp() {
  const l = hud.state.lamp;
  $('#lampbox').innerHTML = `<h3>${esc(l.name)} lamp</h3><div class="bowl ${l.ready ? 'full' : ''}" style="--v:${l.ready ? 1 : l.progress}"><img src="/static/img/lamp.svg" alt=""><img src="/static/img/lamp.svg" alt="" class="lit"></div>
    ${l.ready ? `<button class="go">Rub it for ${fmt(l.reward)}</button>` : `<p>${fmt(l.to_next)} more chips in play fills it. It pays ${chips(l.next_reward)}</p>`}`;
  $('#lampbox .go')?.addEventListener('click', () => $('#lamp').click());
}

function paintJobs() {
  const { quests, match } = floor.quests;
  $('#jobs').replaceChildren(...quests.map((q, i) => {
    const li = el('li', { class: `plate job ${q.claimed ? 'claimed' : q.complete ? 'ready' : ''}`, style: `--i:${i};--v:${q.done / q.target}`, html: `<div class="badge">${icon(q.claimed ? 'check' : q.icon)}</div><div><b>${esc(q.label)}</b><div class="bar"><i></i></div></div><em>${fmt(q.done)}<small>/${fmt(q.target)}</small></em>${chips(q.reward)}` });
    if (q.complete && !q.claimed) { const b = el('button', { class: 'go' }, 'Collect'); b.addEventListener('click', () => claimJob(q.id, b)); li.append(b); }
    else if (!q.claimed && q.game) li.append(el('button', { class: 'btn', onclick: () => { const k = games.findIndex(g => g.id === q.game); scrollTo({ top: 0, behavior: 'smooth' }); walk(k); } }, 'Go there'));
    else li.append(el('span', { class: 'muted' }, q.claimed ? 'Collected' : 'Any game'));
    return li;
  }));
  const v = match.total ? match.earned / match.total : 0;
  $('#match').innerHTML = `<h3>House match</h3><div class="tubes">
      <div class="tube" style="--v:${v}"><div><i></i></div><b>${fmt(match.earned)}</b><span>You</span></div><div class="eq">${match.claimed ? icon('check') : '='}</div>
      <div class="tube house" style="--v:${v}"><div><i></i></div><b>${fmt(match.earned)}</b><span>House</span></div></div>
    ${match.ready ? `<button class="go">Collect the match, ${fmt(match.total)}</button>` : `<p>${match.claimed ? 'Matched in full. New jobs tomorrow.' : match.earned ? `${fmt(match.total - match.earned)} to go and ${fmt(match.total)} more is yours.` : `Worth up to ${fmt(match.total)} on top.`}</p>`}`;
  const b = $('#match .go'); b?.addEventListener('click', () => claimJob('match', b));
}
async function claimJob(id, from) {
  from.disabled = true;
  const at = centre(from), r = await post('/api/quests/claim', { id });
  if (!r.ok) { say(r.error); from.disabled = false; return; }
  const big = id === 'match'; sound[big ? 'fanfare' : 'win'](big ? 2 : 3); pulse(big ? 1 : 0.5);
  fx.ring(at.x, at.y, { end: big ? 460 : 240, color: '#ffc940', width: 16 }); fx.fountain(at.x, at.y, big ? 70 : 24); if (big) { fx.confetti(140); fx.shake(0.4); }
  fx.pop(at.x, at.y - 20, `+${fmt(r.reward)}`, big ? 'big' : '');
  floor.quests = r.quests; paintJobs(); paintReady();
  await hud.earn(r.reward, at); hud.settle(r.state);
}

/** How many rewards are waiting below the street. */
function paintReady() { const n = (floor.bonus.available ? 1 : 0) + floor.quests.ready + (hud.state.lamp.ready ? 1 : 0), b = $('b', more); b.hidden = !n; b.textContent = n; }

// ---- Jackpots, people, trophies, you ----

const pots = Object.fromEntries($$('.pot').map(p => [p.dataset.tier, new Odometer($('.odo', p), floor.pools[p.dataset.tier], 2)]));
function paintPots() { Object.entries(floor.pools).forEach(([t, v]) => pots[t].set(v)); }
$$('[data-game]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); enter(games.findIndex(g => g.id === a.dataset.game)); }));

const seenWins = new Set();
function paintPeople() {
  const { wins, board } = floor;
  $('#feed').innerHTML = wins.length ? wins.slice(0, 8).map(w => { const key = `${w.username}${w.ts}${w.payout}`, fresh = seenWins.size && !seenWins.has(key); seenWins.add(key); return `<li class="${w.kind === 'jackpot' ? 'jack' : ''} ${fresh ? 'fresh' : ''}">${face(w)}<div><b>${esc(w.name)}</b><span>${esc(nameOf(w.game))}, ${ago(w.ts)}</span></div><em>${w.kind === 'jackpot' ? 'Jackpot' : fmtX(w.pay)}</em>${chips(w.payout)}</li>`; }).join('') : '<li class="none">Nothing big yet. The next win of 5× or better goes up here.</li>';
  const rows = [...board.leaderboard]; if (board.mine && !rows.some(r => r.username === board.me)) rows.push(board.mine);
  $('#board').innerHTML = rows.map(r => `<li class="${r.username === board.me ? 'me' : ''}"><i>${r.rank === 1 ? icon('crown') : r.rank}</i>${face(r)}<div><b>${esc(r.name)}</b><span>${r.active ? 'Playing now' : `Rank ${r.level}, ${esc(r.title)}`}</span></div>${chips(r.tokens)}</li>`).join('');
  $('#gap').innerHTML = board.ahead ? `${chips(board.ahead.tokens - board.mine.tokens + 1)} puts you past ${esc(board.ahead.name)}.` : board.total_players > 1 ? 'You hold the top spot.' : 'You have the floor to yourself.';
}

let filter = 'all';
function paintTrophies() {
  const all = floor.trophies, won = all.filter(t => t.won).length, famOf = t => games.find(g => g.id === t.game)?.family;
  $('#t-count').textContent = `${won} of ${all.length} on your wall. Each one pays the moment you earn it.`;
  $('#t-filter').replaceChildren(...[['all', 'All'], ...blocks.map(k => [k, families[k]]), ['house', 'House']].map(([k, label]) => el('button', { 'aria-pressed': String(filter === k), onclick: () => { filter = k; sound.click(); paintTrophies(); } }, label)));
  $('#wall').innerHTML = all.filter(t => filter === 'all' || (filter === 'house' ? !t.game : famOf(t) === filter)).sort((a, b) => !!b.won - !!a.won).map((t, i) => { const g = games.find(x => x.id === t.game); return `<li class="${t.won ? 'won' : ''}" style="${g ? g.style : ''};--i:${Math.min(i, 24)}"><div class="medal">${icon(t.icon)}</div><div><b>${esc(t.name)}</b><span>${esc(t.how)}</span></div>${t.won ? icon('check', 'tick') : chips(t.reward)}</li>`; }).join('');
}

function paintYou() {
  const { level, stats } = hud.state;
  $('#y-rank').textContent = `Rank ${level.level}, ${level.title}`; $('#y-bar').style.setProperty('--v', level.progress);
  $('#y-next').innerHTML = `${fmt(level.need - level.into)} XP to rank ${level.level + 1}, worth ${chips(level.next_reward)}`;
  $('#y-stats').innerHTML = `<div><b>${fmt(stats.games_played)}</b><span>rounds</span></div><div><b>${fmt(stats.biggest_win)}</b><span>biggest win</span></div><div><b>${fmt(stats.best_streak)}</b><span>best streak</span></div>`;
  const box = $('#face'), input = $('#photo'); $('.ava', box)?.remove(); $('.ic', box)?.remove(); box.insertAdjacentHTML('afterbegin', face(user) + icon('camera')); box.append(input); $('#no-photo').hidden = !user.avatar_ts;
}
$('#photo').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const img = new Image(); img.src = URL.createObjectURL(file);
  try { await img.decode(); } catch { say("That file isn't a picture this browser can read."); return; }
  const c = document.createElement('canvas'), n = Math.min(img.width, img.height); c.width = c.height = 384;
  c.getContext('2d').drawImage(img, (img.width - n) / 2, (img.height - n) / 2, n, n, 0, 0, 384, 384);
  const r = await post('/api/user/profile_image', { which: 'user', data_url: c.toDataURL('image/jpeg', 0.88) });
  if (!r.ok) { say(r.error); return; }
  user.avatar_ts = r.ts; paintYou(); refresh(); sound.unlockTrophy(); const at = centre($('#face')); fx.ring(at.x, at.y, { end: 150 });
});
$('#no-photo').addEventListener('click', async () => { const r = await post('/api/user/profile_image/remove', { which: 'user' }); if (r.ok) { user.avatar_ts = 0; paintYou(); refresh(); } });
$('#out').addEventListener('click', async () => { await post('/api/logout'); location.href = '/login'; });

/** What the lights over each door say: jackpots, the last big hit there, or the house line. */
function paintTickers() {
  for (const [i, g] of games.entries()) {
    const hit = floor.hits[g.id], p = floor.pools;
    street.setTicker(i, g.id === 'geniesgold' ? `Grand ${fmt(p.grand)}   ◆   Major ${fmt(p.major)}   ◆   Minor ${fmt(p.minor)}   ◆   Mini ${fmt(p.mini)}` : hit ? `${hit.name} hit ${fmtX(hit.pay)} here for ${fmt(hit.payout)}` : g.tagline);
  }
}
function paintAll() { paintBonus(); paintLamp(); paintJobs(); paintReady(); paintPots(); paintPeople(); paintTrophies(); paintYou(); }
async function refresh() {
  const r = await get('/api/floor');
  if (!r.ok) return;
  floor = r.floor; paintPots(); paintPeople(); paintJobs(); paintReady(); paintTickers();
}
document.addEventListener('hud', () => { if (!hud.state) return; paintLamp(); paintYou(); paintReady(); });
setInterval(() => { if (!document.hidden && !leaving) refresh(); }, 20000);

// Sections wake up as they come into view
const watch = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); watch.unobserve(e.target); } }), { threshold: 0.18 });
$$('.floor').forEach(s => watch.observe(s));

// The street outside, once there is sound to hear it with
let rain = null;
const weather = () => { if (!rain && sound.on) { rain = sound.hold((c, g, hiss) => { const n = c.createBufferSource(), f = c.createBiquadFilter(), low = c.createBufferSource(), lf = c.createBiquadFilter(), lg = c.createGain(); n.buffer = low.buffer = hiss; n.loop = low.loop = true; f.type = 'bandpass'; f.frequency.value = 3400; f.Q.value = 0.35; lf.type = 'lowpass'; lf.frequency.value = 150; lg.gain.value = 1.6; n.connect(f).connect(g); low.connect(lf).connect(lg).connect(g); return { nodes: [n, low], vol: 0.035, attack: 1.5 }; }); } };
for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => setTimeout(weather, 120));

// ---------------------------------------------------------------------------
// Arriving
// ---------------------------------------------------------------------------

sound.outside = true;
start(null, {});
paintAll();
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
$('#prev').disabled = $('#next').disabled = false;

const back = games.findIndex(g => `/game/${g.id}` === (document.referrer && new URL(document.referrer).pathname));
const last = Math.max(0, games.findIndex(g => g.id === prefs.get('venue')));
const fresh = !sessionStorage.getItem('arrived'); sessionStorage.setItem('arrived', '1');
await street.build();
paintTickers();
if (back >= 0) { street.light(); document.body.classList.add('stepping-out'); show(back); await street.leave(back); document.body.classList.remove('stepping-out'); }
else if (fresh && !calm()) {
  street.u = street.to = -1; street.power = 0.25;
  const off = onFrame(dt => { street.power = Math.min(1, street.power + dt * 0.9); if (street.power >= 1) off(); });
  street.light(170, (g, k) => { if (k < 7) sound.neon(); });
  await wait(900); street.walk(last); await wait(1150); show(last);
} else { street.light(); street.u = street.to = last; show(last); }
if (here < 0) show(last);
document.body.classList.add('open');
if (location.hash) $(location.hash)?.scrollIntoView();
window.street = street;
