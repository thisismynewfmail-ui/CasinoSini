'use strict';

/* =========================================================================
   engine.js — the shared runtime for every game page.

   Owns: the game-shell stylesheet, the client-side mirror of server state,
   the API client, the feedback layer (toasts, particles, sound), and the HUD.

   Design tokens live in ONE place: static/css/design-system.css, which every
   template links before this script. Nothing here redefines a colour.
   ========================================================================= */

(function() {

  // =======================================================================
  // Game-shell stylesheet
  // Layout and game chrome only — all colour comes from the design system.
  // =======================================================================
  const CSS = `
body {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  overflow-x: hidden;
}

/* ---------------- HUD (fixed top bar) ---------------- */
.hud, .top-bar {
  position: fixed;
  top: 0; left: 0; right: 0;
  z-index: 100;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  background: rgba(10,7,19,0.74);
  backdrop-filter: blur(16px) saturate(1.3);
  -webkit-backdrop-filter: blur(16px) saturate(1.3);
  border-bottom: 1px solid var(--line);
  box-shadow: 0 1px 0 rgba(255,210,74,0.10), 0 8px 24px rgba(0,0,0,0.35);
}
.hud-left, .hud-right { display: flex; align-items: center; gap: 14px; min-width: 0; }
.hud-right { justify-content: flex-end; }

/* Bankroll is the anchor number: gold, mono, never reflows. */
.balance-wrap { display: flex; align-items: center; gap: 8px; }
.balance-label {
  font-size: 12px;
  color: var(--text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.balance-value {
  font-family: var(--font-mono);
  font-size: 19px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--brand-gold-500);
  text-shadow: 0 0 18px rgba(255,210,74,0.42);
  min-width: 84px;
  text-align: right;
  transition: color var(--dur-mid) var(--ease);
}
.balance-value.is-up   { color: var(--brand-green-500); }
.balance-value.is-down { color: var(--brand-red-500); }

/* Level chip: rank + a thin XP bar. Progress is always visible. */
.hud-level {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px 4px 6px;
  border-radius: var(--radius-pill);
  background: rgba(255,255,255,0.05);
  border: 1px solid var(--line);
  text-decoration: none;
  color: inherit;
}
.hud-level-badge {
  display: grid;
  place-items: center;
  width: 26px; height: 26px;
  border-radius: 50%;
  background: var(--act-accent-fill);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 800;
  color: #fff;
  flex-shrink: 0;
}
.hud-level-meta { display: flex; flex-direction: column; gap: 3px; min-width: 62px; }
.hud-level-title {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--brand-violet-300);
  line-height: 1;
}
.hud-xp-track {
  height: 4px;
  border-radius: var(--radius-pill);
  background: rgba(255,255,255,0.09);
  overflow: hidden;
}
.hud-xp-fill {
  height: 100%;
  width: 0;
  border-radius: var(--radius-pill);
  background: linear-gradient(90deg, var(--brand-indigo-500), var(--brand-violet-300));
  transition: width 0.6s var(--ease);
}

.stats-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: var(--text-secondary);
}
.stats-wrap .stat { display: flex; align-items: center; gap: 4px; }
.stats-wrap .streak, .stat-streak { font-weight: 700; }

/* Session net: the honest running total for this sitting. */
.hud-session {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 12px;
  color: var(--text-secondary);
}
.hud-session-value {
  font-family: var(--font-mono);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.hud-session-value.is-up   { color: var(--brand-green-500); }
.hud-session-value.is-down { color: var(--brand-red-500); }

.hud-link {
  color: var(--text-secondary);
  font-size: 12px;
  text-decoration: none;
  cursor: pointer;
  transition: color var(--dur-mid) var(--ease);
}
.hud-link:hover { color: var(--text-primary); }

/* ---------------- Page shell ---------------- */
.page {
  display: none;
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  padding: 78px 16px 120px;
}
/* Centre short game content in the space between the HUD and the bet dock,
   so a compact cabinet does not leave a dead band at the bottom. Taller
   pages simply grow past it. */
.page.active {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: calc(100vh - 190px);
}

.game-title {
  font-size: 26px;
  font-weight: 900;
  text-align: center;
  letter-spacing: -0.02em;
  margin-bottom: 2px;
}
.game-subtitle {
  font-size: 13px;
  color: var(--text-secondary);
  text-align: center;
  margin-bottom: 16px;
}

/* ---------------- Cabinet: the shared frame every game sits in ----------
   One consistent housing across all five games. The per-game identity hue
   is passed in as --cab-hue, so the frame is recognisably the same object
   while each game still reads as its own machine.
   --------------------------------------------------------------------- */
.cabinet {
  --cab-hue: var(--brand-violet-500);
  position: relative;
  width: 100%;
  border-radius: var(--radius-xl);
  padding: 14px;
  margin-bottom: 14px;
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--cab-hue) 12%, transparent), rgba(13,10,20,0.65) 40%),
    var(--surface-raised);
  border: 1px solid color-mix(in srgb, var(--cab-hue) 34%, transparent);
  box-shadow:
    inset 0 0 0 1px rgba(255,255,255,0.04),
    var(--shadow-lift),
    0 0 50px color-mix(in srgb, var(--cab-hue) 16%, transparent);
}
/* Cabinet bolts */
.cabinet::before, .cabinet::after {
  content: '';
  position: absolute;
  top: 11px;
  width: 7px; height: 7px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, #fff, color-mix(in srgb, var(--cab-hue) 60%, transparent) 60%, transparent);
}
.cabinet::before { left: 11px; }
.cabinet::after  { right: 11px; }

.cabinet-marquee {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 2px 0 12px;
}
.cabinet-marquee .rule {
  flex: 1;
  height: 1px;
  max-width: 90px;
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--cab-hue) 70%, transparent), transparent);
}
.cabinet-title {
  font-size: 20px;
  font-weight: 900;
  letter-spacing: 0.04em;
  white-space: nowrap;
  background: linear-gradient(135deg, var(--brand-gold-300), var(--brand-gold-500) 45%, var(--cab-hue));
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 0 16px color-mix(in srgb, var(--cab-hue) 45%, transparent));
}
.cabinet-screen {
  border-radius: var(--radius-md);
  padding: 6px;
  background: linear-gradient(160deg,
    color-mix(in srgb, var(--cab-hue) 26%, transparent),
    rgba(99,102,241,0.10) 55%,
    rgba(255,210,74,0.10));
}
.cabinet-inner {
  position: relative;
  border-radius: 12px;
  overflow: hidden;
  background: var(--surface-void);
  border: 1.5px solid color-mix(in srgb, var(--cab-hue) 32%, transparent);
  box-shadow: inset 0 0 50px rgba(0,0,0,0.6);
}

/* ---------------- Loyalty rail ---------------- */
.loyalty {
  margin-top: 13px;
  padding: 12px 14px;
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  border: 1px solid rgba(255,210,74,0.22);
}
.loyalty-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 9px;
}
.loyalty-name {
  font-size: 11.5px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--brand-gold-500);
}
/* Makes clear the meter is fed by every game, not just Genie's Gold. */
.loyalty-scope {
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--text-faint);
  text-transform: none;
}
.loyalty-tier {
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 700;
  color: #ecaffb;
  padding: 2px 9px;
  border-radius: var(--radius-pill);
  background: rgba(217,70,239,0.16);
  border: 1px solid rgba(217,70,239,0.35);
}
.loyalty-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 8px;
  min-height: 30px;
  font-size: 11.5px;
}

/* ---------------- Bet dock: the persistent control bar ----------------
   Fixed to the bottom on every game so the primary action never scrolls
   out of reach, mirroring a real cabinet's button deck.
   --------------------------------------------------------------------- */
.bet-dock {
  position: fixed;
  left: 0; right: 0; bottom: 0;
  z-index: 90;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 16px calc(10px + env(safe-area-inset-bottom));
  background: rgba(10,7,19,0.90);
  backdrop-filter: blur(18px) saturate(1.3);
  -webkit-backdrop-filter: blur(18px) saturate(1.3);
  border-top: 1px solid var(--line-strong);
  box-shadow: 0 -8px 30px rgba(0,0,0,0.45);
}
.bet-dock-inner {
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
}
.bet-dock .ds-grow { flex: 1 1 auto; }

.bet-area { width: 100%; display: flex; flex-direction: column; gap: 10px; }
.bet-row {
  display: flex;
  gap: 7px;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
}
.bet-input {
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--surface-raised);
  border: 1.5px solid var(--line-strong);
  border-radius: var(--radius-pill);
  padding: 4px 14px;
  transition: border-color var(--dur-mid) var(--ease), box-shadow var(--dur-mid) var(--ease);
}
.bet-input:focus-within {
  border-color: var(--brand-gold-500);
  box-shadow: 0 0 0 3px rgba(255,210,74,0.16);
}
.bet-input input {
  width: 66px;
  background: transparent;
  border: none;
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-size: 17px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  outline: none;
}
.bet-input input:focus { color: var(--brand-gold-500); }

/* Quick-bet chips are NEUTRAL until chosen — they must not compete with
   the primary action for attention. */
.bet-quick {
  padding: 7px 13px;
  min-height: 36px;
  font-family: var(--font-main);
  font-size: 12.5px;
  font-weight: 700;
  border-radius: var(--radius-pill);
  border: 1px solid var(--line);
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition: all var(--dur-mid) var(--ease);
}
.bet-quick:hover {
  border-color: var(--line-strong);
  color: var(--text-primary);
  background: rgba(255,255,255,0.05);
}
.bet-quick.active {
  border-color: var(--brand-gold-500);
  color: var(--brand-gold-500);
  background: rgba(255,210,74,0.12);
}

/* ---------------- Result feedback ---------------- */
.result-line {
  font-size: 13.5px;
  text-align: center;
  min-height: 24px;
  color: var(--text-secondary);
  margin-top: 6px;
}
.result-display {
  width: 100%;
  text-align: center;
  padding: 14px;
  margin-top: 8px;
  border-radius: var(--radius-md);
  min-height: 58px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  transition: all var(--dur-mid) var(--ease);
}
.result-display .result-text { font-size: 21px; font-weight: 800; margin-bottom: 3px; }
.result-display .result-sub  { font-size: 12.5px; color: var(--text-secondary); }
.result-display.win {
  background: rgba(46,224,106,0.10);
  border: 1px solid rgba(46,224,106,0.35);
  box-shadow: var(--glow-win);
}
.result-display.win .result-text { color: var(--brand-green-500); }
.result-display.lose {
  background: rgba(255,77,94,0.10);
  border: 1px solid rgba(255,77,94,0.32);
}
.result-display.lose .result-text { color: var(--brand-red-500); }
.result-display.push {
  background: rgba(157,147,184,0.08);
  border: 1px solid rgba(157,147,184,0.22);
}
.result-display.jackpot {
  background: rgba(255,210,74,0.14);
  border: 1px solid rgba(255,210,74,0.42);
  box-shadow: 0 0 40px rgba(255,210,74,0.30);
}
.result-display.jackpot .result-text {
  color: var(--brand-gold-500);
  text-shadow: 0 0 22px rgba(255,210,74,0.6);
}

/* ---------------- Back button ---------------- */
.back-btn {
  position: fixed;
  top: 58px; left: 12px;
  z-index: 99;
  width: 40px; height: 40px;
  border-radius: 50%;
  background: rgba(23,17,31,0.75);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid var(--line-strong);
  color: var(--text-primary);
  display: grid;
  place-items: center;
  cursor: pointer;
  text-decoration: none;
  font-size: 17px;
  transition: transform var(--dur-mid) var(--ease), background var(--dur-mid) var(--ease), border-color var(--dur-mid) var(--ease);
}
.back-btn:hover {
  background: var(--surface-hover);
  border-color: var(--brand-gold-500);
  transform: translateX(-2px);
}

/* ---------------- Bankrupt overlay ---------------- */
#game-over-overlay {
  display: none;
  position: fixed;
  inset: 0;
  z-index: 200;
  background:
    radial-gradient(ellipse 60% 50% at 50% 50%, rgba(255,77,94,0.12), transparent 70%),
    rgba(6,4,13,0.90);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 18px;
  padding: 24px;
}
#game-over-overlay.active { display: flex; }
#game-over-overlay h2 {
  font-size: 40px;
  font-weight: 900;
  letter-spacing: 0.06em;
  color: var(--brand-red-500);
  text-shadow: 0 0 36px rgba(255,77,94,0.6);
}
#game-over-overlay p {
  font-size: 15px;
  color: var(--text-secondary);
  text-align: center;
  max-width: 320px;
  line-height: 1.5;
}

/* ---------------- Legacy button aliases ----------------
   Older markup uses .btn/.btn-gold/etc. Map them onto the design-system
   roles so every button in the product renders from one definition.
   --------------------------------------------------------------------- */
.btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 11px 24px;
  min-height: 46px;
  font-family: var(--font-main);
  font-size: 15px;
  font-weight: 700;
  border: none;
  border-radius: var(--radius-pill);
  cursor: pointer;
  overflow: hidden;
  text-decoration: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  transition: transform var(--dur-fast) var(--ease), box-shadow var(--dur-mid) var(--ease), filter var(--dur-mid) var(--ease);
}
.btn:hover  { transform: translateY(-2px); filter: brightness(1.06); }
.btn:active { transform: translateY(0) scale(0.975); }
.btn:disabled { opacity: 0.42; cursor: not-allowed; transform: none !important; pointer-events: none; }
.btn-gold    { background: var(--act-primary-fill);  color: var(--act-primary-ink);  box-shadow: 0 6px 20px var(--act-primary-glow), inset 0 1px 0 rgba(255,255,255,0.5); }
.btn-green   { background: var(--act-positive-fill); color: var(--act-positive-ink); box-shadow: 0 6px 20px var(--act-positive-glow); }
.btn-red     { background: var(--act-danger-fill);   color: var(--act-danger-ink);   box-shadow: 0 6px 20px var(--act-danger-glow); }
.btn-primary { background: var(--act-accent-fill);   color: var(--act-accent-ink);   box-shadow: 0 6px 20px var(--act-accent-glow); }
.btn-outline { background: transparent; color: var(--text-primary); border: 1.5px solid var(--line-strong); }
.btn-outline:hover { border-color: var(--brand-indigo-500); }
.btn-sm { padding: 7px 16px; min-height: 36px; font-size: 13px; }
.btn-lg { padding: 15px 32px; min-height: 54px; font-size: 17px; }

/* ---------------- Shared animation hooks used by game logic ---------- */
@keyframes shake {
  0%,100% { transform: translateX(0); }
  10% { transform: translateX(-6px); } 20% { transform: translateX(6px); }
  30% { transform: translateX(-4px); } 40% { transform: translateX(4px); }
  50% { transform: translateX(-2px); } 60% { transform: translateX(2px); }
}
@keyframes glow {
  0%,100% { box-shadow: 0 0 8px var(--glow-color, rgba(255,215,0,0.3)); }
  50%     { box-shadow: 0 0 24px var(--glow-color, rgba(255,215,0,0.6)); }
}
@keyframes pulseGold {
  0%,100% { text-shadow: 0 0 8px rgba(255,215,0,0.3); }
  50%     { text-shadow: 0 0 20px rgba(255,215,0,0.8); }
}
@keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.6; } }
@keyframes fadeSlideUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: none; } }
.shake      { animation: shake 0.5s ease; }
.glow-pulse { animation: glow 0.8s ease 3; }
.pulse-gold { animation: pulseGold 0.6s ease 3; }

/* ---------------- Responsive ---------------- */
@media (max-width: 560px) {
  .page { padding: 72px 12px 116px; }
  .game-title { font-size: 22px; }
  .hud, .top-bar { padding: 9px 12px; }
  .balance-value { font-size: 17px; min-width: 68px; }
  .hud-level-meta { min-width: 50px; }
  .hud-session { display: none; }
  .stats-wrap { font-size: 11px; gap: 9px; }
  .back-btn { top: 54px; left: 8px; width: 36px; height: 36px; font-size: 15px; }
  .cabinet { padding: 11px; border-radius: var(--radius-lg); }
  .cabinet-title { font-size: 17px; }
}
@media (max-width: 400px) {
  .hud-level-title { display: none; }
  .stats-wrap .stat-label { display: none; }
}
`;

  const styleEl = document.createElement('style');
  styleEl.textContent = CSS;
  document.head.appendChild(styleEl);

  window.CasinoEngine = {};
  const CE = window.CasinoEngine;

  // =======================================================================
  // Formatting helpers
  // =======================================================================
  function money(n) {
    const v = Math.round(Number(n) || 0);
    return '$' + v.toLocaleString('en-US');
  }
  function signedMoney(n) {
    const v = Math.round(Number(n) || 0);
    return (v > 0 ? '+' : v < 0 ? '−' : '') + '$' + Math.abs(v).toLocaleString('en-US');
  }
  function escapeHtml(s) {
    const d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }
  function agoLabel(ts) {
    const s = Math.max(0, Math.floor(Date.now() / 1000 - (ts || 0)));
    if (s < 60) return s + 's ago';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    return Math.floor(s / 86400) + 'd ago';
  }
  function durationLabel(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    if (h > 0) return h + 'h ' + m + 'm';
    if (m > 0) return m + 'm';
    return sec + 's';
  }
  CE.money = money;
  CE.signedMoney = signedMoney;
  CE.escapeHtml = escapeHtml;
  CE.agoLabel = agoLabel;
  CE.durationLabel = durationLabel;

  // =======================================================================
  // Toasts — immediate, legible feedback on every balance event
  // =======================================================================
  const Toast = {
    _host: null,
    host: function() {
      if (!this._host) {
        this._host = document.createElement('div');
        this._host.className = 'ds-toast-host';
        document.body.appendChild(this._host);
      }
      return this._host;
    },
    show: function(opts) {
      opts = opts || {};
      const el = document.createElement('div');
      el.className = 'ds-toast ds-toast--' + (opts.tone || 'gold');
      el.innerHTML =
        '<span class="ds-toast-icon">' + (opts.icon || '&#127920;') + '</span>' +
        '<span class="ds-grow">' + escapeHtml(opts.text || '') + '</span>' +
        (opts.amount != null ? '<span class="ds-toast-amount">' + escapeHtml(opts.amount) + '</span>' : '');
      this.host().appendChild(el);
      const life = opts.duration || 3200;
      setTimeout(function() {
        el.classList.add('is-out');
        setTimeout(function() { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
      }, life);
      return el;
    },
    win:  function(text, amount) { return this.show({ tone: 'positive', icon: '&#128176;', text: text, amount: amount }); },
    gold: function(text, amount) { return this.show({ tone: 'gold', icon: '&#127873;', text: text, amount: amount }); },
    warn: function(text)          { return this.show({ tone: 'danger', icon: '&#9888;&#65039;', text: text }); },
  };
  CE.Toast = Toast;

  // =======================================================================
  // GameState — the client mirror of authoritative server state
  // =======================================================================
  let MIN_BET = 5;

  const GameState = {
    balance: 1000,
    streak: 0,
    wins: 0,
    losses: 0,
    level: null,
    currentGame: '',

    setFromData: function(data) {
      if (!data) return;
      if (data.tokens !== undefined) this.balance = data.tokens;
      if (data.min_bet !== undefined) MIN_BET = Number(data.min_bet) || MIN_BET;
      if (data.stats) {
        this.streak = data.stats.streak || 0;
        this.wins = data.stats.wins || 0;
        this.losses = data.stats.losses || 0;
      }
      if (data.level) this.setLevel(data.level);
      this.updateUI();
    },

    setBalance: function(val) { this.balance = val; this.updateUI(); },

    setStats: function(stats) {
      if (stats) {
        this.streak = stats.streak || 0;
        this.wins = stats.wins || 0;
        this.losses = stats.losses || 0;
      }
      this.updateUI();
    },

    /* Applies a settled server response in one call: balance, stats, level,
       and the level-up celebration if the rank actually advanced. */
    applyResult: function(res) {
      if (!res || !res.ok) return;
      if (res.tokens !== undefined) this.balance = res.tokens;
      if (res.stats) this.setStats(res.stats);
      if (res.level) this.setLevel(res.level);
      this.updateUI();
    },

    setLevel: function(lv) {
      if (!lv) return;
      const prev = this.level;
      this.level = lv;
      if (prev && lv.level > prev.level) {
        Toast.show({ tone: 'gold', icon: '&#11088;',
          text: 'Level ' + lv.level + ' — ' + lv.title, amount: 'RANK UP' });
        if (CE.sound) CE.sound.bigWin();
        new ParticleSystem().burst(40, ['#a855f7', '#6366f1', '#ffd24a']);
      }
      this.renderLevel();
    },

    renderLevel: function() {
      const lv = this.level;
      if (!lv) return;
      document.querySelectorAll('.hud-level-badge').forEach(function(el) { el.textContent = lv.level; });
      document.querySelectorAll('.hud-level-title').forEach(function(el) { el.textContent = lv.title; });
      document.querySelectorAll('.hud-xp-fill').forEach(function(el) {
        el.style.width = Math.max(3, Math.round((lv.progress || 0) * 100)) + '%';
      });
    },

    checkGameOver: function() {
      if (this.balance < MIN_BET) {
        const overlay = document.getElementById('game-over-overlay');
        if (overlay) overlay.classList.add('active');
        return true;
      }
      return false;
    },

    updateUI: function() {
      const self = this;
      document.querySelectorAll('.balance-value').forEach(function(el) {
        animateBalance(el, self.balance);
      });
      document.querySelectorAll('.stat-streak').forEach(function(el) {
        el.textContent = self.streak;
        el.style.color = self.streak >= 3 ? 'var(--brand-green-500)'
                       : self.streak >= 1 ? 'var(--brand-gold-500)'
                       : 'var(--text-faint)';
      });
      document.querySelectorAll('.stat-wins').forEach(function(el) { el.textContent = self.wins; });
      document.querySelectorAll('.stat-losses').forEach(function(el) { el.textContent = self.losses; });
      this.renderLevel();
    }
  };

  CE.GameState = GameState;
  Object.defineProperty(CE, 'MIN_BET', { get: function() { return MIN_BET; } });

  // =======================================================================
  // Balance count-up
  // =======================================================================
  function animateBalance(element, target) {
    target = Math.round(Number(target) || 0);
    const current = parseInt(element.dataset.value, 10) || 0;
    if (current === target) {
      element.textContent = money(target);
      element.dataset.value = target;
      return;
    }
    element.classList.toggle('is-up', target > current);
    element.classList.toggle('is-down', target < current);
    const steps = Math.min(Math.abs(target - current), 26);
    const stepSize = (target - current) / steps;
    let i = 0;
    if (element._balAnim) clearInterval(element._balAnim);
    element._balAnim = setInterval(function() {
      i++;
      if (i >= steps) {
        clearInterval(element._balAnim);
        element._balAnim = null;
        element.textContent = money(target);
        element.dataset.value = target;
        setTimeout(function() { element.classList.remove('is-up', 'is-down'); }, 480);
      } else {
        element.textContent = money(Math.round(current + stepSize * i));
      }
    }, 28);
  }
  CE.animateBalance = animateBalance;

  // =======================================================================
  // API client
  // =======================================================================
  async function postJSON(url, body) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}),
        credentials: 'same-origin',
      });
      return await r.json();
    } catch (e) { return { ok: false, error: 'Network error.' }; }
  }
  async function getJSON(url) {
    try {
      const r = await fetch(url, { credentials: 'same-origin' });
      return await r.json();
    } catch (e) { return { ok: false, error: 'Network error.' }; }
  }

  CE.API = {
    getMe:       function() { return getJSON('/api/me'); },
    getBalance:  function() { return getJSON('/api/balance'); },
    getStats:    function() { return getJSON('/api/stats'); },

    placeBet:    function(game, amount) { return postJSON('/api/bet', { game: game, amount: amount }); },
    recordWin:   function(betId, payout) { return postJSON('/api/win', { bet_id: betId, payout: payout }); },
    recordLoss:  function(betId) { return postJSON('/api/loss', { bet_id: betId }); },
    resetTokens: function() { return postJSON('/api/reset_tokens', {}); },
    logout:      function() { return postJSON('/api/logout', {}); },

    progression:   function() { return getJSON('/api/progression'); },
    dailyBonus:    function() { return getJSON('/api/daily_bonus'); },
    claimBonus:    function() { return postJSON('/api/daily_bonus', {}); },
    loyalty:       function() { return getJSON('/api/loyalty'); },
    claimLoyalty:  function() { return postJSON('/api/loyalty/claim', {}); },
    claimQuest:    function(id) { return postJSON('/api/quests/claim', { id: id }); },
    leaderboard:   function() { return getJSON('/api/leaderboard'); },
    recentWins:    function() { return getJSON('/api/recent_wins'); },
    sessionStats:  function() { return getJSON('/api/session_stats'); },
    jackpots:      function() { return getJSON('/api/geniesgold/jackpots'); },
    jackpotWin:    function(tier, betId) { return postJSON('/api/geniesgold/jackpot_win', { tier: tier, bet_id: betId }); },

    settings:            function(data) { return postJSON('/api/user/settings', data); },
    profileImage:        function(data) { return postJSON('/api/user/profile_image', data); },
    profileImageRemove:  function(which) { return postJSON('/api/user/profile_image/remove', { which: which }); },

    admin: {
      users:        function() { return getJSON('/api/admin/users'); },
      stats:        function() { return getJSON('/api/admin/stats'); },
      config:       function() { return getJSON('/api/admin/config'); },
      saveConfig:   function(config) { return postJSON('/api/admin/config', { config: config }); },
      userRole:     function(u, r) { return postJSON('/api/admin/user_role', { username: u, role: r }); },
      adjustTokens: function(u, a) { return postJSON('/api/admin/adjust_tokens', { username: u, amount: a }); },
    }
  };

  // =======================================================================
  // HUD — keeps the level chip and session meter live on every game page
  // =======================================================================
  const Hud = {
    _timer: null,
    start: function() {
      this.refresh();
      if (this._timer) clearInterval(this._timer);
      this._timer = setInterval(this.refresh.bind(this), 20000);
      return this;
    },
    refresh: async function() {
      const d = await CE.API.progression();
      if (!d || !d.ok) return;
      if (d.level) GameState.setLevel(d.level);
      if (d.session) this.renderSession(d.session);
      if (d.tokens !== undefined && d.tokens !== GameState.balance) {
        GameState.setBalance(d.tokens);
      }
    },
    renderSession: function(s) {
      document.querySelectorAll('.hud-session-value').forEach(function(el) {
        el.textContent = signedMoney(s.net);
        el.classList.toggle('is-up', s.net > 0);
        el.classList.toggle('is-down', s.net < 0);
      });
      document.querySelectorAll('.hud-session-rounds').forEach(function(el) {
        el.textContent = s.rounds;
      });
      document.querySelectorAll('.hud-session-time').forEach(function(el) {
        el.textContent = durationLabel(s.elapsed_sec);
      });
    }
  };
  CE.Hud = Hud;

  // =======================================================================
  // Bet controls — shared wiring so every game behaves identically
  // =======================================================================
  CE.wireBetControls = function(opts) {
    opts = opts || {};
    const input = document.getElementById(opts.inputId || 'betInput');
    if (!input) return;
    document.querySelectorAll('.bet-quick').forEach(function(btn) {
      btn.addEventListener('click', function() {
        const amt = this.dataset.amount;
        if (amt === 'max') {
          input.value = Math.max(MIN_BET, Math.floor(GameState.balance));
        } else if (amt === 'half') {
          input.value = Math.max(MIN_BET, Math.floor(GameState.balance / 2));
        } else {
          input.value = parseInt(amt, 10);
        }
        document.querySelectorAll('.bet-quick').forEach(function(b) { b.classList.remove('active'); });
        this.classList.add('active');
        if (CE.sound) CE.sound.click();
        if (opts.onChange) opts.onChange(parseInt(input.value, 10));
      });
    });
  };

  // =======================================================================
  // SoundEngine — procedurally generated, no audio assets
  // =======================================================================
  class SoundEngine {
    constructor() { this.ctx = null; this.initialized = false; this.muted = false; }

    init() {
      if (this.initialized) return;
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.initialized = true;
      } catch (e) { /* no audio available */ }
    }

    _ensureCtx() {
      if (!this.initialized) this.init();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    }

    _osc(type, freq, duration, volume) {
      if (this.muted) return;
      if (volume === undefined) volume = 0.15;
      this._ensureCtx();
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      gain.gain.setValueAtTime(volume, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(this.ctx.currentTime);
      osc.stop(this.ctx.currentTime + duration);
    }

    _sweep(type, fromFreq, toFreq, duration, volume) {
      if (this.muted) return;
      if (volume === undefined) volume = 0.12;
      this._ensureCtx();
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(fromFreq, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(toFreq, this.ctx.currentTime + duration);
      gain.gain.setValueAtTime(volume, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(this.ctx.currentTime);
      osc.stop(this.ctx.currentTime + duration);
    }

    _arpeggio(notes, duration, volume) {
      if (this.muted) return;
      if (volume === undefined) volume = 0.12;
      this._ensureCtx();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      notes.forEach(function(freq, i) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * duration);
        gain.gain.setValueAtTime(volume, now + i * duration);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * duration + duration * 2);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + i * duration);
        osc.stop(now + i * duration + duration * 2);
      }, this);
    }

    click()     { this._osc('square', 800, 0.05, 0.08); }
    flip()      { this._sweep('sine', 300, 600, 0.08, 0.06); }
    reveal()    { this._sweep('sine', 400, 800, 0.1, 0.08); }
    drop()      { this._osc('triangle', 1200, 0.03, 0.04); }
    tick()      { this._osc('sine', 800, 0.02, 0.05); }
    spinStart() { this._sweep('sawtooth', 200, 400, 0.5, 0.06); }
    spinStop()  { this._sweep('sine', 400, 100, 0.15, 0.08); }
    cashOut()   { this._arpeggio([523, 659, 784], 0.08, 0.08); }
    win()       { this._arpeggio([523, 659, 784, 1047], 0.1, 0.1); }
    lose()      { this._sweep('sine', 400, 200, 0.25, 0.08); }
    explosion() { this._sweep('sawtooth', 200, 40, 0.3, 0.12); }
    bigWin()    { this._arpeggio([392, 523, 659, 784, 1047], 0.1, 0.12); }
    jackpot() {
      this._arpeggio([523, 659, 784, 1047, 1319, 1568], 0.08, 0.12);
      setTimeout(function() {
        this._arpeggio([1047, 1319, 1568, 2093], 0.1, 0.15);
      }.bind(this), 600);
    }
  }

  CE.SoundEngine = SoundEngine;
  CE.sound = new SoundEngine();

  // =======================================================================
  // ParticleSystem — celebration confetti
  // =======================================================================
  class ParticleSystem {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas ? canvas.getContext('2d') : null;
      this.particles = [];
      this.animId = null;
      this._resize();
    }

    _resize() {
      if (!this.canvas) return;
      this.canvas.width = window.innerWidth;
      this.canvas.height = window.innerHeight;
      this.canvas.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:999;';
    }

    burst(count, colors) {
      if (colors === undefined) colors = ['#ffd24a','#2ee06a','#6366f1','#f5a524','#f472d0','#ff4d5e','#a855f7','#22d3ee'];
      if (count === undefined) count = 60;
      if (!this.ctx) {
        this.canvas = document.createElement('canvas');
        document.body.appendChild(this.canvas);
        this.ctx = this.canvas.getContext('2d');
        this._resize();
        window.addEventListener('resize', this._resize.bind(this));
      }
      const w = this.canvas.width, h = this.canvas.height;
      for (let i = 0; i < count; i++) {
        const size = 4 + Math.random() * 8;
        this.particles.push({
          x: w / 2 + (Math.random() - 0.5) * w * 0.5,
          y: h * 0.3 + Math.random() * h * 0.2,
          vx: (Math.random() - 0.5) * 12,
          vy: -Math.random() * 14 - 2,
          size: size,
          color: colors[Math.floor(Math.random() * colors.length)],
          life: 1,
          decay: 0.008 + Math.random() * 0.012,
          rotation: Math.random() * 360,
          rotSpeed: (Math.random() - 0.5) * 8,
        });
      }
      if (!this.animId) this._animate();
    }

    _animate() {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      let alive = false;
      for (const p of this.particles) {
        if (p.life <= 0) continue;
        alive = true;
        p.x += p.vx;
        p.vy += 0.3;
        p.y += p.vy;
        p.life -= p.decay;
        p.rotation += p.rotSpeed;
        this.ctx.save();
        this.ctx.translate(p.x, p.y);
        this.ctx.rotate(p.rotation * Math.PI / 180);
        this.ctx.globalAlpha = Math.max(0, p.life);
        this.ctx.fillStyle = p.color;
        this.ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        this.ctx.restore();
      }
      if (alive) {
        this.animId = requestAnimationFrame(this._animate.bind(this));
      } else {
        this.animId = null;
        this.particles = [];
        if (this.canvas && this.canvas.parentNode) {
          this.canvas.parentNode.removeChild(this.canvas);
          this.canvas = null;
          this.ctx = null;
        }
      }
    }
  }
  CE.ParticleSystem = ParticleSystem;

  /* Convenience: scale the celebration to how big the win actually was. */
  CE.celebrate = function(multiplier, colors) {
    const m = Number(multiplier) || 1;
    const count = m >= 20 ? 120 : m >= 8 ? 90 : m >= 3 ? 60 : 36;
    new ParticleSystem().burst(count, colors);
    if (m >= 8) CE.sound.bigWin();
    else CE.sound.win();
  };

  // =======================================================================
  // Loyalty rail — wager-earned tiers, shared by every game page
  //
  // Progress is measured against real lifetime wagering on the server, so
  // every game feeds the same meter and the number can never drift from the
  // account record.
  // =======================================================================
  CE.Loyalty = {
    _busy: false,
    mount: function() {
      const fill = document.getElementById('loyaltyFill');
      if (!fill) return null;
      const btn = document.getElementById('loyaltyClaim');
      const self = this;
      if (btn) {
        btn.addEventListener('click', function() {
          if (self._busy) return;
          self._busy = true;
          btn.disabled = true;
          CE.API.claimLoyalty().then(function(d) {
            self._busy = false;
            btn.disabled = false;
            if (d.ok) {
              GameState.setBalance(d.tokens);
              CE.celebrate(5, ['#ffd24a', '#2ee06a', '#ffe27a']);
              Toast.win('Loyalty reward', '+' + money(d.reward));
            }
            if (d.loyalty) self.render(d.loyalty);
          });
        });
      }
      this.refresh();
      return this;
    },
    render: function(L) {
      if (!L) return;
      const fill = document.getElementById('loyaltyFill');
      const tier = document.getElementById('loyaltyTier');
      const label = document.getElementById('loyaltyLabel');
      const btn = document.getElementById('loyaltyClaim');
      if (tier) tier.textContent = 'Tier ' + (L.claimed_tier || 0);
      if (L.pending_tiers > 0) {
        if (fill) fill.style.width = '100%';
        if (btn) {
          btn.style.display = '';
          btn.textContent = 'Claim ' + money(L.pending_reward);
        }
        if (label) label.innerHTML = '<b style="color:var(--brand-gold-500)">Reward ready</b> — ' +
          L.pending_tiers + ' tier' + (L.pending_tiers > 1 ? 's' : '') + ' earned';
      } else {
        if (fill) fill.style.width = Math.max(2, Math.round((L.progress || 0) * 100)) + '%';
        if (btn) btn.style.display = 'none';
        if (label) label.textContent = money(L.to_next) + ' wagered to your next ' +
          money(L.reward) + ' reward';
      }
    },
    refresh: function() {
      const self = this;
      return CE.API.loyalty().then(function(d) {
        if (d && d.ok) self.render(d.loyalty);
      });
    }
  };

  // =======================================================================
  // Boot — wire the controls that appear on every page from one place
  // =======================================================================
  function boot() {
    if (window.__APP__) GameState.setFromData(window.__APP__);

    const resetBtn = document.getElementById('resetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function() {
        resetBtn.disabled = true;
        CE.API.resetTokens().then(function(r) {
          resetBtn.disabled = false;
          if (r.ok) {
            GameState.setFromData(r);
            const ov = document.getElementById('game-over-overlay');
            if (ov) ov.classList.remove('active');
            Toast.gold('Fresh stack', money(r.tokens));
          }
        });
      });
    }

    const signOut = document.getElementById('signOut');
    if (signOut) {
      signOut.addEventListener('click', function() {
        CE.API.logout().then(function() { window.location.href = '/login'; });
      });
    }

    // Resume the audio context on the first gesture, as browsers require.
    const unlock = function() {
      CE.sound.init();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
