---
title: "WebGL textures"
description: "Compose CRT with other effects inside one WebGL 2 context."
---

Use `crt-shader/webgl` when your renderer already owns a WebGL 2 context. The pipeline borrows
that context and an input texture, then returns its own output texture. There is no canvas copy,
CPU readback, image upload or animation clock inside this adapter.

```js
import { createWebGLPipeline } from 'crt-shader/webgl';

const crt = createWebGLPipeline(gl);
const frame = crt.render({
  texture: sourceTexture,
  sourceWidth: 64,
  sourceHeight: 48,
  width: 640,
  height: 480,
  sourceVersion: 1,
  preset: 'reference',
  settings: { exposure: 1.1 },
});
// Sample frame.texture in your next effect, or blit frame.framebuffer to your target.
// On teardown, after consumers have stopped sampling:
crt.dispose();
```

## Pixels and ownership

The input must be a `TEXTURE_2D` from the same context, with level-zero dimensions matching
`sourceWidth`/`sourceHeight`. Texture coordinates have the WebGL bottom-left origin; `view.origin` and `view.size` use top-left source pixels, as in the image API. RGB must already be
display-encoded and composited on black. Alpha is ignored. Premultiplied transparent artwork
already has the RGB of black-matte composition; straight-alpha artwork needs preparation first.
Use the existing [Three](/guides/three/) or [pmndrs](/guides/postprocessing/) adapter for those
engines' color conversions and render-state caches.

The pipeline uses its own samplers and never changes the input's filters. It restores program,
VAO, buffer, texture/sampler bindings, separate read/draw framebuffers, viewport, channel mask and
the capability flags it changes. It does not resize the host canvas or lose the host context.
Constructors and render calls are synchronous; don't invoke them during an active transform-feedback
operation. The caller owns its framebuffer attachments and input texture.

Output is an opaque, display-encoded RGBA8 texture. Intermediate reconstruction uses RGBA16F
when available; the RGBA8 fallback can clip reconstruction highlights. The current output remains
valid until a resize or disposal (bindings to replaced owned targets become null), and its contents may change on the next render. Do not modify or
delete it. Enable `{mipmaps: true}` at construction if the next effect needs filtered minification;
mips regenerate only when the output changes. `frame.version` identifies those changes.

Each pipeline retains one three-target chain, replacing targets on resize. Memory therefore depends
on output size, not the number of frames or visited sizes; `stats.targetBytes` estimates that storage.
Share a pipeline only for sequential work whose output is consumed before the next render. Use
separate pipelines when multiple output textures must remain available simultaneously.

## Reuse and invalidation

A defined `sourceVersion` promises that the same texture's pixels haven't changed since that version.
Increment it after updating the texture. Omit it for a source that changes every frame, or call
`invalidate()` when an external change cannot be represented by the version.

| Change with unchanged source and geometry | Reconstruction draws |
| --- | --- |
| None | 0 |
| Exposure, focus, glow or output color | 1: optics |
| Beam, bloom or phosphor mask | 2: vertical and optics |
| Signal spread, bleed, input gamma, source version or geometry | 3 |

`aspect` is a host layout value and does not invalidate pixels. Image/React rendering also reuses
the last reconstruction's stages while retaining its bounded whole-frame cache. Three, pmndrs
and R3F opt into reuse with `sourceVersion`; omit it for changing scenes. All adapters share the
same stage dependencies. Changing a preset is compared through its actual settings.

`stats.stageDraws`, `drawCalls`, `cacheHits` and `targetAllocations` report submitted work, not
presented FPS. Verify the real host's frame pacing separately. On context loss, stop rendering;
dispose and recreate the pipeline and input texture after restoration. Invalid dimensions and
feeding a pipeline its own output are rejected.
