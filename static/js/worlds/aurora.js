// Northern lights over ice. P.x is a flare in the curtains, 0 to 1, P.y where it is, P.z how hard it's raining.
export default {
  music: { bpm: 88, root: 47, chords: [[0, 7, 12, 16, 23], [-3, 4, 9, 16, 19], [-7, 5, 9, 12, 16], [-5, 2, 7, 14, 19]], pluck: '0.4.2.3.1.4.3.2.', bass: '0.....0.0.......', drums: null, voice: 'sine' },
  glsl: `
float peak(float x,float s){float i=floor(x),f=fract(x),o=.32+.36*h1(i+s+9.);return h1(i+s)*(f<o?f/o:(1.-f)/(1.-o));}
float ridge(float x,float s){return max(peak(x,s),.82*peak(x*1.63+.37,s+4.))+.16*peak(x*5.1,s+8.)+.05*vn(vec2(x*19.,s));}
vec3 world(vec2 p){
  float asp=R.x/R.y,fl=P.x*exp(-pow((p.x-P.y)*1.9,2.));
  vec3 c=mix(vec3(.035,.055,.17),vec3(.012,.012,.055),smoothstep(-.35,.5,p.y));
  c+=stars(p+M*.005,38.,.962)*.85+stars(p+M*.002,80.,.985)*.5;
  for(int i=0;i<4;i++){float k=float(i),x=p.x*(1.05+k*.22)+k*1.9+M.x*.02*k;
    float w=fbm(vec2(x*1.25+T*.035,k*4.+T*.028));float y0=-.16+.52*w+k*.035;float d=p.y-y0;
    float b=exp(-max(d,0.)*(4.2+k*1.1)*(1.-.55*fl))*smoothstep(-.035,.02,d);
    float ray=.45+.55*vn(vec2(x*30.+w*10.,T*(.55+P.z*1.3)+k*3.));ray*=.7+.3*vn(vec2(x*7.,T*.3));
    vec3 col=mix(vec3(.08,1.,.68),vec3(.66,.24,1.),clamp(d*3.2+k*.16,0.,1.));
    col=mix(col,mix(vec3(.55,1.,.62),vec3(1.,.30,.74),clamp(d*2.6,0.,1.)),fl*.85);
    c+=col*b*ray*(.36+.55*E+.52*fl);}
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
    c=mix(c,vec3(.02,.05,.13)+refl*(.20+.35*E+.9*fl),.9);c+=vec3(.4,.9,1.)*smoothstep(.02,0.,abs(vn(p*vec2(11.,42.))-.5))*.05;}
  vec2 s=p*17.;s.y+=T*.55;s.x+=sin(s.y*.5)*.4;vec2 i=floor(s);float z=h2(i);
  c+=vec3(.85,.95,1.)*step(.72,z)*smoothstep(.085*z,0.,length(fract(s)-vec2(.3+.4*h2(i+2.),.5)))*.6;
  return c;}`,
};
