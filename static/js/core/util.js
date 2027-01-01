// Small helpers shared by every page.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const boot = JSON.parse($('#boot')?.textContent || '{}');

export const TAU = Math.PI * 2;
export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = list => list[Math.floor(Math.random() * list.length)];

export const fmt = n => Math.round(n).toLocaleString('en-US');
export const fmtX = x => `${x >= 100 ? fmt(x) : String(Math.round(x * 100) / 100)}×`;
export const fmtX2 = x => `${x >= 1000 ? fmt(x) : x.toFixed(2)}×`;
export const pct = (p, places = 1) => {
  const v = p * 100;
  return `${v >= 10 || places === 0 ? v.toFixed(v >= 99.95 ? 0 : Math.min(places, 1)) : v.toFixed(v < 0.1 ? 3 : 2)}%`;
};
export const ago = ts => {
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const icon = (name, cls = '') =>
  `<svg class="ic ${cls}" aria-hidden="true"><use href="/static/img/icons.svg#${name}"/></svg>`;
export const chips = (n, cls = '') => `<span class="chips ${cls}">${icon('chip')}${fmt(n)}</span>`;

export function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'style') node.style.cssText = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...kids.flat().filter(c => c != null && c !== false));
  return node;
}

/** Centre of an element in viewport pixels. */
export const centre = node => {
  const r = node.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
};

// ---- Player preferences, kept on this device ----

const KEY = 'neon-casino';
const DEFAULTS = { sfx: 0.8, music: 0.4, muted: false, effects: 'auto', turbo: false, scale: 0 };
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* private mode */ }
const watchers = new Set();
const stillness = matchMedia('(prefers-reduced-motion: reduce)');

export const prefs = {
  get: k => saved[k] ?? DEFAULTS[k],
  set(k, v) {
    saved[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* private mode */ }
    watchers.forEach(fn => fn(k, v));
  },
  watch: fn => watchers.add(fn),
};

/** True when the player or their system asks for lighter motion. */
export const calm = () => {
  const e = prefs.get('effects');
  return e === 'light' || (e === 'auto' && stillness.matches);
};
