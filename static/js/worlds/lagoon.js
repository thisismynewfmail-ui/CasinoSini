// A moonlit bay with a galleon at anchor. P: storm 0..1; the ship (0 at anchor, 1 out
// of sight, 1..2 fading back in); gun flash; curse.
export default {
  music: { bpm: 104, root: 38, chords: [[0, 7, 12, 15, 19], [-2, 5, 10, 14, 17], [0, 7, 12, 15, 22], [-5, 2, 7, 10, 14]], pluck: '0.24.2.13.42.1.0', bass: '0.....0.1.....0.', drums: 'hand', voice: 'sawtooth' },
  glsl: `
float frond(vec2 v,float an,float len,float bend){
  float r=length(v),t=r/len;if(t>1.)return 0.;
  float a=atan(v.y,v.x)-an;a=mod(a+3.14159,6.28318)-3.14159;a-=bend*t*t;
  float side=abs(a*r),w=.17*len*sqrt(max(0.,sin(3.14159*pow(t,.7))));
  return smoothstep(w,w-.005,side)*(1.-.8*step(.52,fract(t*17.-side*20./len))*step(.10*w,side));}
float palm(vec2 p,vec2 o,float h,float lean,float sway){
  vec2 v=p-o;float t=clamp(v.y/h,0.,1.);float x=v.x-lean*t*t;
  float m=step(abs(x),mix(.0125,.0065,t)*(1.+.14*sin(v.y*190.)))*step(0.,v.y)*step(v.y,h);
  vec2 c=v-vec2(lean,h);for(int i=0;i<7;i++){float k=float(i),n=mod(k,3.),l=step(3.,k);float an=k>5.5?1.22:mix(-.34+n*.60,3.48-n*.60,l);m=max(m,frond(c,an+sway*sin(k*2.+1.),k>5.5?.17:.245+.035*sin(k*5.),k>5.5?.75:mix(-1.15,1.15,l)));}
  return m;}
// colour in rgb, cover in a
vec4 ship(vec2 q){
  vec4 o=vec4(0.);float x=q.x,y=q.y;
  float moon=.60+.40*smoothstep(.16,-.18,x);
  for(int i=0;i<3;i++){float k=float(i),mx=k<1.?-.098:k<2.?.006:.104,mh=k<1.?.300:k<2.?.365:.265;
    float ma=step(abs(x-mx),.0034)*step(.03,y)*step(y,mh);if(ma>0.)o=vec4(vec3(.10,.055,.035),1.);
    for(int j=0;j<3;j++){float n=float(j);float yb=mh*(.30+.225*n),yt=yb+mh*.205,t=(y-yb)/(yt-yb);
      float w=mix(.060,.043,(n+clamp(t,0.,1.))/3.)*(k==1.?1.14:1.);float u=(x-mx)/w;
      float bt=.20*(1.-u*u);
      if(t>bt&&t<1.&&abs(u)<1.-.05*sin(t*3.14)){float bil=.52+.48*sin((u*.5+.5)*3.14159)*(.6+.4*t);
        vec3 s=mix(vec3(.18,.30,.38),vec3(.93,.96,.86),bil*moon);s*=.90+.10*step(.07,fract(u*2.5+.5));
        o=vec4(s*(1.-.35*step(.94,t)),1.);}}}
  {vec2 f=q-vec2(.0094,.365);float wv=sin(f.x*58.-T*6.)*.0035*f.x*20.;f.y-=wv;if(f.x>0.&&f.x<.064&&abs(f.y+.012)<.0185){o=vec4(vec3(.018),1.);if(length((f-vec2(.030,-.010))*vec2(1.,.9))<.0085||abs(length(f-vec2(.030,-.012))-.0125)<.0016)o.rgb=vec3(.9);}}
  float rg=min(abs(y-(.365-abs(x-.006)*1.62)),abs(y-(.300-(x+.098)*-2.4))+step(-.098,x));
  if(rg<.0012&&y>.06&&y<.36&&abs(x)<.20)o=mix(o,vec4(.10,.09,.10,1.),.75*(1.-o.a));
  float tp=.064+.042*smoothstep(.06,.185,-x)+.030*smoothstep(.09,.19,x),hw=.168+.26*y*step(0.,-x)+.14*y;
  if(y>-.012&&y<tp&&abs(x)<hw){
    float pl=.72+.28*step(.16,fract(y*74.));vec3 h=vec3(.30,.140,.062)*pl*(.45+.75*moon)*(.55+5.*max(y,0.));
    h=mix(h,vec3(1.,.72,.28)*(.55+.55*moon),step(abs(y-.050),.0036)+step(tp-.0068,y));
    vec2 w=vec2(fract(x*23.)-.5,(y-.026)*23.);
    if(abs(x)<.145&&abs(w.x)<.27&&abs(w.y)<.25)h=mix(vec3(.03),vec3(1.,.66,.25),.50+.25*sin(T*2.+floor(x*23.)*4.));
    if(x<-.118&&y>.072){vec2 g=vec2(fract(x*46.)-.5,(y-.086)*46.);if(abs(g.x)<.34&&abs(g.y)<.34)h=vec3(1.,.78,.36)*1.25;}
    o=vec4(h,1.);}
  float bs=step(abs(y-(.096+(x-.20)*.62)),.0042)*step(.185,x)*step(x,.285);if(bs>0.)o=vec4(vec3(.16,.085,.045),1.);
  return o;}
vec3 sky(vec2 p,float hz,vec2 mo,float mr,float st,float fl){
  float y=p.y-hz;
  vec3 c=mix(mix(vec3(.045,.27,.34),vec3(.05,.12,.16),st),mix(vec3(.008,.022,.085),vec3(.010,.016,.035),st),smoothstep(0.,.44,y));
  c+=stars(p,40.,.962)*smoothstep(.02,.22,y)*(1.-st)*.95;
  float d=length(p-mo);c=mix(c,vec3(1.,.97,.86)*(.80+.28*fbm((p-mo)*14.+3.)),smoothstep(mr,mr-.0035,d)*(1.-st*.55));
  c+=vec3(.55,.88,.90)*(exp(-max(d-mr,0.)*7.)*.34+exp(-max(d-mr,0.)*1.9)*.15)*(1.-st*.5);
  float n=fbm(vec2(p.x*1.25+T*(.010+.05*st),y*(5.2-1.6*st)+1.)+st*3.);
  c=mix(c,mix(vec3(.13,.30,.37),vec3(.055,.080,.105),st)+vec3(.55,.75,.72)*exp(-d*3.2)*.5*(1.-st*.6)+vec3(.55,.70,.95)*fl,smoothstep(.50-.16*st,.82,n)*(.60+.36*st)*smoothstep(.0,.10,y));
  return c;}
vec3 world(vec2 p){
  float asp=R.x/R.y,tall=smoothstep(1.15,.75,asp),st=P.x,hz=mix(.055,.240,tall);p.x+=M.x*.006;
  float slot=floor(T*.55),fl=step(.72,h1(slot))*exp(-fract(T*.55)*5.)*smoothstep(.55,1.,st);
  vec2 mo=vec2(mix(-asp*.262,.0,tall),mix(.325,.425,tall));
  float mr=mix(.083,.043,tall),away=P.y>1.?0.:P.y,seen=P.y>1.?P.y-1.:1.-smoothstep(.82,1.,P.y),sc=mix(1.06,.50,tall);
  vec2 so=vec2(mix(asp*.365,.095,tall)+away*away*.9,hz-.018*sc+.0045*sin(T*(.9+st))*(1.+2.2*st));
  float ro=(.016+.05*st)*sin(T*(.75+.4*st)),rc=cos(ro),rs=sin(ro);mat2 rm=mat2(rc,-rs,rs,rc);
  vec3 c;
  if(p.y>hz){c=sky(p,hz,mo,mr,st,fl);
    float is=hz+.030+.085*vn(vec2(p.x*3.4+3.,1.))*smoothstep(.05,.5,abs(p.x-mo.x))+.018*vn(vec2(p.x*21.,4.));
    c=mix(c,vec3(.020,.080,.105)*(1.-.4*st)+vec3(.3,.45,.6)*fl*.3,smoothstep(.002,-.002,p.y-is)*.94);}
  else{float d=hz-p.y,z=1./(d+.035),chop=1.+1.5*st;
    float w1=vn(vec2(p.x*z*1.5+T*.22,z*5.2-T*.55*chop)),w2=vn(vec2(p.x*z*4.3-T*.3,z*13.+T*.8));
    vec2 q=vec2(p.x+(w1-.5)*.05*chop*(.3+d),hz+d*.9+(w2-.5)*.05);
    c=sky(q,hz,mo,mr,st,fl)*vec3(.34,.50,.54)*(1.-.35*smoothstep(0.,.5,d));c+=vec3(.003,.045,.055);
    float gl=exp(-abs(p.x-mo.x)*(9.-7.*min(d*1.6,.8)))*step(.60-.22*d,w1*.55+w2*.45);c+=vec3(.95,.98,.82)*gl*(.75-.4*st)*(1.-d*.6);
    float cr=smoothstep(.62,.90,w1*.6+w2*.45)*smoothstep(.03,.30,d);c+=vec3(.14,1.,.90)*cr*(.30+.20*sin(T*.7+p.x*5.))*(.8+.5*E);
    c+=vec3(.7,.9,.95)*smoothstep(.66,.88,w1)*st*.35;
    vec2 r=(vec2(q.x,2.*(hz-.006)-p.y+(w2-.5)*.035)-so)/sc;if(abs(r.x)<.30&&r.y<.42&&r.y>-.02){vec4 s=ship(rm*r);c=mix(c,s.rgb*vec3(.30,.48,.52),s.a*.62*seen*smoothstep(.42,.05,d));}
    c+=vec3(1.,.62,.22)*exp(-abs(p.x-so.x+.10*sc)*34./sc)*exp(-d*9.)*step(.42,w2)*.65*seen;}
  vec2 q=rm*((p-so)/sc);
  if(abs(q.x)<.30&&q.y<.42&&q.y>-.03){vec4 s=ship(q);c=mix(c,s.rgb*(1.-.35*st)+vec3(.4,.5,.6)*fl*s.a*.4,s.a*seen);}
  c+=vec3(1.,.66,.26)*(exp(-length(q-vec2(-.178,.128))*62.)*1.1+exp(-length(q-vec2(-.178,.128))*15.)*.20)*seen;
  if(P.z>.01)for(int i=0;i<5;i++){float k=float(i);vec2 g=q-vec2(-.11+k*.052,.030);float on=P.z*(.55+.45*sin(k*7.+T*17.));c+=(vec3(1.,.70,.28)*exp(-length(g*vec2(1.,1.5))*46.)*2.1+vec3(.9,.55,.34)*exp(-length(g-vec2(0.,-.02))*13.)*.35)*on*seen;}
  float bx=abs(p.x)/asp*2.,shore=-.372-.05*tall+.125*pow(bx,3.)*(1.-tall)+.016*sin(p.x*7.+T*.45)+.010*sin(p.x*17.-T*.7);
  float s=shore-p.y;
  if(s>-.05){float foam=smoothstep(.016,.0,abs(s+.006+.010*vn(vec2(p.x*32.,T*.8))))+.55*smoothstep(.010,0.,abs(s+.030+.012*vn(vec2(p.x*20.+4.,T*.6))));
    vec3 sand=mix(vec3(.10,.16,.17),vec3(.34,.29,.22),smoothstep(0.,.07,s))*(.70+.45*vn(p*vec2(38.,90.))+.20*h2(floor(p*260.)));
    c=mix(c,sand,smoothstep(0.,.004,s));c+=vec3(.20,1.,.92)*foam*(.50+.5*E);}
  float sw=.05*sin(T*.7)+.14*st*sin(T*1.9);
  if(tall<.6){float pa=max(palm(p,vec2(-asp*.5+.075,-.43),.66,.120+sw*.3,sw),palm(p,vec2(-asp*.5-.01,-.45),.46,.09+sw*.3,sw+.1));
    pa=max(pa,palm(p,vec2(asp*.5-.02,-.45),.40,-.10+sw*.3,sw));
    c=mix(c,vec3(.004,.022,.030)+vec3(.02,.12,.12)*smoothstep(.1,.5,p.y)*.6,pa*.97);}
  if(st>.02){vec2 r=p;r.x+=r.y*.22;r=r*vec2(64.,2.3);r.y+=T*4.6+h1(floor(r.x))*9.;
    c+=vec3(.55,.80,.9)*smoothstep(0.,.05,fract(r.y))*smoothstep(.20,.05,fract(r.y))*step(.52,h2(floor(r)))*smoothstep(.45,0.,abs(fract(r.x)-.5))*.16*st;}
  float lum=dot(c,vec3(.3,.5,.2));c=mix(c,vec3(.10,1.,.52)*lum*1.35+vec3(0.,.035,.018),P.w*.66);
  c+=vec3(.25,.95,.88)*exp(-length(p*vec2(.6,1.))*3.2)*.30*E;
  return c;}`,
};
