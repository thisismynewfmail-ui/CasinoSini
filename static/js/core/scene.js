// Draws the world behind the page and cross-fades between worlds.
// Resolution follows the frame rate, so slower machines stay smooth.
import { $, clamp, lerp, calm, prefs } from './util.js';
import { onFrame, clock } from './loop.js';
import { build } from './shaders.js';

const canvas = $('#scene');
const gl = canvas?.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
const programs = new Map();
const worlds = new Map();
const UNIFORMS = ['R', 'T', 'M', 'E', 'P', 'F'];

/** Live inputs. Games write energy and params; they ease towards what is set. */
export const scene = { energy: 0, rest: 0, params: [0, 0, 0, 0], name: null, fps: 30 };
const now = { energy: 0, params: [0, 0, 0, 0], mx: 0, my: 0, tx: 0, ty: 0 };
let from = null, fade = 1, fadeMs = 1, scale = 0.6, since = 0, judged = 0, time = Math.random() * 60;

if (gl) {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
}

/** A world's module: its shader and its score. */
export async function loadWorld(name) {
  if (!worlds.has(name)) worlds.set(name, (await import(`../worlds/${name}.js`)).default);
  return worlds.get(name);
}

function program(name) {
  if (programs.has(name)) return programs.get(name);
  const make = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(`scene ${name}:`, gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, make(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, build(worlds.get(name).glsl)));
  gl.bindAttribLocation(p, 0, 'a');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { programs.set(name, null); return null; }
  const u = Object.fromEntries(UNIFORMS.map(k => [k, gl.getUniformLocation(p, k)]));
  programs.set(name, { p, u });
  return programs.get(name);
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
/** Compile the others while the page is idle, so switching never stutters. */
export const warm = names => {
  if (!gl) return;
  const rest = names.filter(n => !programs.has(n));
  const next = async () => { const n = rest.shift(); if (n) { await loadWorld(n); program(n); (window.requestIdleCallback || setTimeout)(next, { timeout: 900 }); } };
  setTimeout(next, 700);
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

function paint(name, alpha) {
  const pr = program(name);
  if (!pr) return;
  gl.useProgram(pr.p);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.uniform2f(pr.u.R, canvas.width, canvas.height);
  gl.uniform1f(pr.u.T, time);
  gl.uniform2f(pr.u.M, now.mx, now.my);
  gl.uniform1f(pr.u.E, now.energy);
  gl.uniform4f(pr.u.P, ...now.params);
  gl.uniform1f(pr.u.F, alpha);
  if (alpha < 1) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

if (gl) {
  resize();
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); programs.clear(); });
  onFrame((dt, t, real) => {
    time += dt * (calm() ? 0.35 : 1);
    const k = 1 - Math.exp(-real * 4);
    now.mx = lerp(now.mx, now.tx, k); now.my = lerp(now.my, now.ty, k);
    now.energy = lerp(now.energy, Math.max(scene.energy, scene.rest), 1 - Math.exp(-real * 2.2));
    for (let i = 0; i < 4; i++) now.params[i] = scene.snap ? scene.params[i] : lerp(now.params[i], scene.params[i], 1 - Math.exp(-real * 5));
    if (fade < 1) fade = Math.min(1, fade + real * 1000 / fadeMs);
    since += real;
    if (!scene.name || (since < 1 / scene.fps - 0.004 && fade >= 1)) return;
    since = 0;
    if (!prefs.get('scale') && ++judged % 45 === 0) {
      const next = clock.fps < 42 ? scale * 0.82 : clock.fps > 56 ? scale * 1.08 : scale;
      scale = clamp(next, 0.28, 0.85); resize();
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (fade < 1 && from) { paint(from, 1); paint(scene.name, fade); } else paint(scene.name, 1);
  });
} else {
  document.documentElement.classList.add('no-gl');
}
