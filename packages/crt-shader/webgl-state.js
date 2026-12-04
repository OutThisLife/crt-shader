// Capture only state this adapter changes. Texture/sampler bindings are per unit.
export function preserveState(gl) {
  const active = gl.getParameter(gl.ACTIVE_TEXTURE);
  gl.activeTexture(gl.TEXTURE0);
  const texture = gl.getParameter(gl.TEXTURE_BINDING_2D), sampler = gl.getParameter(gl.SAMPLER_BINDING);
  const program = gl.getParameter(gl.CURRENT_PROGRAM), vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
  const buffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING), unpack = gl.getParameter(gl.PIXEL_UNPACK_BUFFER_BINDING);
  const draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
  const viewport = gl.getParameter(gl.VIEWPORT), mask = gl.getParameter(gl.COLOR_WRITEMASK);
  const flags = [gl.BLEND, gl.DEPTH_TEST, gl.STENCIL_TEST, gl.SCISSOR_TEST, gl.CULL_FACE, gl.RASTERIZER_DISCARD,
    gl.SAMPLE_ALPHA_TO_COVERAGE, gl.SAMPLE_COVERAGE, gl.DITHER].map(flag => [flag, gl.isEnabled(flag)]);
  return () => {
    if (gl.isContextLost()) return;
    for (const [flag, enabled] of flags) enabled ? gl.enable(flag) : gl.disable(flag);
    if (mask) gl.colorMask(...mask);
    if (viewport) gl.viewport(...viewport);
    gl.useProgram(program); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, unpack);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw && gl.isFramebuffer(draw) ? draw : null); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read && gl.isFramebuffer(read) ? read : null);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture && gl.isTexture(texture) ? texture : null); gl.bindSampler(0, sampler);
    if (active != null) gl.activeTexture(active);
  };
}

export function prepareDraw(gl) {
  for (const flag of [gl.BLEND, gl.DEPTH_TEST, gl.STENCIL_TEST, gl.SCISSOR_TEST, gl.CULL_FACE,
    gl.RASTERIZER_DISCARD, gl.SAMPLE_ALPHA_TO_COVERAGE, gl.SAMPLE_COVERAGE]) gl.disable(flag);
  gl.colorMask(true, true, true, true); gl.enable(gl.DITHER);
  gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
}
