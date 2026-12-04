import {createPrograms} from './webgl-resources.js';

// Drawing only: the host owns targets, input uploads and shared-context state restoration.
export function createWebGLBackend(gl, counters, fragments) {
  let programs = [], vao, buffer, geometry, settings;
  const samplers = [];
  function dispose() {
    for (const {program} of programs) gl.deleteProgram(program);
    for (const sampler of samplers) gl.deleteSampler(sampler);
    if (vao) gl.deleteVertexArray(vao);
    if (buffer) gl.deleteBuffer(buffer);
    programs = []; samplers.length = 0; vao = buffer = null;
  }
  try {
    programs = createPrograms(gl, fragments);
    vao = gl.createVertexArray(); buffer = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
    for (const {position} of programs) {
      gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    }
    for (const filter of [gl.NEAREST, gl.LINEAR]) {
      const sampler = gl.createSampler(); samplers.push(sampler);
      gl.samplerParameteri(sampler, gl.TEXTURE_MIN_FILTER, filter);
      gl.samplerParameteri(sampler, gl.TEXTURE_MAG_FILTER, filter);
      gl.samplerParameteri(sampler, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.samplerParameteri(sampler, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
  } catch (error) { dispose(); throw error; }
  return {
    configure(frame, state) {
      geometry = frame; settings = state;
      gl.bindVertexArray(vao); gl.activeTexture(gl.TEXTURE0);
    },
    draw(stage, texture, target, width, height) {
      const {program, uniforms} = programs[stage];
      gl.useProgram(program); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target?.framebuffer ?? null);
      gl.viewport(0, 0, width, height);
      gl.bindTexture(gl.TEXTURE_2D, texture); gl.bindSampler(0, samplers[stage === 2 ? 1 : 0]);
      gl.uniform1i(uniforms.tex, 0); gl.uniform1f(uniforms.bypass, 0);
      gl.uniform2f(uniforms.sourceSize, geometry[0], geometry[1]);
      gl.uniform2f(uniforms.outputSize, geometry[2], geometry[3]);
      gl.uniform2f(uniforms.viewOrigin, geometry[4], geometry[5]);
      gl.uniform2f(uniforms.viewSize, geometry[6], geometry[7]);
      for (const [key, value] of Object.entries(settings)) gl.uniform1f(uniforms[key], value);
      gl.drawArrays(gl.TRIANGLES, 0, 6); counters.drawCalls++;
    },
    dispose,
  };
}
