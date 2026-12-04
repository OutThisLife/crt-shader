import {CRTRenderer} from '../../renderer.js';
import {createPrograms} from '../../webgl-resources.js';
import {horizontal, vertical, optics} from './approved-shaders.js';

// Keep a full reconstruction of the original shader as an independent pixel oracle.
export function createReferenceRenderer(options, fault = false) {
  const renderer = new CRTRenderer(options);
  for (const {program} of renderer.programs) renderer.gl.deleteProgram(program);
  renderer.programs = [];
  try {
    renderer.programs = createPrograms(renderer.gl, [horizontal, vertical,
      fault ? optics.replace('soft+halo*glow', 'soft+halo*glow+vec3(.05)') : optics]);
    return renderer;
  } catch (error) { renderer.dispose(); throw error; }
}
