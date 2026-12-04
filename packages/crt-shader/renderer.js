import {createTarget} from './webgl-resources.js';
import {validateSourceVersion} from './input.js';
import {PRESETS} from './presets.js';
import {ByteCache} from './cache.js';
import {planReconstruction,renderReconstruction} from './reconstruction.js';
import {createWebGLBackend} from './webgl-backend.js';

// One GPU context for the entire gallery; each finished frame is copied to 2D.
export class CRTRenderer {
  constructor({cacheBytes=32*1024**2,targetBytes=32*1024**2,sourceBytes=16*1024**2}={}){
    this.canvas=document.createElement('canvas');
    const gl=this.gl=this.canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true});
    if(!gl)throw new Error('WebGL 2 is unavailable.');
    try{
      this.floatTargets=!!gl.getExtension('EXT_color_buffer_float');
      this.ids=new WeakMap();this.nextId=0;this.disposed=false;this.previous=null;
      this.outputs=new ByteCache(cacheBytes,({canvas})=>{canvas.width=canvas.height=1;});
      this.sources=new ByteCache(sourceBytes,({t})=>gl.deleteTexture(t));
      this.targets=new ByteCache(targetBytes,({texture,framebuffer})=>{gl.deleteTexture(texture);gl.deleteFramebuffer(framebuffer);});
      this.counters={renders:0,cacheHits:0,drawCalls:0,sourceUploads:0,targetAllocations:0};
      this.backend=createWebGLBackend(gl,this.counters);
      this.onContextLost=()=>this.dispose();
      this.canvas.addEventListener('webglcontextlost',this.onContextLost);
    }catch(error){if(!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext();throw error;}
  }
  texture(){
    const gl=this.gl,t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);return t;
  }
  target(width,height,linear=false){
    const target=createTarget(this.gl,width,height,{float:this.floatTargets,linear});
    this.counters.targetAllocations++;return target;
  }
  get stats(){return {...this.counters,cacheBytes:this.outputs.bytes,targetBytes:this.targets.bytes,sourceBytes:this.sources.bytes};}
  sourceId(source){if(!this.ids.has(source))this.ids.set(source,++this.nextId);return this.ids.get(source);}
  invalidate(source){
    if(this.previous?.source[0]===source)this.previous=null;
    const id=this.ids.get(source);if(id===undefined)return;
    this.sources.delete(id);
    for(const [key,{value}]of this.outputs.items)if(value.sourceId===id)this.outputs.delete(key);
  }
  copy(source,output,width,height){
    if(output.width!==width)output.width=width;if(output.height!==height)output.height=height;
    output.getContext('2d').drawImage(source,0,0);
  }
  render(source,output,state,{view=null,width=output.width,height=output.height,sourceVersion}={}){
    if(this.gl.isContextLost())this.dispose();
    if(this.disposed)throw new Error('CRT renderer is disposed or its context was lost; recreate it.');
    validateSourceVersion(sourceVersion);
    const gl=this.gl;
    const sw=source.naturalWidth||source.width,sh=source.naturalHeight||source.height;
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<=0||height<=0||!sw||!sh)throw new RangeError('CRT dimensions must be positive integers.');
    const origin=view?.origin||[0,0],size=view?.size||[sw,sh],id=this.sourceId(source);
    // Unversioned inputs retain the original always-refresh behavior for mutable canvases.
    const key=sourceVersion===undefined?null:JSON.stringify([id,sourceVersion,sw,sh,width,height,origin,size,...Object.keys(PRESETS.reference).map(k=>state[k])]);
    const cached=key===null?null:this.outputs.get(key);
    if(cached){this.copy(cached.canvas,output,width,height);this.counters.cacheHits++;return;}
    const previous=this.previous;this.previous=null;
    const resized=this.canvas.width!==width||this.canvas.height!==height;
    if(this.canvas.width!==width)this.canvas.width=width;if(this.canvas.height!==height)this.canvas.height=height;
    const targetKeys=[`${width}:${sh}:nearest`,`${width}:${height}:linear`];
    const targets=[];
    try{
      targets.push(this.targets.take(targetKeys[0])||this.target(width,sh));
      targets.push(this.targets.take(targetKeys[1])||this.target(width,height,true));
    }catch(error){for(const {texture,framebuffer}of targets){gl.deleteTexture(texture);gl.deleteFramebuffer(framebuffer);}throw error;}
    let input=this.sources.get(id);const fresh=!input;
    if(!input)input={t:this.texture()};
    if(fresh||sourceVersion===undefined||input.version!==sourceVersion||input.width!==sw||input.height!==sh){
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,input.t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
      try{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);}catch(error){if(fresh)gl.deleteTexture(input.t);for(let i=0;i<targets.length;i++)if(!this.targets.items.has(targetKeys[i])){gl.deleteTexture(targets[i].texture);gl.deleteFramebuffer(targets[i].framebuffer);}throw error;}
      finally{gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);}
      Object.assign(input,{version:sourceVersion,width:sw,height:sh});this.counters.sourceUploads++;
    }
    const plan=planReconstruction(previous,sourceVersion===undefined?null:[source,sourceVersion,input,...targets],
      [sw,sh,width,height,...origin,...size],state,!resized);
    renderReconstruction(plan,input.t,[...targets,null],state,this.backend);
    if(gl.isContextLost()){this.dispose();throw new Error('CRT context was lost during rendering; recreate the renderer.');}
    this.copy(this.canvas,output,width,height);this.counters.renders++;
    if(!this.sources.set(id,input,sw*sh*4))gl.deleteTexture(input.t);
    for(let i=0;i<targets.length;i++)if(!this.targets.set(targetKeys[i],targets[i],targets[i].width*targets[i].height*(this.floatTargets?8:4))){gl.deleteTexture(targets[i].texture);gl.deleteFramebuffer(targets[i].framebuffer);}
    if(sourceVersion!==undefined&&this.sources.items.get(id)?.value===input&&targets.every((target,i)=>this.targets.items.get(targetKeys[i])?.value===target))
      this.previous=plan;
    if(key!==null&&width*height*4<=this.outputs.limit&&this.outputs.limit>0){
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;canvas.getContext('2d').drawImage(output,0,0);
      this.outputs.set(key,{canvas,sourceId:id},width*height*4);
    }
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;this.previous=null;
    this.canvas.removeEventListener('webglcontextlost',this.onContextLost);
    this.outputs.clear();this.sources.clear();this.targets.clear();
    this.backend.dispose();this.canvas.width=this.canvas.height=1;
    if(!this.gl.isContextLost())this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
