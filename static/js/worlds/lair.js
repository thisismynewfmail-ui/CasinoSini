// Under the volcano. P.x is how awake the dragon is, 0 to 1. P.y is the light of its fire.
export default {
  music: { bpm: 88, root: 38, chords: [[0, 7, 12, 15, 19], [-2, 5, 10, 15, 17], [-4, 3, 8, 12, 15], [1, 8, 13, 15, 20]], pluck: '0...2...4.3.1...', bass: '0.....0...0.0...', drums: 'taiko', voice: 'sawtooth' },
  glsl: `
vec3 melt(vec2 q){float n=fbm(q+fbm(q*1.6+T*.05)*.9),k=smoothstep(.66,.34,n);
  return mix(vec3(.085,.010,.004),vec3(1.,.25,.03),k)+vec3(1.,.70,.24)*pow(k,5.);}
// Coins lying any which way; the lower ones are nearer and lie on top
vec3 pile(vec2 q,float li){
  vec2 id=floor(q);vec3 g=vec3(.085,.022,.004);
  for(int j=1;j>=-1;j--)for(int i=-1;i<=1;i++){
    vec2 n=id+vec2(float(i),float(j)),o=vec2(h2(n+3.),h2(n+5.));float h=h2(n);
    vec2 v=q-n-.5-(o-.5)*.75;v.y/=.42+.52*h2(n+8.);float l=length(v);
    if(l<.68){float f=clamp(.5+v.y*.55-v.x*.25,0.,1.);
      vec3 k=mix(vec3(.40,.13,.015),vec3(1.,.70,.20),f*(.45+.55*h))*li;
      k*=mix(1.,.62,smoothstep(.50,.46,l)*smoothstep(.36,.42,l));
      k+=vec3(1.,.86,.50)*smoothstep(.13,.0,abs(l-.58))*max(0.,v.y+.15)*li*.9;
      k+=vec3(1.,.93,.66)*step(.94,h)*pow(max(0.,sin(T*1.5+h*420.)),14.)*1.3;
      g=mix(g,k*(1.-.55*smoothstep(.58,.68,l)),smoothstep(.68,.64,l));}}
  return g;}
vec3 world(vec2 p){
  float aw=P.x,fire=P.y,asp=R.x/R.y;vec2 m=M*vec2(.018,.010);
  p.x+=.0026*sin(p.y*64.+T*3.1)*smoothstep(.22,-.2,p.y);
  float hot=.72+.55*aw,gl=exp(-length((p-vec2(0.,-.15))*vec2(.78,1.35))*2.3);
  float rk=fbm(p*vec2(3.,2.3)+m+3.),r2=fbm(p*vec2(7.,4.5)+9.);
  vec3 c=(vec3(.050,.014,.030)+vec3(.92,.20,.045)*gl*hot)*(.35+1.1*rk*(.6+.8*r2));
  for(int i=0;i<3;i++){float k=float(i),x=(k<.5?-.58:k<1.5?.30:.72)*asp/1.78,w=k<.5?.040:k<1.5?.020:.052;
    float v=p.x-x-m.x*.6-.012*sin(p.y*8.+k*2.),f=smoothstep(w,w*.3,abs(v)*(1.+.25*sin(p.y*17.+k)))*step(-.215,p.y);
    float fl=vn(vec2(v*70.,p.y*6.+T*1.7+k*5.));
    c=mix(c,mix(vec3(.86,.15,.02),vec3(1.,.76,.32),fl*fl*1.3),f);
    c+=vec3(1.,.26,.05)*exp(-abs(v)*9.)*.26*hot*smoothstep(-.3,-.1,p.y);}
  float hy=-.205;
  if(p.y<hy){float d=hy-p.y,z=1./(d+.085);
    c=melt(vec2(p.x*z*.42+m.x*3.,z*.36+T*.018))*hot+vec3(1.,.44,.12)*exp(-d*24.)*.75;}
  c+=vec3(1.,.36,.08)*exp(-abs(p.y-hy)*17.)*.34*hot;
  for(int i=0;i<2;i++){float k=float(i),n=mix(9.,5.2,k),x=p.x*n+k*3.7+M.x*.10*(k+1.),id=floor(x),f=abs(fract(x)-.5)*2.;
    float len=(.05+.24*h1(id+k*9.))*mix(.8,1.25,k),top=mix(.36,.44,k)-.05*cos(p.x*2.);
    float y=top-len*pow(max(0.,1.-f*(.95+.3*h1(id+4.))),1.5);
    float s=smoothstep(.004,-.004,y-p.y);
    vec3 ro=mix(vec3(.11,.026,.035),vec3(.030,.008,.016),k)*(.6+.9*r2)+vec3(1.,.30,.07)*exp(-(p.y-y)*32.)*.20*hot*(1.-.4*k);
    c=mix(c,ro,s);}
  {float e=abs(p.x)-asp*.5+.10+.085*fbm(vec2(p.y*4.+step(0.,p.x)*7.,2.))*1.6+.13*smoothstep(-.1,.5,p.y);
    vec3 ro=vec3(.040,.011,.020)*(.5+1.2*rk)+vec3(1.,.30,.07)*exp(-e*26.)*.18*hot;c=mix(c,ro,smoothstep(-.004,.006,e));}
  for(int i=0;i<2;i++){float k=float(i),s=mix(46.,27.,k);
    float y=mix(-.290,-.405,k)+.046*sin(p.x*(2.7-k*.9)+1.+k*2.2+m.x*k)+.020*sin(p.x*6.3+k*3.)+.115*smoothstep(.30,1.,abs(p.x)*1.78/asp)*(1.-.35*k);
    if(p.y<y){float d=y-p.y,li=(.24+1.05*exp(-d*7.5))*(.78+.42*aw)+fire*.55;
      c=pile((p+m*(k+.5))*vec2(s,s*1.35),li)+vec3(1.,.34,.07)*exp(-d*38.)*.5*hot;}}
  for(int i=0;i<3;i++){float k=float(i);vec2 q=p*vec2(8.+k*5.,4.5+k*2.6);q.y-=T*(.30+.16*k)*(1.+.8*aw);q.x+=.42*sin(T*.6+q.y*1.2+k*2.);
    vec2 id=floor(q),f=fract(q)-.5-(vec2(h2(id),h2(id+7.))-.5)*.7;
    c+=vec3(1.,.47,.12)*step(.74-.26*aw,h2(id+11.))*(smoothstep(.055,.0,length(f*vec2(1.,1.5)))*1.2+exp(-length(f)*12.)*.13)*(.55+.45*sin(T*6.+h2(id)*40.));}
  c+=vec3(1.,.42,.12)*fire*exp(-length((p-vec2(.28,.18))*vec2(.9,1.))*2.1)*.85;
  return c*(1.+.40*E);}`,
};
