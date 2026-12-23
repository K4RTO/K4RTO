// Shared by water vertices, spray and foam. One turn of phase is a flight.
export const tide = `
float arrival(float x,float t) {
  return phase*24.-.61*x-5.*t+.85*sin(13.*t-phase*3.)+.44*sin(phase*7.-9.*t);
}
float tideHeight(float x,float t,float depth) {
  float a=arrival(x,t)+3.65*max(depth,0.);
  float shoal=1.-smoothstep(.2,2.5,depth);
  return .058*sin(1.78*x+14.*t-phase*19.)+.039*sin(2.5*x-33.*t-phase*27.)
    +shoal*(.072+.135*cos(a)+.054*cos(2.*a-.55));
}
`;

export const coastalLight = `
// A short fan above each land/water intersection. The front rises quickly,
// carries inland, then breaks into droplets as it falls.
vec3 spray(float age,float spread,float height,float noise) {
  float arc=4.*age*(1.-age);
  float edge=arc*(1.-spread*spread)+.43*noise-height;
  if (age>=1. || edge<0. || (height>.32 && noise<-.14)) discard;
  return mix(vec3(.65,.81,.82),vec3(1.,.98,.92),clamp(height+noise,0.,1.));
}

vec3 seaLight(vec3 p,float depth,float t,float detail,float grain) {
  vec3 view=normalize(p);
  float a=arrival(p.x,t);
  float shoal=1.-smoothstep(.1,3.1,depth);
  float surge=a+3.65*max(depth,0.);
  float crest=cos(surge+.52*detail);
  float steep=sin(surge)*shoal;
  vec2 uv=vec2(p.x/120.,t/6.283185307);
  vec2 drift=.017*vec2(cos(phase*5.),sin(phase*5.));
  float ripples=texture(landNoise,uv*vec2(1.7,9.)-drift).r-.5;
  float chop=texture(landNoise,uv*vec2(4.,21.)+drift).r-.5;
  float slopeA=cos(1.78*p.x+14.*t-phase*19.);
  float slopeB=cos(2.5*p.x-33.*t-phase*27.);
  vec3 n=normalize(vec3(-.10*slopeA-.098*slopeB-.21*steep+.29*ripples,
                        1.,.067*slopeB-.042*slopeA+.31*chop+.105*steep));
  vec3 reflected=reflect(view,n);
  float fresnel=.025+.975*pow(1.-clamp(dot(n,-view),0.,1.),5.);
  vec3 sky=mix(vec3(.98,.79,.61),vec3(.38,.61,.84),smoothstep(.04,.82,reflected.y));
  vec3 deep=mix(vec3(.026,.145,.195),vec3(.095,.49,.46),shoal);
  vec3 water=mix(deep,sky,.085+.67*fresnel)+.052*ripples+.04*chop;
  // Low sun over the open, western horizon, with a broad aureole and narrow glints.
  float lobe=max(0.,dot(reflected,normalize(sunRay)));
  water+=vec3(1.,.82,.53)*(.18*pow(lobe,22.)+(.85+.23*chop)*pow(lobe,315.));
  float lace=texture(landNoise,uv*vec2(5.,6.)+vec2(.006*sin(a),.003*cos(a))).r;
  float swash=tideHeight(p.x,t,depth)+depth;
  float breaker=smoothstep(.50,.99,crest+.29*detail)*shoal;
  float retreat=1.-smoothstep(.04,1.27,abs(depth-.49+.3*cos(a-1.)));
  // A broken second edge trails the crest as water drains back over the shelf.
  float backwash=1.-smoothstep(.03,.24,abs(depth-.78+.42*cos(a-1.6)+.24*chop));
  float bubbles=smoothstep(.32,.76,lace+.26*ripples+.19*grain);
  float foam=(1.-smoothstep(.02,.43,swash+.22*grain))*.81
             +breaker*(.53+.52*lace)+retreat*smoothstep(.4,.84,lace+.27*detail)*.61;
  foam=clamp(foam*(.86+.38*chop+.20*grain)+.44*backwash*bubbles,0.,1.);
  water=mix(water,vec3(.92,.98,.95),foam);
  return mix(water,vec3(.55,.66,.71),smoothstep(12.,65.,p.z));
}
`;
