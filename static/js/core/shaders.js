// The worlds behind each game, as WebGL fragment shaders.
// p is the pixel in screen heights from the centre, y up. T time, M pointer
// (-1..1), E energy (0..1, rises with the action), P four scene parameters.

const HEAD = `
precision highp float;
uniform vec2 R; uniform float T; uniform vec2 M; uniform float E; uniform vec4 P; uniform float F;
float h1(float n){return fract(sin(n*127.1+3.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
float stars(vec2 p,float n,float cut){vec2 g=p*n,i=floor(g);float s=h2(i);
  vec2 o=vec2(h2(i+7.),h2(i+13.))*.6+.2;float d=length(fract(g)-o);
  return step(cut,s)*smoothstep(.16*(.4+s),0.,d)*(.55+.45*sin(T*(1.+3.*h2(i+3.))+s*40.));}
`;
const MAIN = `
void main(){vec2 p=(gl_FragCoord.xy-.5*R)/R.y;vec3 c=world(p);
  c*=1.-.32*smoothstep(.45,1.15,length(p*vec2(R.y/R.x*1.35,1.)));
  c=c/(1.+max(max(c.r,c.g),c.b)*.22);
  c+=(h2(gl_FragCoord.xy+fract(T)*71.)-.5)/170.;
  gl_FragColor=vec4(max(c,0.),F);}`;

const city = `
// P.x: how much of the city is switched on
vec3 winCol(float k){return k<.5?vec3(1.,.66,.32):k<.78?vec3(.30,.82,1.):vec3(1.,.30,.66);}
void block(inout vec3 c,vec2 p,float sc,float base,float amp,float sd,float fog,float cell){
  float x=(p.x+M.x*.05/sc)*sc+sd,id=floor(x),f=fract(x)-.5,k=h1(id+sd);
  float w=.34+.15*h1(id+sd+5.),h=base+amp*k*k+.02*h1(id+2.);
  float top=h+.03*step(abs(f),w*.6)+.022*step(abs(f),w*.3)+.07*step(abs(f),.012)*step(.55,k);
  float on=step(abs(f),w)*step(p.y,top);
  vec3 body=mix(vec3(.012,.016,.045),vec3(.11,.045,.17),fog)*(.75+.5*(p.y+.3));
  vec2 q=vec2(f/sc,p.y)/cell+vec2(.5,0.);vec2 i=floor(q),g=fract(q);
  float s=h2(i+id*17.3+sd);
  float lit=step(.60-.22*h1(id+9.),s)*step(1.-P.x,h2(i+id*5.1))*step(p.y,h-.012);
  float shape=smoothstep(.16,.26,g.x)*smoothstep(.84,.74,g.x)*smoothstep(.2,.3,g.y)*smoothstep(.78,.68,g.y);
  float blink=s>.985?step(0.,sin(T*2.+s*900.)):1.;
  vec3 col=body+winCol(h1(id*3.7+sd+floor(s*3.)*.01))*lit*shape*blink*(.95-.55*fog)*(.45+.75*s);
  float edge=smoothstep(.02,0.,abs(abs(f)-w+.012))*step(.72,h1(id+31.+sd));
  col+=winCol(h1(id+77.))*edge*(1.-fog)*.55*P.x;
  c=mix(c,col,on);
  float z=h1(id+41.+sd);
  if(z>.40){float wide=step(.80,z);vec2 b=vec2(f/sc-(h1(id+3.)-.5)*.9*w/sc*(1.-wide),p.y-(h-.075-.07*z+wide*.085));
    vec2 hw=mix(vec2(.0085,.040+.03*z),vec2(.050,.0125),wide);vec2 dd=abs(b)-hw;float d=length(max(dd,0.))+min(max(dd.x,dd.y),0.);
    float fl=step(.08,h2(vec2(floor(T*9.),id)))*.25+.75;
    float bars=.50+.50*step(.34,fract(mix(b.y*62.,b.x*48.,wide)));
    vec3 nc=winCol(.3+.7*h1(id+8.));
    c+=nc*(smoothstep(.002,-.002,d)*bars*1.5+exp(-max(d,0.)*30.)*.42)*fl*(1.-fog*.7)*P.x*on;}
}
vec3 skyline(vec2 p){
  float y=p.y+.5;
  vec3 c=mix(vec3(.24,.035,.27),vec3(.012,.020,.075),smoothstep(.16,.82,y));
  c+=vec3(.70,.10,.42)*exp(-abs(p.y+.12)*6.)*.46*P.x+vec3(.02,.30,.48)*exp(-length(p-vec2(.62,-.05))*2.6)*.5*P.x;
  c+=stars(p,46.,.986)*.55*smoothstep(.1,.4,p.y);
  c=mix(c,c*1.5+vec3(.035,.012,.05),fbm(p*vec2(2.,4.5)+vec2(T*.012,0.))*smoothstep(-.1,.4,p.y)*.7);
  for(int i=0;i<2;i++){float k=float(i)*2.-1.;vec2 o=vec2(k*.62,-.24),v=p-o;
    float a=atan(v.x,v.y)-(.34*sin(T*.16+k*1.3)-k*.16);
    c+=mix(vec3(.2,.7,1.),vec3(1.,.3,.7),float(i))*exp(-a*a*190.)*exp(-length(v)*1.35)*.30*P.x;}
  block(c,p,5.4,-.02,.20,11.3,.86,.0105);
  block(c,p,3.9,-.07,.27,4.7,.52,.0125);
  for(int i=0;i<5;i++){float k=float(i),sp=(.035+.03*h1(k))*(h1(k+4.)>.5?1.:-1.);
    vec2 v=p-vec2((fract(h1(k+2.)+T*sp)-.5)*2.6,-.03+.05*k+.008*sin(T+k));
    c+=(sp>0.?vec3(1.,.32,.28):vec3(.75,.9,1.))*(exp(-length(v*vec2(1.,2.2))*230.)*1.6+exp(-length(v*vec2(.14,2.6))*150.)*.28)*P.x;}
  block(c,p,2.35,-.15,.30,1.9,.12,.0165);
  return c;}
vec3 world(vec2 p){
  float g=-.285;vec3 c;
  if(p.y>g)c=skyline(p);
  else{float d=g-p.y;
    float rip=vn(vec2(p.x*2.6,p.y*78.+T*.9))-.5,ri2=vn(vec2(p.x*9.,p.y*150.-T*.6))-.5;
    vec2 q=vec2(p.x+rip*(.006+d*.16)+ri2*d*.05,g+d*1.18);
    c=skyline(q)*.62+skyline(q+vec2(rip*.02,.020+d*.25))*.34;
    c*=vec3(.62,.66,.84)*(1.-smoothstep(0.,.30,d)*.62);
    c*=.72+.5*smoothstep(.35,.7,fbm(vec2(p.x*2.2,p.y*8.)));
    c+=vec3(.95,.24,.60)*exp(-d*38.)*.20*P.x;}
  vec2 r=p;r.x+=r.y*.10;
  for(int i=0;i<2;i++){float k=float(i);vec2 q=r*vec2(44.+k*30.,2.1+k);
    q.y+=T*(3.1+k*1.5)+h1(floor(q.x)+k*31.)*9.;
    float s=smoothstep(.0,.05,fract(q.y))*smoothstep(.17,.05,fract(q.y))*step(.45,h2(floor(q)));
    c+=vec3(.55,.72,1.)*s*smoothstep(.42,.0,abs(fract(q.x)-.5))*.095;}
  return c*(1.+.35*E);}`;

const palace = `
// P.x: wish mode, 0..1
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
  return c;}`;

const space = `
// P.x altitude (ln of the multiplier), P.y distance flown, P.z speed 0..1, P.w blast 0..1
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
  return c;}`;

const cave = `
// P.x: danger, 0..1
float jag(float x,float s){
  float i=floor(x*2.1+s),f=fract(x*2.1+s);float sp=(1.-abs(f-.5)*2.);sp=sp*sp*(.35+.65*h1(i+s*3.));
  return vn(vec2(x*2.4+s*7.,s))*.42+vn(vec2(x*9.+s,s+3.))*.15+vn(vec2(x*31.,s+5.))*.045+sp*.44;}
void prism(inout vec3 c,vec2 p,vec2 o,float rt,float len,float wd,vec3 col,float lit){
  vec2 v=p-o;v=mat2(cos(rt),sin(rt),-sin(rt),cos(rt))*v;float t=v.y/len;
  float w=wd*(.72+.28*smoothstep(0.,.5,t))*(t>.76?max(0.,(1.-t)/.24):1.);
  float in1=step(abs(v.x),w)*step(0.,t)*step(t,1.);
  float fc=v.x>w*.30?.42:v.x>-w*.45?1.:.68;if(t>.76)fc*=v.x>0.?.75:1.25;
  float inner=.55+.45*sin(t*7.+v.x*90.+T*.8);
  c=mix(c,col*fc*(.30+.55*lit)+col*inner*.20*t+vec3(.8,1.,1.)*smoothstep(.0022,0.,abs(abs(v.x)-w))*.35*step(.1,t),in1*.93);
  c+=col*exp(-length(vec2(v.x,v.y-len*.55)*vec2(1.5,.75))*15.)*(.10+.14*lit);}
vec3 world(vec2 p){
  float asp=R.x/R.y,dg=P.x;vec2 lp=M*vec2(asp,1.)*.5;float dl=length(lp-p);
  vec3 fog=mix(vec3(.05,.50,.47),vec3(.62,.09,.07),dg);
  vec3 lamp=mix(vec3(1.,.68,.34),vec3(1.,.25,.14),dg)*(.95+.05*sin(T*11.)*sin(T*7.3));
  vec3 c=mix(vec3(.006,.030,.045),fog,exp(-length((p-vec2(0.,.03))*vec2(.85,1.25))*2.9));
  float an=atan(p.x+.06,.80-p.y);
  c+=mix(vec3(.35,1.,.86),vec3(1.,.4,.3),dg)*pow(vn(vec2(an*11.,T*.10)),3.)*smoothstep(-.5,.5,p.y)*.34;
  float sg=p.x<0.?-1.:1.,ed=abs(p.x)/(asp*.5);
  for(int i=0;i<4;i++){float k=float(i),z=k/3.;float x=p.x+M.x*.014*(k+1.)+k*3.71;
    float side=pow(ed,2.6)*(.16+.20*z);
    float top=mix(.25,.545,z)-.25*jag(x*1.25,k*5.+1.)-side,bot=-mix(.20,.50,z)+.22*jag(x*1.4+9.,k*3.+2.)+side;
    float e=max(p.y-top,bot-p.y);
    if(e>0.){
      float tx=vn(p*vec2(13.,8.)*(1.+z)+k*9.)*.6+vn(p*vec2(40.,26.)+k*5.)*.4;
      vec3 col=mix(fog*.42,vec3(.005,.017,.026),pow(z,.62))*(.65+.7*tx);
      col+=fog*exp(-e*34.)*(1.-z)*.50+fog*exp(-e*120.)*.30*(1.-.5*z);
      col+=lamp*exp(-dl*3.1)*(.10+.20*z)*(.35+1.3*tx*tx);
      c=col;}
    if(i==2){for(int j=0;j<9;j++){float q=float(j),cl=floor(q/3.),n=q-cl*3.;
      vec2 o=cl<1.?vec2(-asp*.335,-.37):cl<2.?vec2(asp*.37,-.345):vec2(asp*.25,.43);
      float rt=(n-1.)*.46+(h1(q+2.)-.5)*.28+(cl>1.?3.1416:0.);
      vec3 cc=cl<1.?vec3(.10,1.,.74):cl<2.?vec3(.55,.36,1.):vec3(.18,.66,1.);
      prism(c,p+vec2(M.x*.035,0.),o+vec2((n-1.)*.030,0.),rt,.12+.11*h1(q+5.)+(n==1.?.06:0.),.016+.012*h1(q+8.),cc,exp(-dl*2.)+.22*sin(T*.9+q)*.5+.3*E);}}}
  c+=lamp*exp(-dl*5.)*.10;
  vec2 dv=p*vec2(30.,24.)+vec2(sin(T*.2+p.y*5.)*.6,-T*.35);vec2 di=floor(dv);
  c+=(lamp*exp(-dl*2.4)*1.5+fog*.35)*step(.86,h2(di))*smoothstep(.13,0.,length(fract(dv)-.25-.5*vec2(h2(di+3.),h2(di+5.))));
  c+=vec3(.95,.06,.05)*dg*smoothstep(.25,.85,length(p*vec2(1.6/asp,1.)))*(.16+.16*sin(T*5.5));
  return c*(1.+.3*E);}`;

const aurora = `
float peak(float x,float s){float i=floor(x),f=fract(x),o=.32+.36*h1(i+s+9.);return h1(i+s)*(f<o?f/o:(1.-f)/(1.-o));}
float ridge(float x,float s){return max(peak(x,s),.82*peak(x*1.63+.37,s+4.))+.16*peak(x*5.1,s+8.)+.05*vn(vec2(x*19.,s));}
vec3 world(vec2 p){
  float asp=R.x/R.y;
  vec3 c=mix(vec3(.035,.055,.17),vec3(.012,.012,.055),smoothstep(-.35,.5,p.y));
  c+=stars(p+M*.005,38.,.962)*.85+stars(p+M*.002,80.,.985)*.5;
  for(int i=0;i<4;i++){float k=float(i),x=p.x*(1.05+k*.22)+k*1.9+M.x*.02*k;
    float w=fbm(vec2(x*1.25+T*.035,k*4.+T*.028));float y0=-.16+.52*w+k*.035;float d=p.y-y0;
    float b=exp(-max(d,0.)*(4.2+k*1.1))*smoothstep(-.035,.02,d);
    float ray=.45+.55*vn(vec2(x*30.+w*10.,T*.55+k*3.));ray*=.7+.3*vn(vec2(x*7.,T*.3));
    vec3 col=mix(vec3(.08,1.,.68),vec3(.66,.24,1.),clamp(d*3.2+k*.16,0.,1.));
    c+=col*b*ray*(.36+.55*E);}
  float x1=p.x*1.9+7.+M.x*.012,m1=-.315+.27*ridge(x1,2.),sl=ridge(x1+.012,2.)-ridge(x1-.012,2.);
  float lit=smoothstep(-.012,.012,sl),dp=m1-p.y;
  vec3 ice=mix(vec3(.030,.065,.19),vec3(.20,.52,.72),lit*(.35+.65*smoothstep(.16,0.,dp)))*(.72+.5*vn(vec2(p.x*46.,p.y*18.)));
  ice+=vec3(.45,1.,.86)*smoothstep(.006,0.,dp)*.35;
  c=mix(c,ice,smoothstep(.0015,-.0015,-dp)*.96);
  float x2=p.x*2.7+2.+M.x*.03,m2=-.395+.15*ridge(x2,31.),d2=m2-p.y;
  c=mix(c,vec3(.014,.030,.10)+vec3(.12,.60,.62)*smoothstep(.007,0.,d2)*.35,smoothstep(.0015,-.0015,-d2));
  if(p.y<-.36){float d=-.36-p.y;float r=fbm(vec2(p.x*5.,p.y*26.+T*.12))-.5;
    vec2 q=vec2(p.x+r*d*.9,-.36+d*2.3);float w=fbm(vec2(q.x*1.25+T*.035,T*.028));float yy=q.y-(-.16+.52*w);
    vec3 refl=mix(vec3(.08,1.,.68),vec3(.66,.24,1.),clamp(yy*3.,0.,1.))*exp(-abs(yy)*3.4);
    c=mix(c,vec3(.02,.05,.13)+refl*(.20+.35*E),.9);c+=vec3(.4,.9,1.)*smoothstep(.02,0.,abs(vn(p*vec2(11.,42.))-.5))*.05;}
  vec2 s=p*17.;s.y+=T*.55;s.x+=sin(s.y*.5)*.4;vec2 i=floor(s);float z=h2(i);
  c+=vec3(.85,.95,1.)*step(.72,z)*smoothstep(.085*z,0.,length(fract(s)-vec2(.3+.4*h2(i+2.),.5)))*.6;
  return c;}`;

const theater = `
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
  float a2=fract(p.x*1.55+.5)-.5,sc=.455-.105*cos(a2*3.14159);
  if(p.y>sc){float d=p.y-sc;float fo=cos(atan(a2*.95,.62-p.y)*26.+d*10.)*.5+.5;fo=mix(fo,cos(d*88.*(.6+abs(a2)))*.5+.5,.45);
    c=mix(vec3(.20,.008,.035),vec3(.86,.06,.11),fo)*(.30+.70*fo)*(.62+.45*E+.35*smoothstep(.0,.16,d));
    c+=vec3(1.,.74,.28)*smoothstep(.016,.011,d)*(.60+.40*step(.35,fract(p.x*80.)));
    c+=vec3(1.,.74,.28)*smoothstep(.022,.012,length(vec2((.5-abs(a2))/1.55,p.y-.452)))*.9;}
  else c*=1.-.45*exp(-(sc-p.y)*26.);
  for(int i=0;i<12;i++){float k=float(i);vec2 v=p-vec2((h1(k)-.5)*asp*1.05,(h1(k+5.)-.35)*.8+.018*sin(T*.3+k));
    float r=.014+.030*h1(k+9.),d=length(v);
    c+=(h1(k+3.)>.5?vec3(1.,.66,.28):vec3(1.,.30,.42))*smoothstep(r,r*.82,d)*(.035+.05*E)*(.7+.3*sin(T*.8+k*3.));}
  return c;}`;

export const SHADERS = Object.fromEntries(
  Object.entries({ city, palace, space, cave, aurora, theater }).map(([k, v]) => [k, HEAD + v + MAIN]));
