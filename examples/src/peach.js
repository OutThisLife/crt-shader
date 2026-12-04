import {PRESETS, resolveSettings} from 'crt-shader';
import {createReferenceRenderer} from '../../packages/crt-shader/tests/fixtures/approved-renderer.js';
import {createWebGLPipeline} from 'crt-shader/webgl';
import inventory from '../gallery-inventory.json';
import {prepareGalleryInput, outputSize} from '../../docs/components/gallery-input.js';
import './peach.css';

const element = id => document.getElementById(id);
const before = element('before'), after = element('after'), pixels = element('pixels');
const preset = element('preset'), framing = element('framing'), exposure = element('exposure');
const mode = element('view'), baseLayer = element('base-layer'), topLayer = element('top-layer');
const opacity = element('opacity'), invert = element('invert');
const photograph = document.querySelector('.photo img');
const layers = {before, after, pixels, photograph};
for (const [key, label] of Object.entries({before:'Before', after:'After', pixels:'Source pixels', photograph:'CRT photograph'})) {
  baseLayer.add(new Option(label, key)); topLayer.add(new Option(label, key));
}
baseLayer.value = 'before'; topLayer.value = 'after';
for (const name of Object.keys(PRESETS)) preset.add(new Option(name, name));
preset.value = 'reference';
const rows = new Map(inventory.rows.filter(row => row.reference || row.id === 'peach').map(row => [row.id, row]));
const status = element('status');
let imageRenderer, pipeline, texture, gl, lastFrame;

function dispose() {
  imageRenderer?.dispose(); pipeline?.dispose();
  if (texture) gl.deleteTexture(texture);
}

try {
  await photograph.decode();
  const {source} = await prepareGalleryInput(rows.get('peach'));
  imageRenderer = createReferenceRenderer({cacheBytes:0});
  gl = after.getContext('webgl2', {alpha:false, antialias:false, preserveDrawingBuffer:true});
  if (!gl) throw new Error('WebGL 2 is unavailable.');
  texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  pipeline = createWebGLPipeline(gl);

  function render() {
    const row = rows.get(framing.value), {width, height} = outputSize(row);
    const view = row.reconstruction.view;
    const settings = resolveSettings(preset.value, {exposure:Number(exposure.value)});
    element('exposure-value').value = Number(exposure.value).toFixed(2);
    document.querySelector('.peach-panels').style.setProperty('--frame-aspect', `${width}/${height}`);
    const imageDraws = imageRenderer.stats.drawCalls, gpuDraws = pipeline.stats.drawCalls;
    imageRenderer.render(source, before, settings, {width, height, view});
    if (after.width !== width || after.height !== height) { after.width = width; after.height = height; }
    const frame = pipeline.render({texture, sourceWidth:source.width, sourceHeight:source.height, width, height, view, settings, sourceVersion:1});
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frame.framebuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    if (lastFrame !== framing.value) {
      pixels.width = width; pixels.height = height;
      const pen = pixels.getContext('2d'); pen.imageSmoothingEnabled = false;
      pen.drawImage(source, ...(view?.origin ?? [0, 0]), ...(view?.size ?? [source.width, source.height]), 0, 0, width, height);
      lastFrame = framing.value;
    }
    // Compare only on interaction; no readbacks or animation loop run while idle.
    const actual = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, actual);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    const expected = before.getContext('2d').getImageData(0, 0, width, height).data;
    let changed = 0, maxDelta = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const a = (y * width + x) * 4, b = ((height - y - 1) * width + x) * 4;
      let delta = 0;
      for (let c = 0; c < 4; c++) delta = Math.max(delta, Math.abs(expected[a + c] - actual[b + c]));
      if (delta) changed++;
      maxDelta = Math.max(maxDelta, delta);
    }
    const oldPasses = imageRenderer.stats.drawCalls - imageDraws, newPasses = pipeline.stats.drawCalls - gpuDraws;
    element('before-work').textContent = `${oldPasses} CRT ${oldPasses === 1 ? 'pass' : 'passes'} this update`;
    element('after-work').textContent = `${newPasses} CRT ${newPasses === 1 ? 'pass' : 'passes'} this update`;
    status.textContent = 'Before ↔ After · ' + (changed ? `${changed.toLocaleString()} differing pixels · maximum channel difference ${maxDelta}/255` : `Pixel-identical · ${width} × ${height} · 0 differing pixels`);
    window.comparison = {ready:true, changed, maxDelta, oldPasses, newPasses, width, height};
    drawOverlay();
  }

  function drawOverlay() {
    if (mode.value !== 'overlay') return;
    for (const [id, selected] of [['overlay-base', baseLayer], ['overlay-top', topLayer]]) {
      const canvas = element(id);
      if (canvas.width !== before.width || canvas.height !== before.height) {
        canvas.width = before.width; canvas.height = before.height;
      }
      canvas.getContext('2d').drawImage(layers[selected.value], 0, 0, canvas.width, canvas.height);
    }
  }

  function blend() {
    element('overlay-top').style.opacity = Number(opacity.value) / 100;
    element('overlay-top').style.filter = invert.checked ? 'invert(1)' : 'none';
    element('opacity-value').value = `${opacity.value}%`;
  }

  function selectLayers() {
    const photo = [baseLayer.value, topLayer.value].includes('photograph');
    framing.disabled = photo && mode.value === 'overlay';
    element('overlay-note').textContent = photo
      ? 'Photograph comparison uses the face crop. Its source palette and some pixels differ. At 50% with inversion, matching pixels cancel to gray.'
      : 'At 50% opacity with inversion, matching pixels cancel to gray.';
    if (framing.disabled && framing.value !== 'reference') { framing.value = 'reference'; update(); }
    else drawOverlay();
  }

  function update() {
    try { render(); }
    catch (error) { status.textContent = error.message; status.setAttribute('role', 'alert'); }
  }
  preset.addEventListener('change', () => { exposure.value = PRESETS[preset.value].exposure; update(); });
  framing.addEventListener('change', update);
  exposure.addEventListener('input', update);
  mode.addEventListener('change', () => {
    element('overlay').hidden = mode.value !== 'overlay';
    document.querySelector('.peach-panels').hidden = mode.value === 'overlay';
    selectLayers();
  });
  baseLayer.addEventListener('change', selectLayers);
  topLayer.addEventListener('change', selectLayers);
  opacity.addEventListener('input', blend);
  invert.addEventListener('change', blend);
  exposure.value = PRESETS[preset.value].exposure;
  update();
  addEventListener('pagehide', dispose, {once:true});
} catch (error) {
  dispose(); status.textContent = error.message; status.setAttribute('role', 'alert');
}
