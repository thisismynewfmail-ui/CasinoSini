// Inside an observatory, the dome open to the sky. P.x floods the sky with light, 0 to 1.
// P.y is 1 in the game, which brings its own orrery; at 0 a smaller one stands in the middle.
export default {
  music: { bpm: 88, root: 43, chords: [[0, 7, 12, 16, 18], [2, 9, 14, 18, 21], [-3, 4, 9, 12, 16], [-5, 2, 7, 11, 14]], pluck: '0.2.4.3.1.3.4.2.', bass: '0.......0.....0.', drums: 'drip', voice: 'triangle' },
  glsl: `
vec3 heavens(vec2 p){
  float t=T*.006;vec2 o=p-vec2(.1,.9);o=mat2(cos(t),-sin(t),sin(t),cos(t))*o;
  vec3 c=mix(vec3(.050,.045,.165),vec3(.010,.014,.060),smoothstep(-.35,.55,p.y));
  vec2 w=mat2(.80,.60,-.60,.80)*o;float d=w.y+.72;
  float n=fbm(w*vec2(2.1,4.6)+3.),m=fbm(w*vec2(5.,9.)+n*1.6);
  float band=exp(-d*d*15.);
  c+=mix(vec3(.20,.26,.85),vec3(1.,.66,.56),smoothstep(.38,.70,m))*pow(smoothstep(.26,.86,n),1.5)*band*(1.15+.8*E);
  c-=vec3(.10,.09,.16)*smoothstep(.52,.72,m)*band*.9;
  c+=vec3(.80,.86,1.)*stars(o,26.,.93)*1.1+vec3(1.,.90,.78)*stars(o+4.,48.,.95)*.8+stars(o+9.,90.,.965)*.5*(1.+band*2.);
  c+=mix(vec3(1.,.82,.44),vec3(.66,.74,1.),smoothstep(0.,.9,length(p-vec2(0.,.1))))*P.x*(.20+.55*exp(-length(p-vec2(0.,.1))*2.2));
  vec2 s=vec2(fract(T*.045)*3.2-1.6,.34-fract(T*.045)*.5);vec2 v=mat2(.95,.31,-.31,.95)*(p-s);
  c+=vec3(.8,.9,1.)*smoothstep(.0035,0.,abs(v.y))*smoothstep(-.20,0.,v.x)*step(v.x,0.)*step(.82,h1(floor(T*.045)));
  return c;}
float box(vec2 p,vec2 b){vec2 d=abs(p)-b;return length(max(d,0.))+min(max(d.x,d.y),0.);}
vec3 brass(float u){return mix(vec3(.16,.075,.02),vec3(.98,.74,.36),pow(clamp(1.-abs(u*1.25+.28),0.,1.),1.6));}
vec3 world(vec2 p){
  p.x+=M.x*.006;float ax=abs(p.x);
  vec3 c=heavens(p+M*.008);
  float y=p.y+.5,edge=.60-.16*smoothstep(.45,1.,y)*smoothstep(.45,1.,y)*2.+.02*sin(y*3.);
  vec2 z=p-vec2(0.,.78);float b=atan(z.x,-z.y),r=length(z);
  if(ax>edge){
    float rb=fract(abs(b)*5.2+.1)-.5,ring=fract(r*4.6)-.5;
    float pan=.62+.38*vn(vec2(floor(abs(b)*5.2)*7.,floor(r*4.6)*3.));
    vec3 wall=mix(vec3(.030,.050,.105),vec3(.075,.070,.150),smoothstep(-.3,.4,p.y))*pan;
    wall*=.75+.5*smoothstep(.5,0.,abs(ring));
    float rib=smoothstep(.085,.055,abs(rb)),hoop=smoothstep(.045,.02,abs(ring));
    wall=mix(wall,brass(rb*9.)*.42,rib);wall=mix(wall,brass(ring*18.)*.30,hoop*(1.-rib));
    wall+=vec3(1.,.80,.45)*smoothstep(.05,.0,length(vec2(rb*.6,ring)))*.35;
    wall+=vec3(.25,.33,.85)*exp(-(ax-edge)*9.)*(.16+.25*E+.5*P.x);
    wall+=vec3(1.,.52,.18)*exp(-length((vec2(ax,p.y)-vec2(.93,-.16))*vec2(1.,.8))*4.2)*.42;
    c=wall;}
  float rim=ax-edge;c=mix(c,brass(rim*52.)*(.75+.5*E),smoothstep(.017,.014,abs(rim)));
  c*=1.-.45*smoothstep(.05,0.,rim)*step(0.,rim-.016);
  // A brass refractor on its pier, to the left
  vec2 q=p-vec2(-.80,-.13);float an=.62+.02*sin(T*.1);vec2 t=mat2(cos(an),-sin(an),sin(an),cos(an))*q;
  float pier=box(p-vec2(-.80,-.40),vec2(.040+.05*smoothstep(-.28,-.5,p.y),.24));
  if(pier<0.)c=mix(vec3(.03,.035,.07),vec3(.16,.13,.16),smoothstep(-.05,.05,p.x+.80))*1.1;
  float tube=min(box(t,vec2(.046,.25)),min(box(t-vec2(0.,.255),vec2(.060,.030)),box(t+vec2(0.,.285),vec2(.026,.05))));
  if(tube<0.){float w=t.y>.225?.060:t.y<-.25?.026:.046;c=brass(t.x/w)*(.62+.25*E);c*=1.-.6*smoothstep(.004,.0,abs(abs(t.y)-.13));
    c+=vec3(.55,.70,1.)*smoothstep(.27,.285,t.y)*.9;}
  // An armillary sphere on the right
  vec2 g=p-vec2(.84,-.17);float gr=length(g);
  float h=min(abs(gr-.105),min(abs(length(g*vec2(1.,2.9))-.105),abs(length(mat2(.5,.87,-.87,.5)*g*vec2(2.4,1.))-.105)*.7));
  c=mix(c,brass(g.x*7.)*.95,smoothstep(.0068,.0042,h));
  c=mix(c,mix(vec3(.30,.16,.05),vec3(1.,.82,.5),clamp(.5-g.x*13.+g.y*13.,0.,1.)),smoothstep(.028,.0265,gr));
  float foot=box(p-vec2(.84,-.39),vec2(.010+.045*smoothstep(-.42,-.5,p.y),.115));if(foot<0.)c=brass((p.x-.84)*30.)*.6;
  // Marble, with the sky lying in it
  float fl=-.395;
  if(p.y<fl){float d=fl-p.y;vec3 m=heavens(vec2(p.x+.01*sin(p.y*90.+T),fl+d*2.6))*.55;
    float ring=abs(fract(length(vec2(p.x,(d+.06)*4.2))*3.2)-.5);
    m=mix(vec3(.030,.034,.075),m,.42)+vec3(1.,.72,.35)*smoothstep(.030,.012,ring)*.16*(1.+P.x*2.);
    m+=vec3(.5,.6,1.)*exp(-length(vec2(p.x*1.5,d*6.))*2.)*(.10+.35*E+.5*P.x);
    c=mix(m,c,step(min(pier,foot),0.)*.9);c+=vec3(1.,.74,.38)*exp(-d*170.)*.22;}
  if(P.y<.5){vec2 o=p-vec2(0.,.015);
    float pole=min(box(o+vec2(0.,.225),vec2(.0065,.19)),box(o+vec2(0.,.420),vec2(.035+.07*smoothstep(-.405,-.435,o.y),.018)));if(pole<0.)c=brass(o.x*(o.y<-.40?9.:110.))*.9;
    c+=vec3(1.,.60,.24)*(exp(-length(o)*6.)*.62+exp(-length(o)*2.2)*.10);
    for(int i=0;i<4;i++){float k=float(i),r0=.120+.072*k,ti=.34+.03*k,an=.34-.30*k+.05*sin(T*.1+k),ca=cos(an),sa=sin(an);
      vec2 e=mat2(ca,-sa,sa,ca)*o;e.y/=ti;float le=length(e),w=.0052*mix(1.,1./ti,abs(e.y)/max(le,.001));
      c=mix(c,brass(e.x/r0*.7)*1.1,smoothstep(w,w*.55,abs(le-r0)));
      float ph=T*(.55-.10*k)+k*2.2;vec2 pe=vec2(cos(ph),sin(ph)*ti)*r0,pl=mat2(ca,sa,-sa,ca)*pe;float pr=.019+.010*h1(k+2.);
      vec2 v=(o-pl)/pr;float d=length(v);vec3 tint=k<.5?vec3(.95,.45,.25):k<1.5?vec3(.35,.66,1.):k<2.5?vec3(.95,.74,.42):vec3(.72,.78,.95);
      if(k>1.5&&k<2.5){vec2 rg=mat2(.94,.34,-.34,.94)*v;float q2=length(rg*vec2(1.,3.1));c=mix(c,vec3(.95,.80,.55),smoothstep(.10,.03,abs(q2-1.75)-.18)*max(step(rg.y,0.),step(1.,d)));}
      if(d<1.){vec3 nn=vec3(v,sqrt(1.-d*d));float li=max(0.,dot(nn,normalize(vec3(-pl*8.,.55))));c=mix(c,tint*(.10+1.15*li)*(.8+.3*vn(v*3.+k*9.+vec2(T*.2,0.))),smoothstep(1.,.90,d));}}
    float sr=length(o)/.052,su=atan(o.y,o.x);c+=vec3(1.,.62,.18)*smoothstep(1.9,.9,sr+.28*sin(su*14.+T*.8)*sin(su*5.-T*.5))*.55;
    c=mix(c,mix(vec3(1.,.98,.86),vec3(1.,.58,.10),smoothstep(.1,1.,sr)),smoothstep(1.02,.94,sr));}
  // Dust in the light
  for(int i=0;i<12;i++){float k=float(i),s=.5+h1(k+20.);
    vec2 v=p-vec2((h1(k)-.5)*1.5+.03*sin(T*.3+k*2.)+M.x*.014*s,fract(h1(k+9.)-T*.008*s)*1.2-.6);float d=length(v);
    c+=vec3(.75,.82,1.)*(smoothstep(.0055*s,.002*s,d)*.45+.00045*s/(d*d+.0009))*(.5+.5*sin(T*.9+k*3.))*(.6+E+P.x);}
  c+=vec3(.42,.50,1.)*exp(-length(p*vec2(.9,1.))*2.9)*(.05+.40*E);
  return c;}`,
};
