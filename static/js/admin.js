// The control room: live numbers, players, house rules, jackpots and the network.
import { $, $$, boot, el, icon, chips, fmt, esc, ago } from './core/util.js';
import { scene, setScene } from './core/scene.js';
import { dialog, say, Odometer } from './core/shell.js';
import { get, post } from './core/api.js';

setScene('city'); scene.params = [0.55, 0, 0, 0]; scene.fps = 20;
let config = boot.config, jackpots = null;

// ---- Sections ----

function open(tab) {
  $$('#tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  $$('[data-page]').forEach(s => { s.hidden = s.dataset.page !== tab; });
  history.replaceState(null, '', `#${tab}`);
  if (tab === 'players') loadPlayers();
}
$$('#tabs button').forEach(b => b.addEventListener('click', () => open(b.dataset.tab)));

// ---- Floor ----

async function loadFloor() {
  const r = await get('/api/admin/stats');
  if (!r.ok) { $('#stamp').textContent = r.error; return; }
  const s = r.stats, net = s.total_wagered - s.total_won;
  $('#tiles').innerHTML = [
    ['Players', fmt(s.total_users), `${fmt(s.admin_count)} with admin`], ['Playing now', fmt(s.active_users), s.active_usernames.slice(0, 4).map(esc).join(', ') || 'Nobody at the moment'],
    ['Chips held', fmt(s.total_tokens), s.richest.username ? `Most: ${esc(s.richest.username)}, ${fmt(s.richest.tokens)}` : ''], ['Rounds played', fmt(s.total_games), `${fmt(s.total_wins)} won, ${fmt(s.total_losses)} lost`],
    [net >= 0 ? 'House is up' : 'House is down', fmt(Math.abs(net)), `${fmt(s.total_wagered)} bet, ${fmt(s.total_won)} paid`],
  ].map(([k, v, n]) => `<div class="plate tile"><span>${k}</span><b>${v}</b><small>${n}</small></div>`).join('');
  $('#games tbody').innerHTML = s.by_game.map(g => { const back = g.wagered ? g.won / g.wagered : null; return `<tr><td>${esc(g.name)}</td><td>${fmt(g.plays)}</td><td>${fmt(g.wagered)}</td><td>${fmt(g.won)}</td><td>${back == null ? '<span class="muted">Not played yet</span>' : `<div class="back"><div class="bar"><i style="--v:${Math.min(1, back / 1.5)}"></i></div><b>${(back * 100).toFixed(1)}%</b></div>`}</td></tr>`; }).join('');
  $('#stamp').textContent = `Live. Updated ${new Date(s.ts * 1000).toLocaleTimeString()}, and every 15 seconds.`;
}

// ---- Players ----

let players = [];
async function loadPlayers() { const r = await get('/api/admin/users'); if (r.ok) { players = r.users; paintPlayers(); } else say(r.error); }
function paintPlayers() {
  const q = $('#find').value.trim().toLowerCase();
  $('#players tbody').replaceChildren(...players.filter(u => !q || [u.username, u.name, u.email].some(v => String(v || '').toLowerCase().includes(q))).map(u => {
    const tr = el('tr', { html: `<td><b>${esc(u.name || u.username)}</b><small>${esc(u.username)}, rank ${u.level}${u.active ? ', <em>playing now</em>' : u.last_login ? `, seen ${ago(u.last_login)}` : ''}</small></td><td>${esc(u.email || '')}</td>
      <td><div class="seg"><button aria-pressed="${u.role !== 'admin'}" data-role="base">Player</button><button aria-pressed="${u.role === 'admin'}" data-role="admin">Admin</button></div></td>
      <td>${chips(u.tokens)}</td><td>${fmt(u.stats.wins)} / ${fmt(u.stats.losses)}</td><td>${fmt(u.stats.games_played)}</td><td class="do"><button class="btn" data-do="adjust">Adjust</button><button class="btn red" data-do="reset">Reset</button></td>` });
    $$('[data-role]', tr).forEach(b => b.addEventListener('click', async () => {
      if (b.getAttribute('aria-pressed') === 'true') return;
      if (u.username === boot.me && !await sure('Give up your own admin?', 'You lose this room straight away, and another admin has to let you back in.', 'Give it up')) return;
      const r = await post('/api/admin/user_role', { username: u.username, role: b.dataset.role });
      say(r.ok ? `${u.username} is now ${b.dataset.role === 'admin' ? 'an admin' : 'a player'}.` : r.error, r.ok ? 'check' : 'info'); loadPlayers();
    }));
    $('[data-do=adjust]', tr).addEventListener('click', () => adjust(u));
    $('[data-do=reset]', tr).addEventListener('click', () => reset(u));
    return tr;
  }));
}
$('#find').addEventListener('input', paintPlayers);

async function change(u, amount, done) {
  const r = await post('/api/admin/adjust_tokens', { username: u.username, amount });
  say(r.ok ? done(r.tokens) : r.error, r.ok ? 'check' : 'info'); loadPlayers();
}
function adjust(u) {
  const d = dialog(`Chips for ${u.name || u.username}`, `<p>They have ${chips(u.tokens)} now.</p><label class="num"><span>Add or take away</span><input type="text" inputmode="text" id="amount" placeholder="+500 or -500" autocomplete="off"></label>
    <div class="quick-add">${[-1000, -100, 100, 1000, 10000].map(n => `<button class="btn" data-n="${n}">${n > 0 ? '+' : '−'}${fmt(Math.abs(n))}</button>`).join('')}</div><p id="after"></p><button class="btn hot" id="ok">Apply</button>`);
  const input = $('#amount', d), value = () => { const m = input.value.replace(/[,\s]/g, '').replace('−', '-').match(/^[+-]?\d+$/); return m ? parseInt(m[0], 10) : NaN; };
  const paint = () => { const n = value(); $('#after', d).innerHTML = Number.isNaN(n) ? '' : u.tokens + n < 0 ? 'That would take them below zero.' : `Leaves them with ${chips(u.tokens + n)}.`; $('#ok', d).disabled = Number.isNaN(n) || !n || u.tokens + n < 0; };
  $$('[data-n]', d).forEach(b => b.addEventListener('click', () => { input.value = (+b.dataset.n > 0 ? '+' : '') + b.dataset.n; paint(); }));
  input.addEventListener('input', paint); input.addEventListener('keydown', e => { if (e.key === 'Enter' && !$('#ok', d).disabled) $('#ok', d).click(); }); paint(); input.focus();
  $('#ok', d).addEventListener('click', () => { const n = value(); d.close(); change(u, n, t => `${u.username} now has ${fmt(t)} chips.`); });
}
/** Ask before something that can't be undone from here. */
const sure = (title, html, yes) => new Promise(done => {
  let answer = false;
  const d = dialog(title, `<p>${html}</p><div class="quick-add"><button class="btn red" id="yes">${yes}</button><button class="btn" id="no">Keep as is</button></div>`, () => done(answer));
  $('#no', d).addEventListener('click', () => d.close());
  $('#yes', d).addEventListener('click', () => { answer = true; d.close(); });
});
async function reset(u) {
  const to = config.casino.starting_tokens;
  if (await sure(`Reset ${u.name || u.username}?`, `Their balance goes from ${chips(u.tokens)} to ${chips(to)}. Rank, trophies and record stay.`, `Reset to ${fmt(to)}`)) change(u, to - u.tokens, t => `${u.username} is back to ${fmt(t)} chips.`);
}

// ---- Settings: filled from the server, saved together ----

const TIERS = ['grand', 'major', 'minor', 'mini'], NAMES = { seed: 'start', base_odds: 'odds', min_bet: 'smallest bet' }, pots = {};
$('#pots').innerHTML = TIERS.map(t => `<div class="pot" data-tier="${t}"><span>${t[0].toUpperCase() + t.slice(1)}</span><b class="odo"></b></div>`).join('');
$('#tiers tbody').innerHTML = TIERS.map(t => `<tr><td>${t[0].toUpperCase() + t.slice(1)}</td>${Object.keys(NAMES).map(k => `<td><input type="number" min="${k === 'seed' ? 0 : 1}" data-tier="${t}" data-key="${k}" aria-label="${t} ${NAMES[k]}"></td>`).join('')}</tr>`).join('');

function fill() {
  $$('[data-path]').forEach(i => { const [a, b] = i.dataset.path.split('.'); i.value = config[a][b] ?? (b === 'daily_bonus' ? 250 : ''); });
  $('#port').value = config.server.port; $('#lan').checked = !!config.server.lan_visible;
  if (jackpots) { $('#feed').value = jackpots.jackpot_feed_pct; $$('#tiers input').forEach(i => { i.value = jackpots.jackpots[i.dataset.tier][i.dataset.key]; }); }
  $('#save').hidden = true;
}
async function loadJackpots(refill) {
  const r = await get('/api/admin/geniesgold_config');
  if (!r.ok) return;
  for (const t of TIERS) { if (pots[t]) pots[t].set(r.pools[t]); else pots[t] = new Odometer($(`.pot[data-tier=${t}] .odo`), r.pools[t], 2); }
  if (refill) { jackpots = r.config; fill(); }
}
document.addEventListener('input', e => { if (e.target.closest('[data-page=rules], [data-page=jackpots], [data-page=network]')) $('#save').hidden = false; });
$('#undo').addEventListener('click', fill);
$('#apply').addEventListener('click', async () => {
  const num = i => Number(i.value), changes = { server: { port: num($('#port')), lan_visible: $('#lan').checked }, casino: {} };
  $$('[data-path]').forEach(i => { const [a, b] = i.dataset.path.split('.'); changes[a][b] = num(i); });
  const moved = changes.server.port !== config.server.port || changes.server.lan_visible !== !!config.server.lan_visible;
  const tiers = {}; $$('#tiers input').forEach(i => { (tiers[i.dataset.tier] ??= {})[i.dataset.key] = num(i); });
  const a = await post('/api/admin/config', { config: changes });
  if (!a.ok) { say(a.error); return; }
  const b = await post('/api/admin/geniesgold_config', { jackpot_feed_pct: num($('#feed')), jackpots: tiers });
  config = a.config; if (b.ok) jackpots = b.config;
  fill(); loadJackpots();
  say(!b.ok ? `Saved, except the jackpots: ${b.error}` : moved ? 'Saved. Restart the casino for the network change.' : 'Saved.', b.ok ? 'check' : 'info');
});

$('#out').addEventListener('click', async () => { await post('/api/logout'); location.href = '/login'; });
open($(`[data-tab="${CSS.escape(location.hash.slice(1))}"]`) ? location.hash.slice(1) : 'floor');
fill(); loadFloor(); loadJackpots(true);
setInterval(() => { if (!document.hidden) { loadFloor(); loadJackpots(); } }, 15000);
