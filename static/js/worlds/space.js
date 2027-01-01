// From the launch pad to deep space. P: altitude (ln of the multiplier), distance flown, speed, blast.
export default {
  music: { bpm: 108, root: 38, chords: [[0, 7, 12, 14, 19], [0, 7, 12, 15, 20], [-4, 3, 8, 12, 15], [-2, 5, 10, 14, 17]], pluck: '0123210321043212', bass: '0.0.0.0.0.0.0.0.', drums: null, voice: 'sawtooth' },
  glsl: `
float streak(vec2 p,float n,float z,float cut){
  vec2 q=p*n;q.y+=P.y*z;q.y*=mix(1.,.09,P.z);vec2 i=floor(q);float s=h2(i);
  vec2 f=fract(q)-vec2(.2+.6*h2(i+5.),.5);f.y*=mix(1.,.55,P.z);
  return step(cut,s)*smoothstep(.10*(.35+s*.65),0.,length(f*vec2(1.,mix(1.,.62,P.z))))*(.6+.4*sin(T*3.+s*60.));}
vec3 globe(vec3 c,vec2 p,vec2 o,float r,vec3 a,vec3 b,vec3 air,float n){
  vec2 v=(p-o)/r;float d=length(v);
  c+=air*exp(-max(d-1.,0.)*r*16.)*.55;
  if(d<1.){float z=sqrt(1.-d*d);vec3 N=vec3(v,z);float li=max(0.,dot(N,normalize(vec3(-.55,.5,.55))));
    float m=fbm(v*n/(.6+z)+o.x*9.);
    c=mix(c,mix(a,b,smoothstep(.34,.62,m))*(.04+1.1*li)+air*pow(1.-z,3.)*.8,smoothstep(1.,.985,d));}
  return c;}
// Light stretched out from a point ahead, and the throat that opens past 60x
vec3 warp(vec2 p,float w){
  vec2 v=p-vec2(0.,.30);float r=length(v),an=atan(v.y,v.x)/6.2832;vec3 s=vec3(0.);
  for(int i=0;i<3;i++){float k=float(i),n=46.+38.*k,c=floor(an*n),h=h2(vec2(c,k*7.+1.)),t=fract(h*17.+P.y*(.20+.34*h1(c+k*9.)));
    float q=t*t*1.7,len=.03+.55*t*w;float l=smoothstep(q-len,q,r)*smoothstep(q+.012,q,r)*smoothstep(.42,.06,abs(fract(an*n)-.5))*step(.52,h);
    s+=mix(vec3(.45,.75,1.),vec3(1.,.62,.95),h1(c*3.+k))*l*t*(.9+.4*k);}
  return s*w;}
vec3 throat(vec2 p,float w){
  vec2 v=p-vec2(0.,.30);float r=length(v)+.0001,an=atan(v.y,v.x);
  vec2 q=vec2(an/6.2832*6.+.35/r*.6,.42/r+P.y*.9);q.x=abs(fract(q.x*.5)-.5)*6.;
  float n=fbm(q),m=fbm(q*2.1+7.);
  vec3 c=mix(vec3(.06,.10,.55),vec3(.85,.18,.95),smoothstep(.3,.7,n))*pow(smoothstep(.25,.85,m),1.3)*1.9;
  c+=vec3(.5,.9,1.)*pow(smoothstep(.55,.85,n),3.)*1.4;
  return c*smoothstep(.02,.35,r)*w+vec3(.85,.93,1.)*exp(-r*15.)*1.7*w;}
vec3 world(vec2 p){
  float a=P.x,asp=R.x/R.y;
  vec3 top=mix(vec3(.035,.05,.19),vec3(.003,.005,.018),smoothstep(0.,1.3,a));
  vec3 bot=mix(vec3(.58,.18,.30),vec3(.05,.14,.34),smoothstep(.05,.75,a));bot=mix(bot,vec3(.006,.01,.035),smoothstep(.9,2.,a));
  vec3 c=mix(bot,top,smoothstep(-.55,.40,p.y));
  float v=smoothstep(.1,1.,a);
  vec3 tint=mix(vec3(.75,.88,1.),vec3(1.,.8,.9),h2(floor(p*9.)));
  c+=tint*(streak(p,15.,.55,.80)+streak(p+3.,24.,.9,.84)*.8+streak(p+7.,40.,1.4,.88)*.55)*(.10+v)*1.15;
  float deep=smoothstep(1.7,3.1,a);
  if(deep>.01){vec2 q=p*1.35+vec2(a*.35,P.y*.02);float n=fbm(q+fbm(q*1.7+T*.02)*.9),m=fbm(q*1.9+9.);
    c+=mix(vec3(.85,.10,.55),vec3(.06,.40,.95),smoothstep(.35,.65,m))*pow(smoothstep(.34,.86,n),1.5)*deep*1.05;
    c+=vec3(1.,.75,.5)*pow(smoothstep(.56,.9,n),3.)*deep*.8;}
  float hole=smoothstep(3.95,4.5,a);if(hole>.01)c=mix(c,c*.25,hole)+throat(p,hole);
  float fast=smoothstep(1.9,3.6,a)*P.z;if(fast>.01)c+=warp(p,fast);
  c=globe(c,p,vec2(asp*.27,.17-(a-2.12)*.62),.17,vec3(.34,.35,.40),vec3(.80,.80,.84),vec3(.30,.34,.45),3.4);
  {vec2 o=vec2(-asp*.27,.14-(a-3.05)*.55);c=globe(c,p,o,.13,vec3(.62,.26,.13),vec3(.95,.66,.36),vec3(.55,.28,.15),2.4);
   vec2 r=mat2(.94,.34,-.34,.94)*(p-o);float d=length(r*vec2(1.,4.2));float front=max(step(r.y,0.),step(.13,length(p-o)));
   c=mix(c,vec3(.98,.80,.58)*(.55+.45*sin(d*190.)),smoothstep(.185,.19,d)*smoothstep(.285,.275,d)*front*.75);}
  {float r=1.45;vec2 o=vec2(0.,-1.98+.20*smoothstep(.55,1.25,a)*2.1-(max(a-1.25,0.))*.72);
   if(a>.5)c=globe(c,p,o,r,vec3(.015,.10,.34),vec3(.10,.42,.34),vec3(.18,.55,1.)*smoothstep(.5,1.,a),9.);
   vec2 lg=(p-o)*120.;float lights=step(.90,h2(floor(lg)))*smoothstep(.42,.1,length(fract(lg)-.5))*step(length(p-o),r-.02)*smoothstep(.50,.66,fbm((p-o)*6.))*smoothstep(-.2,.5,p.x);
   if(a>.5)c+=vec3(1.,.72,.35)*lights*.5;}
  float cv=smoothstep(.02,.20,a)*(1.-smoothstep(.62,1.05,a));
  if(cv>.01){for(int i=0;i<3;i++){float k=float(i);vec2 q=p*vec2(1.25+.2*k,2.5-.3*k)+vec2(k*7.3+T*.02,P.y*(.10+.09*k));
    float n=fbm(q+fbm(q*2.3)*.35),l=fbm(q+vec2(-.05,.11));float m=smoothstep(.46,.72,n);
    vec3 cc=mix(mix(vec3(.42,.16,.34),vec3(1.,.56,.50),clamp((n-l)*3.2+.55,0.,1.)),mix(vec3(.16,.24,.48),vec3(.80,.88,1.),clamp((n-l)*3.2+.5,0.,1.)),smoothstep(.15,.65,a));
    c=mix(c,cc,m*.78*cv);}}
  float gy=-.335-a*2.3;
  if(p.y<gy+.30&&a<.5){float x=p.x*11.,id=floor(x);float h=gy+.03+.17*pow(h1(id),2.)+.02*step(abs(fract(x)-.5),.22)+.05*step(abs(fract(x)-.5),.02)*step(.6,h1(id+3.));
    float in1=step(p.y,h)*step(abs(fract(x)-.5),.36+.14*h1(id+8.));
    vec2 q=vec2(fract(x)*7.,(p.y-gy)*82.);float wn=step(.55,h2(floor(q)+id*7.))*step(.25,fract(q.x))*step(.35,fract(q.y));
    c=mix(c,vec3(.025,.018,.06)+(h1(id+5.)>.5?vec3(1.,.66,.32):vec3(.3,.82,1.))*wn*.7,in1);
    c+=vec3(1.,.28,.5)*exp(-max(p.y-gy,0.)*13.)*.22;}
  c+=vec3(1.,.48,.16)*exp(-length((p-vec2(0.,-.14))*vec2(1.5,1.))*4.)*(.07+.28*E)*(1.-P.w);
  c+=vec3(1.,.36,.14)*P.w*exp(-length(p-vec2(0.,-.1))*1.9)*.95;
  return c;}`,
};
