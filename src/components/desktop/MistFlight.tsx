"use client";

import { useEffect, useRef } from "react";

const PERIOD = 120;
const travel = (ms: number) => (ms / 1000) % PERIOD;

// A closed strip of terrain. All longitudinal harmonics repeat at the join.
function heightAt(x: number, z: number) {
  const t = z * Math.PI * 2 / PERIOD;
  return -11 + 3.7 * Math.cos(5*t + 1.45*Math.sin(x*.094 + t))
    + 1.85 * Math.sin(.153*x - 3*t) + 1.05 * Math.cos(.29*x + 8*t)
    + .44 * Math.sin(.57*x - 9*t) + .19 * Math.cos(1.25*x + 19*t);
}

function terrain() {
  const points: number[] = [];
  let seed = 917;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  function ground(x: number, z: number) {
    points.push(x, heightAt(x,z), z, 0, 0, 0);
  }
  for (let z=0; z<PERIOD; z++) {
    for (let x=-104; x<104; x++) {
      ground(x,z); ground(x+1,z); ground(x,z+1);
      ground(x+1,z); ground(x+1,z+1); ground(x,z+1);
      // Fir crowns are rooted in the same surface, denser around the route.
      const count = Math.abs(x)<24 ? 3 : 1;
      for (let i=0; i<count; i++) {
        const u=x+random(), v=z+random(), y=heightAt(u,v)-.24;
        const h=.68+random()*.88, r=h*.27, shade=.6+.4*random();
        points.push(u-r,y,v,-1,0,shade, u+r,y,v,1,0,shade, u,y+h,v,0,1,shade);
      }
    }
  }
  return new Float32Array(points);
}

const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 crown;
uniform float offset;
uniform float aspect;
out vec3 tree;
out vec3 world;
void main() {
  float d = position.z + offset;
  tree = crown;
  world = vec3(position.xy,d);
  gl_Position = vec4(position.x * 2.0/aspect, position.y * 2.0 + .44*d, 1.0086*d - 1.0, d);
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 tree;
in vec3 world;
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
  vec3 forest = mix(vec3(.044,.091,.16), vec3(.24,.335,.44),light);
  float valley = smoothstep(6.,15.,-y + 1.6*sin(.22*world.x+y*.4));
  float haze = 1.-exp(-.016*max(0.,d-6.));
  vec3 ridge = mix(forest, vec3(.59,.61,.75),haze);
  ridge = mix(ridge,vec3(.80,.82,.90),valley*(.22+.56*smoothstep(10.,34.,d)));
  color = vec4(mix(ridge,vec3(.83,.77,.78),smoothstep(78.,114.,d)),1.);
}`;

function createScene(gl: WebGL2RenderingContext) {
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
  const data = terrain();
  const count = data.length/6;
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
  for (const index of [0,1]) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index,3,gl.FLOAT,false,24,index*12);
  }
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const offset = gl.getUniformLocation(program,"offset");
  const aspect = gl.getUniformLocation(program,"aspect");
  return {
    draw(ms: number) {
      gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(aspect,Math.min(1.8,gl.drawingBufferWidth/gl.drawingBufferHeight));
      const z = travel(ms);
      for (const start of [-z, PERIOD-z]) {
        gl.uniform1f(offset,start);
        gl.drawArrays(gl.TRIANGLES,0,count);
      }
    },
    dispose() { gl.deleteBuffer(buffer); gl.deleteProgram(program); },
  };
}

export default function MistFlight() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl2",{alpha:true,antialias:false,powerPreference:"low-power"});
    if (!canvas || !gl) return;
    let scene = createScene(gl);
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
      const ratio = Math.min(devicePixelRatio, 1536/Math.max(innerWidth,innerHeight));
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
      if (gl) scene = createScene(gl);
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
  },[]);
  return <canvas className="flight-terrain" ref={ref} />;
}
