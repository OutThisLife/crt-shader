---
"crt-shader": minor
---

Add `crt-shader/webgl` for same-context texture composition, with caller-state restoration, optional output mipmaps and source-version caching that reruns only affected reconstruction stages. Existing shaders, presets and image/Three/React APIs retain their appearance.

Share reconstruction scheduling across all adapters and WebGL drawing between image and texture hosts. Extend stage reuse to images/React and opt-in versioned Three/pmndrs/R3F scenes. Skip unused focus-filter work during camera blur, preserving exact pixels against the original shader oracle. Add a Peach before/after overlay with inversion for visual comparison.

Replace an image runtime's lost GPU context on its next render request, and reject interrupted frames before caching them.
