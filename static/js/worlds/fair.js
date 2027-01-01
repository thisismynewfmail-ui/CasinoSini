// A night fair. P.x is a boost in play, 0 to 1: the sky heats up and the bulbs run.
// P.y is 1 in the game, where the big wheel stands in the middle and the rides move aside.
export default {
  music: { bpm: 116, root: 41, chords: [[0, 7, 12, 16, 19], [-5, 2, 7, 11, 14], [-3, 4, 9, 12, 16], [-7, 0, 5, 9, 12]], pluck: '4.3.2.3.4.3.1.2.', bass: '0...2...0...2...', drums: 'swing', voice: 'square' },
  glsl: `
vec3 lamp(float k){return k<.34?vec3(1.,.72,.34):k<.58?vec3(1.,.30,.50):k<.80?vec3(.30,.95,.62):vec3(.38,.72,1.);}
vec3 firework(vec2 p,float k){
  float t=T*(.20+.03*k)+k*.37,i=floor(t),f=fract(t);
  float on=step(h1(i+k*17.),.34+.66*E+.4*P.x);
  vec2 o=vec2((h1(i*1.7+k*5.)-.5)*1.5,.20+.20*h1(i*2.3+k));vec2 v=p-o;
  float rise=smoothstep(.0,.16,f);vec3 c=lamp(h1(i+k*3.))*1.3;
  float trail=step(f,.16)*exp(-abs(v.x)*420.)*smoothstep(-.5,.0,v.y)*step(v.y,mix(-.55,.0,rise));
  float b=clamp((f-.16)/.84,0.,1.);v.y+=b*b*.16;
  float a=atan(v.y,v.x)/6.28318*26.,id=floor(a),l=length(v);
  float R1=(.20+.028*h1(id*3.1+i))*(1.-exp(-b*6.));
  float d=length(vec2((fract(a)-.5)*l*.235,(l-R1)*(.20+.5*b)));
  float s=smoothstep(.0105,.0,d)+exp(-d*120.)*.35;
  float core=exp(-l*26.)*exp(-b*22.)*3.;
  return on*(vec3(1.,.8,.5)*trail*.5+(mix(vec3(1.),c,smoothstep(0.,.25,b))*s*pow(1.-b,1.5)*(.7+.3*sin(T*22.+id))+c*core+c*exp(-l*4.)*.10*(1.-b))*step(.16,f));}
vec3 bulbs(vec2 p,float x0,float x1,float y0,float y1,float sag,float n,float k){
  float u=(p.x-x0)/(x1-x0);if(u<0.||u>1.)return vec3(0.);
  float cell=(floor(u*n)+.5)/n;float y=mix(y0,y1,cell)-sag*4.*cell*(1.-cell);
  float line=mix(y0,y1,u)-sag*4.*u*(1.-u);
  vec2 v=vec2((u-cell)*(x1-x0),p.y-y+.007);float d=dot(v,v);
  float run=P.x*step(.5,fract(cell*n*.25-T*2.2))+(1.-P.x)*(.72+.28*sin(T*1.7+cell*40.+k));
  return vec3(.10,.06,.08)*smoothstep(.0028,.0008,abs(p.y-line))+vec3(1.,.55,.42)*exp(-abs(p.y-line)*34.)*.075*(1.+P.x)+lamp(h1(floor(u*n)+k*9.))*(smoothstep(.0068,.0035,sqrt(d))*1.1+.85*exp(-d*6500.))*run;}
vec3 world(vec2 p){
  p.x+=M.x*.008;float asp=R.x/R.y,y=p.y+.5;
  vec3 c=mix(vec3(.62,.13,.34),vec3(.20,.05,.30),smoothstep(.16,.46,y));c=mix(c,vec3(.020,.018,.085),smoothstep(.36,.98,y));
  c=mix(c,c*vec3(1.7,.9,.7)+vec3(.10,.02,.02),P.x);
  c+=stars(p,38.,.975)*.7*smoothstep(-.02,.3,p.y);
  float cl=fbm(vec2(p.x*1.4+T*.012,p.y*5.));c+=vec3(.55,.16,.34)*smoothstep(.50,.85,cl)*.34*smoothstep(.48,.02,abs(p.y-.08));
  for(int i=0;i<3;i++)c+=firework(p,float(i));
  float far=-.205+.03*sin(p.x*2.3+1.)+.02*h1(floor(p.x*26.))*step(.4,h1(floor(p.x*26.)+3.));
  c=mix(c,vec3(.10,.025,.10),smoothstep(.002,-.002,p.y-far));
  // Big wheel
  float fx=-mix(min(asp*.5-.31,.58),min(asp*.5-.14,.66),P.y);vec2 o=vec2(fx,.035),v=p-o;float l=length(v),r=.295,a=atan(v.y,v.x)+T*.11;
  if(l<r*1.25||abs(v.x)<.24){
    float sp=abs(sin(a*8.))*l/8.;vec3 st=vec3(.55,.24,.40);
    float legs=min(abs(abs(v.x)-(-v.y)*.46),9.)*step(v.y,0.)+step(0.,v.y)*9.;
    c=mix(c,st*.55,smoothstep(.0062,.0035,legs)*step(-.40,v.y));
    c=mix(c,st,smoothstep(.0026,.0010,sp)*step(l,r)*.8);c=mix(c,st*1.3,smoothstep(.0045,.0022,min(abs(l-r),abs(l-r*.80))));
    float n=48.,ia=floor(a/6.28318*n),ca=(ia+.5)/n*6.28318-T*.11;vec2 b=v-vec2(cos(ca),sin(ca))*r;float bd=dot(b,b);
    float run=.45+.55*step(.5,fract(ia*.125-T*.7));
    c+=lamp(fract(ia*.25))*(smoothstep(.0062,.003,sqrt(bd))+.85*exp(-bd*7000.))*run;
    float s8=floor(a/6.28318*16.+.5);vec2 e=v;float la=(floor(l/r*6.)+.5)/6.*r;
    c+=lamp(h1(s8))*smoothstep(.0055,.002,length(vec2(sp,l-la)))*.9*step(l,r);
    float i2=floor(a/6.28318*16.),c2=(i2+.5)/16.*6.28318-T*.11;vec2 q=v-vec2(cos(c2),sin(c2))*r*1.005-vec2(0.,-.026);
    float cab=max(abs(q.x)-.0155,abs(q.y)-.014);if(cab<0.)c=mix(lamp(h1(i2+5.))*.55,vec3(1.,.9,.62),step(abs(q.x),.010)*step(0.,q.y)*step(q.y,.0095));
    c+=vec3(1.,.62,.36)*exp(-l*30.)*1.1;c+=vec3(1.,.34,.42)*exp(-abs(l-r)*17.)*.09;}
  // Big top
  float tx=mix(min(asp*.5-.30,.60),min(asp*.5-.16,.66),P.y);vec2 t=p-vec2(tx,0.);float u=clamp((t.y+.075)/.30,0.,1.),hw=.285*pow(1.-u,1.55)+.006;
  float roof=step(-.075,t.y)*step(t.y,.225)*step(abs(t.x),hw),wall=step(-.34,t.y)*step(t.y,-.075)*step(abs(t.x),.262);
  float sx=t.x/(roof>.5?hw:.262);float str=step(.5,fract(asin(clamp(sx,-1.,1.))*2.546+.25));
  vec3 cloth=mix(vec3(.93,.84,.74),vec3(.82,.06,.14),str)*(.26+.86*sqrt(max(0.,1.-sx*sx)))*(.72+.28*smoothstep(-.34,.0,t.y));
  cloth+=vec3(1.,.62,.25)*(.20+.16*sin(T*.9))*smoothstep(.10,-.3,t.y)*(.6+.4*E);
  float door=step(abs(t.x),.060*(1.-smoothstep(-.20,-.13,t.y)*.9))*step(t.y,-.13);cloth=mix(cloth,vec3(1.,.72,.34)*(.9+.3*E),door*wall);
  cloth*=1.-.35*smoothstep(.02,0.,abs(t.y+.075))*wall;
  c=mix(c,cloth,max(roof,wall));
  float sc=abs(fract(t.x*19.)-.5);c=mix(c,vec3(1.,.80,.36),step(abs(t.x),.285)*step(abs(t.y+.082-.011*sqrt(max(0.,.25-sc*sc))*2.),.009));
  vec2 fl=t-vec2(.0,.262);c=mix(c,vec3(.25,.98,.58),step(0.,fl.x)*step(fl.x,.062)*step(abs(fl.y-.010*sin(fl.x*60.-T*4.)*fl.x*12.),.017*(1.-fl.x/.07)));c=mix(c,vec3(.8,.7,.6),step(abs(fl.x),.0016)*step(abs(fl.y+.01),.034));
  // Strings of bulbs
  c+=bulbs(p,-1.02,.02,.30,.47,.075,26.,1.)+bulbs(p,-.02,1.02,.47,.30,.075,26.,2.)+bulbs(p,-.62,.62,.245,.245,.085,30.,3.);
  // Ground, and the crowd in front of it
  float gy=-.335;if(p.y<gy){float d=gy-p.y;vec3 gr=vec3(.10,.030,.060)+vec3(.95,.46,.22)*exp(-length(vec2(p.x-tx,d*3.))*4.)*.5+vec3(.95,.25,.42)*exp(-length(vec2(p.x-fx,d*3.))*4.)*.42;gr+=vec3(1.,.55,.28)*exp(-length(vec2(p.x,d*3.))*2.6)*(.14+.4*E);gr*=.72+.5*vn(vec2(p.x*9./(d+.25),d*46.));c=gr;}
  for(int j=0;j<2;j++){float k=float(j),n=27.-7.*k,hx=p.x*n+k*.5,hi=floor(hx)+k*50.;
    vec2 q=vec2((fract(hx)-.5+.24*(h1(hi+6.)-.5))/n,p.y+.372+.040*k-.020*h1(hi)-.0035*sin(T*(1.+h1(hi+2.))*2.+hi));float z=1.+.28*k;
    float who=min(length(q*vec2(1.,.84))-.0088*z,length((q+vec2(0.,.030*z))*vec2(.72,1.))-.0155*z);
    who=min(who,p.y+.405+.045*k);
    c=mix(c,mix(vec3(.085,.022,.060),vec3(.030,.008,.030),k)+vec3(.55,.20,.16)*smoothstep(-.0042,0.,who)*smoothstep(-.43,-.36,p.y)*(.25+.5*E),smoothstep(.0018,-.0010,who));}
  // Balloons that got away
  for(int i=0;i<6;i++){float k=float(i),s=.75+.5*h1(k+4.);vec2 q=p-vec2((h1(k+11.)-.5)*asp*1.05+.03*sin(T*.35+k*2.),fract(h1(k+3.)+T*.016*s)*1.5-.72);
    q/=s;float e=length(q*vec2(1.,.84));vec3 bc=lamp(h1(k*3.+1.));
    c=mix(c,bc*(.34+.8*smoothstep(.03,.0,length(q-vec2(-.008,.011)))),smoothstep(.0235,.022,e));
    c=mix(c,vec3(.8,.7,.8)*.5,smoothstep(.0011,.0004,abs(q.x-.003*sin(q.y*60.+T)))*step(q.y,-.026)*step(-.085,q.y));}
  c+=mix(vec3(1.,.50,.30),vec3(1.,.80,.30),P.x)*exp(-length(p*vec2(.66,1.))*3.)*(.05+.42*E+.18*P.x);
  return c;}`,
};
