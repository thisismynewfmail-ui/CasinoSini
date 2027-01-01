// Draws the world behind the page and cross-fades between worlds.
// Resolution follows the frame rate, so slower machines stay smooth.
import { $, clamp, lerp, calm, prefs } from './util.js';
import { onFrame, clock } from './loop.js';
import { build } from './shaders.js';

const canvas = $('#scene');
const want = { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' };
export const gl = canvas?.getContext('webgl2', want) || canvas?.getContext('webgl', want);
const programs = new Map();
const worlds = new Map();
const UNIFORMS = ['R', 'T', 'M', 'E', 'P', 'F'];

/** Live inputs. Games write energy and params; they ease towards what is set. */
export const scene = { energy: 0, rest: 0, params: [0, 0, 0, 0], name: null, fps: 30, max: 0.85, time: 0, drawn: -1 };   // drawn: when it last painted
const now = { energy: 0, params: [0, 0, 0, 0], mx: 0, my: 0, tx: 0, ty: 0 };
const STILL = { energy: 0, params: [0, 0, 0, 0], mx: 0, my: 0 };
let from = null, fade = 1, fadeMs = 1, scale = 0.6, since = 0, judged = 0, painter = null, triangle = null;
// Worlds keep running from page to page, so stepping into a game never skips a beat
try { scene.time = Number(sessionStorage.getItem('scene-time')) || Math.random() * 60; } catch { /* private mode */ }
addEventListener('pagehide', () => { try { sessionStorage.setItem('scene-time', scene.time % 3600); } catch { /* private mode */ } });

if (gl) {
  triangle = gl.createBuffer();
  bindTriangle();
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
}
/** One triangle that covers the screen, as attribute 0. */
export function bindTriangle() {
  gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
  for (let i = 1; i < 6; i++) gl.disableVertexAttribArray(i);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
}

/** A world's module: its shader and its score. */
export async function loadWorld(name) {
  if (!worlds.has(name)) worlds.set(name, (await import(`../worlds/${name}.js`)).default);
  return worlds.get(name);
}

// Where the browser can compile on another thread, a world that isn't ready yet is simply not drawn yet
const later = gl?.getExtension('KHR_parallel_shader_compile');

function program(name) {
  let pr = programs.get(name);
  if (!pr) {
    const part = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    pr = { p: gl.createProgram(), fs: part(gl.FRAGMENT_SHADER, build(worlds.get(name).glsl)) };
    gl.attachShader(pr.p, part(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
    gl.attachShader(pr.p, pr.fs);
    gl.bindAttribLocation(pr.p, 0, 'a');
    gl.linkProgram(pr.p);
    programs.set(name, pr);
  }
  if (pr.u) return pr;
  if (pr.broken || (later && !gl.getProgramParameter(pr.p, later.COMPLETION_STATUS_KHR))) return null;
  if (!gl.getProgramParameter(pr.p, gl.LINK_STATUS)) {
    pr.broken = true;
    if (!gl.isContextLost()) console.error(`scene ${name}:`, gl.getShaderInfoLog(pr.fs));
    return null;
  }
  pr.u = Object.fromEntries(UNIFORMS.map(k => [k, gl.getUniformLocation(pr.p, k)]));
  return pr;
}

let wanted = null;
export async function setScene(name, ms = 900) {
  if (!gl || name === wanted) return;
  wanted = name;
  await loadWorld(name);
  if (wanted !== name) return;
  from = scene.name; scene.name = name;
  fade = from ? 0 : 1; fadeMs = ms;
}
/** Get worlds ready one by one while the page is idle, so reaching them never stutters. */
export const warm = names => {
  if (!gl) return;
  const rest = names.filter(n => !programs.has(n)), idle = window.requestIdleCallback || setTimeout;
  const next = async () => { const n = rest.shift(); if (!n) return; await loadWorld(n).then(() => program(n), () => {}); idle(next, { timeout: 900 }); };
  idle(next, { timeout: 900 });
};
/** A surge of light that settles back. */
export const pulse = (v = 1) => { now.energy = Math.max(now.energy, v); };

function resize() {
  if (!canvas) return;
  const s = prefs.get('scale') || (calm() ? Math.min(scale, 0.5) : scale);
  const w = Math.max(2, Math.round(innerWidth * s)), h = Math.max(2, Math.round(innerHeight * s));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}
addEventListener('resize', resize);
addEventListener('pointermove', e => { now.tx = (e.clientX / innerWidth) * 2 - 1; now.ty = 1 - (e.clientY / innerHeight) * 2; }, { passive: true });

/** Draw a world into whatever is bound. False until it has loaded and compiled. */
export function drawWorld(name, w, h, look = STILL, alpha = 1) {
  const pr = worlds.has(name) && program(name);
  if (!pr) return false;
  gl.useProgram(pr.p); bindTriangle();
  gl.uniform2f(pr.u.R, w, h);
  gl.uniform1f(pr.u.T, scene.time);
  gl.uniform2f(pr.u.M, look.mx, look.my);
  gl.uniform1f(pr.u.E, look.energy);
  gl.uniform4f(pr.u.P, ...look.params);
  gl.uniform1f(pr.u.F, alpha);
  if (alpha < 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return true;
}
/** Hand the canvas to something that paints more than one world, such as the street. */
export const paintWith = fn => { painter = fn; };

if (gl) {
  resize();
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); programs.clear(); });
  onFrame((dt, t, real) => {
    scene.time += dt * (calm() ? 0.35 : 1);
    const k = 1 - Math.exp(-real * 4);
    now.mx = lerp(now.mx, now.tx, k); now.my = lerp(now.my, now.ty, k);
    now.energy = lerp(now.energy, Math.max(scene.energy, scene.rest), 1 - Math.exp(-real * 2.2));
    for (let i = 0; i < 4; i++) now.params[i] = scene.snap ? scene.params[i] : lerp(now.params[i], scene.params[i], 1 - Math.exp(-real * 5));
    const ready = !scene.name || !worlds.has(scene.name) || !!program(scene.name);
    if (fade < 1 && ready) fade = Math.min(1, fade + real * 1000 / fadeMs);
    since += real;
    if (!(scene.name || painter) || (since < 1 / scene.fps - 0.004 && fade >= 1)) return;
    const passed = since; since = 0;
    if (!prefs.get('scale') && ++judged % 45 === 0) {
      const next = clock.fps < 42 ? scale * 0.82 : clock.fps > 56 ? scale * 1.08 : scale;
      scale = clamp(next, 0.28, scene.max); resize();
    }
    const w = canvas.width, h = canvas.height;
    scene.drawn = t;
    if (painter) { painter(passed, w, h, now); return; }
    gl.viewport(0, 0, w, h);
    if (from && (fade < 1 || !ready)) drawWorld(from, w, h, now);
    drawWorld(scene.name, w, h, now, from ? fade : 1);
  });
} else {
  document.documentElement.classList.add('no-gl');
}
