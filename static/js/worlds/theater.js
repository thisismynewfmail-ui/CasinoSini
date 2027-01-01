// A velvet stage with footlights.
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
