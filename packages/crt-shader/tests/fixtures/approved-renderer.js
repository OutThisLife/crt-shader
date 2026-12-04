import {vertex, horizontal, vertical, optics} from './approved-shaders.js';

// Independent full draw loop: shared scheduling or sampler faults must fail parity too.
export function createReferenceRenderer(fault = false) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {alpha:false, antialias:false, preserveDrawingBuffer:true});
  const floatTargets = !!gl.getExtension('EXT_color_buffer_float');
  const programs = [horizontal, vertical,
    fault ? optics.replace('soft+halo*glow', 'soft+halo*glow+vec3(.05)') : optics].map(fragment => {
    const program=gl.createProgram();
    for (const [type,text] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader=gl.createShader(type);gl.shaderSource(shader,text);gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    const uniforms={};
    for (let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++) {
      const {name}=gl.getActiveUniform(program,i);uniforms[name]=gl.getUniformLocation(program,name);
    }
    return {program,uniforms,position:gl.getAttribLocation(program,'a_position')};
  });
  const buffer = gl.createBuffer(), input = gl.createTexture(), targets = [];
  const stats = {drawCalls:0};
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
  gl.bindTexture(gl.TEXTURE_2D, input);
  for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.NEAREST);
  for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
  function target(width,height,filter) {
    const texture=gl.createTexture(),framebuffer=gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    for (const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,key,filter);
    for (const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,floatTargets?gl.RGBA16F:gl.RGBA8,width,height,0,gl.RGBA,floatTargets?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('Incomplete reference target');
    return {texture,framebuffer,width,height};
  }
  function releaseTargets() {
    for (const {texture, framebuffer} of targets) { gl.deleteTexture(texture); gl.deleteFramebuffer(framebuffer); }
    targets.length = 0;
  }
  return {
    floatTargets, stats,
    render(source, output, settings, {width=output.width, height=output.height, view=null}={}) {
      const sw=source.naturalWidth||source.width, sh=source.naturalHeight||source.height;
      if (canvas.width!==width) canvas.width=width;
      if (canvas.height!==height) canvas.height=height;
      if (targets[0]?.width!==width || targets[0]?.height!==sh || targets[1]?.height!==height) {
        releaseTargets();
        targets.push(target(width,sh,gl.NEAREST));
        targets.push(target(width,height,gl.LINEAR));
      }
      gl.bindTexture(gl.TEXTURE_2D,input); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
      function pass(stage, texture, target, w, h) {
        const {program, uniforms, position}=programs[stage];
        gl.useProgram(program); gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
        gl.bindFramebuffer(gl.FRAMEBUFFER,target); gl.viewport(0,0,w,h);
        gl.bindTexture(gl.TEXTURE_2D,texture); gl.uniform1i(uniforms.tex,0); gl.uniform1f(uniforms.bypass,0);
        gl.uniform2f(uniforms.sourceSize,sw,sh); gl.uniform2f(uniforms.outputSize,width,height);
        gl.uniform2f(uniforms.viewOrigin,...(view?.origin||[0,0])); gl.uniform2f(uniforms.viewSize,...(view?.size||[sw,sh]));
        for (const [key,value] of Object.entries(settings)) gl.uniform1f(uniforms[key],value);
        gl.drawArrays(gl.TRIANGLES,0,6); stats.drawCalls++;
      }
      pass(0,input,targets[0].framebuffer,width,sh);
      pass(1,targets[0].texture,targets[1].framebuffer,width,height);
      pass(2,targets[1].texture,null,width,height);
      if (output.width!==width) output.width=width;
      if (output.height!==height) output.height=height;
      output.getContext('2d').drawImage(canvas,0,0);
    },
    dispose() {
      releaseTargets(); gl.deleteTexture(input); gl.deleteBuffer(buffer);
      for (const {program} of programs) gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
