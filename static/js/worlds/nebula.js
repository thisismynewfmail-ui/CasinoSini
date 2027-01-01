// Inside a nebula, under the shell of an old supernova. P.x is how hard it's raining comets, P.y a flash, 0 to 1.
export default {
  music: { bpm: 104, root: 42, chords: [[0, 7, 12, 15, 22], [-4, 3, 8, 15, 19], [3, 10, 15, 19, 22], [-2, 5, 10, 14, 21]], pluck: '0.23.4.2.31.4.2.', bass: '0..0....0..0..0.', drums: 'synth', voice: 'triangle' },
  glsl: `
// Crags of dark gas rising from the corners, torn at the edges. Above zero is inside.
float crags(vec2 p,float sm,float in1){
  vec2 w=p+.13*(vec2(vn(p*5.+3.),vn(p*5.+17.))-.5)+.055*(vec2(vn(p*14.+5.),vn(p*14.+29.))-.5);
  float x=w.x,h=-.60+.16*smoothstep(.22,.62,abs(x)/sm*.55);
  h+=.47*exp(-pow((x+sm-.03)/.075,2.))+.26*exp(-pow((x+sm-.20*in1)/.050,2.))+.17*exp(-pow((x+sm-.34*in1)/.06,2.));
  h+=.40*exp(-pow((x-sm+.05)/.085,2.))+.30*exp(-pow((x-sm+.22*in1)/.045,2.))+.13*exp(-pow((x-sm+.37*in1)/.06,2.));
  return (h-w.y)*.55;}
vec3 world(vec2 p){
  float asp=R.x/R.y,rush=P.x;
  vec2 m=M*.014,q=p*1.15+m*.5+vec2(.37,.12);
  vec3 c=mix(vec3(.055,.012,.085),vec3(.010,.008,.045),smoothstep(-.5,.45,p.y));
  c+=vec3(1.,.90,.96)*stars(p+m*.5,26.,.93)*.95+vec3(.80,.85,1.)*stars(p+m*.25,58.,.965)*.6;
  float w=fbm(q*1.15+vec2(T*.013,-T*.009)),n=fbm(q*1.7+w*2.1+vec2(0.,T*.01*(1.+rush*3.))),f=fbm(q*3.3-w*1.5+5.);
  float gas=smoothstep(.24,.80,n);
  vec3 col=mix(vec3(.30,.07,.72),vec3(.92,.16,.58),smoothstep(.34,.70,f));col=mix(col,vec3(1.,.56,.24),smoothstep(.66,1.02,n+f*.32));
  c+=col*gas*(.16+.98*gas)*(1.+.55*E+.5*rush);
  c+=mix(vec3(.04,.30,.92),vec3(.10,.72,.86),f)*pow(smoothstep(.34,.84,fbm(q*1.05+vec2(8.,3.)-T*.007)),1.5)*.82;
  c*=.50+.85*smoothstep(.20,.60,f+.18*n);
  vec2 v=(p-vec2(0.,.36)+m)*vec2(.80,1.);float d=length(v);vec2 u=v/(d+.001);
  float fil=vn(u*2.7+vec2(w*3.,d*8.-T*.05)),fi2=vn(u*(9.+d*6.)+vec2(d*17.-T*.12,d*9.));
  float r0=.33+.012*sin(T*.3),sh=exp(-pow((d-r0-.085*(fil-.5))/.034,2.))*(.20+.75*fil+.55*fi2*fi2);
  sh+=exp(-pow((d-r0*.72-.10*(fil-.5))/.05,2.))*.22*fi2;
  c+=mix(vec3(1.,.42,.24),vec3(.62,.34,1.),smoothstep(.25,.75,fil))*sh*(.62+.7*E+.9*P.y);
  c+=vec3(1.,.74,.60)*(exp(-d*11.)*(.40+.6*E)+exp(-d*3.2)*(.07+.25*E+.9*P.y));
  float pl=crags(p+m*1.7,.5*asp,min(1.,asp));
  float on=smoothstep(-.002,.006,pl);
  vec3 dust=mix(vec3(.075,.020,.085),vec3(.26,.075,.16),smoothstep(-.45,.15,p.y)*(.55+.6*vn(p*19.)));
  dust+=vec3(1.,.50,.34)*exp(-pl*64.)*smoothstep(-.55,.10,p.y)*(.75+.6*E+.9*P.y);
  c=mix(c,dust,on*.97);
  c+=vec3(1.,.42,.50)*exp(-abs(pl)*42.)*(1.-on)*.16;
  c+=vec3(1.,.72,.92)*P.y*.16;
  return c;}`,
};
