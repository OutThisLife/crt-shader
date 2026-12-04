import {vertex, horizontal, vertical, optics} from './shaders.js';
import {PRESETS} from './presets.js';

export function createPrograms(gl, fragments = [horizontal, vertical, optics]) {
  const programs = [];
  try {
    for (const fragment of fragments) {
      const program = gl.createProgram();
      programs.push({program});
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        try {
          gl.shaderSource(shader, source); gl.compileShader(shader);
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
          gl.attachShader(program, shader);
        } finally { gl.deleteShader(shader); }
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      const uniforms = Object.fromEntries(['tex', 'sourceSize', 'outputSize', 'viewOrigin', 'viewSize', 'bypass',
        ...Object.keys(PRESETS.reference)].map(key => [key, gl.getUniformLocation(program, key)]));
      Object.assign(programs.at(-1), {uniforms, position: gl.getAttribLocation(program, 'a_position')});
    }
    return programs;
  } catch (error) {
    for (const {program} of programs) gl.deleteProgram(program);
    throw error;
  }
}

export function createTarget(gl, width, height, {float = false, linear = false} = {}) {
  const texture = gl.createTexture(), framebuffer = gl.createFramebuffer();
  try {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, float ? gl.RGBA16F : gl.RGBA8, width, height, 0, gl.RGBA,
      float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Cannot allocate the CRT framebuffer.');
    return {texture, framebuffer, width, height, bytes: width * height * (float ? 8 : 4)};
  } catch (error) {
    gl.deleteTexture(texture); gl.deleteFramebuffer(framebuffer); throw error;
  }
}
