import {resolveSettings} from './input.js';
import {createPrograms, createTarget} from './webgl-resources.js';
import {preserveState, prepareDraw} from './webgl-state.js';

// Only actual stage dependencies belong here; changing a later stage preserves earlier results.
const dependencies = [
  ['spread', 'bleed', 'gamma'],
  ['beam', 'bloom', 'mask', 'maskPitch', 'maskPhase', 'slot', 'slotPhase', 'maskSlant', 'beamTilt', 'maskWarp'],
  ['focus', 'glow', 'exposure', 'redGain', 'greenGain', 'blueGain', 'rg', 'rb', 'gr', 'gb', 'br', 'bg',
    'gamma', 'outputGamma', 'cameraBlur', 'blackLevel'],
];
const equal = (a, b) => a?.length === b.length && b.every((v, i) => Object.is(v, a[i]));

/** Owns three targets and borrows the caller's WebGL2 context and source texture. */
export function createWebGLPipeline(gl, {mipmaps = false} = {}) {
  if (!gl?.createVertexArray || gl.isContextLost()) throw new Error('CRT requires a live WebGL 2 context.');
  const floatTargets = !!gl.getExtension('EXT_color_buffer_float');
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  let programs, vao, buffer, samplers = [], disposed = false, lost = false, previous, version = 0;
  const targets = [], keys = [];
  const counters = {renders: 0, drawCalls: 0, stageDraws: [0, 0, 0], targetAllocations: 0, cacheHits: 0};
  const onLost = () => { lost = true; previous = null; };
  gl.canvas.addEventListener('webglcontextlost', onLost);
  const restore = preserveState(gl);
  try {
    programs = createPrograms(gl);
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
  } catch (error) {
    dispose(); throw error;
  } finally { restore(); }

  function dispose() {
    if (disposed) return;
    disposed = true;
    gl.canvas.removeEventListener('webglcontextlost', onLost);
    for (const target of targets) { gl.deleteTexture(target.texture); gl.deleteFramebuffer(target.framebuffer); }
    for (const {program} of programs ?? []) gl.deleteProgram(program);
    for (const sampler of samplers) gl.deleteSampler(sampler);
    if (vao) gl.deleteVertexArray(vao);
    if (buffer) gl.deleteBuffer(buffer);
    targets.length = 0; keys.length = 0; previous = null;
  }

  return {
    get stats() { return {...counters, stageDraws: [...counters.stageDraws], targetBytes: targets.reduce((sum, t) => sum + t.bytes, 0), floatTargets, disposed}; },
    invalidate() { previous = null; },
    render({texture, sourceWidth, sourceHeight, width = sourceWidth, height = sourceHeight,
      sourceVersion, preset = 'reference', settings = {}, view = null} = {}) {
      if (disposed || lost || gl.isContextLost()) throw new Error('CRT pipeline is disposed or its context is lost; recreate it after restoration.');
      for (const n of [sourceWidth, sourceHeight, width, height]) {
        if (!Number.isInteger(n) || n < 1 || n > limit) throw new RangeError(`CRT dimensions must be integers from 1 to ${limit}.`);
      }
      if (!gl.isTexture(texture)) throw new TypeError('CRT input must be a texture belonging to this context.');
      if (targets.some(t => t.texture === texture)) throw new TypeError('CRT cannot sample its own output as input.');
      const origin = view?.origin ?? [0, 0], size = view?.size ?? [sourceWidth, sourceHeight];
      if (origin.length !== 2 || size.length !== 2 || ![...origin, ...size].every(Number.isFinite) || size.some(n => n <= 0)) throw new RangeError('CRT view needs a finite origin and positive size.');
      const state = resolveSettings(preset, settings);
      const geometry = [sourceWidth, sourceHeight, width, height, ...origin, ...size];
      const dirty = sourceVersion === undefined || !previous || previous.texture !== texture ||
        !Object.is(previous.version, sourceVersion) || !equal(previous.geometry, geometry);
      const nextKeys = dependencies.map(names => names.map(name => state[name]));
      const first = dirty ? 0 : nextKeys.findIndex((key, i) => !equal(keys[i], key));
      if (first < 0) { counters.cacheHits++; return {...targets[2], version}; }
      const restore = preserveState(gl);
      try {
        prepareDraw(gl); gl.bindVertexArray(vao); gl.activeTexture(gl.TEXTURE0);
        const dimensions = [[width, sourceHeight], [width, height], [width, height]];
        for (let i = 0; i < 3; i++) {
          const [w, h] = dimensions[i], old = targets[i];
          if (!old || old.width !== w || old.height !== h) {
            const target = createTarget(gl, w, h, {float: i < 2 && floatTargets, linear: i > 0});
            if (old) { gl.deleteTexture(old.texture); gl.deleteFramebuffer(old.framebuffer); }
            if(i === 2 && mipmaps) {
              gl.bindTexture(gl.TEXTURE_2D, target.texture);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
              target.bytes = Math.ceil(target.bytes * 4 / 3);
            }
            targets[i] = target; counters.targetAllocations++;
          }
        }
        for (let i = first; i < 3; i++) {
          const {program, uniforms} = programs[i], target = targets[i];
          gl.useProgram(program); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.framebuffer);
          gl.viewport(0, 0, target.width, target.height);
          gl.bindTexture(gl.TEXTURE_2D, i ? targets[i - 1].texture : texture);
          gl.bindSampler(0, samplers[i === 2 ? 1 : 0]);
          gl.uniform1i(uniforms.tex, 0); gl.uniform1f(uniforms.bypass, 0);
          gl.uniform2f(uniforms.sourceSize, sourceWidth, sourceHeight); gl.uniform2f(uniforms.outputSize, width, height);
          gl.uniform2f(uniforms.viewOrigin, ...origin); gl.uniform2f(uniforms.viewSize, ...size);
          for (const [key, value] of Object.entries(state)) gl.uniform1f(uniforms[key], value);
          gl.drawArrays(gl.TRIANGLES, 0, 6); counters.drawCalls++; counters.stageDraws[i]++;
        }
        if(mipmaps) { gl.bindTexture(gl.TEXTURE_2D, targets[2].texture); gl.generateMipmap(gl.TEXTURE_2D); }
        if (gl.isContextLost()) throw new Error('CRT context was lost during rendering.');
        previous = {texture, version: sourceVersion, geometry};
        keys.splice(0, keys.length, ...nextKeys); counters.renders++; version++;
        return {...targets[2], version};
      } catch (error) { previous = null; throw error; }
      finally { restore(); }
    },
    dispose,
  };
}
