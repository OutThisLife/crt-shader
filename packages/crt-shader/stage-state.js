// A later stage can reuse earlier results only when all of its inputs are unchanged.
const dependencies = [
  ['spread', 'bleed', 'gamma'],
  ['beam', 'bloom', 'mask', 'maskPitch', 'maskPhase', 'slot', 'slotPhase', 'maskSlant', 'beamTilt', 'maskWarp'],
  ['focus', 'glow', 'exposure', 'redGain', 'greenGain', 'blueGain', 'rg', 'rb', 'gr', 'gb', 'br', 'bg',
    'gamma', 'outputGamma', 'cameraBlur', 'blackLevel'],
];

export const sameValues = (a, b) => a?.length === b.length && b.every((value, i) => Object.is(value, a[i]));
export const stageKeys = settings => dependencies.map(names => names.map(name => settings[name]));
export function firstChangedStage(previous, next) {
  const first = next.findIndex((key, i) => !sameValues(previous?.[i], key));
  return first < 0 ? next.length : first;
}
