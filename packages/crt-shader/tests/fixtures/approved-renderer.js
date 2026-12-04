import {CRTRenderer} from '../../renderer.js';
import {createWebGLBackend} from '../../webgl-backend.js';
import {horizontal, vertical, optics} from './approved-shaders.js';

// Keep a full reconstruction of the original shader as an independent pixel oracle.
export function createReferenceRenderer(options, fault = false) {
  const renderer = new CRTRenderer(options);
  renderer.backend.dispose();
  try {
    renderer.backend = createWebGLBackend(renderer.gl, renderer.counters, [horizontal, vertical,
      fault ? optics.replace('soft+halo*glow', 'soft+halo*glow+vec3(.05)') : optics]);
    return renderer;
  } catch (error) { renderer.dispose(); throw error; }
}
