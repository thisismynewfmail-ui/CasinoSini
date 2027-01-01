// A layered cavern lit by the cursor. P.x is danger, 0 to 1.
export default {
  music: { bpm: 72, root: 43, chords: [[0, 7, 14, 15, 22], [-4, 3, 10, 15, 19], [-5, 7, 10, 14, 17], [-7, 5, 9, 12, 19]], pluck: '4.....2...3...1.', bass: '0.......0.......', drums: 'drip', voice: 'sine' },
  glsl: `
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
  return c*(1.+.3*E);}`,
};
