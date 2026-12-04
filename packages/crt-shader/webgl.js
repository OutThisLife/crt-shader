import {resolveSettings, validateSourceVersion} from './input.js';
import {createTarget} from './webgl-resources.js';
import {preserveState, prepareDraw} from './webgl-state.js';
import {planReconstruction, renderReconstruction} from './reconstruction.js';
import {createWebGLBackend} from './webgl-backend.js';

/** Owns three targets and borrows the caller's WebGL2 context and source texture. */
export function createWebGLPipeline(gl, {mipmaps = false} = {}) {
  if (!gl?.createVertexArray || gl.isContextLost()) throw new Error('CRT requires a live WebGL 2 context.');
  const floatTargets = !!gl.getExtension('EXT_color_buffer_float');
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  let backend, disposed = false, lost = false, previous, version = 0;
  const targets = [];
  const counters = {renders: 0, drawCalls: 0, stageDraws: [0, 0, 0], targetAllocations: 0, cacheHits: 0};
  const onLost = () => { lost = true; previous = null; };
  gl.canvas.addEventListener('webglcontextlost', onLost);
  const restore = preserveState(gl);
  try {
    backend = createWebGLBackend(gl, counters);
  } catch (error) {
    dispose(); throw error;
  } finally { restore(); }

  function dispose() {
    if (disposed) return;
    disposed = true;
    gl.canvas.removeEventListener('webglcontextlost', onLost);
    for (const target of targets) { gl.deleteTexture(target.texture); gl.deleteFramebuffer(target.framebuffer); }
    backend?.dispose();
    targets.length = 0; previous = null;
  }

  return {
    get stats() { return {...counters, stageDraws: [...counters.stageDraws], targetBytes: targets.reduce((sum, t) => sum + t.bytes, 0), floatTargets, disposed}; },
    invalidate() { previous = null; },
    render({texture, sourceWidth, sourceHeight, width = sourceWidth, height = sourceHeight,
      sourceVersion, preset = 'reference', settings = {}, view = null} = {}) {
      if (disposed || lost || gl.isContextLost()) throw new Error('CRT pipeline is disposed or its context is lost; recreate it after restoration.');
      validateSourceVersion(sourceVersion);
      for (const n of [sourceWidth, sourceHeight, width, height]) {
        if (!Number.isInteger(n) || n < 1 || n > limit) throw new RangeError(`CRT dimensions must be integers from 1 to ${limit}.`);
      }
      if (!gl.isTexture(texture)) throw new TypeError('CRT input must be a texture belonging to this context.');
      if (targets.some(t => t.texture === texture)) throw new TypeError('CRT cannot sample its own output as input.');
      const origin = view?.origin ?? [0, 0], size = view?.size ?? [sourceWidth, sourceHeight];
      if (origin.length !== 2 || size.length !== 2 || ![...origin, ...size].every(Number.isFinite) || size.some(n => n <= 0)) throw new RangeError('CRT view needs a finite origin and positive size.');
      const state = resolveSettings(preset, settings);
      const geometry = [sourceWidth, sourceHeight, width, height, ...origin, ...size];
      const plan = planReconstruction(previous, sourceVersion === undefined ? null : [texture, sourceVersion], geometry, state);
      if (plan.first === 3) { counters.cacheHits++; return {...targets[2], version}; }
      const restore = preserveState(gl);
      try {
        prepareDraw(gl); gl.activeTexture(gl.TEXTURE0);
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
        renderReconstruction(plan, texture, targets, state, backend, counters.stageDraws);
        if(mipmaps) { gl.bindTexture(gl.TEXTURE_2D, targets[2].texture); gl.generateMipmap(gl.TEXTURE_2D); }
        if (gl.isContextLost()) throw new Error('CRT context was lost during rendering.');
        previous = plan.source ? plan : null;
        counters.renders++; version++;
        return {...targets[2], version};
      } catch (error) { previous = null; throw error; }
      finally { restore(); }
    },
    dispose,
  };
}
