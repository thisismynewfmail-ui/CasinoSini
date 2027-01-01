// From a sunlit reef down a drop-off to the trench. P: depth (ln of the multiplier), distance sunk, lamp, dark (1 is pitch black).
export default {
  music: { bpm: 66, root: 38, chords: [[0, 7, 12, 14, 19], [-4, 3, 10, 12, 19], [-5, 2, 7, 14, 17], [-2, 5, 12, 14, 21]], pluck: '0.....3...2.....', bass: '0...............', drums: 'drip', voice: 'sine' },
  glsl: `
float caustic(vec2 p){vec2 i=p;float c=0.;for(int n=0;n<3;n++){float t=T*.55*(1.-2.6/float(n+2));i=p+vec2(cos(t-i.x)+sin(t+i.y),sin(t-i.y)+cos(t+i.x));c+=1./length(vec2(p.x/(sin(i.x+t)*90.),p.y/(cos(i.y+t)*90.)));}return pow(clamp(1.25-c*.25,0.,1.3),7.);}
float sparks(vec2 p,float n,float cut,float sp){vec2 g=p*n;g.y-=P.y*sp*n;vec2 i=floor(g);float s=h2(i);vec2 o=vec2(h2(i+5.),h2(i+9.))*.6+.2;return step(cut,s)*smoothstep(.13*(.4+s),0.,length(fract(g)-o))*(.56+.44*sin(T*(1.+2.*s)+s*50.));}
float cliff(float y,float s){return fbm(vec2(y*2.1+s*7.,s*3.))*.9+.22*vn(vec2(y*13.,s))+.07*vn(vec2(y*41.,s+2.));}
float weed(vec2 p,vec2 o,float h,float k){vec2 v=p-o;if(v.y<0.||v.y>h)return 0.;float t=v.y/h,x=.045*sin(t*3.6+T*.8+k*3.)*t+.02*sin(t*8.-T*1.1+k)*t;
  float n=h*30.,j=floor(t*n),f=fract(t*n),sd=mod(j,2.)*2.-1.,u=(v.x-x)*sd,l=.042*(1.15-t)*(.7+.5*h1(j+k*9.));
  return max(step(abs(v.x-x),.0032),step(0.,u)*step(u,l)*step(abs(f-.18-u/l*.55),.30*sin(clamp(u/l,0.,1.)*2.9+.15)));}
// Corals stand along the edge of the shelf: domes, fans and fingers
vec4 coral(vec2 p,float g,float sd){float n=9.,i=floor(p.x*n),f=fract(p.x*n)-.5,k=h1(i+sd*3.),y=(p.y-g+.012)*n;vec3 col=k<.25?vec3(1.,.34,.50):k<.5?vec3(1.,.62,.24):k<.75?vec3(.72,.38,1.):vec3(.35,.95,.72);
  float r=.34+.22*h1(i+4.),m;float sh=1.;
  if(k<.36){float d=length(vec2(f,y*1.15))/r;m=step(d,1.)*step(0.,y);sh=.55+.6*(1.-d)+.25*sin(atan(f,y)*16.);}
  else if(k<.70){float an=atan(f,y+.05),d=length(vec2(f,y));float br=step(.28,abs(fract(an*3.4+.16*sin(d*14.))-.5)*2.);m=step(d,r*2.1)*step(abs(an),.95)*max(br,step(d,.22))*step(0.,y);sh=.6+d*.7;}
  else{float q=f*5.,c=floor(q+.5);float hh=r*2.3*(1.-.22*abs(c))*(.75+.4*h1(i*7.+c));m=step(abs(q-c),.30)*step(abs(c),2.)*step(0.,y)*step(y,hh);sh=.6+.5*y/hh;}
  return vec4(col*sh,m);}
vec3 world(vec2 p){
  float a=P.x,asp=R.x/R.y,day=exp(-a*1.55);
  vec3 top=mix(vec3(.34,.90,.90),vec3(.03,.17,.44),smoothstep(0.,.75,a));top=mix(top,vec3(.006,.022,.085),smoothstep(.55,1.7,a));
  vec3 bot=mix(vec3(.015,.24,.50),vec3(.006,.045,.19),smoothstep(0.,.75,a));bot=mix(bot,vec3(.0015,.005,.024),smoothstep(.5,1.6,a));
  vec3 c=mix(bot,top,pow(smoothstep(-.66,.60,p.y),1.35));
  // The surface, and the light coming through it
  float s=p.y-.40-a*2.2;if(s>-.2&&a<.4){float cs=caustic(vec2(p.x*7./(1.2+s*2.4),(s+.3)*26.));c+=vec3(.75,1.,.95)*cs*smoothstep(-.02,.10,s)*1.1;c+=vec3(.6,1.,.95)*exp(-abs(s)*16.)*.22;}
  vec2 src=vec2(.16+M.x*.03,1.05);vec2 v=p-src;float an=v.x/max(.05,-v.y);
  float ray=vn(vec2(an*9.+T*.10,T*.16))*.6+vn(vec2(an*23.-T*.13,T*.2+4.))*.4;
  c+=vec3(.55,.95,.92)*pow(smoothstep(.40,.88,ray),1.6)*smoothstep(-.75,.55,p.y)*day*.62;
  // Far haze of fish and drifting specks
  c+=vec3(.75,.95,1.)*(sparks(p,26.,.90,.045)*.5+sparks(p+3.,44.,.93,.03)*.3)*(.10+.34*smoothstep(.2,1.,a));
  float lit=smoothstep(.85,2.,a);
  c+=(vec3(.25,1.,.85)*sparks(p+1.7,11.,.90,.030)+vec3(.45,.55,1.)*sparks(p+6.3,15.,.91,.040)+vec3(1.,.42,.85)*sparks(p+9.1,9.,.95,.022))*lit*1.25;
  c+=vec3(.06,.30,.55)*pow(fbm(p*1.7+vec2(T*.02,-P.y*.02)),2.5)*lit*.7;
  // A reef shelf with a drop-off down the middle. The walls stand back in open water and close in at the trench
  float half_=asp*.5,shelf=-.25+a*1.5,near=smoothstep(2.6,4.2,a);
  float gap=mix(min(.30,half_-.07),half_-.10,smoothstep(.10,1.1,a))-near*min(.12,half_*.3);
  for(int i=0;i<2;i++){float k=float(i),sd=p.x<0.?-1.:1.,yy=p.y-P.y*(.050+.055*k),lvl=shelf+(1.-k)*.10+.035*vn(vec2(p.x*7.+k*9.,k*5.))+.012*vn(vec2(p.x*31.,k));
    float wx=gap-.02-(1.-k)*min(.10,half_*.3)+.17*cliff(yy*1.25+k*9.,sd+k*4.)*(1.-.35*k)-.07+.05*smoothstep(lvl-.10,lvl,p.y);
    float d=abs(p.x)-wx,dd=lvl-p.y,inside=step(0.,d)*step(0.,dd);
    float tx=cliff(yy*3.+p.x*5.,sd+2.+k),ridge=smoothstep(.35,.75,vn(vec2(p.x*9.+tx*3.,yy*16.)));
    vec3 rock=mix(vec3(.07,.30,.42),vec3(.028,.135,.215),k)*(.45+.75*tx+.35*ridge);rock=mix(rock,mix(vec3(.010,.030,.075),vec3(.003,.009,.026),k),smoothstep(.35,1.5,a)*.92);
    rock+=vec3(.35,.90,.85)*exp(-d*34.)*(day*.34+.02);
    float sand=smoothstep(.055,.0,dd)*step(a,1.);rock=mix(rock,mix(vec3(.90,.93,.70),vec3(.20,.56,.62),1.-k)*(.5+.6*day),sand);rock+=vec3(.8,1.,.92)*caustic(vec2(p.x*12.,dd*60.+k*4.))*exp(-dd*13.)*day*.5*step(a,1.);
    c=mix(c,rock,inside);
    if(k>.5&&a<1.){vec4 co=coral(p,lvl,sd);c=mix(c,co.rgb*(.22+.9*day),co.a*step(.02,d));}
    c+=vec3(.3,1.,.82)*sparks(vec2(p.x,yy+P.y*.030),19.,.93,.030)*inside*lit*.9;}
  if(a<1.){float w=0.;for(int i=0;i<4;i++){float k=float(i),sd=i<2?-1.:1.;w=max(w,weed(p,vec2(sd*(half_-.045-.12*mod(k,2.)-.02*k),shelf-.02),.42+.14*h1(k+2.),k*2.1));}
    c=mix(c,mix(vec3(.02,.20,.19),vec3(.42,.74,.24),smoothstep(-.3,.25,p.y-a)*day),w);
    for(int i=0;i<9;i++){float k=float(i),dir=k<5.?1.:-1.;vec2 o=vec2((fract(h1(k)*.35+T*.021*dir+step(5.,k)*.4)-.5)*(asp+.3)+.03*sin(k*9.),.10*step(5.,k)+.05*sin(k*4.)+.012*sin(T*1.6+k)+a*1.2);vec2 v=(p-o)*vec2(dir,1.)*30.;
      float fs=smoothstep(1.,.75,length(v*vec2(.72,1.6)))+step(abs(v.x+1.5),.38)*step(abs(v.y),(-.95-v.x)*.72);c=mix(c,mix(k<5.?vec3(1.,.55,.16):vec3(1.,.92,.45),vec3(1.),step(.6,abs(fract(v.x*.9+.1)-.5)*2.)*.55)*(.35+.75*day),clamp(fs,0.,1.));}}
  // Vents on the trench floor
  float ve=smoothstep(3.,3.9,a);if(ve>.01){for(int i=0;i<2;i++){float k=float(i);vec2 o=vec2((k*2.-1.)*asp*.34,-.60);vec2 q=p-o;float n=fbm(vec2(q.x*5.,q.y*3.-T*.55)+k*9.);
    c+=vec3(1.,.34,.10)*exp(-length(q*vec2(2.2,1.))*3.4)*(.55+.45*sin(T*1.7+k*2.))*ve;c+=vec3(.9,.42,.25)*smoothstep(.42,.75,n)*exp(-abs(q.x)*(7.-q.y*3.))*smoothstep(.75,.0,q.y)*ve*.35;}}
  c+=vec3(.55,.85,1.)*exp(-length((p-vec2(0.,-.10))*vec2(.8,1.))*3.)*(.03+.22*E+.05*P.z);
  return c*(1.-.94*P.w);}`,
};
