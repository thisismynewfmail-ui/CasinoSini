// The neon street in the rain. P.x is how much of the city is switched on.
export default {
  music: { bpm: 84, root: 45, chords: [[0, 7, 12, 15, 19], [-4, 3, 8, 12, 15], [-9, 3, 7, 10, 15], [-2, 5, 10, 14, 17]], pluck: '0.2.3.1.4.2.3.1.', bass: '0...0..0..0.0...', drums: 'synth', voice: 'triangle' },
  glsl: `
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
  return c*(1.+.35*E);}`,
};
