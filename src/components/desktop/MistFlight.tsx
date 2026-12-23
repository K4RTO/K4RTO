"use client";

import { useEffect, useRef } from "react";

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
      const edge = Math.abs(x-3*Math.sin(2*t));
      return Math.min(-3,-16 + Math.min(11,edge*.57) + fold*2.35 + rock*2.4);
    }
    if (scene==="coast") {
      const bank=x-3-4.5*Math.sin(2*t)-2.8*Math.cos(5*t);
      return Math.min(-3,-10+Math.min(5,bank*.73)+fold*1.55+rock);
    }
    const bank=Math.abs(x-3*Math.sin(2*t)-Math.cos(4*t))-2.6;
    return -10+Math.min(4.8,bank*.6)+fold*.58+rock*.48;
  }
  return -11 + 3.7 * Math.cos(5*t + 1.45*Math.sin(x*.094 + t))
    + 1.85 * Math.sin(.153*x - 3*t) + 1.05 * Math.cos(.29*x + 8*t)
    + .44 * Math.sin(.57*x - 9*t) + .19 * Math.cos(1.25*x + 19*t);
}

function terrain(scene: Flight) {
  const water = scene==="coast" || scene==="aurora";
  // Fixed upper bound, avoiding large temporary JS arrays during a switch.
  const points = new Float32Array(120 * 208 * 15 * 6);
  const rows = [0];
  let cursor = 0;
  function vertex(x:number,y:number,z:number,u:number,v:number,shade:number) {
    points[cursor++]=x; points[cursor++]=y; points[cursor++]=z;
    points[cursor++]=u; points[cursor++]=v; points[cursor++]=shade;
  }
  let seed = 917;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  function ground(x: number, z: number) {
    const h = heightAt(x,z,scene);
    vertex(x,water ? Math.max(-10,h) : h,z,0,0,water ? Math.min(0,h+10) : 0);
  }
  for (let z=0; z<PERIOD; z++) {
    for (let x=-104; x<104; x++) {
      ground(x,z); ground(x+1,z); ground(x,z+1);
      ground(x+1,z); ground(x+1,z+1); ground(x,z+1);
      // Fir crowns are rooted in the same surface, denser around the route.
      const count = Math.abs(x)<24 ? 3 : 1;
      for (let i=0; i<count; i++) {
        const u=x+random(), v=z+random(), y=heightAt(u,v,scene)-.24;
        if ((water && y < -9.85) || (scene==="alpine" && (y>-7 || random()<.72))) continue;
        const h=.68+random()*.88, r=h*.27, shade=.6+.4*random();
        vertex(u-r,y,v,-1,0,shade);
        vertex(u+r,y,v,1,0,shade);
        vertex(u,y+h,v,0,1,shade);
      }
    }
    rows.push(cursor/6);
  }
  return { data:points.subarray(0,cursor), rows };
}

const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 crown;
uniform float offset;
uniform float aspect;
out vec3 tree;
out vec3 world;
out float track;
void main() {
  float d = position.z + offset;
  track = position.z;
  tree = crown;
  world = vec3(position.xy,d);
  gl_Position = vec4(position.x * 2.0/aspect, position.y * 2.0 + .44*d, 1.0086*d - 1.0, d);
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 tree;
in vec3 world;
in float track;
uniform int mode;
uniform float phase;
uniform sampler2D landNoise;
out vec4 color;
void main() {
  float d = world.z;
  float y = world.y;
  float grain = sin(world.x*17.0 + y*8.0)*sin(y*23.0-world.x*4.0);
  float light = .5 + .14*sin(world.x*.76 + y*.9) + .08*grain;
  if (tree.z > 0.) {
    float edge = .76 + .16*sin(41.*tree.y + tree.z*7.) + .08*grain;
    if (abs(tree.x) > (1.-tree.y)*edge) discard;
    light = .18 + tree.y*.28 + .15*tree.x + .13*grain + .19*tree.z;
  }
  if (mode != 0) {
    float t = track * .05235987756;
    float x = world.x;
    // Integer repeats along track keep every octave continuous at the join.
    vec2 uv = vec2(x + y*.42, track) / 120.;
    vec2 drift = vec2(cos(phase*3.),sin(phase*3.))*.012;
    float detail = texture(landNoise,uv).r - .5
      + .55*(texture(landNoise,uv*4.).r-.5)
      + .28*(texture(landNoise,uv*13.).r-.5);
    float slope = abs(normalize(cross(dFdx(world),dFdy(world))).y);
    float shade = clamp(.30+.44*slope+.24*detail,0.,1.);
    vec3 surface;
    if (mode == 1) {
      float snow = smoothstep(.14,.89,shade-.028*(y+6.)+.16*detail);
      surface = mix(vec3(.15,.19,.28)*(.55+shade), vec3(.64,.71,.86),snow);
      surface += vec3(.32,.19,.09)*smoothstep(-9.,-3.,y)*shade;
      if (tree.z>0.) surface=vec3(.07,.11,.17)*(.6+light);
      surface=mix(surface,vec3(.78,.75,.85),.65*smoothstep(12.,17.,-y));
    } else if (tree.z<-.001 || y<=-9.999) {
      float ripple = (texture(landNoise,uv*vec2(.46,6.)+drift).r-.5)*.14 + detail*.036;
      float foam = 1.-smoothstep(0.,.65,-tree.z+ripple*4.);
      if (mode==2) {
        surface = mix(vec3(.08,.22,.26),vec3(.45,.60,.63),smoothstep(12.,65.,d))+ripple;
        surface += vec3(.49,.47,.41)*foam;
        surface += .11*smoothstep(.035,.09,ripple);
      } else {
        surface = vec3(.035,.127,.205) + ripple*.4;
        surface += vec3(.026,.25,.17)*pow(.5+.5*sin(x*.9+sin(3.*t)+phase+ripple),4.);
      }
    } else if (mode==2) {
      surface = mix(vec3(.20,.18,.16),vec3(.65,.53,.35),shade);
      if(y>-8.6) surface=mix(surface,vec3(.19,.24,.10),.64);
      if(tree.z>0.) surface=vec3(.28,.34,.12)*light;
    } else {
      surface = vec3(.41,.59,.79)*shade;
      if (tree.z>0.) surface=vec3(.03,.09,.16)+vec3(.24,.34,.47)*smoothstep(.48,.72,light);
    }
    vec3 air = mode==1 ? vec3(.74,.71,.81) : mode==2 ? vec3(.72,.73,.72) : vec3(.15,.33,.49);
    surface=mix(surface,air,.54*smoothstep(10.,72.,d));
    float alpha = 1.-smoothstep(30.,76.,d);
    color=vec4(surface*alpha,alpha);
    return;
  }
  vec3 forest = mix(vec3(.044,.091,.16), vec3(.24,.335,.44),light);
  float valley = smoothstep(6.,15.,-y + 1.6*sin(.22*world.x+y*.4));
  float haze = 1.-exp(-.016*max(0.,d-6.));
  vec3 ridge = mix(forest, vec3(.59,.61,.75),haze);
  ridge = mix(ridge,vec3(.80,.82,.90),valley*(.22+.56*smoothstep(10.,34.,d)));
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
  const size = sceneId === "mist" ? 1 : 256;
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
  const {data,rows} = terrain(sceneId);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
  for (const index of [0,1]) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index,3,gl.FLOAT,false,24,index*12);
  }
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const mode = {mist:0,alpine:1,coast:2,aurora:3}[sceneId];
  gl.uniform1i(gl.getUniformLocation(program,"mode"),mode);
  const phase = gl.getUniformLocation(program,"phase");
  const offset = gl.getUniformLocation(program,"offset");
  const aspect = gl.getUniformLocation(program,"aspect");
  return {
    draw(ms: number) {
      gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(aspect,Math.min(1.8,gl.drawingBufferWidth/gl.drawingBufferHeight));
      const z = travel(ms);
      gl.uniform1f(phase,z*Math.PI*2/PERIOD);
      for (const start of [-z, PERIOD-z]) {
        const first = rows[Math.max(0,Math.floor(-start))];
        const last = rows[Math.min(PERIOD,Math.max(0,Math.ceil((mode ? 76 : PERIOD)-start)))];
        if (last<=first) continue;
        gl.uniform1f(offset,start);
        gl.drawArrays(gl.TRIANGLES,first,last-first);
      }
    },
    dispose() { gl.deleteTexture(noise); gl.deleteBuffer(buffer); gl.deleteProgram(program); },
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
    function tick(now: number) {
      if (!scene || !canvas || document.hidden) return;
      frame = requestAnimationFrame(tick);
      if (last && now-last < 32) return;
      if (last) elapsed += now-last;
      last = now;
      scene.draw(elapsed);
      if (!canvas.dataset.ready) canvas.dataset.ready = "true";
    }
    function resume() {
      cancelAnimationFrame(frame);
      last = 0;
      if (!document.hidden) frame = requestAnimationFrame(tick);
    }
    function resize() {
      if (!canvas) return;
      const limit = matchMedia("(pointer: coarse)").matches ? 1100 : 1536;
      const ratio = Math.min(devicePixelRatio, limit/Math.max(innerWidth,innerHeight));
      canvas.width = Math.round(innerWidth*ratio);
      canvas.height = Math.round(innerHeight*ratio);
      resume();
    }
    function lost(event: Event) {
      event.preventDefault();
      cancelAnimationFrame(frame);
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
