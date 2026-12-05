# crt-shader

## 1.1.1

### Patch Changes

- 82b3e0d: Point package documentation at the new Mintlify site and link its plain-text agent guides. Rendering is unchanged.

## 1.1.0

### Minor Changes

- f4a1d4c: Add `crt-shader/webgl` for same-context texture composition, with caller-state restoration, optional output mipmaps and source-version caching that reruns only affected reconstruction stages. Existing shaders, presets and image/Three/React APIs retain their appearance.
  
  Share reconstruction scheduling across all adapters and WebGL drawing between image and texture hosts. Extend stage reuse to images/React and opt-in versioned Three/pmndrs/R3F scenes. Skip unused focus-filter work during camera blur, preserving exact pixels against the original shader oracle. Add a Peach before/after overlay with inversion for visual comparison.
  
  Replace an image runtime's lost GPU context on its next render request, and reject interrupted frames before caching them.

## 1.0.1

### Patch Changes

- 7feaf35: Link the npm package homepage to the documentation site and broaden its search keywords.
