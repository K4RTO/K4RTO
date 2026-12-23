"use client";

import { useEffect, useRef } from "react";

import { treeTint, understory } from "./FlightUnderstory";
import { coastalLight, tide } from "./FlightCoast";
import { loadBark } from "./FlightLighting";
import { createFirs } from "./FlightTrees";
import { forestAtlas } from "./FlightForest";
import type { Flight } from "./wallpapers";

const PERIOD = 120;
const travel = (ms: number) => (ms / 1000) % PERIOD;

// A closed strip of terrain. All longitudinal harmonics repeat at the join.
function heightAt(x: number, z: number, scene: Flight) {
  const t = z * Math.PI * 2 / PERIOD;
  if (scene !== "mist") {
    const rock = Math.sin(x*.72+7*t)*.39 + Math.cos(x*1.87-17*t)*.18;
    const fold = Math.sin(3*t+x*.21)+.62*Math.cos(7*t-.31*x);
    if (scene==="alpine") {
      // Broad glacial shoulders with branching gullies, no clipped summit plane.
      const bank=x-4*Math.sin(2*t)-1.2*Math.cos(3*t);
      const rise=1-Math.exp(-bank*bank/213);
      const spur=Math.sin(.12*x+2*t+.48*fold);
      const ravine=Math.sin(.48*x-4*t+.8*spur+.4*fold);
      return -14.6+rise*(7.6+1.42*spur)+1.22*fold+.56*rock-.88*Math.exp(-9*ravine*ravine);
    }
    if (scene==="coast") {
      const bank=x-3-4.5*Math.sin(2*t)-2.8*Math.cos(5*t);
      const bed = -10+Math.min(5,bank*.73)+fold*1.55+rock;
      if (bed< -8.9 && bed> -13.6) {
        const ledge = Math.sin(2.21*x+24*t+.72*fold)*.63+Math.cos(1.32*x-33*t)*.37;
        const reef = Math.max(0,ledge-.26)*Math.min(1,-8.9-bed,bed+13.6);
        return bed+reef*2.35;
      }
      return Math.min(-3,bed);
    }
    const bank=Math.abs(x-3*Math.sin(2*t)-Math.cos(4*t))-2.6;
    // Stagger the shoulders on either bank without moving the waterline.
    const ridge=3.55+.94*Math.sin(.195*x+2*t)+.61*Math.cos(.32*x-3*t);
    const rise=bank*.6;
    const shoulder=Math.max(0,1-Math.abs(rise-ridge)/2);
    return -10+Math.min(ridge,rise)-.5*shoulder*shoulder+fold*.58+rock*.48;
  }
  return -11 + 3.7 * Math.cos(5*t + 1.45*Math.sin(x*.094 + t))
    + 1.85 * Math.sin(.153*x - 3*t) + 1.05 * Math.cos(.29*x + 8*t)
    + .44 * Math.sin(.57*x - 9*t) + .19 * Math.cos(1.25*x + 19*t);
}

function quality(scale:number, slow:number, stable:number, ceiling=1) {
  if (slow>=12) return Math.max(.7,scale-.15);
  return stable>=3 ? Math.min(ceiling,scale+.15) : scale;
}

function qualityMonitor() {
  let samples = 0, slow = 0, stable = 0, fastest = 1000/60;
  return (scale:number, dt:number, ceiling=1) => {
    if (dt>=8) fastest = Math.min(fastest,dt);
    if (dt>fastest*1.65 || (scale>=1 && dt>20)) slow++;
    // Hidden tabs reset the monitor on resume. React to sustained stalls early.
    if (++samples<90 && slow<12) return scale;
    stable = slow<=2 ? stable+1 : 0;
    const next = quality(scale,slow,stable,ceiling);
    if (next!==scale) stable = 0;
    // Refresh rate can change when moving between displays or entering low power mode.
    fastest = 1000/60;
    samples = slow = 0;
    return next;
  };
}

// Accumulate deadlines on displays faster than 120 Hz, without catch-up bursts.
function nextDraw(now:number, due:number) {
  const interval = 1000/120;
  return now-due>=interval ? now+interval : due+interval;
}

function fogSteps(touch:boolean, scale:number) {
  return touch ? (scale<1 ? 2 : 3) : (scale<1 ? 4 : 6);
}

// Normalize to unit height for the CPU shadow projection and both shaders.
const inlandSun = [.82,1,.56] as const;
const coastalSun = [-.28/.48,1,.84/.48] as const;

// Project branch tiers onto y=0 parallel to the shader's sunlight.
// R stores optical coverage, G the highest blocker along that ray.
function castCrown(map:Uint8Array,x:number,y:number,z:number,h:number,width:number,ray:readonly number[]=inlandSun) {
  if (Math.abs(x)>44) return;
  const steps = Math.ceil(9*h);
  for (let k=0;k<steps;k++) {
    const t=k/steps, level=y+h*(.2+.8*t);
    const cx=Math.round(512+8*(x-ray[0]*level)), cz=Math.round((z-ray[2]*level)*1024/PERIOD);
    const r=1+width*7*(1-t)*(.78+.22*Math.cos(k*2.4));
    for (let j=-Math.floor(r);j<=r;j++) {
      for (let i=-Math.floor(r);i<=r;i++) {
        const opacity=1-(i*i+j*j)/(r*r);
        if (opacity<=0) continue;
        const index=2*(((cz+j)&1023)*1024+cx+i);
        const gaps=((cx*31+(cz+j)*13+i*47+k*23)&31)/31;
        map[index]=Math.max(map[index],opacity*(148+105*gaps));
        map[index+1]=Math.max(map[index+1],Math.round(255*(1+level/24)));
      }
    }
  }
}

function terrain(scene: Flight) {
  const water = scene==="coast" || scene==="aurora";
  // Half-unit samples near the flight path, coarser flanks outside the foreground.
  const xs: number[] = [];
  for (let x=-104; x<104; x+=Math.abs(x+.25)<20 ? .5 : Math.abs(x+.25)<48 ? 1 : 2) xs.push(x);
  xs.push(104);
  const stride = xs.length;
  const heights = new Float32Array(PERIOD*2*stride);
  for (let j=0; j<PERIOD*2; j++) {
    for (let i=0; i<stride; i++) heights[j*stride+i]=heightAt(xs[i],j/2,scene);
  }
  const sample = (i:number,j:number) => heights[((j+PERIOD*2)%(PERIOD*2))*stride+i];
  // At most one spray quad per horizontal grid edge, two rows per unit.
  const rowSize = (stride-1)*(scene==="coast" ? 24 : 12) + (168+40*5)*6 + 40*24;
  const points = new Float32Array(PERIOD*rowSize*6);
  const roots = new Float32Array(PERIOD*40*5*7);
  let rootCount = 0;
  const rows = [0];
  // Project each fir onto a periodic 128 x 120 ground strip.
  const shadows = new Uint8Array(1024*1024*2);
  let cursor = 0;
  function vertex(x:number,y:number,z:number,u:number,v:number,shade:number) {
    points[cursor++]=x; points[cursor++]=y; points[cursor++]=z;
    points[cursor++]=u; points[cursor++]=v; points[cursor++]=shade;
  }
  let seed = 917;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  function ground(i:number,j:number) {
    const h = sample(i,j);
    const a = Math.max(0,i-1), b = Math.min(stride-1,i+1);
    const dx = (sample(a,j)-sample(b,j))/(xs[b]-xs[a]);
    const dz = sample(i,j-1)-sample(i,j+1);
    // Keep signed elevation above sea level for shoreline interpolation.
    // Bias by 16 so all ground values stay below the positive crown range.
    vertex(xs[i],water ? Math.max(-10,h) : h,j/2,dx,dz,water ? h+10-16 : 0);
  }
  // Interpolate the same pair of triangles used by ground(), including at z=120.
  function surfaceAt(u:number,v:number,k:number) {
    const j=Math.floor(v*2);
    const a=(u-xs[k])/(xs[k+1]-xs[k]), b=v*2-j;
    const right=sample(k+1,j), top=sample(k,j+1);
    return a+b<=1 ? (1-a-b)*sample(k,j)+a*right+b*top
      : (a+b-1)*sample(k+1,j+1)+(1-b)*right+(1-a)*top;
  }
  const center=xs.indexOf(0);
  const floorAt = (x:number,z:number) => Math.abs(x)<20
    ? surfaceAt(x,z,center+Math.floor(2*x)) : heightAt(x,z,scene);
  for (let z=0; z<PERIOD; z++) {
    for (let j=z*2; j<z*2+2; j++) {
      for (let i=0; i<stride-1; i++) {
        ground(i,j); ground(i+1,j); ground(i,j+1);
        ground(i+1,j); ground(i+1,j+1); ground(i,j+1);
        if (scene==="coast") {
          const lo=sample(i,j)+10, hi=sample(i+1,j)+10;
          if ((lo<0)===(hi<0)) continue;
          const shore=xs[i]-lo*(xs[i+1]-xs[i])/(hi-lo);
          const power=Math.min(1,Math.abs(hi-lo)*1.65);
          // Material 7 marks spray. All six corners share one impact point.
          const emit=(u:number,v:number)=>vertex(shore,-10,j/2,u,v,7+power);
          emit(-1,0); emit(1,0); emit(-1,1);
          emit(-1,1); emit(1,0); emit(1,1);
        }
      }
    }
    let cell=0;
    for (let x=-104; x<104; x++) {
      while(xs[cell+1]<=x) cell++;
      const near = x>=-20 && x<20;
      const t = z*Math.PI*2/PERIOD;
      const moisture = .52+.26*Math.sin(.39*x+3*t+Math.sin(7*t))+.22*Math.cos(.68*x-6*t);
      if (near) understory(x,z,moisture,water,scene==="alpine",floorAt,vertex);
      const count = near ? 5 : 1;
      for (let i=0; i<count; i++) {
        if (random()>.14+moisture) continue;
        const u=x+random(), v=z+random();
        const alpine=scene==="alpine";
        let y=heightAt(u,v,scene)-.09;
        if (water && y < (scene==="coast" ? -9.45 : -9.85)) continue;
        let slope = Math.abs(heightAt(u+.4,v,scene)-heightAt(u-.4,v,scene));
        if (alpine) {
          slope=Math.hypot(slope,heightAt(u,v+.4,scene)-heightAt(u,v-.4,scene));
          const grove=.5+.5*Math.sin(.85*u+5*t+1.7*moisture);
          if (slope>.77 || y>-7.8+grove || random()>(.10+.58*grove*grove)*(1-slope)) continue;
          y=surfaceAt(u,v,cell+(u>=xs[cell+1] ? 1 : 0))-.05;
        } else if (slope>.56+random()*.95) continue;
        const h=(.64+random()*1.05)*(.71+.53*moisture)*(alpine ? .67-.19*slope : 1);
        const r=h*(.25+.13*random()), shade=treeTint(moisture,slope,y,random());
        const lean=(random()-.5)*r*.44;
        castCrown(shadows,u,y,v,h,r,scene==="coast" ? coastalSun : inlandSun);
        if (near) {
          roots[rootCount++]=u; roots[rootCount++]=y; roots[rootCount++]=v;
          roots[rootCount++]=h; roots[rootCount++]=r; roots[rootCount++]=lean; roots[rootCount++]=shade;
        }
        // The sign encodes the side, the magnitude carries height for projected LOD.
        function corner(side:number,top:number) {
          vertex(u+side*r+top*lean,y+top*h,v,side*h,top,shade);
        }
        corner(-1,0); corner(1,0); corner(-1,1);
        corner(-1,1); corner(1,0); corner(1,1);
      }
    }
    rows.push(cursor/6);
  }
  return { data:points.subarray(0,cursor), rows, shadows, roots:roots.subarray(0,rootCount) };
}

// The camera travels 120 units in a loop. Integer harmonics keep both
// the moving air and the vegetation continuous at the world seam.
const windField = `
float gust(float x,float z) {
  float t = z*.05235987756;
  float wave = .48*sin(.73*x+5.*t-19.*phase);
  float eddy = .24*sin(1.31*x-9.*t-31.*phase);
  return .14+wave+eddy+.14*sin(.29*x+2.*t-7.*phase);
}`;

const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 crown;
layout(location=2) in vec4 root;
layout(location=3) in vec3 shape;
uniform float detailRange;
uniform float plantRange;
uniform float phase;
uniform float flutter;
uniform bool ocean;
uniform vec3 sunRay;
${tide}
${windField}
flat out float species;
flat out vec4 crownFrame;
uniform float cameraZ;
uniform float cameraX;
uniform bool solid;
uniform float offset;
uniform float aspect;
out vec3 tree;
out vec3 world;
out float track;
out float blend;
out float lighting;
out vec2 woodAxis;
void main() {
  vec3 p = position;
  tree = crown;
  float depth = p.z+offset;
  float height = abs(crown.x);
  lighting = 0.;
  woodAxis = vec2(0.);
  float tint = solid ? shape.z : crown.z;
  species = tint<.70 ? 0. : tint<.88 ? 1. : 2.;
  if (solid) {
    depth = root.z;
    height = root.w;
    float angle = shape.z*133.;
    mat2 rotation = mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
    vec2 radial = rotation*position.xz;
    float h = position.y;
    float reach = length(radial);
    if (species==1.) {
      // A clear lower bole and upswept, broad upper limbs.
      h += .26*smoothstep(0.,.19,h)*(1.-h)+.08*reach;
      radial *= .96+.35*h;
    } else if (species==2.) {
      h -= .105*reach;
    } else {
      radial *= 1.-.32*max(0.,h);
    }
    p = vec3(root.x+shape.x*radial.x+shape.y*h,
             root.y+height*h,root.z+shape.x*radial.y);
    float anchor = root.z+cameraZ;
    float breeze = gust(root.x,anchor);
    float flex = max(0.,h);
    // Match trunk and branch motion at the joints. Only the free tips flutter.
    float bend = height*flex*.035*breeze;
    float tip = sin(phase*49.-root.x+anchor*.3141592654+position.y*6.);
    float freeTip = reach*smoothstep(0.,.15,h);
    bend += shape.x*freeTip*.055*tip;
    if (crown.z>2.5 && flutter>0.) {
      bend += .009*crown.y*flutter*sin(phase*113.+angle+position.x*9.+h*11.);
    }
    p.x += bend;
    p.y -= .013*freeTip*abs(breeze);
    vec2 direction = crown.z<2.5 ? rotation*crown.xy : radial;
    woodAxis = direction;
    lighting = .16+.32*h+.32*dot(direction,normalize(sunRay.xz))+.13*shape.z;
  } else if (ocean && crown.z>6.5) {
    float a=arrival(p.x,p.z*.05235987756);
    float age=fract((a+.57)/6.283185307)*2.95;
    float power=crown.z-7.;
    float rise=clamp(4.*age*(1.-age),0.,1.);
    float amount=(.36+.64*power)*(1.-smoothstep(15.,33.+flutter*10.,depth));
    lighting=age;
    p.x+=amount*(crown.x*(.34+.48*rise)+.25*rise);
    p.y+=amount*crown.y*(.63+.39*power)*rise;
    p.z-=.08;
  } else if (ocean && crown.z<=0.) {
    float depthBelow=-(crown.z+16.);
    float lift=tideHeight(p.x,p.z*.05235987756,depthBelow);
    p.y=max(-10.-depthBelow,-10.+lift);
  } else if (crown.z>3.5) {
    tree.x=sign(crown.x);
    float limit = plantRange*(crown.z>5.5 ? 1. : .81);
    lighting = 1.-smoothstep(.68*limit,limit,depth);
    if (lighting>0. && crown.y>0.) {
      float wind = gust(p.x,p.z);
      float ripple = sin(p.x*2.6+p.z*.837758041-62.*phase);
      float bend = (.071*wind+.017*ripple)*lighting*crown.y;
      p.x += bend;
      p.y -= abs(bend)*.29;
    }
    p.y -= (1.-lighting)*crown.y*height;
  } else if (crown.z>0.) {
    tree.x = sign(crown.x);
    if (crown.y>0. && depth<56.) {
      p.x += .035*height*crown.y*gust(position.x,position.z)*(1.-smoothstep(24.,56.,depth));
    }
  }
  float limit = min(detailRange,height*16.);
  blend = 1.-smoothstep(.54,1.,depth/max(.001,limit));
  float baseY = solid ? root.y : position.y-height*crown.y;
  crownFrame=vec4(baseY,depth,1./max(.001,height),tint*127.);
  float d = solid ? p.z : depth;
  // Instanced roots arrive in camera space; anchor noise and shadows to the terrain.
  track = solid ? p.z+cameraZ : p.z;
  world = vec3(p.xy,d);
  float shift=cameraX*min(1.,d*.125);
  gl_Position = vec4((p.x-shift) * 2.0/aspect, p.y * 2.0 + .44*d, 1.0086*d - 1.0, d);
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 tree;
in vec3 world;
in float track;
in float blend;
in float lighting;
in vec2 woodAxis;
flat in float species;
flat in vec4 crownFrame;
uniform int mode;
uniform float phase;
uniform sampler2D landNoise;
uniform sampler2D firs;
uniform sampler2D canopy;
uniform sampler2D barkColor;
uniform sampler2D barkNormal;
uniform float barkMix;
uniform int steps;
uniform vec3 sunRay;
${windField}

vec2 canopyUV(vec3 p,float wind) {
  vec2 plane=p.xz-sunRay.xz*p.y;
  plane.x-=.054*wind;
  return vec2(.5+plane.x/128.,plane.y/120.);
}

float shadeAt(vec3 p,float wind) {
  vec2 block = textureLod(canopy,canopyUV(p,wind),0.).rg;
  float top = (block.g-1.)*24.;
  return block.r*smoothstep(-.24,.24,top-p.y)*(1.-smoothstep(39.,43.,abs(p.x)));
}

// Single scattering over the last few metres of the view ray. Sample in
// world space so that shafts remain fixed to gaps in the moving canopy.
float driftingMist(vec3 p,float wind) {
  float z=p.z*.05235987756;
  float roll=sin(.57*p.x+4.*z-phase*3.+.31*p.y+.1*wind);
  float veil=sin(1.03*p.x-7.*z-phase*5.+.8*roll);
  return .93+.29*roll+.17*veil;
}

vec3 mistLight(vec3 base,vec3 p,float wind) {
  if (world.z>56. || p.y> -2.) return base;
  float fade=(1.-smoothstep(32.,56.,world.z))*smoothstep(2.,4.,-p.y);
  float flow=driftingMist(p,wind);
  if (mode==3) {
    float low=smoothstep(4.,11.,-p.y);
    return mix(base,vec3(.17,.33,.46),.105*fade*flow*low);
  }
  vec3 view=normalize(world);
  float reach=min(length(world)*.64,5.2);
  float ds=reach/float(steps);
  float trans=1., scatter=0., shaft=0.;
  float density=(mode==0 ? .045+.026*smoothstep(7.,23.,world.z) : mode==1 ? .037 : .032)*flow;
  for(int i=0;i<6;i++) {
    if (i>=steps) break;
    vec3 q=p-view*((float(i)+.5)*ds);
    float mist=smoothstep(1.8,9.,-q.y);
    float opacity=1.-exp(-density*mist*ds);
    float beam=1.-shadeAt(q,wind);
    // Contrast open rays with the surrounding canopy, leaving open sky clear.
    float nearby=textureLod(canopy,canopyUV(q,wind),3.5).r;
    float clearing=smoothstep(.11,.44,nearby)*smoothstep(.65,.99,beam);
    shaft+=trans*opacity*clearing;
    scatter+=trans*opacity*beam*beam;
    trans*=1.-opacity;
  }
  float mu=dot(view,normalize(sunRay));
  float phaseHG=.84*inversesqrt(max(.36,1.16-.8*mu));
  vec3 sky=mode==0 ? vec3(.47,.55,.68) : vec3(.72,.76,.84);
  vec3 sunlight=mode==0 ? vec3(.88,.83,.79) : vec3(1.,.77,.49);
  vec3 fogged=base*trans+sky*.28*(1.-trans)+sunlight*scatter*phaseHG;
  fogged += sunlight*shaft*phaseHG*(mode==0 ? .94 : 1.36)*(1.-clamp(base,0.,1.));
  return mix(base,fogged,fade);
}

vec3 litBark(vec3 p, float shade, vec3 fallback) {
  if (barkMix<=0.) return fallback;
  vec2 st=vec2((p.x+p.z)*2.+.023*sin(4.*p.y+p.x),p.y*.97);
  vec3 albedo=texture(barkColor,st).rgb;
  vec3 bump=texture(barkNormal,st).xyz*2.-1.;
  vec3 axis=normalize(vec3(woodAxis.x,.001,woodAxis.y));
  vec3 tangent=vec3(-axis.z,0.,axis.x);
  vec3 n=normalize(axis*max(.3,bump.z)+.7*(tangent*bump.x+vec3(0.,bump.y,0.)));
  vec3 l=normalize(sunRay),v=normalize(-world),h=normalize(l+v);
  float nl=max(dot(n,l),0.), nv=max(dot(n,v),.01);
  float nh=max(dot(n,h),0.), rough=clamp(.91-.35*albedo.g,.65,.9);
  float a2=rough*rough*rough*rough;
  float denom=1.+nh*nh*(a2-1.);
  float D=a2/(3.14159*denom*denom);
  float k=(1.+rough)*(1.+rough)/8.;
  float F=.04+.96*pow(clamp(1.-dot(v,h),0.,1.),5.);
  float spec=D*F/(4.*mix(nv,1.,k)*mix(nl,1.,k));
  float direct=mode==3 ? 0. : nl*(1.-shade);
  float furrow=1.-smoothstep(.14,.32,albedo.g+.08*bump.x);
  vec3 linear=albedo*albedo*(.20+.76*direct)*(1.-.24*furrow)+spec*direct;
  return mix(fallback,sqrt(max(vec3(0.),linear)),barkMix);
}
${tide}
${coastalLight}
out vec4 color;
void main() {
  float d = world.z;
  float y = world.y;
  float x = world.x;
  float t = track * .05235987756;
  vec2 uv = vec2(x + y*.42, track) / 120.;
  float grain = texture(landNoise,uv*9.).r-.5;
  float patchNoise = texture(landNoise,uv).r-.5;
  if (tree.z>6.5) {
    float fleck=textureLod(landNoise,(tree.xy+vec2(track,lighting))*.11,0.).r-.5;
    if (steps<=3 && abs(tree.x)>.77) discard;
    color=vec4(spray(lighting,abs(tree.x),tree.y,fleck),1.);
    return;
  }
  vec3 normal = normalize(vec3(tree.x,1.,tree.y));
  vec3 point = vec3(x,y,track);
  float sun = dot(normal,normalize(sunRay));
  float wind=gust(x,track);
  float shadow = shadeAt(point,wind);
  float light = .45+.24*sun+.17*patchNoise-.34*shadow;
  bool bark = false;
  bool plant = tree.z>3.5;
  float edgeLight = 0.;
  float snowLoad = 0.;
  // Complementary coverage avoids a hard silhouette swap or a second blend pass.
  if (tree.z>0. && !plant) {
    bool mesh = blend>=1.;
    if (blend>0. && blend<1.) {
      // Project both surfaces onto the root plane so branch depth cannot split the mask.
      float h=clamp((y*crownFrame.y/d-crownFrame.x)*crownFrame.z,0.,1.);
      float seed=crownFrame.w;
      float threshold = .10+.80*h+.075*sin(23.*h+seed);
      mesh = threshold<blend;
    }
    if ((tree.z>1.5) != mesh) discard;
  }
  if (plant) {
    float h=tree.y, side=abs(tree.x)/max(.01,sqrt(lighting));
    float fleck=textureLod(landNoise,tree.xy*.027,1.-lighting).r;
    if (tree.z>5.5) {
      float lobes=.064*cos(11.*tree.x+3.*h)+.04*sin(16.*h);
      if (length(vec2(side,(h-.34)*1.48))>.71+.19*fleck+lobes) discard;
    } else if (tree.z>4.5) {
      float frond=abs(fract(7.*h-2.4*side)-.5);
      if (side>.08+.76*sin(3.14*h) || (side>.06 && frond>.27+.13*fleck)) discard;
    } else {
      float blade=abs(fract(6.*tree.x/(.52+.48*h)+h*h)-.5);
      if (blade>.39*(1.-h)+.07 || side>.32+.68*h) discard;
    }
    light=.13+.53*h+.24*fleck-.22*shadow+.09*tree.x;
    snowLoad=smoothstep(.16,.79,h+.25*fleck);
  } else if (tree.z>2.5) {
    float leaf = textureLod(landNoise,tree.xy*vec2(.036,.069),smoothstep(7.,18.,d)).r;
    float needle = sin(52.*tree.y-abs(tree.x)*11.+leaf*3.);
    float edge=.57+.32*leaf+.17*needle;
    if (abs(tree.x)>edge) discard;
    float forwardLight=pow(max(0.,dot(normalize(world),normalize(sunRay))),2.);
    edgeLight = smoothstep(.15,.85,tree.y)*(.38+.62*leaf)*smoothstep(.08,.65,lighting);
    if (mode!=3) {
      float tips=smoothstep(.21,.94,abs(tree.x))*(.55+.45*leaf);
      edgeLight=(edgeLight+forwardLight*(.26*leaf+.38*tips))*(1.-.78*shadow);
    }
    light=clamp(lighting+.21*leaf+.085*needle-.15*shadow+.08*grain,.08,1.);
    snowLoad=.18+.43*leaf+.24*needle;
  } else if (tree.z>1.5) {
    bark = true;
    // Longitudinal fissures in world space; texture repeats after 120 units.
    vec2 grainUV=vec2((x+track)*.25+y*.003,y*.028);
    float ridge=textureLod(landNoise,grainUV,0.).r;
    float crack=smoothstep(.32,.49,abs(ridge-.5));
    light=lighting+.29*grain+.22*ridge-.43*crack-.13*shadow;
  } else if (tree.z > 0.) {
    vec2 st = vec2(.5+.47*tree.x,1.-tree.y);
    float slot = min(7.,floor((tree.z-.52)*16.6667));
    vec4 fir = texture(firs,vec2((max(0.,slot)+st.x)/8.,st.y));
    if (mode==3 || mode==1) {
      // Keep coarse mip levels from merging adjacent crowns into a flat skyline.
      float firTip = .045+1.18*(1.-tree.y);
      if (abs(tree.x)>mix(1.,firTip,smoothstep(8.,23.,d))) discard;
    }
    // Preserve thin branches when a small crown spans only a few texels.
    float small=smoothstep(12.,48.,d*crownFrame.z);
    if (fir.a < mix(.40,.18,small)) discard;
    bark = fir.r>.55;
    snowLoad=fir.b;
    light = .05+.21*tree.y+.13*tree.x+.63*fir.g+.10*grain+.19*(tree.z-.7);
    if (bark) light=.22+.13*tree.x;
  }
  vec3 tint = species==0. ? vec3(.84,1.,.97) : species==1. ? vec3(1.19,1.08,.73) : vec3(.81,.94,1.12);
  if (plant) tint = tree.z>5.5 ? vec3(.85,.93,.62) : vec3(1.24,1.13,.69);
  if (plant && mode==1) tint=vec3(.93,.96,1.);
  vec3 wood = vec3(.165,.104,.066)*(.58+max(0.,light));
  if (bark && tree.z>1.5) wood=litBark(point,shadow,wood);
  if (mode != 0) {
    float detail = patchNoise+.55*(texture(landNoise,uv*4.).r-.5)+.28*grain;
    float shade = clamp(.19+.42*normal.y+.26*sun+.24*detail,0.,1.);
    float elevation = tree.z+16.;
    vec3 surface;
    if (mode==2 && tree.z<=0.) {
      float runup=tideHeight(x,t,-elevation);
      if (elevation<runup) {
        vec3 water=seaLight(world,-elevation,t,detail,grain);
        float alpha=1.-smoothstep(30.,76.,d);
        color=vec4(water*alpha,alpha);
        return;
      }
    }
    if (mode == 1) {
      float strata = texture(landNoise,vec2((x+.3*y)*.032,track/120.+y*.004+.009*patchNoise)).r-.5;
      float seam = abs(strata+.15*grain+.14*detail);
      float fissure=(1.-smoothstep(.01,.092,seam))*(1.-smoothstep(18.,46.,d));
      float snow = smoothstep(.37,.84,normal.y-.025*(y+7.)+.32*detail+.17*strata-.14*fissure-.10*normal.x);
      float driftLine=smoothstep(.18,.72,normal.y+.21*strata-.24*normal.x);
      snow*=.71+.29*driftLine;
      shade*=1.-.39*fissure;
      surface = mix(vec3(.15,.19,.28)*(.55+shade), vec3(.57,.65,.81)+vec3(.26,.21,.14)*sun+.09*detail,snow);
      surface += .14*strata*(1.-snow)-vec3(.07,.045,.012)*snow*max(0.,-sun);
      surface += vec3(.32,.19,.09)*smoothstep(-9.,-3.,y)*shade;
      float rim=1.-clamp(dot(normal,-normalize(world)),0.,1.);
      surface+=vec3(.29,.16,.075)*rim*rim*snow*smoothstep(-.32,.48,sun);
      if (tree.z<=0. && d<36.) {
        // Wind combs snow across the slope while exposed stone follows the bedding.
        float relief=1.-smoothstep(12.,36.,d);
        float drift=sin(4.1*x+39.*t+2.3*y+3.2*patchNoise);
        float ledge=smoothstep(.56,.93,cos(8.*y+2.*x+6.*t+3.*strata));
        float glint=pow(max(0.,dot(reflect(normalize(world),normal),normalize(sunRay))),12.);
        surface+=relief*mix(vec3(.085,.075,.071)*(ledge-.52-fissure),
          vec3(.026,.025,.022)*drift*(.52+shade)+vec3(.16,.13,.105)*glint,snow);
      }
      if (tree.z>0.) {
        float frost=smoothstep(.28,.84,snowLoad+.19*detail+.13*light-.09*shadow+.045*grain);
        vec3 needles=vec3(.095,.155,.205)*(.64+light);
        vec3 powder=mix(vec3(.40,.49,.65),vec3(.97,.82,.76),clamp(light-.35*shadow,0.,1.));
        surface=mix(needles,powder,.78*frost);
      }
      surface=mix(surface,vec3(.78,.75,.85),.65*smoothstep(12.,17.,-y));
    } else if (mode==3 && elevation<0.) {
      vec2 drift = vec2(cos(phase*3.),sin(phase*3.))*.012;
      float ripple = (texture(landNoise,uv*vec2(.46,6.)+drift).r-.5)*.14 + detail*.036;
      // March the reflected ray through the existing canopy projection.
      vec3 n=normalize(vec3(.075*detail,1.,ripple));
      vec3 ray=reflect(normalize(world),n);
      float cover=0.;
      int taps=steps<=3 ? 2 : 4;
      for (int i=0;i<taps;i++) {
        vec3 q=point+ray*((float(i)+.6)*8./float(taps));
        vec2 blocker=textureLod(canopy,canopyUV(q,wind),2.).rg;
        cover=max(cover,blocker.r*smoothstep(-.8,.8,(blocker.g-1.)*24.-q.y));
      }
      float curtain=6.*ray.x+3.*ray.y+sin(3.*t)+phase+5.*ripple;
      float arc=.5+.5*sin(curtain+.37*sin(4.*phase+ray.x*9.));
      float fresnel=pow(1.-clamp(dot(-normalize(world),n),0.,1.),5.);
      vec3 sky=vec3(.09,.23,.34)+vec3(.054,.39,.26)*pow(arc,4.);
      sky+=vec3(.066,.081,.21)*arc*arc*(.5+.5*cos(3.*curtain-4.*phase));
      sky*=1.+(.18*grain+.12*detail)*arc;
      surface=mix(vec3(.025,.085,.145),sky,(.40+.53*fresnel)*(1.-.87*cover))+ripple*.31;
    } else if (mode==2) {
      surface = mix(vec3(.20,.18,.16),vec3(.65,.53,.35),shade);
      surface=mix(surface,vec3(.17,.225,.115)*(.62+shade),smoothstep(-9.4,-8.3,y)*.8);
      if(tree.z>0.) surface=vec3(.26,.365,.17)*light+vec3(.018,.042,.028);
      else {
        float wash=.13*cos(arrival(x,t)-1.1);
        float wet=1.-smoothstep(.11,.67,elevation+.13*detail-wash);
        float strata=sin(6.4*y+1.7*x+5.*t+2.3*patchNoise);
        float cleft=1.-smoothstep(.01,.09,abs(detail+.27*grain+.14*strata));
        vec3 face=normalize(normal+vec3(.16*detail,.075*strata,.09*grain));
        float flash=pow(max(0.,dot(reflect(normalize(world),face),normalize(sunRay))),mix(10.,32.,wet));
        vec3 rock=vec3(.38,.34,.31)*(.44+.61*shade+.17*grain-.22*cleft+.066*strata);
        rock=rock*(1.-wet*.48)+wet*vec3(.63,.68,.72)*(.08+.72*flash*(1.-.65*cleft));
        surface=mix(rock,surface,smoothstep(.46,1.72,elevation+.25*detail));
      }
    } else {
      surface = vec3(.33,.49,.67)*shade;
      if (tree.z>0.) surface=vec3(.038,.099,.166)+vec3(.145,.208,.268)*smoothstep(.29,.91,light);
    }
    if (bark) surface = wood*(mode==3 ? .5 : 1.);
    else if (tree.z>0.) {
      surface *= tint;
      if (mode==1) surface += vec3(.49,.33,.21)*edgeLight;
      if (mode==2) surface += vec3(.32,.29,.09)*edgeLight;
      if (mode==3) surface += vec3(.055,.15,.21)*edgeLight;
    }
    if (tree.z<=0. && elevation>=0.) surface *= 1.-.58*shadow;
    if (tree.z>0. || elevation>=0.) surface=mistLight(surface,point,wind);
    vec3 air = mode==1 ? vec3(.74,.71,.81) : mode==2 ? vec3(.72,.73,.72) : vec3(.15,.33,.49);
    surface=mix(surface,air,.54*smoothstep(10.,72.,d));
    float alpha = 1.-smoothstep(30.,76.,d);
    if (mode==1) {
      // Attenuate the shaded surface as a whole, never its projected height.
      float bank=d+2.*sin(.24*x+3.*t)+1.5*sin(.45*x-4.*t);
      float roll=.5+.5*sin(.23*x+4.*t+.7*sin(.52*x-3.*t));
      vec3 cloud=mix(vec3(.53,.55,.68),vec3(.71,.66,.76),.3*roll+.7*smoothstep(5.,15.,-y));
      surface=mix(surface,cloud,smoothstep(23.,44.,bank));
      alpha=1.-smoothstep(44.,64.,bank);
    }
    if (mode==3) {
      // Keep near ridges opaque. World-space folds vary the extinction distance.
      float folds=sin(.32*x+3.*t)+.65*cos(.56*x-5.*t);
      float valley=smoothstep(5.,10.,-y+.72*folds);
      float path=d+3.*folds;
      vec3 haze=mix(vec3(.078,.155,.252),vec3(.118,.25,.372),valley);
      surface=mix(surface,haze,smoothstep(14.,48.,path));
      alpha=1.-smoothstep(48.,68.,path);
    }
    color=vec4(surface*alpha,alpha);
    return;
  }
  vec3 forest = mix(vec3(.044,.091,.16), vec3(.24,.335,.44),light);
  if (bark) forest = wood*.64+vec3(.016,.026,.047);
  else if (tree.z>0.) forest = forest*tint+mix(vec3(.22,.20,.17),vec3(.10,.14,.19),shadow)*edgeLight;
  forest = mix(forest,vec3(.56,.62,.71),.07*smoothstep(-12.,-5.,y));
  forest=mistLight(forest,point,wind);
  float roll=sin(.32*x+3.*t-6.*phase+.6*patchNoise);
  float valley = smoothstep(6.,15.,-y + 1.6*sin(.22*x+y*.4)+1.27*roll);
  float haze = 1.-exp(-.016*max(0.,d-6.));
  vec3 ridge = mix(forest, vec3(.59,.61,.75),haze);
  ridge = mix(ridge,vec3(.80,.82,.90),valley*(.10+.68*smoothstep(8.,34.,d)));
  color = vec4(mix(ridge,vec3(.83,.77,.78),smoothstep(78.,114.,d)),1.);
}`;

function createScene(gl: WebGL2RenderingContext, sceneId: Flight) {
  const program = gl.createProgram();
  if (!program) return;
  for (const [kind,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
    const shader = gl.createShader(kind);
    if (!shader) { gl.deleteProgram(program); return; }
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) { gl.deleteProgram(program); return; }
  const buffer = gl.createBuffer();
  if (!buffer) { gl.deleteProgram(program); return; }
  const noise = gl.createTexture();
  if (!noise) { gl.deleteBuffer(buffer); gl.deleteProgram(program); return; }
  const size = 256;
  const pixels = new Uint8Array(size*size);
  let seed = 29;
  for (let i=0; i<pixels.length; i++) {
    seed = Math.imul(seed,1664525)+1013904223;
    pixels[i] = seed >>> 24;
  }
  gl.bindTexture(gl.TEXTURE_2D,noise);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,size,size,0,gl.RED,gl.UNSIGNED_BYTE,pixels);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  const atlas = forestAtlas(), firs = gl.createTexture(), canopy = gl.createTexture();
  if (!atlas || !firs || !canopy) {
    gl.deleteTexture(firs); gl.deleteTexture(canopy); gl.deleteTexture(noise);
    gl.deleteBuffer(buffer); gl.deleteProgram(program); return;
  }
  const {data,rows,shadows,roots} = terrain(sceneId);
  const trees = createFirs(gl,roots);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D,firs);
  // Keep at least four texels per species on the most distant ridge.
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAX_LEVEL,5);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D,canopy);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,1024,1024,0,gl.RG,gl.UNSIGNED_BYTE,shadows);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
  for (const index of [0,1]) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index,3,gl.FLOAT,false,24,index*12);
  }
  gl.useProgram(program);
  const material = loadBark(gl,program);
  const steps = gl.getUniformLocation(program,"steps");
  gl.uniform1i(gl.getUniformLocation(program,"firs"),1);
  gl.uniform1i(gl.getUniformLocation(program,"canopy"),2);
  gl.enable(gl.DEPTH_TEST);
  const mode = {mist:0,alpine:1,coast:2,aurora:3}[sceneId];
  gl.uniform1i(gl.getUniformLocation(program,"mode"),mode);
  gl.uniform1i(gl.getUniformLocation(program,"ocean"),mode===2 ? 1 : 0);
  const ray = mode===2 ? coastalSun : inlandSun;
  gl.uniform3f(gl.getUniformLocation(program,"sunRay"),ray[0],ray[1],ray[2]);
  const phase = gl.getUniformLocation(program,"phase");
  const flutter = gl.getUniformLocation(program,"flutter");
  const offset = gl.getUniformLocation(program,"offset");
  const aspect = gl.getUniformLocation(program,"aspect");
  const solid = gl.getUniformLocation(program,"solid");
  const cameraZ = gl.getUniformLocation(program,"cameraZ");
  const cameraX = gl.getUniformLocation(program,"cameraX");
  const detailRange = gl.getUniformLocation(program,"detailRange");
  const plantRange = gl.getUniformLocation(program,"plantRange");
  const mobile = matchMedia("(pointer: coarse)");
  let canopyScale=1, previousMs=-1;
  return {
    draw(ms: number, scale:number) {
      gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const ratio = Math.min(1.8,gl.drawingBufferWidth/gl.drawingBufferHeight);
      // Narrow views see fewer trees, but the alpine valley floor sits farther below.
      const narrow = Math.max(0,Math.min(1,(1.2-ratio)/.7));
      const reach = (mobile.matches ? 14 : 17)+(mode===1 ? 3 : 0);
      // Ease quality changes without ever expanding the CPU and GPU ranges separately.
      const step=previousMs<0 ? 1 : Math.min(.012,Math.max(0,ms-previousMs)*.00012);
      previousMs=ms;
      canopyScale+=Math.max(-step,Math.min(step,scale-canopyScale));
      const range = trees ? Math.min(21,reach+5*narrow)*canopyScale : 0;
      material?.update();
      gl.uniform1i(steps,fogSteps(mobile.matches,scale));
      gl.uniform1f(flutter,mobile.matches || scale<1 ? 0 : 1);
      gl.uniform1f(aspect,ratio);
      gl.uniform1f(detailRange,range);
      gl.uniform1f(plantRange,(mobile.matches ? 20 : 26)*canopyScale*canopyScale);
      gl.uniform1i(solid,0);
      const z = travel(ms);
      gl.uniform1f(cameraZ,z);
      const sway=mode===0 ? .68*Math.sin(z*Math.PI/20)+.25*Math.sin(z*Math.PI/12) : 0;
      gl.uniform1f(cameraX,sway);
      gl.uniform1f(phase,z*Math.PI*2/PERIOD);
      for (const start of [-z, PERIOD-z]) {
        const first = rows[Math.max(0,Math.floor(-start))];
        const last = rows[Math.min(PERIOD,Math.max(0,Math.ceil((mode ? 76 : PERIOD)-start)))];
        if (last<=first) continue;
        gl.uniform1f(offset,start);
        gl.drawArrays(gl.TRIANGLES,first,last-first);
      }
      gl.uniform1i(solid,1);
      // Expand the symmetric culling frustum to cover the lateral camera shift.
      trees?.draw(z,ratio+.25*Math.abs(sway),range);
    },
    dispose() { material?.dispose(); trees?.dispose(); gl.deleteTexture(firs); gl.deleteTexture(canopy); gl.deleteTexture(noise); gl.deleteBuffer(buffer); gl.deleteProgram(program); },
  };
}

export default function MistFlight({sceneId}:{sceneId:Flight}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl2",{alpha:true,antialias:false,powerPreference:"low-power"});
    if (!canvas || !gl) return;
    delete canvas.dataset.ready;
    let scene = createScene(gl,sceneId);
    if (!scene) return;
    let frame = 0, elapsed = 0, last = 0;
    const touch = matchMedia("(pointer: coarse)");
    const lowCore = (navigator.hardwareConcurrency || 8) <= 2;
    const initial = lowCore ? .85 : 1;
    let ceiling=initial, scale = initial, due = 0, monitor = qualityMonitor();
    function tick(now: number) {
      if (!scene || !canvas || document.hidden) return;
      frame = requestAnimationFrame(tick);
      if (now+.35<due) return;
      due = nextDraw(now,due);
      if (last) {
        const dt = now-last;
        elapsed += dt;
        const next = monitor(scale,dt,ceiling);
        if (next!==scale) {
          scale = next;
          sizeCanvas();
        }
      }
      last = now;
      scene.draw(elapsed,Math.min(1,scale));
      if (!canvas.dataset.ready) canvas.dataset.ready = "true";
    }
    function resume() {
      cancelAnimationFrame(frame);
      last = due = 0;
      monitor = qualityMonitor();
      if (!document.hidden) frame = requestAnimationFrame(tick);
    }
    function sizeCanvas() {
      if (!canvas) return;
      const limit = lowCore ? 960 : touch.matches ? 1100 : 1536;
      const base=Math.min(devicePixelRatio, limit/Math.max(1,innerWidth,innerHeight));
      ceiling=lowCore || devicePixelRatio<=1 ? initial : Math.min(devicePixelRatio/base,touch.matches ? 1.25 : 1.5);
      const ratio = scale*base;
      canvas.width = Math.round(innerWidth*ratio);
      canvas.height = Math.round(innerHeight*ratio);
    }
    function resize() {
      scale = initial;
      sizeCanvas();
      resume();
    }
    function lost(event: Event) {
      event.preventDefault();
      cancelAnimationFrame(frame);
      scene?.dispose();
      scene = undefined;
      if (canvas) delete canvas.dataset.ready;
    }
    function restored() {
      if (gl) scene = createScene(gl,sceneId);
      resume();
    }
    canvas.addEventListener("webglcontextlost",lost);
    canvas.addEventListener("webglcontextrestored",restored);
    document.addEventListener("visibilitychange",resume);
    window.addEventListener("resize",resize);
    resize();
    return () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener("webglcontextlost",lost);
      canvas.removeEventListener("webglcontextrestored",restored);
      document.removeEventListener("visibilitychange",resume);
      window.removeEventListener("resize",resize);
      scene?.dispose();
    };
  },[sceneId]);
  return <canvas className="flight-terrain" ref={ref} />;
}
