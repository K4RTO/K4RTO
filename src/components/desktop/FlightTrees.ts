type Point = [number, number, number];

// Shared mesh with local height 1 and crown radius about 1.
export function firMesh() {
  const data: number[] = [];
  const tau = Math.PI*2;
  const radial = (p: Point, angle:number, length:number, rise:number):Point =>
    [p[0]+length*Math.cos(angle),p[1]+rise,p[2]+length*Math.sin(angle)];

  function stem(a:Point,b:Point,width:number,sides:number) {
    const dx=b[0]-a[0], dy=b[1]-a[1], dz=b[2]-a[2];
    const axis=Math.atan2(dz,dx), tilt=Math.atan2(dy,Math.hypot(dx,dz));
    function rim(i:number,top:boolean) {
      const theta=tau*i/sides, u=Math.cos(theta), v=Math.sin(theta);
      const nx=-u*Math.sin(axis)-v*Math.sin(tilt)*Math.cos(axis);
      const nz=u*Math.cos(axis)-v*Math.sin(tilt)*Math.sin(axis);
      const p=top ? b : a, r=width*(top ? .12 : 1);
      data.push(p[0]+nx*r,p[1]+v*Math.cos(tilt)*r*.32,p[2]+nz*r,nx,nz,2);
    }
    for (let i=0;i<sides;i++) {
      rim(i,false);rim(i+1,false);rim(i,true);
      rim(i,true);rim(i+1,false);rim(i+1,true);
    }
  }

  function spray(a:Point,b:Point,angle:number,width:number) {
    const center:Point=[a[0]*.54+b[0]*.46,a[1]*.54+b[1]*.46,a[2]*.54+b[2]*.46];
    for (const tilt of [-.9,.9]) {
      const l=radial(center,angle+Math.PI/2,width*.78,width*tilt*.32);
      const r=radial(center,angle-Math.PI/2,width*.78,-width*tilt*.32);
      data.push(...a,0,0,3,...l,-1,.46,3,...r,1,.46,3,
        ...l,-1,.46,3,...r,1,.46,3,...b,0,1,3);
    }
  }

  stem([0,-.055,0],[0,1,0],.064,8);
  for (let i=0;i<32;i++) {
    const y=.19+i*.024, angle=i*2.39996+.19*Math.sin(i*4.3);
    const length=Math.pow(1-y,.69)*(.89+.13*Math.sin(13.9*i));
    const base:Point=[0,y,0];
    const tip=radial(base,angle,length,(y-.72)*.21);
    stem(base,tip,.024*(1-y)+.006,3);
    spray(base,radial(tip,angle,.09,.047),angle,length*.35+.07);
    for (const side of [-1,1]) {
      const fork=radial(base,angle,length*.39,(y-.72)*.21*.39);
      const dir=angle+side*.69;
      const end=radial(fork,dir,length*.54,.027-.06*length);
      stem(fork,end,.013,3);
      spray(fork,radial(end,dir,.08,.037),dir,length*.29+.06);
    }
  }
  spray([0,.83,0],[0,1.025,0],0,.18);
  return new Float32Array(data);
}

// Roots are packed as x, y, track, height, radius, lean, tint.
// Reuse the output array; only visible instances are uploaded each frame.
export function visibleTrees(roots:Float32Array,out:Float32Array,z:number,aspect:number,range:number) {
  let n=0;
  const camera=((z%120)+120)%120;
  for (let i=0;i<roots.length;i+=7) {
    let d=roots[i+2]-camera;
    if (d<0) d+=120;
    if (d>=range || d>=roots[i+3]*16) continue;
    // Include trunk lean and peak wind displacement at the viewport edge.
    const margin=roots[i+4]*1.6+Math.abs(roots[i+5])+roots[i+3]*.035;
    if (Math.abs(roots[i])>aspect*(d+margin)*.5+margin ||
        roots[i+1]+roots[i+3]*1.04<-.72*(d+margin)) continue;
    for (let j=0;j<7;j++) out[n+j]=roots[i+j];
    out[n+2]=d;
    n+=7;
  }
  return n/7;
}

export function createFirs(gl:WebGL2RenderingContext,roots:Float32Array) {
  const vao=gl.createVertexArray(), geometry=gl.createBuffer(), instances=gl.createBuffer();
  function dispose() {
    gl.deleteVertexArray(vao);
    gl.deleteBuffer(geometry);
    gl.deleteBuffer(instances);
  }
  if (!vao || !geometry || !instances) { dispose(); return; }
  const mesh=firMesh(), visible=new Float32Array(roots.length);
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,geometry);
  gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);
  for (const i of [0,1]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,instances);
  gl.bufferData(gl.ARRAY_BUFFER,visible.byteLength,gl.DYNAMIC_DRAW);
  for (const i of [2,3]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,i===2 ? 4 : 3,gl.FLOAT,false,28,i===2 ? 0 : 16);
    gl.vertexAttribDivisor(i,1);
  }
  gl.bindVertexArray(null);
  return {
    draw(z:number,aspect:number,range:number) {
      const count=visibleTrees(roots,visible,z,aspect,range);
      if (!count) return;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,instances);
      gl.bufferSubData(gl.ARRAY_BUFFER,0,visible,0,count*7);
      gl.drawArraysInstanced(gl.TRIANGLES,0,mesh.length/6,count);
      gl.bindVertexArray(null);
    },
    dispose,
  };
}
