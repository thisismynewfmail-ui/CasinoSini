// Everything around a game: the bar, the bet controls, the big button, win
// celebrations, notices, settings and the refill screen.
import { $, $$, boot, el, icon, chips, fmt, clamp, esc, centre, prefs, calm, rand } from './util.js';
import { tween, wait, sleep, ease, onFrame } from './loop.js';
import { sound } from './audio.js';
import * as fx from './fx.js';
import { scene, setScene, loadWorld, pulse } from './scene.js';
import { get, post } from './api.js';
import { jobProgress, jobsReady, paintJobs } from './jobs.js';

// ---------------------------------------------------------------------------
// Rolling numbers
// ---------------------------------------------------------------------------

const REEL = [...'0123456789'].map(n => `<b>${n}</b>`).join('');
export class Odometer {
  constructor(node, value = 0, decimals = 0) {
    this.node = node; this.decimals = decimals; this.text = '';
    node.setAttribute('aria-hidden', 'true');
    this.spoken = el('span', { class: 'sr' });
    node.after(this.spoken);
    this.set(value, true);
  }
  set(value, instant = false) {
    const text = value.toLocaleString('en-US', { minimumFractionDigits: this.decimals, maximumFractionDigits: this.decimals });
    if (text === this.text) return;
    const old = this.text;
    this.text = text; this.node.style.setProperty('--chars', text.length);
    if (text.length !== old.length) {
      this.node.innerHTML = [...text].map((ch, i) => {
        if (!/\d/.test(ch)) return `<span>${ch}</span>`;
        const was = old[old.length - (text.length - i)];
        return `<span class="d"><i style="--n:${instant ? ch : /\d/.test(was) ? was : 0}">${REEL}</i></span>`;
      }).join('');
      if (!instant) this.node.getBoundingClientRect();
    }
    [...text].forEach((ch, i) => { if (/\d/.test(ch)) this.node.children[i].firstElementChild.style.setProperty('--n', ch); });
    clearTimeout(this.say);
    this.say = setTimeout(() => { this.spoken.textContent = text; }, 700);
  }
}

// ---------------------------------------------------------------------------
// The bar
// ---------------------------------------------------------------------------

export const hud = {
  shown: 0, state: null, playing: 0, coming: 0,            // coming: chips still flying towards the balance

  init(state) {
    this.odo = new Odometer($('#balance-n'), state.tokens);
    this.shown = state.tokens;
    this.settle(state);
    $('#lamp')?.addEventListener('click', openLamp);
    $('#jobs-pod')?.addEventListener('click', toggleJobs);
    const s = $('#btn-sound');
    const paint = () => { s.innerHTML = icon(prefs.get('muted') ? 'mute' : 'sound'); s.setAttribute('aria-pressed', String(!prefs.get('muted'))); };
    s?.addEventListener('click', () => { prefs.set('muted', !prefs.get('muted')); sound.click(); });
    prefs.watch(k => k === 'muted' && paint()); paint();
    $('#btn-menu')?.addEventListener('click', openMenu);
    addEventListener('keydown', e => { if (e.key.toLowerCase() === 'm' && !e.target.closest('input, dialog') && !e.metaKey && !e.ctrlKey) s?.click(); });
  },

  /** Take a bet off the balance now; the server's figure follows. */
  spend(n) { this.shown -= n; this.odo.set(this.shown); sound.chip(); },
  set(n) { this.shown = n; this.odo.set(n); },

  /** Send chips from a point on screen to the balance. Resolves as the last one lands. */
  earn(n, from) {
    if (n <= 0) return Promise.resolve();
    const pod = $('#balance'), icon = centre($('#balance .ic'));
    const count = clamp(Math.round(3 + Math.log2(n + 1) * 1.4), 4, 20);
    let paid = 0; this.coming += n;
    return new Promise(done => fx.fly(from || { x: innerWidth / 2, y: innerHeight / 2 }, icon, count, {
      each: (i, total) => {
        const due = Math.round(n * (i + 1) / total);
        this.shown += due - paid; this.coming -= due - paid; paid = due;
        this.odo.set(this.shown); sound.coin(i);
        pod.classList.remove('up'); void pod.offsetWidth; pod.classList.add('up');
        fx.burst(icon.x, icon.y, { n: 3, colors: ['#ffc940', '#fff0b8'], speed: [40, 160], life: [0.2, 0.4], size: [1, 2.5] });
      }, done,
    }));
  },

  /** Bring rank, lamp, streak and balance in line with the server. */
  settle(state, { tokens = true } = {}) {
    if (!state) return;
    this.state = state;
    if (tokens && this.playing <= 0) this.set(state.tokens - this.coming);
    const { level, lamp, stats, session, jobs } = state;
    const rank = $('#rank');
    if (rank) {
      rank.style.setProperty('--p', level.progress);
      rank.firstElementChild.textContent = level.level;
      rank.lastElementChild.textContent = level.title;
      $('.hud').style.setProperty('--xp', level.progress);
      rank.title = `Rank ${level.level}, ${level.title}. ${fmt(level.need - level.into)} XP to the next.`;
    }
    const streak = $('#streak');
    if (streak) { streak.hidden = stats.streak < 2; streak.lastElementChild.textContent = stats.streak; streak.classList.toggle('hot', stats.streak >= 4); }
    const pod = $('#lamp');
    if (pod) {
      pod.style.setProperty('--fill', lamp.ready ? 1 : lamp.progress);
      pod.classList.toggle('full', lamp.ready > 0);
      const n = pod.querySelector('.n'); n.hidden = !lamp.ready; n.textContent = lamp.ready;
      pod.title = lamp.ready ? `The lamp is full: ${fmt(lamp.reward)} chips` : `${lamp.name} lamp, ${Math.round(lamp.progress * 100)}% full`;
    }
    const work = $('#jobs-pod');
    if (work) {
      const p = jobProgress(jobs), ready = jobsReady(jobs), n = $('.n', work);
      if (p > (this.worked ?? p)) { work.classList.remove('up'); void work.offsetWidth; work.classList.add('up'); }
      this.worked = p; work.style.setProperty('--p', p); work.classList.toggle('full', ready > 0); n.hidden = !ready; n.textContent = ready;
      work.title = jobs.quests.map(q => `${q.label}: ${q.claimed ? 'collected' : `${q.done} of ${q.target}`}`).join('\n');
      if (jobsBoard) fillJobs();
    }
    const net = $('#tonight b');
    if (net) { net.textContent = (session.net > 0 ? '+' : session.net < 0 ? '−' : '') + fmt(Math.abs(session.net)); net.className = session.net > 0 ? 'plus' : ''; }
    document.dispatchEvent(new CustomEvent('hud', { detail: state }));
  },
};

// ---------------------------------------------------------------------------
// Notices: trophies, ranks, quests, a full lamp
// ---------------------------------------------------------------------------

const queue = [];
let showing = false;
export function notice({ icon: name, badge, title, text, reward, sfx, plain }) {
  queue.push({ name, badge, title, text, reward, sfx, plain });
  if (!showing) nextNotice();
}
export const say = (text, name = 'info') => notice({ icon: name, title: text, plain: true });

async function nextNotice() {
  const n = queue.shift();
  if (!n) { showing = false; return; }
  showing = true;
  const node = el('div', { class: `notice plate ${n.plain ? 'plain' : ''}`, html: n.plain
    ? `${icon(n.name)}<b>${esc(n.title)}</b>`
    : `<div class="badge">${n.badge ?? icon(n.name)}</div><div><b>${esc(n.title)}</b><span>${esc(n.text || '')}</span></div>${n.reward ? chips(n.reward).replace('</svg>', '</svg>+') : ''}` });
  $('#notices').append(node);
  if (n.sfx) sound[n.sfx]();
  if (!n.plain) {
    await sleep(60);
    const b = node.querySelector('.badge'), c = b && centre(b);
    if (c) { fx.ring(c.x, c.y, { color: '#ffffff', end: 110, width: 7 }); fx.burst(c.x, c.y, { n: 20, kinds: ['star', 'spark'], colors: ['#ffffff', '#ffc940', '#27e9ff'], speed: [60, 320], g: 160 }); }
  }
  await sleep(queue.length ? 1900 : 3250);
  node.remove();
  nextNotice();
}

/** What a finished round unlocked, straight from the server. */
export function announce(events) {
  if (!events) return;
  if (events.level_up) notice({ badge: events.level_up.level, title: `Rank ${events.level_up.level}`, text: events.level_up.title, reward: events.level_up.reward, sfx: 'rankUp' });
  events.trophies.forEach(t => notice({ icon: t.icon, title: t.name, text: t.how, reward: t.reward, sfx: 'unlockTrophy' }));
  events.quests.forEach(q => notice({ icon: 'check', title: 'Job done', text: `${q}. Collect it up in the bar.`, sfx: 'unlockTrophy' }));
  if (events.lamp) notice({ icon: 'lamp', title: 'Your lamp is full', text: 'Tap it, up in the bar.', sfx: 'genie' });
}

// ---------------------------------------------------------------------------
// Bet control and the big button
// ---------------------------------------------------------------------------

const LADDER = [1, 2, 5, 10, 15, 20, 25, 50, 75, 100, 150, 200, 250, 500, 750, 1000, 1500, 2000, 2500, 5000, 7500, 10000, 15000, 25000, 50000, 100000, 250000, 1000000];

export const bet = {
  value: 10, min: 5,
  init(game, min) {
    this.key = `bet-${game}`; this.min = min;
    const box = $('#bet');
    if (!box) return;
    box.innerHTML = `<div class="bet"><button data-step="-1" aria-label="Lower bet">${icon('minus')}</button>
      <label><span>Bet</span><input inputmode="numeric" autocomplete="off" aria-label="Bet in chips"></label>
      <button data-step="1" aria-label="Raise bet">${icon('plus')}</button></div>
      <div class="quick"><button data-by="0.5">½</button><button data-by="2">2×</button><button data-by="max">Max</button></div>`;
    this.input = $('input', box);
    this.set(Number(prefs.get(this.key)) || Math.max(min, 10), true);
    $$('[data-step]', box).forEach(b => {
      let timer;
      const go = () => { this.nudge(+b.dataset.step); sound.chip(); };
      b.addEventListener('pointerdown', () => { let gap = 320; const rep = () => { go(); gap = Math.max(60, gap * 0.8); timer = setTimeout(rep, gap); }; timer = setTimeout(rep, 420); });
      for (const t of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(t, () => clearTimeout(timer));
      b.addEventListener('click', go);
    });
    $$('[data-by]', box).forEach(b => b.addEventListener('click', () => {
      this.set(b.dataset.by === 'max' ? hud.shown : this.value * b.dataset.by); sound.chip();
    }));
    this.input.addEventListener('focus', () => this.input.select());
    this.input.addEventListener('change', () => this.set(parseInt(this.input.value.replace(/\D/g, ''), 10) || min));
    this.input.addEventListener('keydown', e => { if (e.key === 'Enter') this.input.blur(); });
  },
  set(v, loose) {
    const cap = loose ? Infinity : Math.max(this.min, hud.shown);
    this.value = Math.round(clamp(v, this.min, cap));
    if (this.input) { this.input.value = fmt(this.value); this.input.style.width = `${Math.max(3, this.input.value.length)}ch`; }
    prefs.set(this.key, this.value);
    this.onchange?.(this.value);
  },
  nudge(dir) {
    const next = dir > 0 ? LADDER.find(n => n > this.value) : LADDER.findLast(n => n < this.value);
    this.set(next ?? this.value);
  },
  lock: on => $('#bet')?.classList.toggle('locked', on),
};

export const go = {
  init(onPress) {
    this.node = $('#go'); this.press = onPress;
    this.node.addEventListener('click', () => this.fire());
    addEventListener('keydown', e => {
      if ((e.code !== 'Space' && e.code !== 'Enter') || e.target.closest('input, dialog, a, button:not(#go), [data-keys]')) return;
      if (e.target === this.node && !e.repeat) return;          // the button handles its own key
      e.preventDefault();
      if (e.repeat && !this.repeats) return;
      this.node.classList.add('down'); this.fire();
    });
    addEventListener('keyup', () => this.node.classList.remove('down'));
    // After a click on a control, the space bar goes back to playing
    document.addEventListener('click', e => { if (e.detail && e.target.closest('.deck button:not(#go), .seg button')) document.activeElement?.blur(); });
  },
  fire() { if (!overlay && !this.off) this.press(); },
  label(text, sub = '', mark = '') { const html = `${mark}<span>${text}</span>${sub ? `<small>${sub}</small>` : ''}`; if (html !== this.html) this.node.innerHTML = this.html = html; },
  mode(cash) { this.node.classList.toggle('cash', cash); },
  enable(on) { this.off = !on; this.node.setAttribute('aria-disabled', String(!on)); },
};

/** An LED toggle in the deck. */
export function toggle(label, { on = false, change, title } = {}) {
  const b = el('button', { class: 'led', 'aria-pressed': String(on), title }, label);
  b.addEventListener('click', () => { const v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(v)); sound.toggle(v); change?.(v); });
  b.set = v => b.setAttribute('aria-pressed', String(v));
  $('#toggles')?.append(b);
  return b;
}

export const meter = {
  clear() { this.run?.stop(); const o = $('#win'); o.textContent = ''; o.className = ''; },
  say(text) { $('#say').textContent = text; },
  async count(n, ms = 500, cool = false) {
    const o = $('#win');
    o.className = cool ? 'cool' : 'hit';
    this.run?.stop();
    this.run = tween(ms, k => { o.textContent = fmt(n * k); }, ease.outCubic);
    return this.run;
  },
};

// ---------------------------------------------------------------------------
// Winning
// ---------------------------------------------------------------------------

export const TIERS = [[15, 'BIG WIN'], [40, 'MEGA WIN'], [100, 'LEGENDARY']];
let overlay = null;
export const overlayOpen = () => !!overlay;

const letters = text => [...text].map((c, i) => `<span style="--i:${i}">${c === ' ' ? '&nbsp;' : esc(c)}</span>`).join('');

/** The full-screen count-up. Steps through the tiers as the number climbs. */
export function bigWin(payout, stake, { title, tier, note = '' } = {}) {
  return new Promise(resolve => {
    const node = el('div', { class: 'bigwin', 'data-tier': tier ?? 0, role: 'dialog', 'aria-label': `${title || 'Big win'}: ${fmt(payout)} chips` });
    node.innerHTML = `<h2>${letters(title || TIERS[0][1])}</h2><output>${icon('chip')}<span>0</span></output><em>${note}</em>`;
    document.body.append(node); overlay = node;
    const out = $('output span', node), x = payout / stake;
    let step = title ? 99 : 0, finished = false, closed = false, last = 0;
    const mid = () => ({ x: innerWidth / 2, y: innerHeight * 0.62 });
    const hit = n => {
      const c = mid();
      sound.tier(n); sound.fanfare(n); fx.shake(0.45 + n * 0.12); pulse(0.7 + n * 0.2);
      fx.ring(c.x, innerHeight / 2, { end: Math.max(innerWidth, innerHeight) * 0.6, width: 26, life: 0.9, color: ['#2fd3ff', '#ffb52e', '#ff4fae', '#a66bff'][n] });
      fx.fountain(c.x, innerHeight + 20, 40 + n * 24, { spread: 0.8, speed: 1500, width: innerWidth * 0.3, over: 0.7 });
      if (n > 1) fx.confetti(90);
    };
    hit(tier ?? 0);
    const reach = title ? 1 : TIERS.filter(t => x >= t[0]).length;
    const ms = calm() ? 900 : 1500 + reach * 1150;
    const run = tween(ms, k => {
      const n = payout * k;
      out.textContent = fmt(n);
      if (performance.now() - last > 70 && k < 1) { last = performance.now(); sound.coin(Math.floor(k * 14)); }
      while (step < TIERS.length - 1 && n / stake >= TIERS[step + 1][0]) {
        step++; node.dataset.tier = step; $('h2', node).innerHTML = letters(TIERS[step][1]); hit(step);
      }
      if (Math.random() < 0.16 && !calm()) fx.fountain(rand(innerWidth), innerHeight + 20, 3, { speed: 1400, spread: 0.3 });
    }, t => (t < 0.85 ? t * 0.9 : 0.765 + (1 - ((1 - t) / 0.15) ** 2) * 0.235));
    const close = () => {
      if (closed) return; closed = true;
      removeEventListener('keydown', key, true);
      node.classList.add('leaving'); overlay = null;
      setTimeout(() => node.remove(), 450); resolve();
    };
    const finish = () => { finished = true; out.textContent = fmt(payout); setTimeout(close, 2100); };
    run.then(finish);
    const skip = () => { if (finished) close(); else run.stop(); };
    const key = e => { if (['Space', 'Enter', 'Escape'].includes(e.code)) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) skip(); } };
    node.addEventListener('click', skip); addEventListener('keydown', key, true);
  });
}

/**
 * Show a payout at the size it deserves, then send the chips to the balance.
 * A return below the bet is shown plainly, with no fanfare.
 */
export async function celebrate({ payout, stake, from, quick = false }) {
  if (payout <= 0) return;
  const x = payout / stake, c = from || { x: innerWidth / 2, y: innerHeight / 2 };
  if (x >= TIERS[0][0]) { meter.count(payout, 600); await bigWin(payout, stake); return hud.earn(payout, c); }
  if (x <= 1) { meter.count(payout, 200, true); return hud.earn(payout, c); }
  const size = x >= 5 ? 3 : x >= 2.5 ? 2 : 1;
  sound.win(size + 1);
  meter.count(payout, 380 + size * 260);
  fx.burst(c.x, c.y, { n: 16 * size, kinds: ['spark', 'glow', 'star'], colors: ['#ffc940', '#fff0b8', '#ffffff'], speed: [120, 420 + size * 120], g: 420 });
  if (size >= 2) { fx.ring(c.x, c.y, { end: 160 * size, color: '#ffc940', width: 12 }); fx.fountain(c.x, c.y, 10 * size); pulse(0.35 * size); }
  if (size >= 3) { fx.shake(0.28); fx.pop(c.x, c.y, `+${fmt(payout)}`, 'big'); }
  const paid = hud.earn(payout, c);
  if (!quick) await paid;
}

// ---------------------------------------------------------------------------
// The lamp
// ---------------------------------------------------------------------------

/** The genie rises from a point and throws chips. Used for the lamp and for wishes. */
export async function genieRises(at, title, sub = '') {
  const node = el('div', { class: 'genie-show', html: `<img src="/static/img/genie.svg" alt=""><h2>${esc(title)}</h2><p>${sub}</p>` });
  node.style.setProperty('--x', `${at.x}px`); node.style.setProperty('--y', `${at.y}px`);
  document.body.append(node); overlay = node;
  sound.genie(); pulse(1);
  const puff = onFrame(() => { if (!calm() && Math.random() < 0.5) fx.emit('smoke', { x: at.x + rand(-20, 20), y: at.y, vx: (innerWidth / 2 - at.x) * rand(0.3, 1), vy: (innerHeight / 2 - at.y) * rand(0.3, 1), drag: 0.6, size: 50, end: 260, life: 1.3, alpha: 0.55, color: Math.random() < 0.5 ? '#1fd6b0' : '#8c5bff', vr: 1 }); });
  await sleep(650); puff();
  return async () => { node.classList.add('leaving'); overlay = null; await sleep(450); node.remove(); };
}

async function openLamp() {
  const lamp = hud.state.lamp;
  if (!lamp.ready) { sound.click(); say(`${fmt(lamp.to_next)} more chips in play fills your ${lamp.name.toLowerCase()} lamp. It pays ${fmt(lamp.next_reward)}.`, 'lamp'); return; }
  if (overlay) return;
  const pod = centre($('#lamp'));
  const r = await post('/api/loyalty/claim');
  if (!r.ok) { say(r.error); return; }
  const leave = await genieRises(pod, `+${fmt(r.reward)} chips`, r.lamps > 1 ? `${r.lamps} lamps, emptied at once` : 'Your lamp is empty. Time to fill it again.');
  sound.fanfare(1);
  fx.fountain(innerWidth / 2, innerHeight * 0.6, 50, { width: 120 });
  await hud.earn(r.reward, { x: innerWidth / 2, y: innerHeight * 0.55 });
  await sleep(500); await leave();
  hud.settle(r.state);
}

// ---------------------------------------------------------------------------
// Tonight's jobs, from inside a game
// ---------------------------------------------------------------------------

/** Collect a job, or the match on top of all three, wherever the board is showing. */
export async function collect(id, from) {
  from.disabled = true;
  const at = centre(from), r = await post('/api/quests/claim', { id });
  if (!r.ok) { say(r.error); from.disabled = false; return; }
  const big = id === 'match';
  sound[big ? 'fanfare' : 'win'](big ? 2 : 3); pulse(big ? 1 : 0.5);
  fx.ring(at.x, at.y, { end: big ? 460 : 240, color: '#ffc940', width: 16 }); fx.fountain(at.x, at.y, big ? 70 : 24);
  if (big) { fx.confetti(140); fx.shake(0.4); }
  fx.pop(at.x, at.y - 20, `+${fmt(r.reward)}`, big ? 'big' : '');
  hud.settle(r.state, { tokens: false });
  await hud.earn(r.reward, at); hud.settle(r.state);
}

let jobsBoard = null;
const fillJobs = () => paintJobs($('ol', jobsBoard), $('.match', jobsBoard), hud.state.jobs, { collect, here: boot.game, visit: id => { location.href = `/game/${id}`; } });
function toggleJobs() {
  sound.click();
  if (jobsBoard) { closeJobs(); return; }
  jobsBoard = el('section', { class: 'jobsheet plate', 'aria-label': "Tonight's jobs", 'data-keys': true, html: '<h2>Three jobs for tonight</h2><ol class="jobs"></ol><div class="match"></div>' });
  document.body.append(jobsBoard); fillJobs();
  $('#jobs-pod').setAttribute('aria-expanded', 'true');
  setTimeout(() => addEventListener('pointerdown', outside), 0); addEventListener('keydown', escape);
}
const outside = e => { if (!e.target.closest('.jobsheet, #jobs-pod')) closeJobs(); };
const escape = e => { if (e.key === 'Escape') closeJobs(); };
function closeJobs() {
  const node = jobsBoard; jobsBoard = null;
  removeEventListener('pointerdown', outside); removeEventListener('keydown', escape);
  $('#jobs-pod').setAttribute('aria-expanded', 'false');
  node?.classList.add('leaving'); setTimeout(() => node?.remove(), 260);
}

// ---------------------------------------------------------------------------
// Dialogs
// ---------------------------------------------------------------------------

export function dialog(title, html, onClose) {
  const d = el('dialog', { html: `<header><h2>${esc(title)}</h2><button class="close" aria-label="Close">${icon('close')}</button></header><div class="sheet">${html}</div>` });
  document.body.append(d);
  $('.close', d).addEventListener('click', () => d.close());
  d.addEventListener('click', e => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } });
  d.addEventListener('close', () => { d.remove(); onClose?.(); });
  d.showModal(); sound.click();
  return d;
}

let sheet = null;
/** The odds sheet for this game. html may be a function, read when opened. */
export function setOdds(title, html) { sheet = { title, html }; }
export const openOdds = () => sheet && dialog(sheet.title, `${typeof sheet.html === 'function' ? sheet.html() : sheet.html}<p>Fractions of a chip are saved up and paid once they make a whole one.</p>`);

function openMenu() {
  const s = hud.state.session, mins = Math.floor(s.elapsed_sec / 60);
  const slider = (key, label) => `<label class="field"><span>${label}</span><input type="range" min="0" max="100" value="${prefs.get(key) * 100}" data-key="${key}" style="--v:${prefs.get(key) * 100}%"></label>`;
  const d = dialog('Settings', `
    ${sheet ? '<button class="btn hot" data-odds>How this game pays</button>' : ''}
    <div><div class="field mute"><span>Sound</span><div class="seg" data-sound><button data-v="on">On</button><button data-v="off">Off</button></div></div>${slider('sfx', 'Effects volume')}${slider('music', 'Music volume')}
      <div class="field" style="margin-top:12px"><span>Visual effects</span><div class="seg" data-fx><button data-v="full">Full</button><button data-v="light">Light</button></div></div></div>
    <div><h3>Since you signed in</h3><div class="trio">
      <div><b>${s.net > 0 ? '+' : s.net < 0 ? '−' : ''}${fmt(Math.abs(s.net))}</b><span>chips won or lost</span></div>
      <div><b>${fmt(s.rounds)}</b><span>rounds</span></div>
      <div><b>${mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`}</b><span>playing</span></div></div></div>
    <p>Space plays. M mutes.</p>`);
  $$('input[type=range]', d).forEach(i => i.addEventListener('input', () => { i.style.setProperty('--v', `${i.value}%`); prefs.set(i.dataset.key, i.value / 100); if (prefs.get('muted')) prefs.set('muted', false); }));
  $('[data-key=sfx]', d).addEventListener('change', () => sound.win(1));
  const paint = () => { $$('[data-fx] button', d).forEach(b => b.setAttribute('aria-pressed', String((b.dataset.v === 'light') === calm()))); $$('[data-sound] button', d).forEach(b => b.setAttribute('aria-pressed', String((b.dataset.v === 'off') === prefs.get('muted')))); };
  $$('[data-sound] button', d).forEach(b => b.addEventListener('click', () => { prefs.set('muted', b.dataset.v === 'off'); paint(); sound.click(); }));
  $$('[data-fx] button', d).forEach(b => b.addEventListener('click', () => { prefs.set('effects', b.dataset.v); paint(); sound.click(); }));
  paint();
  $('[data-odds]', d)?.addEventListener('click', () => { d.close(); openOdds(); });
}

// ---------------------------------------------------------------------------
// Out of chips
// ---------------------------------------------------------------------------

export function checkBroke() {
  if (hud.shown >= bet.min || overlay || hud.playing > 0) return false;
  const node = el('div', { class: 'refill', role: 'dialog', 'aria-label': 'Out of chips', html: `<h2>Cleaned out</h2>
    <p>Take a fresh stack of ${fmt(boot.starting)} chips. Your rank, trophies and lamp stay just as they are.</p>
    <button class="go">Take ${fmt(boot.starting)} chips</button><a class="btn" href="/lobby">Back to the lobby</a>` });
  document.body.append(node); overlay = node;
  const b = $('.go', node); b.focus();
  b.addEventListener('click', async () => {
    b.disabled = true;
    const r = await post('/api/reset_tokens');
    if (!r.ok) { say(r.error); b.disabled = false; return; }
    const at = centre(b);
    node.style.animation = 'fade-out .4s forwards'; overlay = null;
    setTimeout(() => node.remove(), 420);
    sound.fanfare(1); fx.fountain(at.x, at.y, 60, { width: 160 });
    hud.set(0); await hud.earn(r.tokens, at); hud.settle(r.state);
    bet.set(Math.min(bet.value, 50));
    document.dispatchEvent(new Event('refilled'));
  });
  return true;
}

/** A bet the server turned down. */
export function refused(r) {
  sound.deny();
  if (r.short && checkBroke()) return;
  say(r.short ? 'Not enough chips for that bet.' : r.error, r.offline ? 'bolt' : 'info');
}

// ---------------------------------------------------------------------------
// Start-up
// ---------------------------------------------------------------------------

/** Bring a page to life. Without a world, the page paints its own background and picks its own music. */
export function start(world, { onPress, game } = {}) {
  if (world) { setScene(world); loadWorld(world).then(w => sound.score.play(w.music)); }
  if (boot.state) hud.init(boot.state);
  if (game) { bet.init(game, boot.min_bet); go.init(onPress); }
  document.addEventListener('pointerover', e => { const b = e.target.closest?.('button, .btn, .go, a.pod'); if (b && !b.contains(e.relatedTarget)) sound.hover(); });
  if (game) setTimeout(checkBroke, 600);
}
export { scene, pulse, get, post, wait };
