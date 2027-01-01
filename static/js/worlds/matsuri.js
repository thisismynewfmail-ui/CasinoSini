// A summer festival by the water. P.x is how busy the fireworks are, 0 to 1, P.y a flash of light.
export default {
  music: { bpm: 126, root: 50, chords: [[0, 7, 12, 13, 17], [-4, 3, 8, 12, 15], [-2, 5, 10, 15, 17], [0, 7, 12, 17, 19]], pluck: '4.32.4.1.23.0.1.', bass: '0..0..0...0.0...', drums: 'taiko', voice: 'triangle' },
  glsl: `
vec3 dye(float k){return k<.25?vec3(1.,.36,.30):k<.5?vec3(1.,.78,.34):k<.75?vec3(.42,.78,1.):vec3(1.,.42,.80);}
vec3 works(vec2 p,float asp){
  vec3 c=vec3(0.);
  for(int i=0;i<4;i++){float k=float(i),t=T*(.19+.035*k)+k*.37,id=floor(t),f=fract(t);
    if(h1(id*7.+k*31.)>.46+.54*P.x)continue;
    vec2 o=vec2((h1(id+k*3.)-.5)*asp*.92,.13+.27*h1(id*3.+k));vec3 col=dye(h1(id*5.+k));
    if(f<.2){vec2 r=p-vec2(o.x+.006*sin(f*70.),mix(-.16,o.y,1.-pow(1.-f/.2,2.)));c+=vec3(1.,.80,.5)*(exp(-length(r)*170.)*1.6+exp(-abs(r.x)*260.)*step(r.y,0.)*exp(r.y*16.)*.55);}
    else{float e=(f-.2)/.8;vec2 v=p-o;v.y+=e*e*.085;float d=length(v),n=16.+floor(h1(id+9.+k)*12.);
      float a=atan(v.y,v.x)/6.28318*n,cell=(fract(a)-.5)/n*6.28318,rr=(.12+.13*h1(id+k))*(1.-exp(-e*5.));
      float spoke=exp(-pow(cell*d*190.,2.)),q=clamp(d/rr,0.,1.3);
      float tw=.55+.45*sin(T*26.+floor(a)*9.);
      c+=mix(vec3(1.,.95,.82),col,smoothstep(0.,.35,e))*spoke*(exp(-pow((d-rr)*64.,2.))*2.2*tw+smoothstep(.30,1.,q)*step(q,1.)*.55)*pow(1.-e,1.25);
      c+=col*(exp(-d*8.)*.34+.05)*pow(1.-e,4.);}}
  return c;}
float roof(vec2 q,float w,float h){return step(abs(q.x),w*(1.-.55*clamp(q.y/h,0.,1.))+.006)*step(0.,q.y)*step(q.y,h);}
vec3 sky(vec2 p,float asp){
  float y=p.y+.5;
  vec3 c=mix(vec3(.42,.10,.30),vec3(.055,.035,.17),smoothstep(.30,.62,y));c=mix(c,vec3(.016,.014,.085),smoothstep(.55,1.,y));
  c+=stars(p+M*.004,44.,.972)*.8*smoothstep(-.05,.3,p.y);
  c+=works(p,asp)*(1.+.5*E);
  float h1a=-.055+.085*vn(vec2(p.x*2.1+3.,1.))+.03*vn(vec2(p.x*7.,4.)),h2a=-.105+.07*vn(vec2(p.x*3.4+9.,2.))+.016*vn(vec2(p.x*17.,7.));
  c=mix(c,vec3(.090,.045,.17),smoothstep(.002,-.002,p.y-h1a));c=mix(c,vec3(.045,.022,.10),smoothstep(.002,-.002,p.y-h2a));
  // stalls along the shore, each with its own lamp
  float x=p.x*9.,id=floor(x),fx=(fract(x)-.5)/9.,k=h1(id+4.);vec2 q=vec2(fx,p.y+.172);
  vec3 lamp=mix(vec3(1.,.56,.20),dye(k),.35);
  c+=lamp*exp(-length(vec2(fx*1.3,(p.y+.155)*1.5))*26.)*.62;
  c=mix(c,lamp*(.75+.25*sin(T*1.3+id*5.)),step(abs(fx),.034)*step(0.,q.y)*step(q.y,.026));
  c=mix(c,mix(vec3(.62,.07,.13),vec3(.80,.76,.72),step(.5,fract(fx*90.)))*(.55+.35*k),roof(q-vec2(0.,.026),.046,.018));
  c=mix(c,vec3(.03,.012,.05),step(abs(fx-.012+.024*h1(id+11.)),.0045)*step(0.,q.y)*step(q.y,.017));
  // the gate that stands in the water
  vec2 g=vec2(abs(p.x),p.y+.20);float pole=step(abs(g.x-.145-.012*(.2-g.y)),.0115)*step(g.y,.29)+step(abs(g.x-.145),.022)*step(g.y,.018);
  float bar=step(g.x,.172)*step(abs(g.y-.215),.0095)+step(g.x,.205+g.y*.03)*step(abs(g.y-.285-.35*g.x*g.x),.0135)+step(g.x,.016)*step(abs(g.y-.248),.022);
  float top=step(g.x,.216)*step(abs(g.y-.3025-.35*g.x*g.x),.0055);
  vec3 red=mix(vec3(.42,.035,.05),vec3(1.,.22,.12),.35+.65*smoothstep(.34,.02,g.y))*(.72+.28*exp(-g.y*9.));
  c=mix(c,red,clamp(pole+bar,0.,1.));c=mix(c,vec3(.07,.02,.06),top);
  // strings of paper lanterns overhead
  for(int i=0;i<3;i++){float kk=float(i),sp=.118-.020*kk,sag=(.16-.035*kk),xx=p.x+kk*.037+M.x*(.014-.004*kk),ci=(floor(xx/sp)+.5)*sp;
    float yy=.455-.098*kk-sag*.9+sag*pow(abs(ci)/(asp*.5),2.)*2.1,line=.455-.098*kk-sag*.9+sag*pow(abs(xx)/(asp*.5),2.)*2.1+.030;
    c=mix(c,vec3(.02,.01,.04),smoothstep(.0022,.0008,abs(p.y-line))*.9);
    vec2 v=vec2(xx-ci-.0035*sin(T*1.1+ci*31.)*(1.+E),p.y-yy);float sz=1.-.20*kk,d=length(v/vec2(.0235,.0285)/sz),hh=h1(ci*77.+kk);
    vec3 lc=hh<.55?vec3(1.,.30,.16):hh<.8?vec3(1.,.72,.34):vec3(1.,.46,.66);
    c+=lc*exp(-length(v)*(20.+6.*kk))*(.30+.35*E);
    vec3 body=lc*(1.18-.62*d*d)*(.86+.14*sin(v.y/sz*900.))+vec3(1.,.85,.5)*exp(-d*d*3.)*.55;
    c=mix(c,body*(.9+.10*sin(T*2.+ci*50.)),smoothstep(1.04,.94,d));
    c=mix(c,vec3(.05,.01,.03),step(abs(v.x),.0085*sz)*step(abs(abs(v.y)-.029*sz),.0032));}
  return c;}
vec3 world(vec2 p){
  float asp=R.x/R.y,g=-.185;vec3 c;
  if(p.y>g)c=sky(p,asp);
  else{float d=g-p.y,r1=vn(vec2(p.x*(9.-d*14.),d*95.-T*1.5))-.5,r2=vn(vec2(p.x*31.,d*190.+T*1.1))-.5;
    vec2 q=vec2(p.x+(r1*.05+r2*.02)*(.15+d*3.),g+d*1.35+r1*.03*(.3+d*2.));
    c=sky(q,asp)*vec3(.62,.56,.80)*(1.-d*.9)+vec3(.020,.012,.055);
    c+=vec3(1.,.55,.30)*smoothstep(.34,.5,r1+r2*.5)*exp(-d*7.)*.5;
    for(int i=0;i<7;i++){float k=float(i),z=h1(k+2.);vec2 o=vec2((fract(h1(k)+T*.0035*(1.+z))-.5)*asp*1.15,g-.035-.25*z*z);float s=.007+.020*z;
      vec2 v=p-o-vec2(0.,.0016*sin(T*1.4+k*3.));float b=smoothstep(s*1.05,s*.9,max(abs(v.x),abs(v.y)*.86));
      vec3 lc=mix(vec3(1.,.62,.24),vec3(1.,.42,.34),step(.5,h1(k+7.)));
      c+=lc*(exp(-length(v)*(26.-12.*z))*.34+exp(-abs(v.x)*(90.-40.*z))*step(v.y,0.)*exp(v.y*16.)*.34);c=mix(c,lc*1.15+vec3(.25,.2,.1)*(1.-abs(v.y)/s),b);}}
  return c+vec3(1.,.80,.62)*P.y*(.10+.16*smoothstep(-.3,.5,p.y));}`,
};
