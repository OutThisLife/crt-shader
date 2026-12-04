import {createWebGLPipeline} from '../webgl.js';
import {CRTRenderer} from '../renderer.js';
import {createRuntime} from '../runtime.js';
import {PRESETS} from '../presets.js';
import {createReferenceRenderer} from './fixtures/approved-renderer.js';

window.verify = async () => {
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const source = document.createElement('canvas'); source.width = 32; source.height = 24;
  const ctx = source.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 32, 24);
  ctx.fillStyle = '#fff'; ctx.fillRect(1, 1, 1, 20);
  ctx.fillStyle = '#fc3017'; ctx.fillRect(3, 3, 9, 6);
  ctx.fillStyle = '#00e893'; ctx.fillRect(18, 15, 12, 8);
  ctx.fillStyle = '#1234fd'; ctx.fillRect(18, 4, 2, 3);
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2');
  assert(gl, 'WebGL2 required');
  const texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  // Deliberately hostile filters and caller state; the adapter must supply its own samplers.
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  const callerVAO = gl.createVertexArray(), callerBuffer = gl.createBuffer(), callerSampler = gl.createSampler();
  const callerRead = gl.createFramebuffer(), callerDraw = gl.createFramebuffer();
  gl.bindVertexArray(callerVAO); gl.bindBuffer(gl.ARRAY_BUFFER, callerBuffer);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, callerRead); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, callerDraw);
  gl.bindSampler(0, callerSampler); gl.activeTexture(gl.TEXTURE3);
  gl.enable(gl.BLEND); gl.enable(gl.SCISSOR_TEST); gl.enable(gl.RASTERIZER_DISCARD); gl.disable(gl.DITHER);
  gl.colorMask(false, true, false, false); gl.viewport(3, 4, 17, 19);
  const bindings = () => {
    const active=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE0);
    const values=[gl.getParameter(gl.TEXTURE_BINDING_2D),gl.getParameter(gl.SAMPLER_BINDING),gl.getParameter(gl.CURRENT_PROGRAM),gl.getParameter(gl.PIXEL_UNPACK_BUFFER_BINDING)];
    gl.activeTexture(active);return values;
  };
  const state = () => [...bindings(),gl.getParameter(gl.ACTIVE_TEXTURE), gl.getParameter(gl.VERTEX_ARRAY_BINDING),
    gl.getParameter(gl.ARRAY_BUFFER_BINDING), gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),
    ...gl.getParameter(gl.VIEWPORT), ...gl.getParameter(gl.COLOR_WRITEMASK), gl.isEnabled(gl.BLEND), gl.isEnabled(gl.SCISSOR_TEST),
    gl.isEnabled(gl.RASTERIZER_DISCARD), gl.isEnabled(gl.DITHER)];
  const before = state(), checkState = () => assert(state().every((v, i) => v === before[i]), 'caller state restored');
  const pipeline = createWebGLPipeline(gl); checkState();
  const read = output => {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, output.framebuffer);
    const data = new Uint8Array(output.width * output.height * 4);
    gl.readPixels(0, 0, output.width, output.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, callerRead); return data;
  };
  const failed=new CRTRenderer(),allocate=failed.target.bind(failed);let held;
  failed.target=(...args)=>{if(held)throw Error('allocation failed');return held=allocate(...args)};
  let allocationRejected=false;try{failed.render(source,document.createElement('canvas'),PRESETS.reference,{width:160,height:120})}catch{allocationRejected=true}
  assert(allocationRejected&&!failed.gl.isTexture(held.texture)&&!failed.gl.isFramebuffer(held.framebuffer),'partial image allocation is released');failed.dispose();
  const reference = createReferenceRenderer(window.oracleFault), out = document.createElement('canvas');
  const reusedImage = new CRTRenderer({cacheBytes:0}), imageOut = document.createElement('canvas');
  const compare = (settings, options = {}) => {
    const input = {texture, sourceWidth: 32, sourceHeight: 24, width: 160, height: 120, sourceVersion: 1, settings, ...options};
    const frame = pipeline.render(input); checkState();
    reference.render(source, out, {...PRESETS.reference, ...settings}, {...input,sourceVersion:undefined});
    reusedImage.render(source, imageOut, {...PRESETS.reference, ...settings}, input);
    const expected = new Uint8Array(frame.width * frame.height * 4);
    const topDown = out.getContext('2d').getImageData(0, 0, frame.width, frame.height).data;
    const reusedPixels = imageOut.getContext('2d').getImageData(0, 0, frame.width, frame.height).data;
    const imageMatches = reusedPixels.every((value,i)=>value===topDown[i]);
    const stride = frame.width * 4;
    for(let y=0;y<frame.height;y++)expected.set(topDown.subarray(y*stride,(y+1)*stride),(frame.height-y-1)*stride);
    const actual = read(frame);
    const gpuMatches = actual.every((v, i) => v === expected[i]);
    assert(imageMatches && gpuMatches, `original shader parity: image=${imageMatches}, GPU=${gpuMatches}; ${JSON.stringify(options)}`);
    assert(gl.getError() === gl.NO_ERROR, 'no GL errors');
    return frame;
  };
  for (const settings of Object.values(PRESETS)) {
    compare(settings); compare(settings, {width: 97, height: 83, view: {origin: [3, 2], size: [19, 17]}});
    for(const cameraBlur of [-.1,0,.001,.25,1,2.5])compare({...settings,cameraBlur});
  }
  // Each setting independently invalidates the right stages, compared with a full image render.
  const base = {...PRESETS.reference}; compare(base);
  for (const key of Object.keys(base)) { compare({...base, [key]: base[key] + .01}); compare(base); }
  const calls = pipeline.stats.drawCalls, imageCalls = reusedImage.stats.drawCalls; compare(base);
  assert(pipeline.stats.drawCalls === calls, 'unchanged version reuses output');
  assert(reusedImage.stats.drawCalls === imageCalls, 'unchanged image reuses stages without an output cache');
  compare({...base, exposure: 1.15});
  assert(pipeline.stats.drawCalls === calls + 1, 'exposure reruns optics only');
  assert(reusedImage.stats.drawCalls === imageCalls + 1, 'image exposure reruns optics only');
  compare({...base, exposure: 1.15, beam: .3});
  assert(pipeline.stats.drawCalls === calls + 3, 'beam reruns vertical and optics');
  assert(reusedImage.stats.drawCalls === imageCalls + 3, 'image beam reruns vertical and optics');
  const dirty = pipeline.stats.drawCalls;
  compare({...base, exposure: 1.15, beam: .3}, {sourceVersion: 2});
  assert(pipeline.stats.drawCalls === dirty + 3, 'source version reruns all stages');
  const mutable = pipeline.stats.drawCalls;
  compare(base, {sourceVersion: undefined}); compare(base, {sourceVersion: undefined});
  assert(pipeline.stats.drawCalls === mutable + 6, 'unversioned sources always refresh');
  const allocation = pipeline.stats.targetAllocations;
  compare(base); compare({...base, exposure: 1.2});
  assert(pipeline.stats.targetAllocations === allocation, 'warm updates allocate no targets');
  let rejected = false;
  try { pipeline.render({texture, sourceWidth: 0, sourceHeight: 24}); } catch { rejected = true; }
  assert(rejected, 'invalid dimensions rejected'); checkState();
  reusedImage.invalidate(source);const invalidated=reusedImage.stats.drawCalls;compare(base);
  assert(reusedImage.stats.drawCalls===invalidated+3,'image invalidation discards intermediate reuse');
  const recovery = new CRTRenderer({cacheBytes:0}), recoveryOut = document.createElement('canvas');
  const recoveryOptions = {width:160,height:120,sourceVersion:1};
  recovery.render(source,recoveryOut,base,recoveryOptions);
  const recoveryPixels = recoveryOut.getContext('2d').getImageData(0,0,160,120).data;
  const target = recovery.target;
  recovery.target = () => {throw Error('allocation failed');};
  let failedResize = false;
  try {recovery.render(source,recoveryOut,base,{...recoveryOptions,width:80,height:60});}catch{failedResize=true;}
  recovery.target = target;
  assert(failedResize,'resize failure was injected');
  recovery.render(source,recoveryOut,base,recoveryOptions);
  assert(recoveryOut.getContext('2d').getImageData(0,0,160,120).data.every((value,i)=>value===recoveryPixels[i]),'failed resize recovers original pixels');
  recovery.canvas.width = 80;
  recovery.render(source,recoveryOut,base,recoveryOptions);
  assert(recoveryOut.getContext('2d').getImageData(0,0,160,120).data.every((value,i)=>value===recoveryPixels[i]),'resized drawing buffer reruns optics');
  for(const sourceVersion of [NaN,Infinity,{},null]){
    let invalidVersion = false;
    try{recovery.render(source,recoveryOut,base,{...recoveryOptions,sourceVersion});}catch(error){invalidVersion=error instanceof TypeError;}
    assert(invalidVersion,'invalid image source version rejected');
    let invalidTextureVersion = false;
    try{pipeline.render({texture,sourceWidth:32,sourceHeight:24,sourceVersion});}catch(error){invalidTextureVersion=error instanceof TypeError;}
    assert(invalidTextureVersion,'invalid texture source version rejected');
  }
  recovery.render(source,recoveryOut,base,{...recoveryOptions,sourceVersion:undefined});
  assert(recovery.previous===null,'mutable image does not retain stage reuse');recovery.dispose();
  const owned = pipeline.render({texture,sourceWidth:32,sourceHeight:24,width:160,height:120});
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,owned.texture);
  gl.bindFramebuffer(gl.FRAMEBUFFER,owned.framebuffer);
  pipeline.render({texture,sourceWidth:32,sourceHeight:24,width:80,height:60});
  assert(gl.getError()===gl.NO_ERROR,'resize unbinds replaced owned output without restoring deleted handles');
  const mipmapped=createWebGLPipeline(gl,{mipmaps:true});
  const mipInput={texture,sourceWidth:32,sourceHeight:24,width:128,height:96,sourceVersion:1};
  mipmapped.render(mipInput);const mipDraws=mipmapped.stats.drawCalls;
  mipmapped.render(mipInput);assert(mipmapped.stats.drawCalls===mipDraws,'mipmap output cache hit');
  mipmapped.render({...mipInput,width:256,height:192});assert(gl.getError()===gl.NO_ERROR,'mipmaps render and resize');
  mipmapped.dispose();
  const result = pipeline.stats;
  pipeline.dispose(); pipeline.dispose();
  assert(gl.isTexture(texture), 'input ownership retained');
  assert(pipeline.stats.targetBytes === 0, 'owned targets released');
  for(const budgets of [{targetBytes:0,sourceBytes:0},{targetBytes:160*120*(reference.floatTargets?8:4)}]){
    const evicted=new CRTRenderer({cacheBytes:0,...budgets});
    for(let i=0;i<3;i++)evicted.render(source,imageOut,{...base,exposure:1+i*.1},{width:160,height:120,sourceVersion:1});
    assert(evicted.stats.drawCalls===9&&evicted.previous===null,'evicted targets and sources cannot be retained or reused');evicted.dispose();
  }
  reference.dispose();reusedImage.dispose();
  const stale=createWebGLPipeline(gl),loss=gl.getExtension('WEBGL_lose_context');
  const lost=new Promise(resolve=>canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();resolve()},{once:true}));
  loss.loseContext();await lost;await new Promise(requestAnimationFrame);
  const restored=new Promise(resolve=>canvas.addEventListener('webglcontextrestored',resolve,{once:true}));
  loss.restoreContext();await restored;
  const renewed=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,renewed);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
  let staleRejected=false;
  try{stale.render({texture:renewed,sourceWidth:1,sourceHeight:1})}catch(error){staleRejected=error.message.includes('recreate')}
  assert(staleRejected,'pre-loss pipeline stays invalid after context restoration');stale.dispose();
  const fresh=createWebGLPipeline(gl);fresh.render({texture:renewed,sourceWidth:1,sourceHeight:1});fresh.dispose();gl.deleteTexture(renewed);
  const lostImage=new CRTRenderer(),lostOutput=document.createElement('canvas');
  lostImage.render(source,lostOutput,base,{width:160,height:120,sourceVersion:1});
  const imageLoss=lostImage.gl.getExtension('WEBGL_lose_context');
  const preservedPixels=lostOutput.getContext('2d').getImageData(0,0,160,120).data;
  const imageDraw=lostImage.backend.draw;
  lostImage.backend.draw=(...args)=>{imageDraw(...args);imageLoss.loseContext();};
  let interrupted=false;
  try{lostImage.render(source,lostOutput,{...base,exposure:base.exposure+.1},{width:160,height:120,sourceVersion:1});}catch{interrupted=true;}
  assert(interrupted&&lostImage.stats.cacheBytes===0,'interrupted image render rejects without caching blank output');
  assert(lostOutput.getContext('2d').getImageData(0,0,160,120).data.every((v,i)=>v===preservedPixels[i]),'interrupted render preserves the displayed frame');
  let imageRejected=false;
  try{lostImage.render(source,lostOutput,base,{width:160,height:120,sourceVersion:1});}catch{imageRejected=true;}
  assert(imageRejected,'lost image context cannot serve cached success');
  lostImage.dispose();
  const getContext=HTMLCanvasElement.prototype.getContext;let failedGL;
  HTMLCanvasElement.prototype.getContext=function(type,...options){
    const context=getContext.call(this,type,...options);
    if(type==='webgl2'){failedGL=context;context.createShader=()=>{throw Error('shader initialization failed');};}
    return context;
  };
  let initializationRejected=false;
  try{new CRTRenderer();}catch{initializationRejected=true;}finally{HTMLCanvasElement.prototype.getContext=getContext;}
  assert(initializationRejected&&failedGL.isContextLost(),'failed image initialization releases its context');
  const runtime=createRuntime(),runtimeOutput=document.createElement('canvas');
  const request={source,output:runtimeOutput,width:160,height:120};
  let runtimeGL;
  HTMLCanvasElement.prototype.getContext=function(type,...options){
    const context=getContext.call(this,type,...options);if(type==='webgl2')runtimeGL=context;return context;
  };
  try{await runtime.render(request);}finally{HTMLCanvasElement.prototype.getContext=getContext;}
  const runtimePixels=runtimeOutput.getContext('2d').getImageData(0,0,160,120).data;
  const runtimeLost=new Promise(resolve=>runtimeGL.canvas.addEventListener('webglcontextlost',resolve,{once:true}));
  runtimeGL.getExtension('WEBGL_lose_context').loseContext();await runtimeLost;
  assert(runtime.stats.contexts===0,'lost runtime reports no live context');
  await runtime.render({...request,settings:{exposure:1.1}});
  await runtime.render(request);
  assert(runtimeOutput.getContext('2d').getImageData(0,0,160,120).data.every((v,i)=>v===runtimePixels[i]),'runtime replaces lost context without caching blank output');
  assert(runtime.stats.drawCalls===4&&runtime.stats.sourceUploads===1,'runtime resumes with one fresh context and reusable stages');
  runtime.dispose();
  return result;
};
