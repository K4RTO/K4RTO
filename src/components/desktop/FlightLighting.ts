// A complete 1x1 texture keeps both samplers valid while the first frames draw.
export function loadBark(gl:WebGL2RenderingContext,program:WebGLProgram) {
  const textures = [gl.createTexture(),gl.createTexture()];
  const images: HTMLImageElement[] = [];
  let ready = 0;
  function dispose() {
    for (const image of images) image.onload = null;
    for (const texture of textures) gl.deleteTexture(texture);
  }
  if (!textures[0] || !textures[1]) {
    dispose();
    return;
  }
  const timer = window.setTimeout(() => {
    for (const [i,name] of ["color","normal"].entries()) {
      const image = new Image();
      images.push(image);
      image.decoding = "async";
      image.fetchPriority = "low";
      image.onload = () => {
        if (gl.isContextLost() || !gl.isTexture(textures[i])) return;
        gl.activeTexture(gl.TEXTURE3+i);
        gl.bindTexture(gl.TEXTURE_2D,textures[i]);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.activeTexture(gl.TEXTURE0);
        ready++;
      };
      image.src = "/System/bark-"+name+".webp";
    }
  },600);
  for (const [i,name] of ["barkColor","barkNormal"].entries()) {
    gl.activeTexture(gl.TEXTURE3+i);
    gl.bindTexture(gl.TEXTURE_2D,textures[i]);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([128,128,255,255]));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.uniform1i(gl.getUniformLocation(program,name),3+i);
  }
  gl.activeTexture(gl.TEXTURE0);
  const strength = gl.getUniformLocation(program,"barkMix");
  let amount = 0;
  return {
    update() {
      if (ready===2 && amount<1) {
        amount = Math.min(1,amount+.04);
        gl.uniform1f(strength,amount);
      }
    },
    dispose() { clearTimeout(timer); dispose(); },
  };
}
