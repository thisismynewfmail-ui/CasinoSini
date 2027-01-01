// The corridor to the vault. P.x is the alarm, 0 to 1. P.y is how far inside The Vault we are.
export default {
  music: { bpm: 104, root: 40, chords: [[0, 7, 12, 15, 19], [-4, 3, 8, 12, 17], [0, 7, 12, 14, 19], [1, 8, 13, 17, 20]], pluck: '0.0.3.0.2.0.4.1.', bass: '0.00..0.0.00..1.', drums: 'synth', voice: 'square' },
  glsl: `
float seg(vec2 p,vec2 a,vec2 b){vec2 u=p-a,v=b-a;return length(u-v*clamp(dot(u,v)/dot(v,v),0.,1.));}
// The far wall and its door, in metres from the middle
vec3 door(vec2 w,vec3 ne,float gold){
  float r=length(w),a=atan(w.y,w.x);
  vec2 g=abs(fract(w*vec2(2.6,3.2))-.5);
  vec3 c=vec3(.030,.045,.095)*(.6+.9*step(.03,min(.5-g.x,.5-g.y)));
  c+=ne*exp(-abs(r-.55)*16.)*.55;
  if(r<.56){
    float br=.5+.5*cos(a*2.-.9),sh=.5+.5*cos(a*4.+1.7);
    vec3 st=mix(vec3(.070,.085,.15),vec3(.52,.60,.80),pow(br,3.)*.75+.12*sh);
    c=st*(.75+.25*sin(r*150.));
    float k=(floor(a/6.2832*16.+.5))/16.*6.2832;float bo=length(w-.485*vec2(cos(k),sin(k)));
    c=mix(c,vec3(.75,.82,1.)*(.4+.6*br),smoothstep(.026,.020,bo));
    c*=.35+.65*smoothstep(.0,.010,abs(r-.43));
    float t=a+T*.16,sp=abs(fract(t/6.2832*5.)-.5)/5.*6.2832*r;
    float arm=smoothstep(.026,.018,sp)*step(r,.34);
    c=mix(c,vec3(.80,.86,1.)*(.35+.65*br),max(arm,smoothstep(.085,.078,r)));
    float kn=floor(t/6.2832*5.)+.5;vec2 kp=.34*vec2(cos(kn*1.25664-T*.16),sin(kn*1.25664-T*.16));
    c=mix(c,vec3(1.,.24,.58)*(1.1),smoothstep(.040,.033,length(w-kp)));
    c+=ne*(smoothstep(.012,.0,abs(r-.395))*1.3+exp(-abs(r-.395)*34.)*.35)+ne*smoothstep(.034,.026,r)*1.2;
  }
  if(gold>.01){                                     // open: a round doorway full of light
    float ray=.5+.5*sin(a*11.+T*.5)*sin(a*7.-T*.34);
    vec3 in1=mix(vec3(.42,.17,.03),vec3(1.,.78,.34),exp(-r*2.2))+vec3(1.,.90,.62)*exp(-r*6.5)*1.2+vec3(1.,.74,.30)*ray*.34*smoothstep(.56,.1,r);
    c=mix(c,in1,gold*smoothstep(.535,.52,r));c+=vec3(1.,.72,.26)*gold*(smoothstep(.02,.0,abs(r-.545))*1.2+exp(-max(r-.54,0.)*4.5)*(.16+.22*ray));}
  return c;}
vec3 world(vec2 p){
  float al=P.x,go=P.y;
  const float W=1.22,H=.60,Z=2.35;
  vec2 q=p-vec2(0.,.055)+M*vec2(.022,.012);
  float tx=W/max(abs(q.x),.001),ty=H/max(abs(q.y),.001),t=min(min(tx,ty),Z);
  vec3 h=vec3(q*t,t),red=vec3(1.,.13,.12),au=vec3(1.,.70,.22);
  vec3 pk=vec3(1.,.22,.60),ne=mix(mix(mix(vec3(.13,.86,1.),vec3(.72,.34,1.),smoothstep(0.,.35,al)),mix(pk,red,smoothstep(.55,1.,al)),smoothstep(.25,.6,al)),au,go),n2=mix(mix(pk,red,al),au,go);
  float sweep=pow(.5+.5*sin(T*4.6+h.z*2.2+step(0.,q.x)*3.1),4.)*al;
  vec3 c;
  if(t==Z)c=door(h.xy,ne,go);
  else if(tx<ty){                                   // deposit boxes, or stacked bars inside
    vec2 u=vec2(h.z*5.4,h.y*8.2),i=floor(u),f=fract(u);float s=h2(i+step(0.,q.x)*40.);
    float e=min(min(f.x,1.-f.x)*1.15,min(f.y,1.-f.y));float pl=smoothstep(.03,.10,e);
    vec3 box=mix(vec3(.010,.014,.035),vec3(.060,.085,.17)*(.55+.9*s),pl);
    box+=vec3(.35,.45,.70)*smoothstep(.10,.05,abs(f.y-.90))*pl*.28;
    box=mix(box,vec3(.01),smoothstep(.10,.07,length((f-vec2(.5,.48))*vec2(1.,.8)))*.8);
    float on=step(.62,s)*(.55+.45*sin(T*(1.+3.*s)+s*50.));
    box+=mix(ne,n2,step(.82,s))*on*smoothstep(.055,.03,length((f-vec2(.84,.22))*vec2(1.,.8)))*1.5;
    vec2 b=vec2(h.z*4.2+.5*mod(floor(h.y*12.),2.),h.y*12.);vec2 bf=fract(b);float bs=h2(floor(b)+7.);
    vec3 bar=mix(vec3(.22,.08,.01),vec3(1.,.70,.20)*(.45+.55*bs),smoothstep(.0,.16,min(min(bf.x,1.-bf.x)*1.6,min(bf.y,1.-bf.y))));
    bar+=vec3(1.,.93,.66)*smoothstep(.30,.10,abs(bf.y-.72))*.25+vec3(1.,.95,.7)*step(.90,bs)*pow(max(0.,sin(T*1.6+bs*90.)),10.);
    c=mix(box,bar*.8,go);
    c+=ne*exp(-abs(h.y-.47)*34.)*.95+n2*exp(-abs(h.y+.50)*40.)*.75;
    c+=ne*(.05+.10*exp(-abs(h.y-.47)*5.))+red*sweep*.34;
  }else if(q.y>0.){                                 // ceiling lights
    float b=abs(fract(h.z*1.7)-.5);
    c=vec3(.016,.022,.050)*(1.+step(.47,abs(fract(h.x*3.)-.5)));
    c+=mix(vec3(.55,.85,1.),ne,.35+.65*max(al,go))*smoothstep(.13,.09,b)*step(abs(h.x),.34)*(1.15-.55*al*step(.5,fract(T*1.1)));
    c+=ne*exp(-b*9.)*.09;
  }else{                                            // the floor is a dark mirror
    vec2 g=abs(fract(h.xz*vec2(2.4,2.4))-.5);float ln=smoothstep(.485,.5,max(g.x,g.y));
    float rp=(vn(vec2(h.x*14.,h.z*22.))-.5)*.030;
    vec2 w=vec2((q.x+rp)*Z,-2.*H-q.y*Z);
    c=vec3(.010,.013,.030)+door(w*vec2(1.,.92),ne,go)*.42*smoothstep(.0,.25,w.y+H+.9);
    float ex=W-abs(h.x);c+=n2*exp(-ex*9.)*.30+ne*ln*.10;
    float fb=h2(floor(h.xz*vec2(9.,18.)));c=mix(c,c*1.5+au*(.10+.30*fb)*(.35+.9*exp(-abs(h.x)*1.5))+vec3(1.,.9,.6)*step(.93,fb)*pow(max(0.,sin(T*1.3+fb*80.)),8.),go*.85);
    c+=red*sweep*.18;
  }
  c=mix(c,mix(vec3(.030,.075,.15),vec3(.22,.02,.03),al)*(1.-go)+vec3(.34,.18,.04)*go,1.-exp(-(t-.75)*.20));
  for(int i=0;i<5;i++){float k=float(i),z=.82+k*.30;                     // tripwires
    vec2 a=vec2(-W,.40*sin(T*(.31+.06*k)+k*2.1))/z,b=vec2(W,.40*sin(T*(.26+.07*k)+k*1.3+1.4))/z;
    float d=seg(q,a,b);vec3 bc=mix(vec3(1.,.16,.34),red,al);
    c+=bc*(smoothstep(.0030,.0008,d)*.95+.00075/(d+.0042)+exp(-d*30.)*.060*(1.+al))*(.62+.38*vn(vec2(q.x*5.+T*.4,k*7.)))*(1.-go);}
  float sm=fbm(p*vec2(1.5,3.2)+vec2(T*.045,-T*.02));
  c+=mix(ne,au,go)*pow(sm,3.)*(.11+.10*al);
  for(int i=0;i<6;i++){float k=float(i);vec2 v=p-vec2((h1(k)-.5)*1.7,fract(h1(k+4.)-T*.02*(1.+h1(k)))-.5);c+=au*go*.0006/(dot(v,v)+.0004)*(.6+.4*sin(T*2.+k*3.));}
  return c*(1.+.45*E);}`,
};
