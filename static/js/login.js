// The front door: the Strip drives by behind the sign, and signing in puts your foot down.
import { $, $$, boot, icon, fmt, centre, lerp, prefs, calm } from './core/util.js';
import { onFrame, sleep } from './core/loop.js';
import { sound } from './core/audio.js';
import * as fx from './core/fx.js';
import { start, Odometer } from './core/shell.js';
import { Street } from './core/street.js';
import { get, post } from './core/api.js';
import { loadWorld } from './core/scene.js';

sound.outside = true;
start(null, {});
loadWorld('city').then(w => sound.score.play(w.music));

// ---- The sign leans towards the pointer ----

const logo = $('#logo'), lean = { x: 0, y: 0, tx: -14, ty: 8 };
addEventListener('pointermove', e => { lean.tx = (e.clientX / innerWidth - 0.35) * 44; lean.ty = (e.clientY / innerHeight - 0.5) * -34; }, { passive: true });
onFrame((dt, t) => {
  const k = 1 - Math.exp(-dt * 4), drift = calm() ? 0 : Math.sin(t * 0.6) * 5;
  lean.x = lerp(lean.x, lean.tx + drift, k); lean.y = lerp(lean.y, lean.ty + drift * 0.4, k);
  logo.style.fontVariationSettings = `"XROT" ${lean.y.toFixed(1)}, "YROT" ${lean.x.toFixed(1)}`;
});
addEventListener('pointerdown', () => { for (let i = 0; i < 4; i++) setTimeout(() => sound.neon(), i * 110); }, { once: true });

// ---- Two short forms ----

const forms = { up: $('#up'), in: $('#in') };
function tab(name) {
  for (const [k, f] of Object.entries(forms)) f.hidden = k !== name;
  $$('#tabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === name)));
  if (matchMedia('(hover: hover)').matches) $('input', forms[name]).focus({ preventScroll: true });
}
$$('#tabs button').forEach(b => b.addEventListener('click', () => { tab(b.dataset.tab); sound.click(); }));
$$('.peek').forEach(b => b.addEventListener('click', () => { const i = b.previousElementSibling, show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.setAttribute('aria-pressed', String(show)); i.focus(); }));

const RULES = {
  username: v => (v.trim().length < 2 ? 'At least 2 characters.' : !/[\p{L}\p{N}]/u.test(v) ? 'Use at least one letter or number.' : ''),
  email: v => (/^\S+@\S+\.\S+$/.test(v.trim()) ? '' : 'That email looks incomplete.'),
  password: v => (v ? '' : 'Choose a password.'),
  zip_code: v => (/^\d{5}(-\d{4})?$/.test(v.trim()) ? '' : 'Five digits.'),
  identifier: v => (v.trim() ? '' : 'Your username or your email.'),
};
function mark(input, message = '') {
  const box = input.closest('.in');
  box.classList.toggle('bad', !!message); box.classList.toggle('good', !message && !!input.value.trim() && input.name in RULES);
  $('em', box).textContent = message; input.setAttribute('aria-invalid', String(!!message));
  return !message;
}
const check = input => mark(input, RULES[input.name]?.(input.value) || '');
$$('.in input').forEach(i => {
  i.addEventListener('blur', () => { if (i.value || i.closest('.bad')) check(i); });
  i.addEventListener('input', () => { if (i.closest('.bad')) check(i); });
});
/** Put a refusal from the house next to the field it is about. */
function blame(form, text) {
  const at = /email/i.test(text) ? 'email' : /password/i.test(text) ? 'password' : /username|account/i.test(text) ? 'username' : null;
  const input = form.querySelector(`[name="${at}"]`) || form.querySelector('[name=identifier]') || $('input', form);
  mark(input, text); input.focus();
}

async function submit(form, url, build) {
  const inputs = $$('input', form), bad = inputs.filter(i => !check(i));
  const button = $('.go', form), door = $('#door');
  const refuse = () => { sound.deny(); door.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-11px)' }, { transform: 'translateX(9px)' }, { transform: 'translateX(-5px)' }, { transform: 'none' }], { duration: 340 }); };
  if (bad.length) { refuse(); bad[0].focus(); return; }
  button.disabled = true; sound.press();
  const r = await post(url, build(Object.fromEntries(inputs.map(i => [i.name, i.type === 'password' || i.name === 'password' ? i.value : i.value.trim()]))));
  if (!r.ok) { button.disabled = false; refuse(); blame(form, r.error); return; }
  prefs.set('known', true);
  try { sessionStorage.removeItem('arrived'); } catch { /* private mode */ }
  const c = centre(button);
  sound.fanfare(1); sound.whoosh(true, 1.3); fx.ring(c.x, c.y, { end: 420, width: 22, color: '#ffc940' });
  if (url.endsWith('signup')) fx.fountain(c.x, c.y, 60, { width: 120 }); else fx.burst(c.x, c.y, { n: 46, kinds: ['star', 'spark'], colors: ['#27e9ff', '#ff3d9a', '#ffffff'], speed: [150, 760] });
  document.body.classList.add('going'); street.goal = 85; sound.step(false);
  await sleep(calm() ? 150 : 1250);
  location.href = '/lobby';
}
forms.up.addEventListener('submit', e => { e.preventDefault(); submit(forms.up, '/api/signup', d => ({ ...d, name: d.name || d.username, username2: d.username, password2: d.password })); });
forms.in.addEventListener('submit', e => { e.preventDefault(); submit(forms.in, '/api/login', d => d); });
tab(prefs.get('known') ? 'in' : 'up');
$$('.roster img').forEach(i => { i.onerror = () => i.closest('li').remove(); if (i.complete && !i.naturalWidth) i.closest('li').remove(); });

// ---- Live from the floor ----

const grand = new Odometer($('#grand'), boot.pools.grand, 2);
setInterval(async () => { if (document.hidden) return; const r = await get('/api/public_stats'); if (r.ok) grand.set(r.pools.grand); }, 15000);

const street = new Street(boot.games, { families: boot.families, gate: false });
street.mode = 'drive'; street.road = 4;
await street.build();
const g = boot.games.findIndex(x => x.id === 'geniesgold');
if (g >= 0) street.setTicker(g, `Grand ${fmt(boot.pools.grand)}   ◆   Major ${fmt(boot.pools.major)}`);
street.light(140);
document.body.classList.add('open');
window.street = street;
