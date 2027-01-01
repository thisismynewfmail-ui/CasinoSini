// A moonlit desert palace. P.x is wish mode, 0 to 1.
export default {
  music: { bpm: 92, root: 40, chords: [[0, 7, 12, 16, 19], [1, 8, 13, 17, 20], [0, 7, 12, 16, 19], [-2, 5, 10, 13, 17]], pluck: '4..32.1.3..21.0.', bass: '0..0..0.0..0....', drums: 'hand', voice: 'sawtooth' },
  glsl: `
float tower(vec2 p,float w,float h,float r){
  float body=step(abs(p.x),w)*step(p.y,h)+step(abs(p.x),w*1.25)*step(abs(p.y-h),.006);
  float t=(p.y-h)/r,hw=0.;
  if(t>0.&&t<2.05)hw=r*(t<.55?.72+.28*sin(t/.55*1.5708):pow(max(0.,1.-(t-.55)/1.5),1.55));
  float fin=step(abs(p.x),.0016)*step(h,p.y)*step(p.y,h+r*2.5);
  return clamp(body+step(abs(p.x),hw)*step(h,p.y)+fin,0.,1.);}
float arches(vec2 p,float w,float h,float n){
  vec2 q=vec2(p.x/w*n*.5,p.y*19.);vec2 i=floor(q),f=fract(q)-vec2(.5,.35);
  float a=step(abs(f.x),.2)*step(-.2,f.y)*step(f.y,.12+.2*sqrt(max(0.,1.-f.x*f.x*25.)));
  return a*step(.42,h2(i+w*91.))*step(abs(p.x),w*.86)*step(p.y,h-.02);}
vec3 world(vec2 p){
  float w=P.x,asp=R.x/R.y,y=p.y+.5;
  vec3 hi=mix(vec3(.016,.014,.085),vec3(.012,.055,.10),w),mid=mix(vec3(.19,.055,.25),vec3(.02,.20,.27),w),lo=mix(vec3(.95,.38,.17),vec3(.10,.62,.50),w);
  vec3 c=mix(lo,mid,smoothstep(.13,.43,y));c=mix(c,hi,smoothstep(.36,.95,y));
  c+=stars(p+M*.006,34.,.965)*smoothstep(.0,.35,p.y)*.85+stars(p+M*.003,70.,.985)*smoothstep(-.05,.3,p.y)*.5;
  vec2 mo=vec2(min(asp*.5-.19,.66),.275)+M*.008;float md=length(p-mo);
  float crat=fbm((p-mo)*16.+4.);
  c=mix(c,mix(vec3(1.,.93,.78),vec3(.75,1.,.93),w)*(.80+.30*crat),smoothstep(.092,.0885,md));
  c+=mix(vec3(1.,.66,.36),vec3(.3,1.,.8),w)*(exp(-max(md-.09,0.)*9.)*.30+exp(-max(md-.09,0.)*2.4)*.13);
  float cl=fbm(vec2(p.x*1.5+T*.011,p.y*6.5));c=mix(c,mix(vec3(.62,.24,.28),vec3(.10,.42,.42),w),smoothstep(.52,.82,cl)*.42*smoothstep(.42,.05,abs(p.y-.07)));
  if(w>.01){float s=0.;for(int i=0;i<3;i++){float k=float(i);float n=fbm(vec2(p.x*1.2+k*3.+T*.05,k*5.+T*.04));
    float d=p.y-(.02+.3*n+.04*k);s=exp(-max(d,0.)*6.)*smoothstep(-.03,.02,d)*(.6+.4*vn(vec2(p.x*34.+n*9.,T*.7+k)));
    c+=mix(vec3(.10,1.,.72),vec3(.72,.30,1.),k*.5)*s*.5*w;}}
  float far=-.20+.030*sin(p.x*3.1+1.)+.014*sin(p.x*7.3);
  c=mix(c,mix(vec3(.30,.10,.22),vec3(.03,.22,.24),w),smoothstep(.003,-.003,p.y-far));
  vec2 q=vec2(abs(p.x+M.x*.02)-asp*.5-.15*smoothstep(1.25,.5,asp),p.y);float sd=step(0.,p.x);
  float t=max(max(tower(q-vec2(-.085,-.30),.052,.335,.066),tower(q-vec2(-.205,-.30),.030,.235,.039)),max(tower(q-vec2(.005,-.30),.036,.43,.046),max(tower(q-vec2(-.275,-.30),.017,.325,.022),step(q.y,-.145+.008*step(.5,fract(q.x*46.)))*step(-.30,q.x))));
  vec3 wall=mix(mix(vec3(.10,.035,.13),vec3(.01,.07,.10),w),mix(vec3(.30,.10,.16),vec3(.03,.20,.22),w),smoothstep(-.35,.1,p.y)*.8+.2*sd);
  float ar=max(arches(q-vec2(-.085,-.30),.052,.335,5.),max(arches(q-vec2(-.205,-.30),.030,.235,3.),arches(q-vec2(.005,-.30),.036,.43,3.)));
  wall+=vec3(1.,.66,.24)*ar*(1.05+.15*sin(T*2.+q.x*60.));
  c=mix(c,wall,t);
  float near=-.33+.045*sin(p.x*1.9-.6+M.x*.1)+.012*sin(p.x*6.1+2.);
  float dn=near-p.y;vec3 sand=mix(mix(vec3(.50,.19,.16),vec3(.05,.27,.26),w),mix(vec3(.10,.035,.09),vec3(.01,.05,.08),w),smoothstep(0.,.17,dn));
  sand+=mix(vec3(1.,.6,.3),vec3(.3,1.,.8),w)*(exp(-dn*52.)*.30+step(.986,h2(floor(p*210.)))*pow(max(0.,sin(T*1.5+h2(floor(p*210.)+3.)*50.)),9.)*.55);
  c=mix(c,sand,smoothstep(.002,-.002,p.y-near));
  for(int i=0;i<11;i++){float k=float(i),z=.5+h1(k+20.);
    vec2 v=p-vec2((h1(k)-.5)*asp*1.15+.025*sin(T*.4+k*2.)+M.x*.012*z,fract(h1(k+9.)+T*.0125*z)*1.25-.62);
    float d=length(v*vec2(1.,.8));
    c+=mix(vec3(1.,.55,.18),vec3(.3,1.,.75),w*step(.5,h1(k+5.)))*(smoothstep(.0075*z,.003*z,d)*.9+.0011*z/(d*d+.0009))*(.8+.2*sin(T*3.+k));}
  c+=mix(vec3(1.,.56,.16),vec3(.25,1.,.75),w)*exp(-length(p*vec2(.62,.95))*3.1)*(.10+.52*E);
  return c;}`,
};
