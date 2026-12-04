import type {CRTPreset, CRTSettings, CRTView, CRTSourceVersion} from './index.js';
export interface CRTTextureInput {
  /** Same-context TEXTURE_2D, level zero, bottom-left origin, display-encoded RGB on black. Alpha is ignored. */
  texture: WebGLTexture;
  sourceWidth: number;
  sourceHeight: number;
  width?: number;
  height?: number;
  /** Omit for mutable input; otherwise change whenever the pixels change. */
  sourceVersion?: CRTSourceVersion;
  preset?: CRTPreset;
  settings?: Partial<CRTSettings>;
  view?: CRTView | null;
}
export interface CRTTextureOutput {
  /** Borrowed until resize/disposal; do not modify or delete. RGBA8, encoded RGB, opaque. */
  texture: WebGLTexture;
  framebuffer: WebGLFramebuffer;
  width: number;
  height: number;
  bytes: number;
  version: number;
}
export interface CRTWebGLPipeline {
  render(input: CRTTextureInput): CRTTextureOutput;
  invalidate(): void;
  readonly stats: {
    renders: number; drawCalls: number; stageDraws: number[]; targetAllocations: number;
    cacheHits: number; targetBytes: number; floatTargets: boolean; disposed: boolean;
  };
  dispose(): void;
}
/** No clock or context ownership. Recreate after context restoration. */
export function createWebGLPipeline(gl: WebGL2RenderingContext, options?:{mipmaps?:boolean}): CRTWebGLPipeline;
