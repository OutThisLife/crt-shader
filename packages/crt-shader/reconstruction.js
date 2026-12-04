// A later stage can reuse earlier results only when all of its inputs are unchanged.
const dependencies = [
  ['spread', 'bleed', 'gamma'],
  ['beam', 'bloom', 'mask', 'maskPitch', 'maskPhase', 'slot', 'slotPhase', 'maskSlant', 'beamTilt', 'maskWarp'],
  ['focus', 'glow', 'exposure', 'redGain', 'greenGain', 'blueGain', 'rg', 'rb', 'gr', 'gb', 'br', 'bg',
    'gamma', 'outputGamma', 'cameraBlur', 'blackLevel'],
];

export const sameValues = (a, b) => a?.length === b.length && b.every((value, i) => Object.is(value, a[i]));
// Geometry is [source width/height, output width/height, view origin/size, ...host tags].
export function planReconstruction(previous, source, geometry, settings, retainOutput = true) {
  const keys = dependencies.map(names => names.map(name => settings[name]));
  let first = 0;
  if (source && sameValues(previous?.source, source) && sameValues(previous.geometry, geometry)) {
    first = keys.findIndex((key, i) => !sameValues(previous.keys?.[i], key));
    if (first < 0) first = keys.length;
  }
  return {source, geometry, keys, first: Math.min(first, retainOutput ? keys.length : keys.length - 1)};
}

export function renderReconstruction(plan, texture, targets, settings, backend, stageDraws) {
  if (plan.first === dependencies.length) return;
  backend.configure(plan.geometry, settings);
  for (let stage = plan.first; stage < dependencies.length; stage++) {
    backend.draw(stage, stage ? targets[stage - 1].texture : texture, targets[stage],
      plan.geometry[2], plan.geometry[stage === 0 ? 1 : 3]);
    if (stageDraws) stageDraws[stage]++;
  }
}
