// All sound is synthesised here: no audio files. Effects, a room reverb, and a
// small generative score with its own key, tempo and instruments for each world.
import { prefs, clamp, rand } from './util.js';

const note = n => 440 * 2 ** ((n - 69) / 12);
const PENTA = [0, 2, 4, 7, 9];
const step = (root, i) => root + 12 * Math.floor(i / 5) + PENTA[((i % 5) + 5) % 5];

class Sound {
  ctx = null;

  /** Browsers only allow sound after a gesture, so this runs on the first one. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const c = this.ctx = new Ctx();
    this.master = c.createGain();
    const squash = c.createDynamicsCompressor();
    squash.threshold.value = -14; squash.ratio.value = 5; squash.release.value = 0.18;
    this.master.connect(squash).connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.music = c.createGain(); this.door = c.createBiquadFilter(); this.door.type = 'lowpass';
    this.music.connect(this.door).connect(this.master);

    const len = c.sampleRate * 2.2, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.8;
    }
    this.room = c.createConvolver(); this.room.buffer = ir;
    const roomGain = c.createGain(); roomGain.gain.value = 0.5;
    this.room.connect(roomGain).connect(this.master);

    this.hiss = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const h = this.hiss.getChannelData(0);
    for (let i = 0; i < h.length; i++) h[i] = Math.random() * 2 - 1;
    this.levels();
    this.score?.start();
  }

  levels() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(prefs.get('muted') ? 0 : 0.9, t, 0.03);
    this.sfx.gain.setTargetAtTime(prefs.get('sfx'), t, 0.03);
    this.music.gain.setTargetAtTime(prefs.get('music') * 0.5, t, 0.2);
    this.door.frequency.setTargetAtTime(this.outside ? 620 : 19000, t, 0.35);
  }
  /** Hear the music through the venue's door, or from inside. */
  step(outside) { if (this.outside !== outside) { this.outside = outside; this.levels(); } }

  get on() { return !!this.ctx && this.ctx.state === 'running' && !prefs.get('muted'); }

  out(node, { pan = 0, wet = 0, bus = this.sfx }) {
    let last = node;
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1);
      last.connect(p); last = p;
    }
    last.connect(bus);
    if (wet) { const g = this.ctx.createGain(); g.gain.value = wet; last.connect(g).connect(this.room); }
  }

  tone(freq, o = {}) {
    if (!this.on) return;
    const { type = 'sine', at = 0, dur = 0.2, vol = 0.2, attack = 0.004, to, lp, lpTo, detune = 0 } = o;
    const c = this.ctx, t = c.currentTime + at, osc = c.createOscillator(), g = c.createGain();
    osc.type = type; osc.detune.value = detune;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (lp) {
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = o.q ?? 1;
      f.frequency.setValueAtTime(lp, t);
      if (lpTo) f.frequency.exponentialRampToValueAtTime(lpTo, t + dur);
      osc.connect(f).connect(g);
    } else osc.connect(g);
    this.out(g, o);
    osc.start(t); osc.stop(t + dur + 0.03);
  }

  /** Two-operator FM: glass, bells and coins. */
  bell(freq, o = {}) {
    if (!this.on) return;
    const { at = 0, dur = 0.7, vol = 0.14, ratio = 3.01, bright = 2.2 } = o;
    const c = this.ctx, t = c.currentTime + at;
    const car = c.createOscillator(), mod = c.createOscillator(), depth = c.createGain(), g = c.createGain();
    car.frequency.value = freq; mod.frequency.value = freq * ratio;
    depth.gain.setValueAtTime(freq * bright, t);
    depth.gain.exponentialRampToValueAtTime(1, t + dur * 0.5);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    mod.connect(depth).connect(car.frequency);
    car.connect(g);
    this.out(g, o);
    car.start(t); mod.start(t); car.stop(t + dur + 0.03); mod.stop(t + dur + 0.03);
  }

  noise(o = {}) {
    if (!this.on) return;
    const { at = 0, dur = 0.3, vol = 0.2, attack = 0.004, type = 'bandpass', f = 1000, fTo, q = 1 } = o;
    const c = this.ctx, t = c.currentTime + at;
    const src = c.createBufferSource(), filt = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.hiss; src.loop = true;
    filt.type = type; filt.Q.value = q; filt.frequency.setValueAtTime(f, t);
    if (fTo) filt.frequency.exponentialRampToValueAtTime(Math.max(20, fTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt).connect(g);
    this.out(g, o);
    src.start(t, rand(1.5)); src.stop(t + dur + 0.03);
  }

  /** A sound that runs until told to stop: engines, spinning reels, risers. */
  hold(build) {
    if (!this.on) return { set() {}, stop() {} };
    const c = this.ctx, g = c.createGain();
    g.gain.value = 0.0001; g.connect(this.sfx);
    const parts = build(c, g, this.hiss);
    parts.nodes.forEach(n => n.start());
    g.gain.setTargetAtTime(parts.vol, c.currentTime, parts.attack ?? 0.05);
    let live = true;
    return {
      set: (...a) => live && parts.set?.(c.currentTime, ...a),
      stop: (fade = 0.08) => {
        if (!live) return;
        live = false;
        g.gain.setTargetAtTime(0.0001, c.currentTime, fade);
        setTimeout(() => { parts.nodes.forEach(n => { try { n.stop(); } catch { /* ended */ } }); g.disconnect(); }, fade * 6000 + 60);
      },
    };
  }

  // ---- Interface ----
  hover() { this.tone(1900, { dur: 0.03, vol: 0.018 }); }
  click() { this.tone(620, { type: 'triangle', dur: 0.06, vol: 0.16, to: 420 }); this.noise({ dur: 0.025, vol: 0.07, f: 3800 }); }
  press() { this.tone(170, { type: 'triangle', dur: 0.14, vol: 0.34, to: 70 }); this.noise({ dur: 0.04, vol: 0.13, f: 2400 }); }
  toggle(on) { this.tone(on ? 660 : 520, { dur: 0.07, vol: 0.12 }); this.tone(on ? 990 : 390, { at: 0.05, dur: 0.09, vol: 0.11 }); }
  deny() { this.tone(190, { type: 'square', dur: 0.1, vol: 0.07, lp: 900 }); this.tone(150, { type: 'square', at: 0.09, dur: 0.14, vol: 0.07, lp: 900 }); }
  whoosh(up = true, dur = 0.4) { this.noise({ dur, vol: 0.16, attack: dur * 0.5, f: up ? 300 : 2600, fTo: up ? 3200 : 260, q: 0.8, wet: 0.2 }); }
  chip() { this.bell(rand(1900, 2300), { dur: 0.09, vol: 0.07, ratio: 1.41 }); this.noise({ dur: 0.02, vol: 0.06, f: 5200 }); }
  coin(i = 0, pan = 0) { this.bell(note(84 + PENTA[i % 5] + 12 * Math.min(1, Math.floor(i / 10))), { dur: 0.22, vol: 0.06, ratio: 2.76, bright: 1.5, pan }); }
  neon() { this.noise({ dur: 0.05, vol: 0.1, f: 4200, q: 3 }); this.tone(118, { type: 'sawtooth', dur: 0.16, vol: 0.05, lp: 700 }); }

  // ---- Rewards ----
  win(size = 1) {
    const root = 72, run = [0, 4, 7, 12, 16, 19, 24].slice(0, 3 + Math.min(4, size));
    run.forEach((s, i) => {
      this.bell(note(root + s), { at: i * 0.075, dur: 0.5, vol: 0.13, ratio: 2, bright: 1.1, wet: 0.3 });
      this.tone(note(root + s - 12), { type: 'triangle', at: i * 0.075, dur: 0.2, vol: 0.1 });
    });
  }
  fanfare(tier = 1) {
    const chords = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79]];
    chords.forEach((ch, i) => {
      const at = i * 0.17, long = i === 3;
      ch.forEach((n, j) => [-7, 7].forEach(detune => this.tone(note(n), {
        type: 'sawtooth', detune, at, dur: long ? 1.5 : 0.24, vol: 0.05, lp: 2600 + tier * 700, lpTo: 900, pan: (j - 1) * 0.4, wet: 0.3 })));
      this.tone(note(ch[0] - 24), { type: 'triangle', at, dur: long ? 0.8 : 0.2, vol: 0.24 });
      this.noise({ at, dur: long ? 1.2 : 0.12, vol: long ? 0.12 : 0.07, type: 'highpass', f: 5200, wet: 0.2 });
    });
  }
  tier(n) {
    this.tone(70, { dur: 0.7, vol: 0.5, to: 32 });
    this.noise({ dur: 0.9, vol: 0.2, type: 'highpass', f: 3600, wet: 0.4 });
    [0, 4, 7, 12].forEach((s, i) => this.bell(note(67 + n * 2 + s), { at: i * 0.05, dur: 1, vol: 0.12, wet: 0.5 }));
  }
  unlockTrophy() { [0, 7, 12, 19].forEach((s, i) => this.bell(note(71 + s), { at: i * 0.09, dur: 0.9, vol: 0.12, ratio: 3.5, wet: 0.45 })); }
  rankUp() { [0, 4, 7, 11, 12, 16].forEach((s, i) => this.bell(note(65 + s), { at: i * 0.08, dur: 1, vol: 0.13, wet: 0.45 })); this.whoosh(true, 0.7); }
  genie() {
    for (let i = 0; i < 16; i++) this.bell(note(64 + [0, 1, 4, 5, 7, 8, 11, 12][i % 8] + 12 * Math.floor(i / 8)), { at: i * 0.035, dur: 0.6, vol: 0.055, ratio: 3.9, pan: rand(-0.7, 0.7), wet: 0.5 });
    this.whoosh(true, 0.8);
  }

  // ---- Reels ----
  reels() {
    return this.hold((c, g, hiss) => {
      const n = c.createBufferSource(); n.buffer = hiss; n.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 620; f.Q.value = 0.9;
      const chop = c.createOscillator(), depth = c.createGain(), vca = c.createGain();
      chop.type = 'sawtooth'; chop.frequency.value = 23; depth.gain.value = 0.5; vca.gain.value = 0.5;
      chop.connect(depth).connect(vca.gain);
      n.connect(f).connect(vca).connect(g);
      return { nodes: [n, chop], vol: 0.15 };
    });
  }
  reelStop(i, soft) {
    this.tone(128 + i * 15, { type: 'triangle', dur: 0.15, vol: soft ? 0.18 : 0.36, to: 56, pan: (i - 2) * 0.28 });
    this.noise({ dur: 0.045, vol: 0.15, f: 1700 + i * 130, pan: (i - 2) * 0.28 });
  }
  scatter(n) { [0, 7, 12].forEach((s, i) => this.bell(note(66 + n * 3 + s), { at: i * 0.05, dur: 1.1, vol: 0.14, wet: 0.5 })); this.tone(90, { dur: 0.4, vol: 0.34, to: 40 }); }
  riser() {
    return this.hold((c, g) => {
      const a = c.createOscillator(), b = c.createOscillator(), f = c.createBiquadFilter();
      a.type = b.type = 'sawtooth'; b.detune.value = 12; f.type = 'lowpass'; f.Q.value = 7;
      const t = c.currentTime;
      for (const o of [a, b]) { o.frequency.setValueAtTime(92, t); o.frequency.exponentialRampToValueAtTime(390, t + 3.2); }
      f.frequency.setValueAtTime(220, t); f.frequency.exponentialRampToValueAtTime(3800, t + 3.2);
      a.connect(f); b.connect(f); f.connect(g);
      return { nodes: [a, b], vol: 0.085, attack: 0.5 };
    });
  }
  line(i) { this.bell(note(step(74, i)), { dur: 0.4, vol: 0.1, ratio: 2, bright: 1.3, wet: 0.2 }); }

  // ---- Crash ----
  engine() {
    return this.hold((c, g, hiss) => {
      const n = c.createBufferSource(); n.buffer = hiss; n.loop = true;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; f.Q.value = 2;
      const o = c.createOscillator(), og = c.createGain(), lp = c.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = 46; og.gain.value = 0.26; lp.type = 'lowpass'; lp.frequency.value = 260;
      n.connect(f).connect(g); o.connect(lp).connect(og).connect(g);
      return { nodes: [n, o], vol: 0.3, attack: 0.12, set: (t, heat) => {
        f.frequency.setTargetAtTime(280 + heat * 2300, t, 0.1);
        o.frequency.setTargetAtTime(46 + heat * 74, t, 0.1);
        lp.frequency.setTargetAtTime(260 + heat * 1100, t, 0.1);
      } };
    });
  }
  milestone(i) { this.bell(note(step(69, i)), { dur: 0.7, vol: 0.15, wet: 0.35 }); this.tone(note(step(45, i)), { type: 'triangle', dur: 0.25, vol: 0.2 }); }
  eject() { this.noise({ dur: 0.35, vol: 0.3, f: 900, fTo: 4200, q: 0.7, wet: 0.2 }); this.win(2); }
  boom(size = 1) {
    this.tone(120, { dur: 0.9 * size, vol: 0.75, to: 24 });
    this.noise({ dur: 1.5 * size, vol: 0.5, type: 'lowpass', f: 2800, fTo: 60, wet: 0.4 });
    this.noise({ dur: 0.12, vol: 0.42, type: 'highpass', f: 1800 });
  }

  // ---- Mines ----
  dig() { this.noise({ dur: 0.07, vol: 0.3, f: 1500, q: 1.3 }); this.noise({ at: 0.03, dur: 0.16, vol: 0.15, f: 540, q: 0.8 }); this.tone(210, { type: 'triangle', dur: 0.07, vol: 0.22, to: 110 }); }
  gem(n) { [0, 2].forEach(k => this.bell(note(step(69, n + k)), { at: 0.03 + k * 0.045, dur: 0.9, vol: 0.14 - k * 0.03, ratio: 3.5, wet: 0.5 })); }
  heart() { this.tone(58, { dur: 0.16, vol: 0.46, to: 38 }); this.tone(54, { at: 0.17, dur: 0.18, vol: 0.34, to: 34 }); }

  // ---- Plinko ----
  peg(row, x) { this.bell(note(step(67, row)) * (1 + rand(-0.002, 0.002)), { dur: 0.3, vol: 0.055, ratio: 4.2, bright: 1.1, pan: x, wet: 0.25 }); }
  slot(pay) {
    if (pay >= 5) this.win(pay >= 20 ? 5 : 3);
    else this.tone(pay >= 1 ? 440 : 220, { type: 'triangle', dur: 0.2, vol: 0.17, to: pay >= 1 ? 660 : 150, wet: 0.15 });
  }

  // ---- Wheel ----
  peg2(speed) { this.noise({ dur: 0.028, vol: 0.12 + 0.12 * (1 - speed), f: 2300 + speed * 900, q: 2.5 }); this.tone(900 - speed * 250, { type: 'triangle', dur: 0.035, vol: 0.13 }); }
  cheer(big = false) {
    for (let i = 0; i < (big ? 6 : 3); i++) this.noise({ at: i * 0.07, dur: big ? 2.3 : 1.2, attack: 0.25, vol: 0.055, f: rand(700, 1700), q: 0.6, pan: rand(-0.9, 0.9), wet: 0.4 });
    for (let i = 0; i < (big ? 42 : 18); i++) this.noise({ at: rand(big ? 2.2 : 1.1), dur: 0.02, vol: 0.045, f: rand(1100, 2600), pan: rand(-1, 1), wet: 0.3 });
  }
}

// ---------------------------------------------------------------------------
// Score
// ---------------------------------------------------------------------------
// A world's music: tempo, home note, chords (semitones from home), a 16-step pluck
// pattern (chord tones, "." rests), a bass pattern and a percussion feel
// (synth, hand, swing, drip, rock, taiko, chip or null).

class Score {
  constructor(sound) { this.s = sound; this.theme = null; this.lift = 0; this.i = 0; }
  play(theme) { this.theme = theme; this.i = 0; this.next = 0; this.start(); }
  start() {
    if (!this.theme || !this.s.ctx || this.timer) return;
    this.next = this.s.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.ahead(), 60);
  }
  ahead() {
    const c = this.s.ctx;
    if (!this.s.on || document.hidden || prefs.get('music') <= 0) { this.next = c.currentTime + 0.1; return; }
    if (this.next < c.currentTime) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.18) { this.beat(this.next - c.currentTime); this.next += 60 / this.theme.bpm / 4; }
  }
  beat(at) {
    const th = this.theme, s = this.s, i = this.i++, k = i % 16;
    const chord = th.chords[Math.floor(i / 32) % th.chords.length], bar = 60 / th.bpm * 8;
    const music = { bus: s.music };
    if (i % 32 === 0) chord.slice(1).forEach((n, j) => [-6, 6].forEach(detune => s.tone(note(th.root + 12 + n), {
      ...music, type: 'sawtooth', detune, at, dur: bar * 1.05, attack: bar * 0.3, vol: 0.05, lp: 520 + this.lift * 1500, pan: (j - 1.5) * 0.45, wet: 0.4 })));
    const b = th.bass[k];
    if (b !== '.') s.tone(note(th.root - 12 + chord[+b]), { ...music, type: 'triangle', at, dur: 0.32, vol: 0.28 });
    const p = th.pluck[k];
    if (p !== '.' && (this.lift > 0.25 || i % 128 >= 32)) s.tone(note(th.root + 24 + chord[+p]), {
      ...music, type: th.voice, at, dur: 0.42, vol: 0.07 + this.lift * 0.035, lp: 1100 + this.lift * 3200, lpTo: 400, pan: k % 4 < 2 ? -0.35 : 0.35, wet: 0.5 });
    this.drum(th.drums, k, at, music);
  }
  drum(kit, k, at, music) {
    const s = this.s;
    if (kit === 'synth') {
      if (k % 8 === 0) s.tone(112, { ...music, at, dur: 0.24, vol: 0.5, to: 40 });
      if (k % 8 === 4) s.noise({ ...music, at, dur: 0.2, vol: 0.13, f: 1800, q: 0.6, wet: 0.5 });
      if (k % 2 === 0) s.noise({ ...music, at, dur: 0.035, vol: 0.04, type: 'highpass', f: 8200 });
    } else if (kit === 'hand') {
      if ('0 6 8'.split(' ').includes(String(k))) s.tone(132, { ...music, at, dur: 0.24, vol: 0.38, to: 76 });
      if ([3, 4, 11, 12, 14].includes(k)) s.noise({ ...music, at, dur: 0.05, vol: k === 4 || k === 12 ? 0.15 : 0.07, f: 2500, q: 2.2 });
    } else if (kit === 'swing') {
      if (k % 4 === 0) s.noise({ ...music, at, dur: 0.09, vol: 0.05, type: 'highpass', f: 6600 });
      if (k % 8 === 7) s.noise({ ...music, at, dur: 0.06, vol: 0.035, type: 'highpass', f: 7400 });
      if (k % 8 === 4) s.noise({ ...music, at, dur: 0.1, vol: 0.06, f: 2000, q: 0.7, wet: 0.3 });
    } else if (kit === 'rock') {
      if (k === 0 || k === 6 || k === 8) s.tone(118, { ...music, at, dur: 0.2, vol: 0.5, to: 42 });
      if (k % 8 === 4) { s.noise({ ...music, at, dur: 0.17, vol: 0.16, f: 1700, q: 0.5, wet: 0.35 }); s.tone(210, { ...music, type: 'triangle', at, dur: 0.1, vol: 0.14, to: 130 }); }
      s.noise({ ...music, at, dur: 0.03, vol: k % 4 === 2 ? 0.055 : 0.028, type: 'highpass', f: 8600 });
    } else if (kit === 'taiko') {
      if (k === 0 || k === 10) s.tone(96, { ...music, at, dur: 0.5, vol: 0.55, to: 48, wet: 0.35 });
      if (k === 6 || k === 7 || k === 14) s.tone(150, { ...music, at, dur: 0.18, vol: 0.2, to: 92, wet: 0.25 });
      if (k === 4 || k === 12) s.noise({ ...music, at, dur: 0.05, vol: 0.07, f: 1900, q: 3, wet: 0.3 });
    } else if (kit === 'chip') {
      if (k % 4 === 0) s.tone(k % 8 ? 180 : 120, { ...music, type: 'square', at, dur: 0.07, vol: 0.1, to: 50 });
      if (k % 4 === 2) s.noise({ ...music, at, dur: 0.03, vol: 0.06, type: 'highpass', f: 6000 });
    } else if (kit === 'drip' && Math.random() < 0.07) {
      s.tone(rand(900, 1700), { ...music, at, dur: 0.12, vol: 0.08, to: 2600, pan: rand(-1, 1), wet: 1 });
    }
  }
}

export const sound = new Sound();
sound.score = new Score(sound);

const wake = () => sound.unlock();
for (const type of ['pointerdown', 'keydown', 'touchend']) addEventListener(type, wake, { passive: true });
prefs.watch(k => { if (['sfx', 'music', 'muted'].includes(k)) sound.levels(); });
document.addEventListener('visibilitychange', () => {
  if (!sound.ctx) return;
  if (document.hidden) sound.ctx.suspend(); else sound.ctx.resume();
});
