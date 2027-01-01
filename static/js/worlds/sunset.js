// A coast road into the sunset. P.x is how far the road is turning, P.y distance driven, P.z how late it
// is (0 dusk, 1 night), P.w is 1 or more when the game draws its own road; the part above 1 lifts the camera.
export default {
  music: { bpm: 112, root: 45, chords: [[0, 7, 12, 15, 19], [-4, 3, 8, 12, 15], [3, 10, 15, 19, 22], [-2, 5, 10, 14, 17]], pluck: '0.2.3.2.4.2.3.1.', bass: '0.00.00.0.00.00.', drums: 'rock', voice: 'sawtooth' },
  glsl: `
float HY(){return .04-.07*max(0.,P.w-1.);}
float city(vec2 p,float n,float s,float lo,float hi){float x=p.x*n+s,i=floor(x),f=fract(x)-.5;float h=lo+(hi-lo)*pow(h1(i+s),1.6)+.006*step(abs(f),.1);return step(abs(f),.34+.14*h1(i+3.))*step(p.y,h);}
vec3 heavens(vec2 p){
  float n=P.z,hy=HY(),y=p.y-hy,j=max(0.,P.w-1.);
  vec3 lo=mix(vec3(1.,.52,.24),vec3(.80,.16,.52),n),mid=mix(vec3(.84,.16,.46),vec3(.27,.06,.42),n),hi=mix(vec3(.13,.04,.32),vec3(.02,.012,.09),n);
  vec3 c=mix(lo,mid,smoothstep(-.01,.20,y));c=mix(c,hi,smoothstep(.14,.60,y));
  c+=stars(p+M*.004,40.,.972)*smoothstep(.16,.5,y)*(.35+.65*n)+stars(p+M*.002,76.,.986)*smoothstep(.2,.5,y)*.5;
  float cl=fbm(vec2(p.x*1.25+T*.008-P.x*.3,y*9.+2.)),cl2=fbm(vec2(p.x*2.6-T*.006,y*17.));
  c=mix(c,mix(vec3(1.,.70,.42),vec3(.62,.20,.62),smoothstep(.0,.36,y)),smoothstep(.50,.78,cl*.7+cl2*.34)*smoothstep(.44,.04,y)*.62*(1.-n*.45));
  vec2 so=vec2(-.02-P.x*.34,hy+.175-.05*n);float r=.205*(1.+.42*j),d=length(p-so),k=(so.y+r-p.y)/(2.*r);
  float bar=fract((p.y-hy)*23.);float slit=smoothstep(.0,.03,bar-(k-.30)*.92);
  vec3 sun=mix(vec3(1.34,1.06,.44),mix(vec3(1.20,.46,.36),vec3(1.10,.17,.64),smoothstep(.45,1.,k)),smoothstep(.12,.72,k));
  c+=vec3(1.,.42,.30)*(exp(-max(d-r,0.)*5.)*.50+exp(-max(d-r,0.)*17.)*.35)*(1.-n*.35);
  c=mix(c,sun,smoothstep(r,r-.004,d)*slit*step(0.,y));
  vec2 q=vec2(p.x-P.x*.22,y);
  float a=city(q,15.,3.,-.01,.066)*smoothstep(.02,.30,q.x);
  c=mix(c,mix(vec3(.50,.10,.38),vec3(.16,.04,.27),n),a);
  float b=city(q+vec2(.02,0.),9.,11.,-.01,.115)*smoothstep(.10,.44,q.x);vec2 w=vec2((q.x+.02)*230.,q.y*190.);
  c=mix(c,mix(vec3(.20,.04,.24),vec3(.06,.02,.14),n)+mix(vec3(1.,.74,.38),vec3(.4,.9,1.),step(.6,h2(floor(w)+9.)))*step(.62,h2(floor(w)))*step(.3,fract(w.x))*step(.35,fract(w.y))*(.45+.5*n),b);
  float ml=.085*smoothstep(-.20,-.95,q.x)*(.6+.5*vn(vec2(q.x*5.,3.)))+.008*vn(vec2(q.x*26.,1.));c=mix(c,mix(vec3(.36,.07,.34),vec3(.10,.03,.20),n),smoothstep(.002,-.002,y-ml)*smoothstep(-.18,-.26,q.x));
  return c;}
float frond(vec2 v,float L){float s=0.;for(int i=0;i<8;i++){float a=-.45+float(i)*.57+.05*sin(T*1.1+float(i));vec2 d=vec2(cos(a),sin(a));float t=clamp(dot(v,d)/L,0.,1.);t=clamp(dot(v+vec2(0.,.75*t*t*L),d)/L,0.,1.);
  vec2 q=v-d*t*L+vec2(0.,.75*t*t*L);s=max(s,step(length(q),L*.085*(1.-t*.8)*(.55+.45*step(.4,fract(t*13.)))+.0012));}return s;}
float palm(vec2 p,vec2 o,float h,float lean){vec2 v=p-o;float t=clamp(v.y/h,0.,1.);float x=lean*t*t+.006*sin(T*.9+o.x*9.)*t;
  float s=step(abs(v.x-x),h*(.026-.012*t)*(.86+.14*step(.5,fract(v.y/h*17.))))*step(0.,v.y)*step(v.y,h);return max(s,frond(v-vec2(x,h),h*.46));}
vec3 world(vec2 p){
  float hy=HY(),y=p.y-hy;vec3 c;
  if(y>0.)c=heavens(p);
  else{float d=-y,z=.10/(d+.008);
    float w=vn(vec2(p.x*z*9.+T*.3,z*13.+T*.8)),w2=vn(vec2(p.x*z*23.-T*.5,z*31.));
    c=heavens(vec2(p.x+(w-.5)*.07*min(1.,d*9.)+(w2-.5)*.05*d,hy+d*1.02+(w-.5)*.09*d*3.))*mix(.80,.16,smoothstep(0.,.36,d));
    c=mix(c,vec3(.05,.02,.17),smoothstep(.02,.55,d)*.66);
    float gl=smoothstep(.60,.84,w*.6+w2*.5)*exp(-abs(p.x+.02+P.x*.34)/(.05+d*.55)*1.3);c+=mix(vec3(1.,.66,.36),vec3(1.,.30,.62),P.z*.7)*gl*1.5;
    if(P.w<.5){float Z=3.1/(d+.001),X=p.x*Z+1.1*sin(Z*.02+P.y*.004)*min(1.,Z*.02),S=Z+P.y+T*26.;
      float land=smoothstep(4.9,5.0,X);vec3 g=mix(vec3(.20,.05,.24),vec3(.07,.02,.12),smoothstep(.0,.3,d))*(.8+.2*step(.5,fract(S/14.)));
      c=mix(c,g,land);
      float road=step(abs(X),4.9);vec3 as=mix(vec3(.36,.13,.34),vec3(.085,.035,.15),smoothstep(0.,.22,d));as+=vec3(1.,.45,.40)*exp(-abs(p.x+.02)/(.02+d*.5)*1.2)*.34*(1.-smoothstep(0.,.5,d));
      as+=vec3(1.,.86,.94)*step(abs(abs(X)-1.5),.07)*step(fract(S/11.),.42)*.85;
      c=mix(c,as,road);float e=abs(abs(X)-4.55);c+=(X<0.?vec3(.15,.85,1.):vec3(1.,.28,.80))*(smoothstep(.10,.05,e)*.95+exp(-e*5.)*.30)*step(abs(X),6.)*exp(-Z*.006);}}
  if(P.w<.5){float s=palm(p,vec2(.74,-.30),.52,-.10);s=max(s,palm(p,vec2(.55,-.10),.28,-.05));s=max(s,palm(p,vec2(-.84,-.34),.60,.13));s=max(s,palm(p,vec2(.43,-.03),.15,-.02));
    c=mix(c,vec3(.055,.012,.09)+vec3(.55,.12,.25)*smoothstep(-.1,.4,p.y)*.25,s);}
  c+=vec3(1.,.35,.45)*E*.16*exp(-length(p*vec2(.7,1.2))*2.2);
  return c;}`,
};
