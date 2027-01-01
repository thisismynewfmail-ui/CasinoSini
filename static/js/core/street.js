// The Strip: a wet neon street in WebGL. Every game has a building with its own sign
// and its own world playing on the big screen. The camera walks from venue to venue,
// flies through a screen into its game, or drives the whole length behind the sign-in.
import { clamp, lerp, rand, pick, calm, TAU } from './util.js';
import { ease, tween } from './loop.js';
import { gl, scene, paintWith, drawWorld, loadWorld, warm, bindTriangle } from './scene.js';
import { NOISE } from './shaders.js';

const GAP = 9, WALL = 8.6, LOT = 12;                       // metres: between venues, road centre to wall, frontage
const SCREEN = { w: 8.96, h: 5.04, y: 5.85, out: 0.34 }, DOOR = 2.72, SIGN = { w: 9.9, h: 3.1, y: 9.95 };
const LIGHTS = 6, MAX_GLOW = 760;
const side = i => (i % 2 ? -1 : 1);
const lotZ = i => -i * GAP;
const rgb = hex => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16) / 255);
const hash = n => { const s = Math.sin(n * 127.1 + 3.1) * 43758.5453; return s - Math.floor(s); };

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------

const HAZE = `
uniform float ON;
vec3 haze(vec3 d){
  vec3 c=mix(vec3(.105,.030,.150),vec3(.010,.016,.052),smoothstep(-.02,.50,d.y));
  return c*(.35+.65*ON)+vec3(.62,.10,.40)*exp(-abs(d.y-.02)*7.)*.34*ON;}
float fogged(float d){return exp(-d*d*.00021);}`;
const head = (extra = '') => `precision highp float;uniform float T;\n${NOISE}${HAZE}\n${extra}\n`;

const SHADERS = {
  sky: ['attribute vec2 a;varying vec2 V;void main(){V=a;gl_Position=vec4(a,.9999,1.);}', `${head('varying vec2 V;uniform vec3 FW,RT,UP;uniform vec2 SH;uniform float FLIP,DRIFT;')}
vec3 lampCol(float k){return k<.5?vec3(1.,.66,.32):k<.78?vec3(.30,.82,1.):vec3(1.,.30,.66);}
void city(inout vec3 c,vec2 p,float n,float base,float amp,float sd,float dim){
  float x=p.x*n+sd+1.7,id=floor(x),f=fract(x)-.5,k=h1(id+sd);float w=.36+.14*h1(id+sd+5.),h=base+amp*k*k;
  float on=step(abs(f),w)*step(p.y,h+.03*step(abs(f),w*.4)+.09*step(abs(f),.014)*step(.6,k));
  vec2 q=vec2(f/n,p.y)*vec2(230.,150.);vec2 i=floor(q);float s=h2(i+id*17.3+sd);
  vec3 b=mix(vec3(.012,.012,.034),vec3(.10,.035,.14),dim);
  b+=lampCol(h1(id*3.7+floor(s*3.)))*step(.70,s)*step(.25,fract(q.x))*step(.3,fract(q.y))*(.34-.16*dim)*ON*step(p.y,h);
  c=mix(c,mix(b,c,.25+.75*exp(-max(p.y,0.)*17.)),on);}
void main(){
  vec3 d=normalize(FW+RT*(V.x-SH.x)+UP*(V.y-SH.y));d.y*=FLIP;
  vec3 c=haze(d);vec2 p=vec2(atan(d.x,-d.z)+DRIFT,asin(clamp(d.y,-1.,1.)));
  c+=stars(p*1.4,40.,.985)*.5*smoothstep(.12,.5,p.y);
  float cl=fbm(p*vec2(2.2,5.)+vec2(T*.01,0.));c+=mix(vec3(.34,.05,.28),vec3(.03,.10,.24),smoothstep(0.,.55,p.y))*smoothstep(.46,.85,cl)*.55*ON*smoothstep(-.05,.2,p.y);
  for(int i=0;i<3;i++){float k=float(i);vec2 o=vec2((k-1.)*.52,-.06);vec2 v=p-o;float a=atan(v.x,v.y)-.42*sin(T*(.13+.04*k)+k*2.);
    c+=(k<.5?vec3(.25,.75,1.):k<1.5?vec3(1.,.4,.75):vec3(.7,.5,1.))*exp(-a*a*240.)*exp(-length(v)*1.9)*.55*ON*step(0.,v.y);}
  city(c,p,19.,.05,.17,3.1,.9);city(c,p,12.,.03,.15,8.4,.5);
  gl_FragColor=vec4(c,1.);}`],

  wall: [`attribute vec3 p;attribute vec2 uv;attribute vec2 m;attribute vec2 n;attribute vec3 c;uniform mat4 VP;
varying vec3 P,C;varying vec2 U,K,N;void main(){P=p;U=uv;K=m;N=n;C=c;gl_Position=VP*vec4(p,1.);}`, `${head(`varying vec3 P,C;varying vec2 U,K,N;uniform vec3 CAM;uniform vec4 L[${LIGHTS}];uniform vec3 LC[${LIGHTS}];`)}
void main(){
  vec3 v=P-CAM;float d=length(v);vec3 c;float sd=K.y;
  if(K.x<.5){
    vec2 cell=vec2(1.5+.55*h1(sd),2.75),g=U/cell,i=floor(g),f=fract(g);float s=h2(i+sd*13.7);
    float win=smoothstep(.15,.18,f.x)*smoothstep(.85,.82,f.x)*smoothstep(.25,.28,f.y)*smoothstep(.84,.81,f.y)*step(1.,i.y);
    float lit=step(.50+.28*h1(sd+3.),s),warm=h1(s*37.+1.);
    vec3 wc=warm<.60?vec3(1.,.66,.34):warm<.84?vec3(.42,.80,1.):vec3(1.,.36,.70);
    float shade=mix(1.,.45+.55*step(.45,fract(f.y*9.)),step(.55,h1(s*91.)));
    c=vec3(.026,.026,.052)*(.55+.7*vn(U*2.1))*(.82+.18*step(.07,fract(U.y*2.9)))*(.85+.3*h1(sd+8.));
    c+=wc*win*lit*shade*(.14+.62*s*s)*(.6+.4*smoothstep(.9,.2,f.y))*ON;
    c+=vec3(.022,.036,.075)*win*(1.-lit)*(1.+1.4*smoothstep(.35,.6,fract(f.x*.5+f.y*.35)));
    float sill=step(f.y,.24)*step(.20,f.y)*step(.1,f.x)*step(f.x,.9);c+=vec3(.05,.05,.085)*sill;
  }else if(K.x<1.5){
    float rib=.5+.5*cos(U.x*8.38);
    c=vec3(.020,.016,.040)*(.6+.6*vn(U*vec2(1.1,.45)))+C*.055*pow(rib,5.)*ON;
    c*=.75+.25*step(.05,fract(U.y/1.9));
  }else c=vec3(.030,.030,.055);
  vec3 n3=vec3(N.x,0.,N.y);
  for(int k=0;k<${LIGHTS};k++){vec3 l=L[k].xyz-P;float r2=dot(l,l);c+=LC[k]*L[k].w*(.22+.78*max(0.,dot(n3,l)/sqrt(r2+.01)))*.15/(1.+r2*.045)*(.55+.5*vn(U*3.1));}
  gl_FragColor=vec4(mix(haze(v/d),c,fogged(d)),1.);}`],

  quad: ['attribute vec2 a;uniform mat4 VP;uniform vec3 O,X,Y;varying vec2 Q;varying vec3 P;void main(){Q=a*.5+.5;P=O+X*a.x+Y*a.y;gl_Position=VP*vec4(P,1.);}', `${head('varying vec2 Q;varying vec3 P;uniform sampler2D S;uniform float MODE,HOT,READY,SPAN,NEAR;uniform vec3 CAM,C,C2;uniform vec2 SZ;uniform vec4 UVR;')}
void main(){
  vec3 v=P-CAM;float d=length(v);vec4 o=vec4(0.,0.,0.,1.);
  if(MODE<.5){                                             // the big screen
    vec3 t=texture2D(S,Q).rgb;float st=h2(floor(Q*vec2(150.,84.))+floor(T*18.)*.37);
    t=mix(vec3(.5,.7,1.)*(.04+.22*st*st),t,READY);
    float led=step(.46,fract(Q.y*SZ.y*20.))*step(.30,fract(Q.x*SZ.x*20.));
    t*=mix(1.,.80+.30*led,smoothstep(17.,8.,d)*(1.-NEAR));
    t*=1.32+.34*HOT;
    t+=vec3(.5,.7,1.)*smoothstep(.10,0.,abs(Q.x+Q.y*.42-.62-.5*sin(T*.11)))*.045*(1.-NEAR);
    o.rgb=t*ON;
  }else if(MODE<1.5){                                      // neon lettering
    vec4 t=texture2D(S,Q);o=vec4(t.rgb*mix(.10,1.04+.4*HOT,ON),t.a);
  }else if(MODE<2.5){                                      // LED ticker
    vec2 n=SZ*24.,c=(floor(Q*n)+.5)/n;float a=texture2D(S,vec2(fract((c.x*SZ.x+UVR.x)/SPAN),c.y)).a;
    float dt=smoothstep(.52,.26,length(fract(Q*n)-.5));
    float far=smoothstep(8.,18.,d);a=mix(a*dt,texture2D(S,vec2(fract((Q.x*SZ.x+UVR.x)/SPAN),Q.y)).a*.55,far);
    o.rgb=(mix(C,vec3(1.),.25)*a*1.45+C*.035)*ON+vec3(.008);
  }else if(MODE<3.5){                                      // frame of running bulbs
    vec2 m=Q*SZ,e=min(m,SZ-m);float bw=.46;
    bool flat_=e.y<e.x;float along=flat_?m.x:m.y,len=flat_?SZ.x:SZ.y;float n=floor(len/.46+.5),q=along/len*n,id=floor(q);
    float dir=flat_?(m.y<SZ.y*.5?1.:-1.):(m.x<SZ.x*.5?-1.:1.);
    float r=length(vec2(fract(q)-.5,(min(e.x,e.y)-bw*.5)/.46));
    float run=mod(id*dir-floor(T*(5.+9.*HOT)),4.)<1.5?1.:.22;
    float edge=step(min(e.x,e.y),bw);
    o.rgb=edge*(C*.16+mix(vec3(1.,.78,.46),C,.22)*smoothstep(.38,.16,r)*run*1.25)*ON+edge*vec3(.012);
  }else if(MODE<4.5){                                      // the way in
    vec2 m=vec2((Q.x-.5)*SZ.x,Q.y*SZ.y);float ax=abs(m.x),door=step(ax,1.75);
    vec3 warm=mix(C,vec3(1.,.72,.42),.62);
    vec3 g=warm*(.10+.55*Q.y*Q.y)+warm*.5*exp(-ax*.55)*(1.2-Q.y*.4);                       // light from inside
    vec2 cell=vec2(.42,.62),q=m/cell+vec2(0.,.15),i=floor(q),f=fract(q)-.5;float s=h2(i+C.xy*9.);
    float row=step(.5,i.y)*step(i.y,1.5)+step(-.5,i.y)*step(i.y,.5)*.55;                                // machines along the walls
    vec3 mc=s<.33?C:s<.66?C2:vec3(.35,.8,1.);
    g+=mc*row*(1.-door)*smoothstep(.40,.30,max(abs(f.x),abs(f.y)))*(.35+.65*step(.3,fract(s*7.+T*(.3+s))))*.85;
    vec2 cq=vec2(m.x*1.9+.5,m.y*3.);vec2 ci=floor(cq);float cs=h2(ci+3.);
    g+=vec3(1.,.84,.58)*step(6.,ci.y)*smoothstep(.34,.05,length(fract(cq)-.5))*(.3+.7*cs)*(.8+.2*sin(T*2.+cs*30.)); // ceiling lights
    g+=door*warm*(.35+.5*smoothstep(1.9,0.,abs(m.y-.9)))*(.85+.15*sin(m.x*3.+T*.6));
    float bar=min(abs(abs(ax-1.75)),min(abs(ax-3.4),abs(ax-4.9)));g*=smoothstep(.05,.11,bar);
    g*=.3+.7*smoothstep(.02,.05,min(ax,abs(ax-.875))+step(2.1,m.y)+step(1.75,ax));
    g=mix(g,C*1.1,step(SZ.y-.16,m.y));
    o.rgb=g*ON+vec3(.006);
  }else if(MODE<5.5){                                      // canopy ceiling
    vec2 m=Q*SZ/.62;float r=length(fract(m)-.5);float tw=.62+.38*sin(T*(2.4+4.*HOT)+floor(m.x)*.9+floor(m.y)*2.1);
    o.rgb=(C*.07+(vec3(1.,.82,.56)*.85+C*.25)*smoothstep(.34,.14,r)*tw)*ON+vec3(.006);
  }else if(MODE<6.5){                                      // a glass tube
    float r=abs(Q.x-.5)*2.;o.rgb=mix(C,vec3(1.),smoothstep(.55,.0,r)*.75)*mix(.06,1.2,ON)*smoothstep(1.,.55,r);o.a=smoothstep(1.,.8,r);o.rgb*=o.a;
  }else{                                                   // people and street furniture
    vec4 t=texture2D(S,Q*UVR.zw+UVR.xy);if(t.a<.04)discard;
    o=vec4(t.rgb*(C*ON*1.5+vec3(.10,.12,.2)),t.a);
  }
  o.rgb=mix(haze(v/d)*o.a,o.rgb,fogged(d));gl_FragColor=o;}`],

  glow: ['attribute vec3 p;attribute vec2 k;attribute vec2 s;attribute vec3 c;uniform mat4 VP;uniform vec3 RT,CAM;varying vec2 Q;varying vec3 C;varying float D;void main(){Q=k;C=c;vec3 w=p+RT*k.x*s.x+vec3(0.,1.,0.)*k.y*s.y;D=length(w-CAM);gl_Position=VP*vec4(w,1.);}',
    'precision highp float;varying vec2 Q;varying vec3 C;varying float D;void main(){float r=max(0.,1.-length(Q));gl_FragColor=vec4(C*(pow(r,3.)*.8+pow(r,9.)*1.3)*exp(-D*D*.00012),0.);}'],

  road: ['attribute vec2 a;uniform mat4 VP;uniform vec3 CAM;varying vec3 P;void main(){P=vec3(a.x*10.,0.,CAM.z-118.+a.y*142.);gl_Position=VP*vec4(P,1.);}', `${head(`varying vec3 P;uniform sampler2D S;uniform vec2 R;uniform vec3 CAM;uniform vec4 L[${LIGHTS}];uniform vec3 LC[${LIGHTS}];uniform float RAIN;`)}
vec2 drops(vec2 p){vec2 n=vec2(0.);for(int k=0;k<2;k++){float j=float(k);vec2 q=p*(1.9+j*1.1)+j*7.3,i=floor(q);float s=h2(i+j*3.),t=fract(T*(.55+.5*s)+s*9.);
  vec2 v=fract(q)-.5-(vec2(h2(i+4.),h2(i+9.))-.5)*.45;float r=length(v);n+=v/(r+.02)*sin((r-t*.42)*58.)*exp(-abs(r-t*.42)*26.)*(1.-t);}return n;}
void main(){
  vec3 v=P-CAM;float d=length(v);vec2 uv=gl_FragCoord.xy/R,p=P.xz;float ax=abs(p.x);
  float walk=smoothstep(5.,5.05,ax),grit=vn(p*31.);
  vec3 c=mix(vec3(.014,.016,.026),vec3(.030,.033,.050),grit);
  vec2 t=fract(p*.95);float slab=step(.035,t.x)*step(.035,t.y);
  c=mix(c,vec3(.044,.045,.070)*(.45+.55*slab)*(.75+.4*h2(floor(p*.95)))*(.8+.4*grit),walk);
  float wear=smoothstep(.30,.62,vn(p*5.));
  float line=step(abs(ax-.14),.055)+step(abs(ax-4.72),.05);
  c+=vec3(.42,.33,.10)*clamp(line,0.,1.)*(1.-walk)*wear*.42;
  float pool=smoothstep(.40,.60,fbm(p*vec2(.42,.30)+2.7));float wet=mix(.42,1.,pool)*mix(1.,.62,walk);
  vec2 rip=drops(p)*RAIN*smoothstep(34.,4.,d);
  vec2 o=(vec2(vn(p*2.6+T*.25),vn(p*3.1-T*.2))-.5)*.010+rip*.010*(.35+pool);
  float smear=mix(.055,.012,pool)*clamp(d*.07,.25,1.);vec3 m=vec3(0.);
  for(int i=0;i<7;i++){float k=(float(i)-3.)/3.;m+=texture2D(S,clamp(uv+o+vec2(0.,k*smear),.002,.998)).rgb*(1.-.55*abs(k));}m/=5.53;
  float fr=mix(.34,1.,pow(1.-abs(v.y)/d,4.));
  c*=1.-.45*wet;c+=m*fr*wet*1.25;
  for(int k=0;k<${LIGHTS};k++){vec3 l=L[k].xyz-P;l.y*=.55;float r2=dot(l,l);c+=LC[k]*L[k].w*.105/(1.+r2*.085)*(.6+.5*grit);}
  c*=1.-.5*smoothstep(.22,0.,abs(ax-5.03));
  gl_FragColor=vec4(mix(haze(v/d),c,fogged(d)),1.);}`],

  rain: ['attribute vec4 a;uniform mat4 VP;uniform vec3 CAM;uniform float T,STR;varying float A;void main(){float s=fract(a.w*7.13);vec3 p=vec3(a.x,0.,a.z);p=vec3(mod(p.x-CAM.x+13.,26.)-13.+CAM.x,0.,mod(p.z-CAM.z+34.,38.)-34.+CAM.z);float y=mod(a.y-T*(13.+5.*s),15.);p.y=y+(a.w>=2.?STR*.055:0.);p.x+=p.y*.06;A=.05+.13*s;gl_Position=VP*vec4(p,1.);}',
    'precision mediump float;varying float A;uniform float ON;void main(){gl_FragColor=vec4(vec3(.62,.74,1.)*A*(.25+.75*ON),0.);}'],

  bright: ['attribute vec2 a;varying vec2 V;void main(){V=a*.5+.5;gl_Position=vec4(a,0.,1.);}', 'precision highp float;varying vec2 V;uniform sampler2D S;uniform vec2 PX;uniform float CUT;void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++){float k=float(i);c+=texture2D(S,V+PX*vec2(mod(k,2.)*2.-1.,floor(k*.5)*2.-1.)).rgb;}c*=.25;float m=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*mix(1.,smoothstep(.34,.92,m)*1.25,CUT),1.);}'],
  blur: ['attribute vec2 a;varying vec2 V;void main(){V=a*.5+.5;gl_Position=vec4(a,0.,1.);}', 'precision highp float;varying vec2 V;uniform sampler2D S;uniform vec2 PX;void main(){vec3 c=texture2D(S,V).rgb*.204;c+=(texture2D(S,V+PX*1.41).rgb+texture2D(S,V-PX*1.41).rgb)*.304;c+=(texture2D(S,V+PX*3.29).rgb+texture2D(S,V-PX*3.29).rgb)*.094;gl_FragColor=vec4(c,1.);}'],
  post: ['attribute vec2 a;varying vec2 V;void main(){V=a*.5+.5;gl_Position=vec4(a,0.,1.);}', `precision highp float;varying vec2 V;uniform sampler2D S,B,W;uniform vec2 MID;uniform float T,WARP,DIM;
float n(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 c=V-MID;vec3 o;
  if(WARP>.004){o=vec3(0.);float j=n(gl_FragCoord.xy)*.14;for(int i=0;i<8;i++)o+=texture2D(S,MID+c*(1.-WARP*(float(i)/8.+j))).rgb;o*=.125;}else o=texture2D(S,V).rgb;
  vec2 k=(V-.5)*dot(V-.5,V-.5)*.010;float ca=.75*smoothstep(.03,0.,WARP);o.r=mix(o.r,texture2D(S,V+k).r,ca);o.b=mix(o.b,texture2D(S,V-k).b,ca);
  o+=texture2D(B,V).rgb*.62+texture2D(W,V).rgb*.60;
  vec2 e=(V-.5)*vec2(1.1,1.);o*=1.-.50*smoothstep(.30,.82,length(e));
  o=o/(1.+max(max(o.r,o.g),o.b)*.16);o+=(n(gl_FragCoord.xy+fract(T)*61.)-.5)*.018;
  gl_FragColor=vec4(o*DIM,1.);}`],
};

const ATTRIBS = { sky: ['a'], wall: ['p', 'uv', 'm', 'n', 'c'], quad: ['a'], glow: ['p', 'k', 's', 'c'], road: ['a'], rain: ['a'], bright: ['a'], blur: ['a'], post: ['a'] };

/** Every program is started before any is waited for, so the driver can work on them side by side. */
function compileAll() {
  const started = Object.entries(SHADERS).map(([name, sources]) => {
    const p = gl.createProgram();
    const parts = sources.map((src, i) => { const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; });
    ATTRIBS[name].forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    return { name, p, parts };
  });
  return Object.fromEntries(started.map(({ name, p, parts }) => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) console.error(`street ${name}:`, ...parts.map(s => gl.getShaderInfoLog(s)));
    const u = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = { at: gl.getUniformLocation(p, a.name), type: a.type }; }
    return [name, { p, u }];
  }));
}
const SETTERS = { 0x1406: 'uniform1f', 0x8B50: 'uniform2fv', 0x8B51: 'uniform3fv', 0x8B52: 'uniform4fv', 0x8B5E: 'uniform1i' };
function put(prog, values) {
  for (const k in values) {
    const u = prog.u[k];
    if (!u) continue;
    if (u.type === 0x8B5C) gl.uniformMatrix4fv(u.at, false, values[k]); else gl[SETTERS[u.type]](u.at, values[k]);
  }
}

// ---------------------------------------------------------------------------
// Small maths
// ---------------------------------------------------------------------------

function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
function lens(fov, aspect, sx, sy, near = 0.08, far = 320) {
  const f = 1 / Math.tan(fov / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, -sx, -sy, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
}
function eye(c) {
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), cr = Math.cos(c.roll), sr = Math.sin(c.roll);
  const f = [sy * cp, sp, -cy * cp], r0 = [cy, 0, sy], u0 = [-sy * sp, cp, cy * sp];
  const r = r0.map((v, i) => v * cr + u0[i] * sr), u = u0.map((v, i) => v * cr - r0[i] * sr);
  const at = v => -(v[0] * c.x + v[1] * c.y + v[2] * c.z);
  return { f, r, u, m: new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, at(r), at(u), -at(f), 1]) };
}
const FLIP = new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

// ---------------------------------------------------------------------------
// Painted textures
// ---------------------------------------------------------------------------

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
function texture(source, { repeat = false, mip = true } = {}) {
  const t = gl.createTexture();
  return refill(t, source, { repeat, mip });
}
function refill(t, source, { repeat = false, mip = true } = {}) {
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

/** Bent-glass lettering: a dark backing, a halo, the tube and its hot core. */
function tubes(q, text, font, x, y, maxW, size, color, hi) {
  q.font = `${size}px ${font}`;
  const px = size * Math.min(1, maxW / q.measureText(text).width);
  q.font = `${px}px ${font}`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = q.lineCap = 'round';
  const m = q.measureText(text), dy = y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  q.save(); q.fillStyle = q.strokeStyle = 'rgba(0,0,0,.72)'; q.lineWidth = px * 0.07; q.strokeText(text, x + px * 0.035, dy + px * 0.05); q.fillText(text, x + px * 0.035, dy + px * 0.05); q.restore();
  for (const blur of [px * 0.26, px * 0.1]) { q.shadowColor = color; q.shadowBlur = blur; q.fillStyle = color; q.globalAlpha = 0.6; q.fillText(text, x, dy); }
  q.globalAlpha = 1; q.shadowBlur = 0;
  q.strokeStyle = color; q.lineWidth = px * 0.05; q.strokeText(text, x, dy);
  const core = q.createLinearGradient(0, dy - px * 0.5, 0, dy + px * 0.5); core.addColorStop(0.12, '#ffffff'); core.addColorStop(0.42, hi); core.addColorStop(0.9, color);
  q.fillStyle = core; q.fillText(text, x, dy);
  return px;
}

/** Two frames of each walker, with and without an umbrella. */
function crowd() {
  const [c, q] = sheet(1024, 256), cell = 128;
  for (let n = 0; n < 8; n++) {
    const x = n * cell + cell / 2, kind = Math.floor(n / 2), swing = n % 2 ? 1 : 0.15, tall = [1, 0.94, 1.03, 0.9][kind];
    q.save(); q.translate(x, 250); q.scale(tall, tall); q.lineCap = 'round'; q.lineJoin = 'round';
    const dark = '#14182f', lit = '#ffffff';
    q.strokeStyle = dark; q.lineWidth = 13; for (const s of [-1, 1]) { q.beginPath(); q.moveTo(s * 5, -92); q.lineTo(s * (5 + 9 * swing), -48); q.lineTo(s * (3 + 15 * swing), -4); q.stroke(); }
    const coat = q.createLinearGradient(-26, 0, 26, 0); coat.addColorStop(0, '#0b0e1f'); coat.addColorStop(0.78, dark); coat.addColorStop(1, '#8a94c4');
    q.fillStyle = coat; q.beginPath(); q.moveTo(-17, -166); q.quadraticCurveTo(0, -178, 17, -166); q.lineTo([24, 21, 27, 20][kind], [-70, -92, -62, -96][kind]); q.lineTo(-[24, 21, 27, 20][kind], [-70, -92, -62, -96][kind]); q.closePath(); q.fill();
    q.strokeStyle = coat; q.lineWidth = 10; q.beginPath(); q.moveTo(15, -158); q.lineTo(kind % 2 ? 24 : 12, kind % 2 ? -118 : -148); if (!(kind % 2)) q.lineTo(9, -176); q.stroke();
    q.fillStyle = '#10132a'; q.beginPath(); q.ellipse(0, -186, 11, 13.5, 0, 0, TAU); q.fill(); q.strokeStyle = lit; q.lineWidth = 2; q.beginPath(); q.ellipse(0, -186, 11, 13.5, 0, -0.9, 1.2); q.stroke();
    if (!(kind % 2)) {                                       // clear umbrella, catching the signs
      q.strokeStyle = '#cfd9ff'; q.lineWidth = 2; q.beginPath(); q.moveTo(8, -170); q.lineTo(8, -232); q.stroke();
      const u = q.createLinearGradient(0, -244, 0, -196); u.addColorStop(0, 'rgba(225,235,255,.62)'); u.addColorStop(1, 'rgba(150,170,230,.16)');
      q.fillStyle = u; q.beginPath(); q.moveTo(-46, -198); q.quadraticCurveTo(-38, -242, 6, -242); q.quadraticCurveTo(50, -242, 58, -198); q.quadraticCurveTo(44, -206, 32, -198); q.quadraticCurveTo(19, -206, 6, -198); q.quadraticCurveTo(-7, -206, -20, -198); q.quadraticCurveTo(-32, -206, -46, -198); q.fill(); q.strokeStyle = 'rgba(255,255,255,.75)'; q.lineWidth = 2; q.stroke();
    }
    q.restore();
  }
  return texture(c);
}

const SHOPS = ['NOODLES', 'HOTEL', 'JAZZ', 'DINER', '24 HOURS', 'ARCADE', 'CINEMA', 'COCKTAILS', 'TAXI', 'RECORDS', 'ROOFTOP BAR', 'PHO', 'TATTOO', 'KARAOKE'];
const SHOP_COLORS = ['#27e9ff', '#ff3d9a', '#ffb02e', '#8dff5a', '#b78aff', '#ff5f4a', '#5fb4ff'];

// ---------------------------------------------------------------------------
// The street
// ---------------------------------------------------------------------------

export class Street {
  /** games: cards from the server. gate: the big archway before the first venue. */
  constructor(games, { families = {}, gate = true } = {}) {
    this.gate = gate;
    this.games = games.map((g, i) => ({ ...g, i, s: side(i), z: lotZ(i), c: rgb(g.colors[0]), c2: rgb(g.colors[4]), on: 0, lit: 0, hot: 0, hotTo: 0, ready: 0, fresh: false, scroll: rand(40) }));
    this.families = families;
    this.u = 0; this.v = 0; this.to = 0; this.inside = 0; this.lift = 0; this.dim = 0; this.power = 1; this.speed = 0; this.warp = 0;
    this.mode = 'walk'; this.road = 0; this.look = { x: 0, y: 0 }; this.turn = 0; this.step = 0;
    this.walkers = Array.from({ length: 20 }, (_, i) => ({ x: (i % 2 ? 1 : -1) * rand(5.5, 8), z: rand(-70, 8), v: rand(0.7, 1.5) * (i % 4 < 2 ? 1 : -1), k: i % 4, t: rand(9) }));
    this.shells = [];
    this.flyers = Array.from({ length: 7 }, (_, i) => ({ x: rand(-4, 4), y: 15 + i * 1.7 + rand(1), z: rand(-150, 10), v: (i % 2 ? 1 : -1) * rand(14, 30) }));
  }

  get ok() { return !!gl; }
  get n() { return this.games.length; }

  async build() {
    if (!gl) return this;
    this.pr = compileAll();
    this.raise();
    const f = document.fonts;
    await Promise.all([...this.games.map(g => f.load(`90px "Logo ${g.id}"`, g.name).catch(() => {})), f.load('600 60px "Chakra Petch Tabular"'), f.load('60px "Tilt Neon"')]);
    await Promise.all(this.games.map(g => this.dress(g)));
    this.people = crowd();
    this.gates = this.makeGates();
    this.shops = SHOPS.map((t, i) => { const [c, q] = sheet(512, 128), k = SHOP_COLORS[i % SHOP_COLORS.length]; tubes(q, t, i % 3 ? '"Tilt Neon"' : '"Chakra Petch Tabular"', 256, 64, 470, 92, k, '#ffffff'); return { tex: texture(c), c: rgb(k) }; });
    gl.canvas.addEventListener('webglcontextrestored', () => location.reload());
    scene.fps = 60; scene.max = 1.1; scene.name ??= '';
    paintWith((dt, w, h, now) => this.frame(dt, w, h, now));
    warm(this.games.map(g => g.world));
    return this;
  }

  // ---- Fixed geometry ----

  raise() {
    const v = [];
    const face = (a, b, d, e, uw, uh, kind, seed, n, c) => {
      const pt = (p, s, t) => v.push(...p, s * uw, t * uh, kind, seed, ...n, ...c);
      pt(a, 0, 0); pt(b, 1, 0); pt(d, 1, 1); pt(a, 0, 0); pt(d, 1, 1); pt(e, 0, 1);
    };
    const box = (s, z0, z1, x, h, kind, seed, c, deep = 11) => {
      const X = s * x, B = s * (x + deep), w = z1 - z0;
      face([X, 0, z1], [X, 0, z0], [X, h, z0], [X, h, z1], w, h, kind, seed, [-s, 0], c);
      face([X, 0, z1], [B, 0, z1], [B, h, z1], [X, h, z1], deep, h, kind ? 2 : 0, seed + 0.5, [0, 1], c);
      face([X, h, z1], [X, h, z0], [B, h, z0], [B, h, z1], w, deep, 2, seed, [0, 0], c);
    };
    this.fill = [];
    for (const s of [1, -1]) {
      const from = 72, to = lotZ(this.n) - 190;
      let z = from;
      const mine = this.games.filter(g => g.s === s);
      while (z > to) {
        const next = mine.find(g => g.z + LOT / 2 <= z + 0.01);
        const gap = next ? z - (next.z + LOT / 2) : z - to;
        if (gap > 0.5) {
          const w = Math.min(gap, gap > 15 ? 6.5 + 5 * hash(z * 1.7 + s) : gap), sd = Math.abs(z * 3.3 + s * 51), h = 15 + 19 * hash(sd), x = WALL + 0.5 + hash(sd + 2) * 1.1;
          box(s, z - w, z, x, h, 0, sd, [0, 0, 0]);
          this.fill.push({ s, z: z - w / 2, w, x, h, sd });
          z -= w;
        } else {
          next.h = 12.6 + 2.2 * hash(next.i + 7);
          box(s, next.z - LOT / 2, next.z + LOT / 2, WALL, next.h, 1, next.i, next.c);
          z = next.z - LOT / 2;
        }
      }
    }
    this.walls = { buf: gl.createBuffer(), n: v.length / 12 };
    gl.bindBuffer(gl.ARRAY_BUFFER, this.walls.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);

    this.square = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.square); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    const drops = []; for (let i = 0; i < 620; i++) { const x = rand(-13, 13), y = rand(15), z = rand(-34, 4), w = rand(0.02, 0.98); drops.push(x, y, z, w, x, y, z, 2 + w); }
    this.drops = { buf: gl.createBuffer(), n: 1240 }; gl.bindBuffer(gl.ARRAY_BUFFER, this.drops.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(drops), gl.STATIC_DRAW);

    this.glow = { data: new Float32Array(MAX_GLOW * 60), buf: gl.createBuffer(), n: 0 };
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glow.buf); gl.bufferData(gl.ARRAY_BUFFER, this.glow.data.byteLength, gl.DYNAMIC_DRAW);
    this.targets = {};
  }

  async dress(g) {
    // The name, in its own lettering
    const [c, q] = sheet(1024, 320), two = g.name.length > 12 && g.name.includes(' ');
    tubes(q, g.name, `"Logo ${g.id}"`, 512, two ? 140 : 145, 940, 250, g.colors[0], g.colors[1]);
    q.strokeStyle = g.colors[4]; q.shadowColor = g.colors[4]; q.shadowBlur = 20; q.lineWidth = 7; q.lineCap = 'round';
    for (const s of [-1, 1]) { q.beginPath(); q.moveTo(512 + s * 60, 288); q.lineTo(512 + s * 420, 288); q.quadraticCurveTo(512 + s * 462, 288, 512 + s * 470, 258); q.stroke(); }
    q.fillStyle = '#fff'; q.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 9 : 21, a = k * Math.PI / 5 - Math.PI / 2; q.lineTo(512 + Math.cos(a) * r, 288 + Math.sin(a) * r); } q.fill();
    g.sign = texture(c);
    // The blade over the pavement, with the emblem
    const [b, k] = sheet(256, 512), edge = (w, col, inset) => { k.beginPath(); k.roundRect(inset, inset, 256 - inset * 2, 512 - inset * 2, 46 - inset * 0.6); k.lineWidth = w; k.strokeStyle = col; k.stroke(); };
    k.beginPath(); k.roundRect(8, 8, 240, 496, 42); const back = k.createLinearGradient(0, 0, 0, 512); back.addColorStop(0, g.colors[2]); back.addColorStop(0.55, '#0a0720'); back.addColorStop(1, '#05040f'); k.fillStyle = back; k.fill();
    k.shadowColor = g.colors[0]; k.shadowBlur = 18; edge(9, g.colors[0], 16); k.shadowBlur = 0; edge(3, '#ffffff', 16);
    const art = new Image(); art.src = `/static/img/emblems/${g.id}.svg`;
    try { await art.decode(); k.shadowColor = g.colors[0]; k.shadowBlur = 26; k.drawImage(art, 28, 44, 200, 200); k.shadowBlur = 0; } catch { /* no emblem drawn for this one yet */ }
    k.lineCap = k.lineJoin = 'round';
    for (let i = 0; i < 4; i++) { k.strokeStyle = i % 2 ? g.colors[4] : g.colors[1]; k.shadowColor = k.strokeStyle; k.shadowBlur = 14; k.lineWidth = 13; k.beginPath(); k.moveTo(74, 300 + i * 46); k.lineTo(128, 334 + i * 46); k.lineTo(182, 300 + i * 46); k.stroke(); }
    g.blade = texture(b);
    this.setTicker(g.i, g.tagline);
    g.view = this.target(512, 288);
  }

  /** What runs along the lights over a venue's door. */
  setTicker(i, text) {
    const g = this.games[i];
    if (!gl || g.text === text) return;
    g.text = text;
    const [c, q] = sheet(2048, 64); q.font = '700 50px "Chakra Petch Tabular"'; q.textBaseline = 'middle'; q.fillStyle = '#fff';
    const line = `${text.toUpperCase()}   ◆   `, w = q.measureText(line).width, times = Math.max(1, Math.floor(2048 / w));
    for (let k = 0; k < times; k++) q.fillText(line, k * 2048 / times, 35, 2048 / times);
    g.ticker = g.ticker ? refill(g.ticker, c, { repeat: true }) : texture(c, { repeat: true });
    g.span = 2048 / 64 * 0.56 * Math.min(1, 2048 / times / w * 1.0);
  }

  makeGates() {
    const gates = this.gate ? [{ z: 31, name: 'NEON CASINO', c: '#27e9ff', c2: '#ff3d9a', w: 15.6, y: 9.4, main: true }] : [];
    let last = null;
    for (const g of this.games) if (g.family !== last) { last = g.family; gates.push({ z: g.z + 7.6, name: (this.families[g.family] || g.family).toUpperCase(), c: g.colors[0], c2: g.colors[4], w: 7.2, y: 10.2, i: g.i }); }
    return gates.map(a => {
      const [c, q] = sheet(1024, 256);
      tubes(q, a.name, '"Tilt Neon"', 512, 128, a.main ? 960 : 700, a.main ? 190 : 170, a.c, '#ffffff');
      return { ...a, tex: texture(c), c: rgb(a.c), c2: rgb(a.c2) };
    });
  }

  // ---- Offscreen targets ----

  target(w, h, { depth = false, samples = 0 } = {}) {
    const t = { w, h, tex: gl.createTexture(), fb: gl.createFramebuffer() };
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    const buffer = (format, where) => {
      const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h); else gl.renderbufferStorage(gl.RENDERBUFFER, format, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, where, gl.RENDERBUFFER, r);
      return r;
    };
    t.extra = [];
    if (samples) {                                         // smooth edges where the browser can do it
      t.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.ms);
      t.extra.push(buffer(gl.RGBA8, gl.COLOR_ATTACHMENT0));
    }
    if (depth) t.extra.push(buffer(gl.DEPTH_COMPONENT16, gl.DEPTH_ATTACHMENT));
    return t;
  }
  drop(t) { if (!t) return; gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); if (t.ms) gl.deleteFramebuffer(t.ms); t.extra.forEach(r => gl.deleteRenderbuffer(r)); }
  size(w, h) {
    const T = this.targets;
    if (T.w === w && T.h === h) return T;
    for (const k of ['main', 'mirror', 'b1', 'b2', 'w1', 'w2']) this.drop(T[k]);
    const at = d => [Math.max(2, Math.round(w / d)), Math.max(2, Math.round(h / d))], multi = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    Object.assign(T, { w, h, main: this.target(w, h, { depth: true, samples: multi ? 4 : 0 }), mirror: this.target(...at(2), { depth: true }), b1: this.target(...at(4)), b2: this.target(...at(4)), w1: this.target(...at(12)), w2: this.target(...at(12)) });
    return T;
  }

  // ---- Where the camera is ----

  pose(i, tall) {
    const k = clamp(i, 0, this.n - 1), g = this.games[Math.round(k)], s = g.s, z = lotZ(k);
    return tall
      ? { x: -s * 4.6, y: 2.2, z: z + 8.6, yaw: s * 0.955, pitch: 0.17, fov: 1.34, sx: 0, sy: 0.10 }
      : { x: -s * 4.1, y: 2.05, z: z + 13.4, yaw: s * 0.455, pitch: 0.165, fov: 0.93, sx: 0, sy: -0.03 };
  }

  camera(w, h) {
    const tall = w / h < 0.85, c = { roll: 0 };
    if (this.mode === 'drive') {
      Object.assign(c, { x: Math.sin(this.road * 0.045) * 1.5, y: 3.1 + Math.sin(this.road * 0.03) * 0.5, z: 62 - this.road, yaw: Math.sin(this.road * 0.045 + 0.8) * 0.10, pitch: 0.085, fov: tall ? 1.25 : 0.95, sx: 0, sy: tall ? 0.1 : 0 });
      c.roll = Math.cos(this.road * 0.045) * 0.012;
    } else {
      const u = clamp(this.u, -1, this.n - 1), i = Math.floor(u), f = u - i;
      const a = i < 0 ? null : this.pose(i, tall), b = this.pose(Math.min(this.n - 1, i + 1), tall), from = a || { x: 0, y: 6.4, z: 54, yaw: 0, pitch: 0.06, fov: b.fov, sx: 0, sy: 0 };
      const t = f * f * (3 - 2 * f), straight = clamp((Math.abs(this.v) - 1.6) / 4);
      for (const k of ['x', 'y', 'z', 'pitch', 'fov', 'sx', 'sy']) c[k] = lerp(from[k], b[k], k === 'z' ? f : t);
      c.yaw = lerp(from.yaw, b.yaw, t) * (1 - straight * 0.86); c.x *= 1 - straight * 0.7;
      c.fov += clamp(Math.abs(this.v) * 0.035, 0, 0.28);
      if (!calm()) { c.y += Math.sin(this.step * TAU) * 0.028; c.x += Math.sin(this.step * Math.PI) * 0.03; c.roll = Math.sin(this.step * Math.PI) * 0.002; }
      c.y += this.lift * 15; c.z += this.lift * 7; c.pitch -= this.lift * 0.42;
    }
    c.yaw += this.look.x * 0.055 * (1 - this.inside); c.pitch += this.look.y * 0.03 * (1 - this.inside);
    if (this.inside > 0) {                                 // up to the glass and through it
      const g = this.games[Math.round(clamp(this.to, 0, this.n - 1))], e = this.inside, aspect = w / h, near = g.s * (WALL - SCREEN.out);
      const fov = lerp(c.fov, 0.92, e), t = Math.tan(fov / 2), d = Math.min(SCREEN.h / 2 / t, SCREEN.w / 2 / (t * aspect)) * 0.985;
      const turn = ease.inOut(clamp(e * 1.25));
      c.x = lerp(c.x, near - g.s * d, e); c.y = lerp(c.y, SCREEN.y, e); c.z = lerp(c.z, g.z, clamp(e * 1.1));
      c.yaw = lerp(c.yaw, g.s * Math.PI / 2, turn); c.pitch = lerp(c.pitch, 0, e); c.fov = fov; c.sx *= 1 - e; c.sy *= 1 - e; c.roll *= 1 - e;
    }
    return c;
  }

  // ---- Every frame ----

  frame(dt, w, h, now) {
    const still = calm();
    this.look.x = now.mx; this.look.y = now.my;
    if (this.mode === 'drive') {
      this.speed = lerp(this.speed, this.goal ?? 3.4, 1 - Math.exp(-dt * 1.2)); this.road += this.speed * dt;
      const len = this.n * GAP + 62; if (this.road > len && !this.goal) { this.road -= len; this.fade = 0; }
    } else {
      const k = 15, c = 2 * Math.sqrt(k);
      for (let i = 0; i < 2; i++) { const q = dt / 2; this.v += ((this.to - this.u) * k - this.v * c) * q; this.v = clamp(this.v, -13, 13); this.u += this.v * q; }
      this.step += Math.abs(this.v) * dt * 2.4;
    }
    this.fade = Math.min(1, (this.fade ?? 0) + dt * 1.1);
    const cam = this.camera(w, h), T = this.size(w, h), view = eye(cam);
    const P = lens(cam.fov, w / h, cam.sx, cam.sy), VP = multiply(P, view.m), MP = multiply(VP, FLIP), pos = [cam.x, cam.y, cam.z];
    Object.assign(this, { cam, VP, W: w, H: h });

    // Who is in sight, far to near, and how lit they are
    const seen = this.games.filter(g => g.z > cam.z - 105 && g.z < cam.z + 9).sort((a, b) => a.z - b.z);
    for (const g of this.games) {
      g.lit = Math.min(1, g.lit + (g.on ? dt * 1.5 : 0));
      g.p = g.on ? (g.lit >= 1 ? 1 - 0.05 * (hash(Math.floor(scene.time * 13) + g.i * 9) > 0.985) : hash(Math.floor(scene.time * 24) + g.i * 5) < g.lit ? 0.9 : 0.06) : 0;
      g.hot = lerp(g.hot, g.hotTo, 1 - Math.exp(-dt * 7));
      g.scroll += dt * (1.5 + g.hot * 1.6);
    }
    this.live(seen, w);

    const close = [...seen].sort((a, b) => Math.abs(a.z - cam.z + 7) - Math.abs(b.z - cam.z + 7)).slice(0, LIGHTS);
    const L = new Float32Array(LIGHTS * 4), LC = new Float32Array(LIGHTS * 3);
    close.forEach((g, k) => { L.set([g.s * 6.2, 4.6, g.z, g.p * (1 + 0.35 * g.hot)], k * 4); LC.set(g.c.map((v, j) => v * 0.8 + g.c2[j] * 0.2), k * 3); });
    const common = { T: scene.time, ON: this.power, CAM: pos, L, LC };
    this.glows(seen, dt, view);

    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.mirror.fb); gl.viewport(0, 0, T.mirror.w, T.mirror.h);
    this.world(seen, { ...common, VP: MP }, cam, view, w / h, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.main.ms || T.main.fb); gl.viewport(0, 0, w, h);
    this.world(seen, { ...common, VP }, cam, view, w / h, false, T);
    if (T.main.ms) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.main.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.main.fb); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); }

    // Light bleeding through the wet air
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); bindTriangle();
    const pass = (prog, src, dst, values) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fb : null); gl.viewport(0, 0, dst ? dst.w : w, dst ? dst.h : h); gl.useProgram(this.pr[prog].p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex); put(this.pr[prog], { S: 0, ...values }); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const { main, b1, b2, w1, w2 } = T;
    pass('bright', main, b1, { PX: [1 / w, 1 / h], CUT: 1 });
    pass('blur', b1, b2, { PX: [1 / b1.w, 0] }); pass('blur', b2, b1, { PX: [0, 1 / b1.h] });
    pass('bright', b1, w1, { PX: [1 / b1.w, 1 / b1.h], CUT: 0 });
    for (let i = 0; i < 2; i++) { pass('blur', w1, w2, { PX: [1 / w1.w, 0] }); pass('blur', w2, w1, { PX: [0, 1 / w1.h] }); }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b1.tex); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, w1.tex);
    const moving = this.mode === 'drive' ? clamp((this.speed - 8) / 60, 0, 0.3) : clamp((Math.abs(this.v) - 2) * 0.03, 0, 0.26);
    this.warp = still ? 0 : lerp(this.warp, Math.max(moving, this.rush || 0), 1 - Math.exp(-dt * 9));
    const mid = this.project([cam.x, cam.y, cam.z - 60]) || { x: 0.5, y: 0.5 };
    pass('post', main, null, { T: scene.time, WARP: this.warp, MID: this.inside > 0.02 ? [0.5, 0.5] : [clamp(mid.x, -0.4, 1.4), clamp(1 - mid.y, 0, 1)], DIM: this.fade * (1 - this.dim * 0.72), B: 1, W: 2 });
    if (this.inside > 0.86) {                              // the last step is the world itself
      const g = this.games[Math.round(this.to)];
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
      drawWorld(g.world, w, h, now, clamp((this.inside - 0.86) / 0.13));
    }
  }

  /** Keep the nearest screens running; one of the others gets a fresh frame each time. */
  live(seen, w) {
    const here = this.games[clamp(Math.round(this.mode === 'drive' ? (this.road - 62 + 8) / GAP : this.u), 0, this.n - 1)];
    const queue = seen.filter(g => g !== here && g.z > this.cam.z - 60);
    this.turnTo = ((this.turnTo ?? 0) + 1) % Math.max(1, queue.length);
    for (const g of [here, queue[this.turnTo]]) {
      if (!g || !g.view) continue;
      if (!g.asked) { g.asked = true; loadWorld(g.world).catch(() => { g.asked = 'missing'; }); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, g.view.fb); gl.viewport(0, 0, g.view.w, g.view.h); gl.disable(gl.DEPTH_TEST);
      const look = { energy: 0.1 + g.hot * 0.4, params: g.world === 'city' ? [1, 0, 0, 0] : [0, 0, 0, 0], mx: Math.sin(scene.time * 0.3 + g.i) * 0.5, my: 0 };
      if (drawWorld(g.world, g.view.w, g.view.h, look)) g.fresh = true;
    }
    for (const g of this.games) g.ready = lerp(g.ready, g.fresh ? 1 : 0, 0.12);
  }

  attribs(buf, sizes) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const stride = sizes.reduce((a, b) => a + b, 0) * 4; let at = 0;
    sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, at); at += n * 4; });
    for (let i = sizes.length; i < 6; i++) gl.disableVertexAttribArray(i);
  }

  world(seen, common, cam, view, aspect, mirror, T) {
    gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    const tan = Math.tan(cam.fov / 2), { pr } = this;
    gl.useProgram(pr.sky.p); bindTriangle(); gl.depthMask(false);
    put(pr.sky, { ...common, FW: view.f, RT: view.r.map(v => v * tan * aspect), UP: view.u.map(v => v * tan), SH: [cam.sx, cam.sy], FLIP: mirror ? -1 : 1, DRIFT: cam.x * 0.004 });
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);

    gl.useProgram(pr.wall.p); put(pr.wall, common); this.attribs(this.walls.buf, [3, 2, 2, 2, 3]); gl.drawArrays(gl.TRIANGLES, 0, this.walls.n);

    if (!mirror) {
      gl.useProgram(pr.road.p); this.attribs(this.square, [2]);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.mirror.tex);
      put(pr.road, { ...common, S: 0, R: [this.W, this.H], RAIN: calm() ? 0.25 : 1 }); gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    gl.useProgram(pr.quad.p); this.attribs(this.square, [2]); gl.activeTexture(gl.TEXTURE0);
    put(pr.quad, { ...common, S: 0, NEAR: this.inside });
    const quad = (mode, O, X, Y, values, tex) => { if (tex) gl.bindTexture(gl.TEXTURE_2D, tex); put(pr.quad, { MODE: mode, O, X, Y, ...values }); gl.drawArrays(gl.TRIANGLES, 0, 6); };
    gl.disable(gl.BLEND);
    for (const g of seen) {                                // solid parts first
      const s = g.s, x = s * WALL, far = cam.z - g.z > 62, v = { C: g.c, C2: g.c2, HOT: g.hot, ON: g.p };
      const wide = w => [0, 0, s * w / 2], up = h => [0, h / 2, 0];
      quad(3, [x - s * 0.2, SCREEN.y, g.z], wide(SCREEN.w + 0.96), up(SCREEN.h + 0.96), { ...v, SZ: [SCREEN.w + 0.96, SCREEN.h + 0.96] });
      quad(0, [x - s * SCREEN.out, SCREEN.y, g.z], wide(SCREEN.w), up(SCREEN.h), { ...v, SZ: [SCREEN.w, SCREEN.h], READY: g.ready, ON: this.inside > 0 && g.i === Math.round(this.to) ? Math.max(g.p, this.inside) : g.p }, g.view?.tex);
      if (!far) quad(4, [x - s * 0.06, DOOR / 2, g.z], wide(10.4), up(DOOR), { ...v, SZ: [10.4, DOOR] });
      quad(5, [x - s * 1.15, DOOR, g.z], wide(10.6), [s * 1.15, 0, 0], { ...v, SZ: [10.6, 2.3] });
      if (g.ticker) quad(2, [x - s * 2.3, DOOR + 0.3, g.z], wide(10.6), up(0.6), { ...v, SZ: [10.6, 0.6], SPAN: g.span, UVR: [g.scroll, 0, 1, 1] }, g.ticker);
      quad(3, [x - s * 1.15, DOOR + 0.3, g.z + 5.3], [s * 1.15, 0, 0], up(0.6), { ...v, SZ: [2.3, 0.6] });
      quad(6, [x - s * 2.33, DOOR + 0.64, g.z], [0, 0.07, 0], wide(10.7), v);
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    for (const f of this.fill) {                           // small trade between the venues
      if (f.z > cam.z + 4 || f.z < cam.z - 95 || f.w < 3) continue;
      const a = this.shops[Math.floor(hash(f.sd + 4) * SHOPS.length)], b = this.shops[Math.floor(hash(f.sd + 11) * SHOPS.length)], x = f.s * (f.x - 0.12), y = 4.4 + 3 * hash(f.sd + 6), w = Math.min(f.w * 0.82, 4.6);
      const buzz = (hash(f.sd) > 0.6 && hash(Math.floor(scene.time * 11) + f.sd) > 0.9 ? 0.25 : 1) * this.power;
      quad(1, [x, y, f.z], [0, 0, f.s * w / 2], [0, w / 8, 0], { C: a.c, HOT: 0, ON: buzz }, a.tex);
      if (hash(f.sd + 20) > 0.35) quad(1, [x, y + 3.6, f.z], [0, 0, f.s * w * 0.36], [0, w * 0.09, 0], { C: b.c, HOT: 0, ON: this.power }, b.tex);
    }
    for (const g of seen) {
      const s = g.s, x = s * WALL, v = { C: g.c, C2: g.c2, HOT: g.hot, ON: g.p };
      for (const k of [-1, 1]) quad(6, [x - s * 0.1, g.h / 2 + 2, g.z + k * (LOT / 2 - 0.16)], [0, 0, 0.1], [0, g.h / 2 - 2, 0], { ...v, C: g.c2 });
      quad(6, [x - s * 0.1, g.h - 0.1, g.z], [0, 0.1, 0], [0, 0, LOT / 2], { ...v, C: g.c2 });
      if (g.sign) quad(1, [x - s * 0.55, SIGN.y, g.z], [0, 0, s * SIGN.w / 2], [0, SIGN.h / 2, 0], v, g.sign);
      if (g.blade) quad(1, [x - s * 1.5, 7.2, g.z - 5.75], [1.3, 0, 0], [0, 2.6, 0], v, g.blade);
    }
    for (const a of this.gates) {
      if (a.z > cam.z - 0.5 || a.z < cam.z - 95) continue;
      const on = this.power * (a.i != null ? this.games[a.i].p : 1), v = { C: a.c, C2: a.c2, HOT: 0, ON: on }, h = a.w / 8;
      const half = a.w * 0.44;
      for (const [dy, c] of [[h + 0.3, a.c2], [-h - 0.3, a.c]]) quad(6, [0, a.y + dy, a.z], [0, 0.08, 0], [half, 0, 0], { ...v, C: c });
      if (a.main) for (const s of [-1, 1]) for (const [x, c] of [[7.95, a.c], [7.6, a.c2]]) quad(6, [s * x, a.y / 2, a.z], [0.08, 0, 0], [0, a.y / 2, 0], { ...v, C: c });
      quad(1, [0, a.y, a.z - 0.02], [a.w / 2, 0, 0], [0, h, 0], v, a.tex);
    }
    if (!calm() || this.mode === 'drive') for (const m of this.walkers.sort((a, b) => a.z - b.z)) {
      if (m.z > cam.z - 1.5 || m.z < cam.z - 46) continue;
      const near = this.games.reduce((a, g) => (Math.abs(g.z - m.z) < Math.abs(a.z - m.z) ? g : a), this.games[0]), frame = Math.floor(m.t * 3.2) % 2, face = m.v > 0 ? 1 : -1;
      quad(7, [m.x, 0.94 + Math.abs(Math.sin(m.t * 5)) * 0.03, m.z], [view.r[0] * 0.47, 0, view.r[2] * 0.47], [0, 0.94, 0], { C: near.c.map(v => v * 0.75 + 0.2), HOT: 0, ON: this.power, UVR: [(m.k * 2 + frame + (face < 0 ? 1 : 0)) / 8, 0, face / 8, 1] }, this.people);
    }
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(pr.glow.p); this.attribs(this.glow.buf, [3, 2, 2, 3]); put(pr.glow, { ...common, RT: view.r }); gl.drawArrays(gl.TRIANGLES, 0, this.glow.n * 6);
    if (!mirror && !calm() && this.inside < 0.6) { gl.useProgram(pr.rain.p); this.attribs(this.drops.buf, [4]); put(pr.rain, { ...common, STR: 9 + this.speed * 0.2 }); gl.drawArrays(gl.LINES, 0, this.drops.n); }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  /** Halos, string lights, traffic overhead and steam, rebuilt each frame. */
  glows(seen, dt, view) {
    const d = this.glow.data, t = scene.time, cam = this.cam; let n = 0;
    const add = (x, y, z, w, h, r, g, b) => {
      if (n >= MAX_GLOW || z > cam.z + 2) return;
      let o = n++ * 60;
      for (const [kx, ky] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { d[o++] = x; d[o++] = y; d[o++] = z; d[o++] = kx; d[o++] = ky; d[o++] = w; d[o++] = h; d[o++] = r; d[o++] = g; d[o++] = b; }
    };
    const on = this.power;
    for (const g of seen) {
      const [r, a, b] = g.c, [r2, a2, b2] = g.c2, k = g.p * (1 + g.hot * 0.5), x = g.s * (WALL - 0.7);
      add(x, SIGN.y, g.z, 6.2, 3.0, r * 0.30 * k, a * 0.30 * k, b * 0.30 * k);
      add(x - g.s * 0.8, 7.2, g.z - 5.7, 2.6, 3.6, r2 * 0.26 * k, a2 * 0.26 * k, b2 * 0.26 * k);
      add(x - g.s * 0.9, 2.2, g.z, 6.5, 2.1, 0.26 * k, 0.17 * k, 0.09 * k);
    }
    const first = Math.floor((cam.z + 2) / GAP), phase = GAP / 2;
    for (let i = first; i > first - 9; i--) {              // strings of bulbs across the road
      const z = i * GAP + phase, h = 9.2 + 1.3 * hash(i), c = hash(i + 40) > 0.5;
      if (z > 24 || z > cam.z - 1) continue;
      for (let k = 1; k < 16; k++) { const q = k / 16 * 2 - 1, tw = (0.6 + 0.4 * Math.sin(t * 2 + k * 2.4 + i)) * on; add(q * 8.5, h - 1.9 * (1 - q * q), z, 0.34, 0.34, (c ? 1.5 : 0.6) * tw, (c ? 1 : 1.2) * tw, (c ? 0.5 : 1.5) * tw); }
    }
    for (const f of this.flyers) {
      f.z += f.v * dt; const len = 150; if (f.z > cam.z + 12) f.z -= len; if (f.z < cam.z + 12 - len) f.z += len;
      const away = f.v < 0, [r, g, b] = away ? [1, 0.16, 0.12] : [0.8, 0.92, 1], a = on * 0.9;
      for (const s of [-0.75, 0.75]) add(f.x + s, f.y, f.z, 0.9, 0.5, r * a, g * a, b * a);
      for (let k = 1; k < 4; k++) add(f.x, f.y, f.z - Math.sign(f.v) * k * 1.7, 0.8, 0.32, r * a * 0.3 / k, g * a * 0.3 / k, b * a * 0.3 / k);
    }
    for (let k = 0; k < 4; k++) {                          // steam from the gratings
      const z = Math.floor(cam.z / 24) * 24 - k * 24 + 9, x = (k % 2 ? 1 : -1) * 4.4, near = seen.reduce((a, g) => (!a || Math.abs(g.z - z) < Math.abs(a.z - z) ? g : a), null);
      if (!near) continue;
      for (let j = 0; j < 6; j++) { const q = (t * 0.16 + j / 6) % 1, e = q * (1 - q) * 0.17 * on; add(x + Math.sin(j * 2 + t * 0.6) * q * 1.3, q * 5.5, z, 0.7 + q * 2.6, 0.7 + q * 2, near.c[0] * e + e * 0.25, near.c[1] * e + e * 0.25, near.c[2] * e + e * 0.3); }
    }
    this.shells = this.shells.filter(f => t < f.at + 2.1);
    for (const f of this.shells) {
      const a = t - f.at;
      if (a < -0.75) continue;
      if (a < 0) { const q = 1 + a / 0.75, y = 3 + (f.y - 3) * (1 - (1 - q) ** 2); for (let k = 0; k < 4; k++) add(f.x + Math.sin(y * 0.8) * 0.1, y - k * 0.55, f.z, 0.5 - k * 0.08, 0.7 - k * 0.1, 1.4 / (k + 1), 1 / (k + 1), 0.5 / (k + 1)); continue; }
      if (!f.sparks) { f.sparks = Array.from({ length: 46 }, () => { const h = rand(-1, 1), w = rand(TAU), r = Math.sqrt(1 - h * h), v = rand(7.5, 11); return [Math.cos(w) * r * v, h * v, Math.sin(w) * r * v, rand()]; }); f.onburst?.(); }
      const go = (1 - Math.exp(-a * 2.3)) / 2.3, fade = Math.max(0, 1 - a / 2) ** 1.6;
      if (a < 0.2) { const e = 0.5 * (1 - a / 0.2); add(f.x, f.y, f.z, 6, 6, f.c[0] * e, f.c[1] * e, f.c[2] * e); }
      for (const [x, y, z, j] of f.sparks) { const e = fade * (j > 0.6 ? 0.55 + 0.75 * Math.sin(t * 40 + j * 90) : 1) * 2.6, size = 0.34 + 0.3 * fade; add(f.x + x * go, f.y + y * go - 1.5 * a * a, f.z + z * go, size, size, (f.c[0] * 0.8 + 0.2) * e, (f.c[1] * 0.8 + 0.2) * e, (f.c[2] * 0.8 + 0.2) * e); }
    }
    for (const m of this.walkers) { m.t += dt; m.z += m.v * dt; if (m.z > cam.z + 6) m.z -= 56; if (m.z < cam.z - 50) m.z += 56; }
    this.glow.n = n;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glow.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, n * 60));
  }

  // ---- From the page ----

  project([x, y, z]) {
    const m = this.VP;
    if (!m) return null;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w <= 0.05) return null;
    return { x: ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) / 2, y: 1 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w + 1) / 2 };
  }
  /** Which venue is under a point on the page, nearest first. */
  hit(px, py) {
    if (!this.cam) return -1;
    const at = { x: px / innerWidth, y: py / innerHeight };
    for (const g of this.games.filter(g => g.z > this.cam.z - 55 && g.z < this.cam.z + 6).sort((a, b) => b.z - a.z)) {
      const x = g.s * WALL, q = [[0.4, 5.6], [0.4, -5.6], [11.6, -5.6], [11.6, 5.6]].map(([y, dz]) => this.project([x, y, g.z + dz]));
      if (q.some(p => !p)) continue;
      let inside = false;
      for (let i = 0, j = 3; i < 4; j = i++) if ((q[i].y > at.y) !== (q[j].y > at.y) && at.x < (q[j].x - q[i].x) * (at.y - q[i].y) / (q[j].y - q[i].y) + q[i].x) inside = !inside;
      if (inside) return g.i;
    }
    return -1;
  }
  /** Fireworks over the far end of the street. */
  fireworks(n = 4, colors = ['#ffc940', '#ff3d9a', '#27e9ff', '#35f39a'], onburst) {
    if (!gl || !this.cam || calm()) return;
    for (let k = 0; k < n; k++) this.shells.push({ at: scene.time + 0.75 + k * rand(0.22, 0.5), x: this.cam.x * 0.4 + rand(-10, 10), y: rand(12, 21), z: this.cam.z - rand(42, 70), c: rgb(pick(colors)), onburst });
  }
  hover(i) { this.games.forEach(g => { g.hotTo = g.i === i ? 1 : 0; }); }
  walk(i) { this.to = clamp(i, 0, this.n - 1); if (calm()) { this.u = this.to; this.v = 0; this.fade = 0.25; } }
  /** Switch the signs on, all at once or one after another down the street. */
  light(gap = 0, each) { this.games.forEach((g, k) => { if (!gap) { g.on = g.lit = 1; return; } setTimeout(() => { g.on = 1; each?.(g, k); }, k * gap); }); }

  /** Fly through the screen into a game's world. Resolves when nothing else is left on screen. */
  async enter(i) {
    this.to = i;
    const from = this.inside;
    await tween(calm() ? 200 : 1150, k => { this.inside = lerp(from, 1, k); this.rush = Math.sin(k * Math.PI) * 0.22; }, t => (t < 0.5 ? 2 * t * t * 0.7 : 1 - (1 - t) ** 2 * 1.2));
    this.inside = 1; this.rush = 0;
  }
  /** The other way: start in the world and step back out onto the street. */
  async leave(i) {
    this.u = this.to = i; this.v = 0; this.inside = 1; this.fade = 1;
    this.games[i].on = this.games[i].lit = 1;
    await loadWorld(this.games[i].world).catch(() => {});
    await tween(calm() ? 200 : 1350, k => { this.inside = 1 - k; }, ease.inOut);
    this.inside = 0;
  }
}
