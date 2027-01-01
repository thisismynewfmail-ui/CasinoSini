// Shared half of every world shader. A world supplies `vec3 world(vec2 p)`, where
// p is the pixel in screen heights from the centre, y up. It can use T (seconds),
// M (pointer, -1..1), E (energy, 0..1, rises with the action), P (four parameters
// the game sets through scene.params) and the noise helpers below.

export const NOISE = `
float h1(float n){return fract(sin(n*127.1+3.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
float stars(vec2 p,float n,float cut){vec2 g=p*n,i=floor(g);float s=h2(i);
  vec2 o=vec2(h2(i+7.),h2(i+13.))*.6+.2;float d=length(fract(g)-o);
  return step(cut,s)*smoothstep(.16*(.4+s),0.,d)*(.55+.45*sin(T*(1.+3.*h2(i+3.))+s*40.));}
`;
const HEAD = `
precision highp float;
uniform vec2 R; uniform float T; uniform vec2 M; uniform float E; uniform vec4 P; uniform float F;
${NOISE}`;
const MAIN = `
void main(){vec2 p=(gl_FragCoord.xy-.5*R)/R.y;vec3 c=world(p);
  c*=1.-.32*smoothstep(.45,1.15,length(p*vec2(R.y/R.x*1.35,1.)));
  c=c/(1.+max(max(c.r,c.g),c.b)*.22);
  c+=(h2(gl_FragCoord.xy+fract(T)*71.)-.5)/170.;
  gl_FragColor=vec4(max(c,0.),F);}`;

export const build = glsl => HEAD + glsl + MAIN;
