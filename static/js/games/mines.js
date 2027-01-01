// Gem Mines. The board is one slab of lit rock: a small shader gives every stone its
// relief, its cracks and the light that falls on it, from your lamp and from the gems
// you've already found. The server keeps the map; a stone only says what it hid once it breaks.
import { $, $$, boot, el, icon, fmt, fmtX2, pct, clamp, lerp, rand, pick, centre, prefs, calm } from '../core/util.js';
import { onFrame, wait, hitStop, slowMo, Spring, clock } from '../core/loop.js';
import { sound } from '../core/audio.js';
import * as fx from '../core/fx.js';
import { start, hud, bet, go, meter, toggle, celebrate, announce, refused, setOdds, openOdds, checkBroke, scene, pulse, post } from '../core/shell.js';

const { ladders, tiles: TILES } = boot.rules;
// Richer stones the deeper you dig
const STONES = [[1, 'amber', '#ffad1f'], [4, 'emerald', '#16d47c'], [7, 'sapphire', '#3f9bff'], [11, 'ruby', '#ff3a5c'], [16, 'diamond', '#c8f0ff']];
const stone = n => STONES.findLast(s => n >= s[0]);
const CHIPS = ['#2e7f7d', '#155257', '#63b5ad', '#0a2f36'];
const gems = Object.fromEntries(STONES.map(s => [s[1], Object.assign(new Image(), { src: `/static/img/gems/${s[1]}.svg` })]));

const board = $('#board'), face = $('#face'), ladder = $('#ladder'), next = $('#next'), dig = $('#dig'), cart = $('#cart'), heap = $('#load'), tally = $('#tally');
const turbo = () => prefs.get('turbo'), quick = ms => (turbo() ? ms * 0.5 : ms);
let bombs = clamp(Number(prefs.get('bombs')) || 3, 1, 24), round = null, view = null, busy = false, pulseAt = 0;

// ---------------------------------------------------------------------------
// Rock
// ---------------------------------------------------------------------------

const rock = (() => {
  const canvas = $('#rock'), gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
  const state = Array.from({ length: TILES }, () => ({ crack: 0, want: 0, open: 0, lift: new Spring(0, 320, 15), here: 0, delay: 0, glow: 0, shine: 0, rgb: [0, 0, 0] }));
  const lamp = { x: 2.5, y: -0.4, tx: 2.5, ty: 1.6, on: 1, want: 1, still: 9 };
  const FRAG = `precision highp float;
uniform vec2 R,O;uniform float Z,D,V;uniform vec4 L;uniform sampler2D A,B,N;
float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float slab(vec2 p){vec2 q=abs(p)-.352;return length(max(q,0.))+min(max(q.x,q.y),0.)-.105;}
bool gone(vec2 k){return k.x<-.5||k.y<-.5||k.x>4.5||k.y>4.5;}
vec3 lit(vec3 n,vec2 g,vec2 id,vec3 alb,vec2 f){
  vec3 warm=mix(vec3(1.,.68,.36),vec3(1.,.26,.16),D);
  vec3 c=alb*(mix(vec3(.14,.42,.44),vec3(.36,.08,.07),D)*(.66-.38*n.y)+mix(vec3(.30,.82,.78),vec3(.46,.17,.13),D)*max(dot(n,normalize(vec3(-.45,-.75,.75))),0.)*.95);
  vec3 l=vec3(L.xy-g,L.z);float d2=dot(l,l);vec3 ld=l/sqrt(d2);float at=L.w/(1.+d2*.62);
  c+=alb*warm*max(dot(n,ld),0.)*at*3.1;
  vec3 h=normalize(ld+vec3(0.,0.,1.));c+=warm*pow(max(dot(n,h),0.),26.)*at*.42;
  vec2 q=f*40.+id*17.,i=floor(q);vec3 m=normalize(vec3(hash(i)-.5,hash(i+3.7)-.5,.62));
  c+=mix(warm,vec3(.7,1.,.95),hash(i+1.3))*pow(max(dot(m,h),0.),70.)*step(.66,hash(i+9.1))*smoothstep(.42,.12,length(fract(q)-.5))*at*3.4;
  for(int j=-1;j<=1;j++)for(int k=-1;k<=1;k++){vec2 t=id+vec2(float(k),float(j));if(gone(t))continue;vec4 b=texture2D(B,(t+.5)/5.);if(b.a<.01)continue;
    vec3 e=vec3(t+.5-g,.26);float z=dot(e,e);c+=(alb*1.25+.05)*b.rgb*b.a*max(dot(n,e)/sqrt(z),0.)*3.2/(1.+z*6.5);}
  return c;}
vec4 tile(vec2 id,vec2 g){
  if(gone(id))return vec4(0.);
  vec4 a=texture2D(A,(id+.5)/5.);if(a.a<.02)return vec4(0.);float lift=(a.b-.5)*4.;
  vec2 f=(g-id-.5+vec2(0.,lift*.075))/((1.+lift*.05)*mix(.55,1.,a.a));
  float h=hash(id+2.);vec2 u=h<.25?f:h<.5?vec2(-f.y,f.x):h<.75?-f:vec2(f.y,-f.x);
  vec4 t=texture2D(N,u+.5);float e=slab(f)+(t.a-.5)*.042;if(e>0.)return vec4(0.);
  vec2 b=(t.rg-.5)*2.;b=h<.25?b:h<.5?vec2(b.y,-b.x):h<.75?-b:vec2(-b.y,b.x);
  vec2 dg=vec2(slab(f+vec2(.004,0.))-slab(f-vec2(.004,0.)),slab(f+vec2(0.,.004))-slab(f-vec2(0.,.004)))/.008;
  float al=smoothstep(0.,-.008,e)*a.a;vec3 c;
  if(a.g>.5){float w=smoothstep(.17,.02,-e);vec3 n=normalize(vec3(-dg*1.5+b*1.1,.6));vec4 q=texture2D(B,(id+.5)/5.);
    c=vec3(.006,.020,.024)*(.5+t.a);c+=lit(n,g,id,vec3(.16,.28,.27)*(.5+t.a),f)*w*.62;
    c+=q.rgb*q.a*(exp(-dot(f,f)*13.)*.60+w*.16);c*=1.-.55*smoothstep(-.10,-.44,f.y);return vec4(c*al,al);}
  float bv=clamp(-e/.125,0.,1.);vec3 n=normalize(vec3(dg*pow(1.-bv,1.5)*1.9+b*1.35,1.));
  vec3 alb=mix(vec3(.085,.200,.205),vec3(.30,.56,.52),smoothstep(.25,.85,t.a))*(.85+.3*h);
  alb=mix(alb,vec3(.62,.46,.20),smoothstep(.70,.95,t.a)*step(.62,h)*.6);
  c=lit(n,g,id,alb,f);
  if(a.r>.01){float far=length(f)*1.72+(t.a-.5)*.5,reach=smoothstep(a.r*1.12,a.r*1.12-.22,far),w=.05+.17*a.r,ln=smoothstep(w,w*.2,t.b)*reach;
    c*=1.-.93*ln;c+=vec3(1.,.72,.34)*smoothstep(w*.5,0.,t.b)*reach*a.r*a.r*1.7;}
  c*=mix(.80,1.,V)*(1.+max(lift,0.)*.26);
  return vec4(c*al,al);}
void main(){vec2 g=(vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)-O)/Z,c=floor(g);vec4 o=vec4(0.);
  for(int k=0;k<2;k++){vec2 id=c-vec2(0.,float(k));if(gone(id))continue;vec4 a=texture2D(A,(id+.5)/5.);float l=max((a.b-.5)*4.,0.);
    float s=smoothstep(.10+.05*l,-.06,slab(g-id-.5-vec2(0.,.045+.05*l)))*.82*a.a;o=mix(o,vec4(0.,.008,.012,1.),s);}
  for(int k=0;k<2;k++){vec4 t=tile(c+vec2(0.,float(k)),g);o=t+o*(1.-t.a);}
  o.rgb=o.rgb/(1.+max(max(o.r,o.g),o.b)*.16);gl_FragColor=o;}`;
  let u = null, size = { w: 0, h: 0, z: 1 }, quality = 1, judged = 0;
  const A = new Uint8Array(TILES * 4), B = new Uint8Array(TILES * 4);

  function relief() {                                               // height, its slope, and a web of faults, for one stone
    const S = 256, H = new Float32Array(S * S), hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, e = y - j, a = f * f * (3 - 2 * f), b = e * e * (3 - 2 * e); return lerp(lerp(hash(i, j), hash(i + 1, j), a), lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b); };
    const pts = Array.from({ length: 49 }, (_, k) => [(k % 7 + 0.15 + 0.7 * hash(k, 5)) / 7, (Math.floor(k / 7) + 0.15 + 0.7 * hash(k, 9)) / 7]);
    const out = new Uint8Array(S * S * 4), F = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const p = x / S, q = y / S, i = y * S + x; let d1 = 9, d2 = 9, near = 0;
      const wx = p + (noise(p * 9, q * 9) - 0.5) * 0.05, wy = q + (noise(p * 9 + 40, q * 9) - 0.5) * 0.05;
      pts.forEach(([a, b], k) => { const d = (a - wx) ** 2 + (b - wy) ** 2; if (d < d1) { d2 = d1; d1 = d; near = k; } else if (d < d2) d2 = d; });
      F[i] = Math.sqrt(d2) - Math.sqrt(d1);
      const [a, b] = pts[near], tilt = ((wx - a) * (hash(near, 1) - 0.5) + (wy - b) * (hash(near, 2) - 0.5)) * 3.4;    // each facet leans its own way
      H[i] = tilt + hash(near, 3) * 0.17 + noise(p * 5, q * 5) * 0.34 + noise(p * 13 + 7, q * 13) * 0.16 + noise(p * 34, q * 34) * 0.06;
    }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, at = (a, b) => H[clamp(b, 0, S - 1) * S + clamp(a, 0, S - 1)];
      out[i * 4] = clamp(0.5 - (at(x + 1, y) - at(x - 1, y)) * 9, 0, 1) * 255; out[i * 4 + 1] = clamp(0.5 - (at(x, y + 1) - at(x, y - 1)) * 9, 0, 1) * 255; out[i * 4 + 2] = clamp(F[i] * 9, 0, 1) * 255; out[i * 4 + 3] = clamp(H[i] * 1.25, 0, 1) * 255;
    }
    return out;
  }
  if (gl) {
    const make = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error('rock:', gl.getShaderInfoLog(s)); return s; }, p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}')); gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); gl.useProgram(p);
    u = Object.fromEntries(['R', 'O', 'Z', 'D', 'V', 'L', 'A', 'B', 'N'].map(k => [k, gl.getUniformLocation(p, k)]));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(p, 'a'), 2, gl.FLOAT, false, 0, 0);
    [['A', gl.NEAREST], ['B', gl.NEAREST], ['N', gl.LINEAR]].forEach(([k, f], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE); for (const m of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, m, f); gl.uniform1i(u[k], i); });
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, relief());
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); board.classList.add('flat'); canvas.hidden = true; });
  } else board.classList.add('flat');

  function fit() {
    const w = board.clientWidth, h = board.clientHeight; if (!w || !gl) return;
    const pitch = (w + w / 5.36 * 0.09) / 5, edge = pitch * 0.34, k = (prefs.get('scale') ? prefs.get('scale') * 1.6 : Math.min(1.75, devicePixelRatio || 1)) * quality;
    Object.assign(canvas.style, { left: `${-edge}px`, top: `${-edge}px`, width: `${w + edge * 2}px`, height: `${h + edge * 2}px` });
    canvas.width = (w + edge * 2) * k; canvas.height = (h + edge * 2) * k; size = { pitch, edge, k, o: (edge - pitch * 0.041) * k };
  }
  function step(dt, now, live, danger) {
    lamp.still += dt;
    if (lamp.still > 2.6) { lamp.tx = 2.5 + Math.sin(now * 0.43) * 2.5; lamp.ty = 2.5 + Math.sin(now * 0.31 + 1) * 2.4; }
    const k = 1 - Math.exp(-dt * (lamp.still > 2.6 ? 1.6 : 11)); lamp.x = lerp(lamp.x, lamp.tx, k); lamp.y = lerp(lamp.y, lamp.ty, k); lamp.on = lerp(lamp.on, lamp.want, 1 - Math.exp(-dt * 5));
    state.forEach((s, i) => {
      if (s.delay > 0) { s.delay -= dt; return; }
      s.here = lerp(s.here, 1, 1 - Math.exp(-dt * 11)); s.crack = lerp(s.crack, s.want, 1 - Math.exp(-dt * 26)); s.glow = lerp(s.glow, s.shine, 1 - Math.exp(-dt * 7)); s.lift.step(dt);
      const j = i * 4; A[j] = clamp(s.crack) * 255; A[j + 1] = s.open * 255; A[j + 2] = clamp(0.5 + s.lift.value / 4) * 255; A[j + 3] = clamp(s.here) * 255;
      B[j] = s.rgb[0]; B[j + 1] = s.rgb[1]; B[j + 2] = s.rgb[2]; B[j + 3] = clamp(s.glow * (0.88 + 0.12 * Math.sin(now * 2.1 + i))) * 255;
    });
    if (!gl || !size.pitch || canvas.hidden) return;
    if (!prefs.get('scale') && ++judged % 90 === 0 && clock.fps < 42 && quality > 0.55) { quality *= 0.8; fit(); }
    gl.viewport(0, 0, canvas.width, canvas.height); gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 5, 5, 0, gl.RGBA, gl.UNSIGNED_BYTE, A); gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 5, 5, 0, gl.RGBA, gl.UNSIGNED_BYTE, B);
    gl.uniform2f(u.R, canvas.width, canvas.height); gl.uniform2f(u.O, size.o, size.o); gl.uniform1f(u.Z, size.pitch * size.k); gl.uniform1f(u.D, danger); gl.uniform1f(u.V, live);
    gl.uniform4f(u.L, lamp.x, lamp.y, 0.62, lamp.on * (0.94 + 0.06 * Math.sin(now * 12) * Math.sin(now * 7.3))); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const point = e => { const r = board.getBoundingClientRect(), p = r.width / 5; lamp.tx = clamp((e.clientX - r.left) / p, -1.5, 6.5); lamp.ty = clamp((e.clientY - r.top) / p, -1.5, 6.5); lamp.still = 0; };
  addEventListener('pointermove', point, { passive: true }); addEventListener('pointerdown', point, { passive: true });
  return { state, lamp, fit, step };
})();
const stones = rock.state, hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
let lively = 0, dread = 0;
onFrame((dt, now) => { lively = lerp(lively, round ? 1 : board.classList.contains('over') ? 0.85 : 0.35, 1 - Math.exp(-dt * 6)); dread = lerp(dread, scene.params[0], 1 - Math.exp(-dt * 5)); rock.step(dt, now, lively, dread); });

// ---- Board ----

function lay(drop = true) {
  board.classList.remove('live', 'over'); scene.params = [0, 0, 0, 0];
  stones.forEach((s, i) => { Object.assign(s, { crack: 0, want: 0, open: 0, glow: 0, shine: 0, here: drop ? 0 : 1, delay: drop ? (i % 5 + Math.floor(i / 5)) * 0.035 : 0 }); s.lift.value = drop ? 1.5 : 0; s.lift.target = 0; s.lift.v = 0; });
  board.replaceChildren(...Array.from({ length: TILES }, (_, i) => {
    const b = el('button', { class: 'tile', style: `--n:${i}`, 'aria-label': `Tile ${i + 1}`, 'data-keys': true });
    b.addEventListener('click', () => tap(i, b));
    for (const t of ['pointerenter', 'focus']) b.addEventListener(t, () => { if (round && !b.classList.contains('open')) { stones[i].lift.target = 0.85; sound.noise({ dur: 0.03, vol: 0.03, f: 900, q: 2 }); } });
    for (const t of ['pointerleave', 'blur']) b.addEventListener(t, () => { stones[i].lift.target = 0; });
    return b;
  }));
  rock.fit();
}
const tileAt = i => board.children[i];

function openTile(i, kind, { fresh = true, glow = 1 } = {}) {
  const t = tileAt(i), s = stones[i];
  t.classList.add('open'); t.classList.toggle('fresh', fresh); s.lift.target = 0;
  const bomb = kind === 'bomb'; Object.assign(s, { open: 1, crack: 1, want: 1, rgb: hex(bomb ? '#ff3a1e' : kind[2]), shine: glow, here: 1, delay: 0 }); if (!fresh) s.glow = glow;
  t.classList.add(bomb ? 'bomb' : 'gem'); t.innerHTML = `<img src="/static/img/gems/${bomb ? 'bomb' : kind[1]}.svg" alt="${bomb ? 'Bomb' : kind[1]}">`; t.setAttribute('aria-label', `Tile ${i + 1}: ${bomb ? 'bomb' : kind[1]}`);
  return t;
}
function rubble(c, n = 14, v = 1) {
  fx.burst(c.x, c.y, { n, kinds: ['shard'], colors: CHIPS, speed: [120 * v, 520 * v], g: 1500, drag: 0.6, life: [0.5, 1], size: [4, 11], vr: 12 });
  if (!calm()) for (let i = 0; i < 4; i++) fx.emit('smoke', { x: c.x + rand(-16, 16), y: c.y + rand(-10, 16), vx: rand(-70, 70), vy: rand(-70, 10), drag: 2, size: 34, end: 130, life: rand(0.4, 0.8), alpha: 0.4, color: '#7fb5b0' });
}

// ---- The cart ----

const ROWS = [6, 6, 5, 4, 3];
function cartSlot(n) { let r = 0; while (r < ROWS.length - 1 && n >= ROWS[r]) n -= ROWS[r++]; const w = Math.sin(n * 7.7 + r * 3.1); return { x: (n - (ROWS[r] - 1) / 2) * 12.6 + w * 1.6, y: -7 + r * 15 + w * 2, r: w * 24 }; }
function stow(kind, n, silent) {
  const s = cartSlot(n), im = el('img', { src: `/static/img/gems/${kind[1]}.svg`, alt: '', style: `--x:${s.x};--y:${s.y};--r:${s.r}deg;z-index:${30 - Math.floor(n / 6)}` });
  heap.append(im); tally.textContent = heap.children.length;
  if (silent) { im.style.animation = 'none'; return; }
  cart.classList.remove('jolt'); void cart.offsetWidth; cart.classList.add('jolt'); sound.bell(620 + n * 34, { dur: 0.16, vol: 0.07, ratio: 1.6 }); sound.noise({ dur: 0.06, vol: 0.14, f: 760, q: 1.2 });
}
function haulOff() { cart.classList.add('leaving'); sound.noise({ dur: 1.1, vol: 0.24, type: 'lowpass', f: 240, fTo: 900, attack: 0.2 }); for (let k = 0; k < 7; k++) sound.noise({ at: 0.1 + k * 0.11, dur: 0.04, vol: 0.13, f: 1900, q: 3 }); setTimeout(resetCart, 1300); }
function resetCart() { if (round) return; cart.classList.add('away'); cart.classList.remove('leaving', 'spilt'); heap.replaceChildren(); tally.textContent = ''; void cart.offsetWidth; requestAnimationFrame(() => cart.classList.remove('away')); }
function spill() {
  const c = centre(heap); cart.classList.add('spilt'); [...heap.children].forEach(im => { const p = centre(im), g = gems[im.src.split('/').pop().replace('.svg', '')]; fx.emit('image', { image: g, x: p.x, y: p.y, vx: rand(-340, 420), vy: rand(-760, -240), g: 1500, life: 1.5, size: p.w * 0.9 || 30, rot: rand(3), vr: rand(-9, 9) }); }); heap.replaceChildren(); tally.textContent = '';
  if (c.w) sound.noise({ dur: 0.5, vol: 0.2, f: 1500, fTo: 400, q: 0.8 });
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
    scene.params = [clamp((1 - safe - 0.12) * 1.25, 0, 0.9), 0, 0, 0]; sound.score.lift = clamp(found / 8); rock.lamp.want = 1 + Math.min(0.5, found * 0.05);
  } else { go.mode(false); go.enable(true); go.label('Start digging', '', icon('gem')); sound.score.lift = 0; rock.lamp.want = 1; }
}
function setBombs(n) { if (round) return; bombs = clamp(n, 1, 24); prefs.set('bombs', bombs); paint(); }

// ---- Playing ----

async function begin() {
  if (busy) return;
  if (bet.value > hud.shown) { refused({ short: true }); return; }
  busy = true; sound.press();
  if (board.classList.contains('over')) { lay(); sound.noise({ dur: 0.4, vol: 0.2, type: 'lowpass', f: 500, fTo: 160 }); }
  hud.playing++; hud.spend(bet.value); meter.clear(); meter.say(''); resetCart();
  const r = await post('/api/play/mines/start', { bet: bet.value, bombs });
  busy = false;
  if (!r.ok) { hud.playing--; hud.spend(-bet.value); if (r.open) resume(r.open); else refused(r); return; }
  arm(r); stones.forEach((s, i) => { s.lift.v += 3.2 * Math.cos((i % 5 + i / 5) * 0.7); });
}
function arm(r) {
  round = r.round; view = r; bombs = r.bombs;
  board.classList.add('live'); dig.classList.add('digging'); bet.lock(true);
  meter.say('Pick any tile'); paint();
}

function strike(i, c, crack) {
  const s = stones[i]; s.want = Math.max(s.want, crack); s.lift.v -= 9; sound.dig();
  fx.burst(c.x, c.y, { n: 9, kinds: ['spark'], colors: ['#ffe9a8', '#ffb52e', '#8dfff0'], speed: [80, 360], life: [0.12, 0.32], size: [1, 3] }); rubble(c, 4, 0.6);
}
async function tap(i, node) {
  if (!round || busy || node.classList.contains('open')) { if (!round && !busy && !board.classList.contains('over')) { go.node.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 300 }); } return; }
  busy = true;
  const c = centre(node); let r = null;
  strike(i, c, 0.5); post('/api/play/mines/reveal', { round, tile: i }).then(v => { r = v; });
  await wait(quick(130)); strike(i, c, 0.85);
  while (!r) { await wait(110); strike(i, c, 0.95); }
  if (!r.ok) { stones[i].want = 0; busy = false; refused(r); return; }
  if (r.over && r.hit != null) { await wait(quick(110)); await boom(i, r); return; }
  const n = r.gems.length, kind = stone(n), grow = Math.min(1, n / 12);
  openTile(i, kind); rubble(c, 16 + n, 1 + grow * 0.5);
  sound.gem(n); pulse(0.35 + Math.min(0.55, n * 0.045)); fx.shake(0.07 + grow * 0.13);
  fx.ring(c.x, c.y, { end: c.w * (1.1 + grow), width: 10 + n * 0.6, color: kind[2] });
  fx.burst(c.x, c.y, { n: 12 + n * 2, kinds: ['star', 'spark', 'glow'], colors: [kind[2], '#ffffff'], speed: [60, 300 + n * 18], g: 160, life: [0.4, 1] });
  // Each find jumps across to the ones before it
  r.gems.slice(-4, -1).forEach((t, k) => { const p = centre(tileAt(t)); setTimeout(() => { fx.bolt(c, p, { color: kind[2], size: 1.6 + grow * 2, life: 0.32 }); stones[t].glow = 1.8; }, 40 + k * 55); });
  ring(i, 0.5 + grow * 1.1, 0);
  if (n > 1 && stone(n)[1] !== stone(n - 1)[1]) { fx.shake(0.2); sound.win(2); fx.pop(c.x, c.y - c.h * 0.5, kind[1][0].toUpperCase() + kind[1].slice(1), 'small'); }
  const to = centre(heap); if (to.x) fx.comet(c, { x: to.x, y: to.y - 10 }, { color: kind[2], ms: quick(420), size: 30, bend: 70 }).then(() => { if (round || r.over) stow(kind, n - 1); });
  busy = false;
  if (r.over) { view = { ...view, gems: r.gems, payout: r.payout, pay: r.pay }; await bank(r); return; }
  view = r; paint(); meter.say(`${fmtX2(r.pay)} if you stop here`);
}
/** A knock that runs out through the rock from one tile, cracking what it passes if it's hard enough. */
function ring(from, force, crack) { stones.forEach((s, i) => { if (i === from || s.open) return; const d = Math.hypot(i % 5 - from % 5, Math.floor(i / 5) - Math.floor(from / 5)); setTimeout(() => { s.lift.v += force * 11 / (0.6 + d * 0.5); if (crack) s.want = Math.max(s.want, crack * clamp(1.25 - d * 0.2)); }, d * 62); }); }

async function boom(i, r) {
  const t = openTile(i, 'bomb'), c = centre(t), L = rock.lamp;
  go.enable(false); scene.params = [1, 0, 0, 0]; L.on = 2.6; L.want = 0.12; L.tx = i % 5 + 0.5; L.ty = Math.floor(i / 5) + 0.5; L.still = -1;
  sound.boom(1.15); hitStop(110); slowMo(0.4, 420); fx.shake(1); fx.flash('#ff6a3a', 0.34, 460); pulse(1);
  for (const [end, width, color, life] of [[c.w * 7.5, 40, '#ffd9a0', 0.85], [c.w * 4.5, 24, '#ff6a1e', 0.6]]) fx.ring(c.x, c.y, { end, width, color, life });
  fx.burst(c.x, c.y, { n: 76, kinds: ['spark', 'glow'], colors: ['#fff3c4', '#ffb52e', '#ff5a1e'], speed: [180, 1250], g: 500, life: [0.4, 1.4] });
  rubble(c, 40, 1.7); ring(i, 3.4, 0.72); spill();
  if (!calm()) for (let k = 0; k < 14; k++) fx.emit('smoke', { x: c.x + rand(-40, 40), y: c.y + rand(-40, 40), vx: rand(-200, 200), vy: rand(-220, 60), drag: 1.5, size: 70, end: 300, life: rand(0.9, 2), alpha: 0.5, color: pick(['#3a2a28', '#5a3a30', '#22282c']) });
  meter.say(r.gems.length ? `Bomb. ${r.gems.length} gem${r.gems.length > 1 ? 's' : ''} down with it.` : 'Bomb on the first dig');
  const far = k => Math.hypot(k % 5 - i % 5, Math.floor(k / 5) - Math.floor(i / 5));
  await wait(turbo() ? 120 : 240);
  for (const b of r.board.filter(k => k !== i).sort((a, z) => far(a) - far(z))) {
    await wait(turbo() ? 22 : Math.min(85, 700 / r.board.length));
    const p = centre(openTile(b, 'bomb', { glow: 0.7 }));
    sound.tone(150 - far(b) * 9, { dur: 0.16, vol: 0.2, to: 50 }); sound.noise({ dur: 0.12, vol: 0.13, type: 'lowpass', f: 1500 }); fx.shake(0.1);
    fx.burst(p.x, p.y, { n: 12, kinds: ['spark', 'shard'], colors: ['#ff8f3f', '#ffd15c', ...CHIPS], speed: [80, 420], g: 800 });
  }
  await end(r);
}

async function bank(r) {
  busy = true; board.classList.remove('live'); go.enable(false);
  const won = $$('.tile.gem', board);
  r.board.forEach(b => openTile(b, 'bomb', { fresh: false, glow: 0.14 }).classList.add('spare'));
  sound.cheer(r.sweep); scene.params = [0, 0, 0, 0]; rock.lamp.want = 1.6;
  const at = centre(board);
  won.forEach((t, k) => setTimeout(() => { const c = centre(t), i = [...board.children].indexOf(t); stones[i].glow = 2; sound.gem(k + 2); fx.burst(c.x, c.y, { n: 8, kinds: ['star', 'glow'], colors: [`#${stones[i].rgb.map(v => v.toString(16).padStart(2, '0')).join('')}`, '#ffffff'], speed: [40, 240], g: -80 }); t.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16) translateY(-8px)' }, { transform: 'scale(1)' }], { duration: 380 }); }, k * 55));
  await wait(Math.min(700, won.length * 55) + 180);
  meter.say(r.sweep ? 'Every gem on the board' : `Banked ${won.length} gem${won.length > 1 ? 's' : ''} at ${fmtX2(r.pay)}`);
  if (r.sweep) fx.confetti(140);
  haulOff(); await celebrate({ payout: r.payout, stake: r.bet, from: at, quick: true });
  await end(r);
}

async function end(r) {
  board.classList.remove('live'); board.classList.add('over');
  round = null; view = null;
  hud.playing--; hud.settle(r.state); announce(r.events);
  await wait(turbo() ? 120 : 420);
  if (r.hit != null) { scene.params = [0, 0, 0, 0]; rock.lamp.still = 0; resetCart(); }
  dig.classList.remove('digging'); bet.lock(false); busy = false; paint(); checkBroke();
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

function resume(open) { hud.playing++; lay(false); open.gems.forEach((t, k) => { openTile(t, stone(k + 1), { fresh: false }); stow(stone(k + 1), k, true); }); arm(open); paint(); if (open.gems.length) meter.say(`${fmtX2(open.pay)} if you stop here`); }

// The heartbeat speeds up as the odds get worse
onFrame(dt => {
  if (!round || !view?.gems.length) return;
  const risk = 1 - view.safe;
  if (risk < 0.2 || (pulseAt -= dt) > 0) return;
  pulseAt = 1.25 - risk * 0.75; sound.heart();
});

start(boot.world, { game: boot.game, onPress: press });
toggle('Turbo', { on: turbo(), change: v => prefs.set('turbo', v), title: 'Quicker digs' });
$('#bombs').append(...[1, 3, 5, 10, 24].map(n => el('button', { 'data-v': n, onclick: () => { setBombs(n); sound.click(); } }, String(n))));
$('#bomb-range').addEventListener('input', e => setBombs(+e.target.value));
lay(); paint();
const pickLed = el('button', { class: 'led', title: 'Dig a random tile' }, 'Random tile');
pickLed.addEventListener('click', () => { if (!round) { press(); return; } const open = $$('.tile:not(.open)', board); if (open.length) pick(open).click(); });
$('#toggles').append(pickLed);
board.addEventListener('keydown', e => {
  const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }[e.key], i = [...board.children].indexOf(document.activeElement);
  if (d && i >= 0) { e.preventDefault(); const n = clamp(i + d, 0, TILES - 1); tileAt(n)?.focus(); Object.assign(rock.lamp, { tx: n % 5 + 0.5, ty: Math.floor(n / 5) + 0.5, still: 0 }); }
});
new ResizeObserver(rock.fit).observe(board);
if (boot.open) resume(boot.open); else meter.say('Every gem pays more. One bomb ends it.');

setOdds('How Gem Mines pays', () => `
  <p>Each gem multiplies what you can bank. The board is fixed before your first tile and shown in full when the round ends.</p>
  <table><tr><th>With ${bombs} bomb${bombs > 1 ? 's' : ''}</th><th>Chance to get there</th><th>Pays</th></tr>${ladders[bombs].slice(0, 12).map((m, i) => { let p = 1; for (let k = 0; k <= i; k++) p *= (TILES - bombs - k) / (TILES - k); return `<tr><td>${i + 1} gem${i ? 's' : ''}</td><td>${pct(p)}</td><td>${fmtX2(m)}</td></tr>`; }).join('')}</table>
  <p>Wherever you stop, the game returns about ${pct(boot.rules.return, 0)} of what's bet over the long run.</p>`);
dig.append(el('button', { class: 'ghost wide-only', onclick: openOdds, html: `${icon('info')}Odds` }));
