// A velvet stage with footlights. P.y is 1 in the game, which brings its own wheel; at 0 one stands on the stage.
export default {
  music: { bpm: 120, root: 41, chords: [[0, 7, 12, 16, 21], [-3, 4, 9, 12, 16], [2, 9, 14, 17, 21], [-5, 7, 11, 14, 17]], pluck: '0..2..4..2..3.1.', bass: '0...2...0...1...', drums: 'swing', voice: 'triangle' },
  glsl: `
vec3 world(vec2 p){
  float asp=R.x/R.y,ax=abs(p.x);
  float sway=.006*sin(T*.5+p.y*4.);
  float u=ax+sway+.05*p.y*ax;
  float fold=sin(u*58.+sin(p.y*2.4+ax*5.)*1.1)*.5+.5;float f2=sin(u*23.+1.3)*.5+.5;
  float shade=.16+.84*pow(fold,1.25)*(.50+.50*f2);
  float open=smoothstep(.40+.07*sin(p.y*2.2+1.4),.47+.07*sin(p.y*2.2+1.4),ax);
  vec3 cur=mix(vec3(.25,.010,.045),vec3(.80,.055,.10),shade)*shade;
  cur+=vec3(1.,.42,.34)*pow(fold,13.)*.13;
  cur*=.38+.62*smoothstep(.62,-.10,abs(p.y-.02))+.35*E;
  vec3 back=vec3(.060,.010,.035)+vec3(.62,.13,.16)*exp(-length(p*vec2(.9,1.))*2.6)*(.42+.6*E);
  float bf=sin(p.x*34.)*.5+.5;back*=.6+.4*pow(bf,1.5);
  vec3 c=mix(back,cur,open);
  for(int i=0;i<4;i++){float k=float(i);float o=(k-1.5)*.52;vec2 v=p-vec2(o,.66);
    float an=atan(v.x,-v.y)-(-o*.62+.27*sin(T*(.22+.05*k)+k*2.1)*(1.+E));
    float be=exp(-an*an*150.)*smoothstep(1.5,.1,length(v))*(.75+.25*vn(p*9.+vec2(T*.15,T*.1)));
    vec3 bc=k<.5?vec3(1.,.80,.45):k<1.5?vec3(1.,.35,.55):k<2.5?vec3(.45,.75,1.):vec3(1.,.80,.45);
    c+=bc*be*(.25+.38*E);}
  float fl=-.37;
  if(p.y<fl){float d=fl-p.y;float z=.12/(d+.05);float pl=step(.035,abs(fract(p.x*z*3.6)-.5)*.5);
    float gr=.75+.25*vn(vec2(p.x*z*40.,z*9.));
    vec3 wood=vec3(.27,.095,.045)*gr*(.55+.45*pl)*smoothstep(-.02,.20,d);
    wood+=vec3(1.,.62,.32)*exp(-length((p-vec2(0.,-.45))*vec2(1.5,7.))*2.1)*(.42+.55*E);
    c=mix(c,wood,.96);c+=vec3(1.,.66,.25)*exp(-d*150.)*.55;
    for(int i=0;i<15;i++){float k=float(i)-7.;vec2 v=p-vec2(k*.145,fl-.012);
      c+=vec3(1.,.80,.46)*(smoothstep(.0085,.005,length(v))*.95+.00028/(dot(v,v)+.0006))*(.65+.35*E);}}
  if(P.y<.5){vec2 q=p-vec2(0.,.005);float l=length(q),r=.285;
    float st=max(abs(q.x)-.035-.22*(-q.y-.0),q.y);if(st<0.&&q.y>-.40)c=mix(vec3(.16,.03,.07),vec3(1.,.72,.30),smoothstep(-.014,-.006,st))*.9;
    c+=vec3(1.,.60,.26)*exp(-max(l-r,0.)*9.)*.34*step(r,l);
    if(l<r*1.14){float a=(atan(q.y,q.x)+T*.32)/6.28318*20.,id=floor(a),f=fract(a),m=mod(id,10.);
      vec3 w=mod(id,2.)<.5?vec3(.15,.08,.26):m<2.?vec3(1.,.74,.20):m<4.?vec3(.25,.48,1.):m<6.?vec3(1.,.25,.56):m<8.?vec3(.20,.86,.52):vec3(.62,.34,1.);
      w*=mix(.22,1.,smoothstep(.08,.24,l))*(.72+.5*smoothstep(-.3,.35,q.y-q.x*.5));
      w=mix(vec3(1.,.80,.40),w,smoothstep(.0012,.0030,min(f,1.-f)*l*.314));
      vec3 au=mix(vec3(.42,.20,.03),vec3(1.,.88,.52),.5+.5*sin(atan(q.y,q.x)*2.+.6));
      w=mix(w,au,smoothstep(r*.975,r*.985,l));w=mix(w,vec3(.27,.02,.08),smoothstep(r*1.01,r*1.02,l));
      float b=atan(q.y,q.x)/6.28318*36.,bi=floor(b);vec2 bp=vec2((fract(b)-.5)*l*.1745,l-r*1.062);float run=.45+.55*step(.5,fract(bi*.5+floor(T*1.6)*.5));
      w+=vec3(1.,.80,.46)*(smoothstep(.0072,.004,length(bp))+.5*exp(-dot(bp,bp)*9000.))*run;
      w=mix(w,au,smoothstep(r*1.10,r*1.11,l));
      w=mix(w,au,smoothstep(.052,.050,l));w=mix(w,mix(vec3(1.,.55,.65),vec3(.55,.02,.14),smoothstep(0.,.04,length(q-vec2(-.010,.012)))),smoothstep(.038,.036,l));
      c=mix(c,w,smoothstep(r*1.14,r*1.13,l));}
    vec2 n=q-vec2(0.,r*1.16);float fl2=max(abs(n.x)-.024*clamp((n.y+.075)/.085,0.,1.),abs(n.y+.030)-.045);c=mix(c,mix(vec3(1.,.30,.42),vec3(.62,.02,.12),smoothstep(-.018,.018,n.x)),smoothstep(.0015,-.0015,fl2));}
  float a2=fract(p.x*1.55+.5)-.5,sc=.455-.105*cos(a2*3.14159);
  if(p.y>sc){float d=p.y-sc;float fo=cos(atan(a2*.95,.62-p.y)*26.+d*10.)*.5+.5;fo=mix(fo,cos(d*88.*(.6+abs(a2)))*.5+.5,.45);
    c=mix(vec3(.20,.008,.035),vec3(.86,.06,.11),fo)*(.30+.70*fo)*(.62+.45*E+.35*smoothstep(.0,.16,d));
    c+=vec3(1.,.74,.28)*smoothstep(.016,.011,d)*(.60+.40*step(.35,fract(p.x*80.)));
    c+=vec3(1.,.74,.28)*smoothstep(.022,.012,length(vec2((.5-abs(a2))/1.55,p.y-.452)))*.9;}
  else c*=1.-.45*exp(-(sc-p.y)*26.);
  for(int i=0;i<12;i++){float k=float(i);vec2 v=p-vec2((h1(k)-.5)*asp*1.05,(h1(k+5.)-.35)*.8+.018*sin(T*.3+k));
    float r=.014+.030*h1(k+9.),d=length(v);
    c+=(h1(k+3.)>.5?vec3(1.,.66,.28):vec3(1.,.30,.42))*smoothstep(r,r*.82,d)*(.035+.05*E)*(.7+.3*sin(T*.8+k*3.));}
  return c;}`,
};
