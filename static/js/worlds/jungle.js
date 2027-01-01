// A lost temple in the jungle. P.x is how high you have climbed: 0 is the moonlit
// forest floor, 1 is sunrise over the clouds. P.y is danger. P.w hides the far temple.
export default {
  music: { bpm: 98, root: 42, chords: [[0, 7, 12, 15, 19], [0, 7, 12, 15, 22], [-4, 3, 8, 12, 15], [-2, 5, 10, 14, 17]], pluck: '0.2.4.32.1.3.20.', bass: '0..0..2.0..0..1.', drums: 'taiko', voice: 'triangle' },
  glsl: `
float ridge(float x,float s){return vn(vec2(x*1.7+s,s))*.55+vn(vec2(x*5.1+s*3.,s+2.))*.28+vn(vec2(x*15.+s,s+5.))*.12;}
float canopy(float x,float s){float i=floor(x),f=fract(x)-.5;return sqrt(max(0.,.25-f*f*.8))*(.55+.6*h1(i+s))+vn(vec2(x*7.,s))*.16;}
float frond(vec2 v,float an,float len,float bend){
  float r=length(v),t=r/len;if(t>1.)return 0.;
  float a=atan(v.y,v.x)-an;a=mod(a+3.14159,6.28318)-3.14159;a-=bend*t*t;
  float side=abs(a*r),w=.17*len*sqrt(max(0.,sin(3.14159*pow(t,.72))));
  return smoothstep(w,w-.006,side)*(1.-.75*step(.60,fract(t*15.-side*16./len))*step(.10*w,side));}
float pyramid(vec2 q){
  float s=0.;for(int i=0;i<6;i++){float k=float(i);s=max(s,step(abs(q.x),.150-k*.0215)*step(k*.0265,q.y)*step(q.y,(k+1.)*.0265));}
  return max(s,step(abs(q.x),.022)*step(.155,q.y)*step(q.y,.196)+step(abs(q.x),.030)*step(abs(q.y-.199),.005));}
vec3 world(vec2 p){
  float a=P.x,asp=R.x/R.y,dawn=smoothstep(.45,1.,a),rise=smoothstep(.12,.62,a);vec2 m=M*vec2(.03,.012);
  vec3 top=mix(mix(vec3(.006,.030,.055),vec3(.035,.045,.17),rise),vec3(.10,.25,.55),dawn);
  vec3 bot=mix(mix(vec3(.045,.27,.20),vec3(.36,.20,.38),rise),vec3(1.,.60,.27),dawn);
  vec3 c=mix(bot,top,smoothstep(-.30,.45,p.y));
  c+=stars(p+m*.2,36.,.968)*smoothstep(-.02,.28,p.y)*(1.-dawn)*.9;
  vec2 mo=vec2(-asp*.255,.275-a*.14)+m*.3;float md=length(p-mo),night=1.-smoothstep(.30,.85,a);
  c=mix(c,vec3(.86,1.,.88)*(.82+.24*fbm((p-mo)*17.)),smoothstep(.074,.071,md)*night);
  c+=vec3(.28,.85,.55)*(exp(-max(md-.07,0.)*8.)*.34+exp(-max(md-.07,0.)*2.2)*.16)*night;
  vec2 so=vec2(asp*.30,-.20+dawn*.24)+m*.3;float sd=length(p-so),sa=atan(p.y-so.y,p.x-so.x);
  c+=(vec3(1.,.90,.62)*smoothstep(.095,.085,sd)+vec3(1.,.62,.26)*(exp(-sd*3.1)*.85+exp(-sd*1.1)*.30)*(.82+.30*pow(vn(vec2(sa*7.,T*.12)),2.)))*dawn;
  float far=-.02+.26*ridge(p.x*1.1+m.x,3.)+.085*smoothstep(.16,.03,abs(p.x-asp*.36))-a*.50;
  vec3 haze=mix(bot*.72,bot*.9,dawn);
  c=mix(c,mix(haze*.52,haze*.95,smoothstep(.16,-.10,p.y-far+.1)),smoothstep(.003,-.003,p.y-far));
  float seen=(1.-P.w)*(1.-smoothstep(.05,.4,a));
  if(seen>.01){vec2 q=(p-vec2(asp*.085,-.115)-m*.5)/1.42;
    float beam=exp(-abs(q.x)*(46.-26.*q.y))*step(.19,q.y);
    c+=vec3(1.,.82,.34)*(beam*(.42+.10*sin(T*1.7))+exp(-length(q-vec2(0.,.205))*17.)*.85)*seen;
    float t=pyramid(q)*seen;
    vec3 st=mix(vec3(.035,.085,.060),vec3(.15,.23,.125),step(.55,fract(q.y*37.7)))*(.62+.9*vn(q*130.));
    st+=vec3(1.,.66,.24)*(exp(-abs(q.x)*52.)*.48+step(abs(q.x),.010)*step(.158,q.y)*1.6);
    for(int i=0;i<5;i++){float k=float(i);vec2 tq=vec2(abs(q.x)-(.135-k*.0215),q.y-(k+1.)*.0265-.004);st+=vec3(1.,.56,.16)*exp(-length(tq)*150.)*1.3*(.8+.2*sin(T*11.+k*3.));
      c+=vec3(1.,.5,.14)*exp(-length(tq)*62.)*.40*seen;}
    c=mix(c,st,t);}
  float mist=fbm(p*vec2(1.5,4.2)+vec2(T*.022,a*3.));
  c=mix(c,bot*1.15+vec3(.02,.05,.04),smoothstep(.40,.86,mist)*.62*smoothstep(.20,-.12,p.y+a*.3));
  {float fx=p.x-asp*.345-m.x,fy=p.y+a*.95;float w=.022+.009*sin(fy*9.)+.02*smoothstep(-.02,-.22,fy);
   float fall=smoothstep(w,w*.45,abs(fx))*step(-.27,fy)*smoothstep(0.,-.02,p.y-far);
   c=mix(c,vec3(.58,1.,.88)*(.42+.75*vn(vec2(fx*170.,fy*9.+T*2.6)))*(1.-.5*rise),fall*.82);
   c+=vec3(.35,.9,.75)*exp(-length(vec2(fx,fy+.25)*vec2(1.,1.9))*13.)*.38*(.75+.25*vn(vec2(fx*20.,T)));}
  for(int i=0;i<3;i++){float k=float(i);
    float hgt=-.265-.075*k+(.115+.02*k)*canopy(p.x*(6.2-1.35*k)+k*4.7+m.x*(3.+k*4.),k*7.+1.)-a*(1.05+.85*k)+.10*pow(abs(p.x)/asp*2.,2.4);
    float d=max(0.,hgt-p.y);
    vec3 leaf=mix(vec3(.030,.155,.085),vec3(.004,.022,.016),k/2.)*(.55+.9*vn(p*vec2(46.,52.)+k*9.+vec2(0.,a*40.)));
    leaf+=vec3(.25,.75,.35)*exp(-d*62.)*(.20-.05*k)*night+vec3(1.,.55,.2)*exp(-d*40.)*.18*dawn;
    c=mix(c,leaf,smoothstep(0.,.006,d));}
  if(a>.30){float s=smoothstep(.30,.70,a);for(int i=0;i<3;i++){float k=float(i);
    float n=fbm(vec2(p.x*(1.5+.5*k)+T*(.018+.012*k)+k*5.,k*3.+p.y*1.4+a*2.));
    float d=max(0.,-.56+.36*s-.105*k+.25*n-p.y);
    vec3 cl=mix(mix(vec3(.17,.15,.34),vec3(.42,.32,.52),n),mix(vec3(.80,.42,.40),vec3(1.,.90,.74),clamp(n*1.7-.25-d*.9,0.,1.)),dawn);
    c=mix(c,cl,smoothstep(0.,.075,d)*s*.92);}}
  float fr=0.;vec2 o=vec2(asp*.5+.015,-.43-a*1.9);vec2 q=vec2(abs(p.x)-o.x,p.y-o.y)+vec2(sin(T*.6+p.y*2.)*.006,0.);float sg=step(0.,p.x);
  if(a<.45){fr=max(frond(q,1.72+.10*sg,.56,.62),max(frond(q-vec2(.01,-.02),2.16-.14*sg,.58,.55),max(frond(q-vec2(0.,-.05),2.62,.48,.42),frond(q-vec2(.02,0.),1.36,.50,.55))));
    vec2 v=vec2(q.x+.03,p.y-.565-a*1.2);fr=max(fr,max(frond(v,-2.35,.40,-.35),frond(v,-1.80+.15*sg,.34,-.30)));
    c=mix(c,vec3(.006,.040,.022)+vec3(.05,.24,.10)*smoothstep(.55,.0,length(q-vec2(-.20,.28)))*(.45+.55*vn(p*60.)),fr*.97);}
  for(int i=0;i<12;i++){float k=float(i);vec2 v=p-vec2((h1(k)-.5)*asp*1.06+.05*sin(T*(.22+.2*h1(k+4.))+k*2.),(h1(k+7.)-.64)*.72+.045*sin(T*(.33+.25*h1(k+2.))+k)-a*.9);
    c+=vec3(.72,1.,.24)*(.00022/(dot(v,v)+.00006))*pow(.5+.5*sin(T*(.9+h1(k+3.))+k*4.),3.)*.20*(1.-rise);}
  c+=vec3(1.,.62,.22)*exp(-length(p*vec2(.6,.9))*3.1)*(.05+.48*E);
  c+=vec3(.95,.10,.04)*P.y*smoothstep(.2,.9,length(p*vec2(1.5/asp,1.)))*.34;
  return c;}`,
};
