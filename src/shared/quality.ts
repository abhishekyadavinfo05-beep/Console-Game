// Bound the fill cost at TV resolutions. Slow and fast windows have different
// thresholds so an occasional frame spike doesn't trigger a resize.
export function resolutionBudget(software: boolean, apply: (scale: number) => void) {
  let count = 0,
    duration = 0,
    scale = 1;
  return (dt: number) => {
    if (software || dt <= 0 || dt > 0.2 || document.hidden) return;
    duration += dt;
    if (++count < 75) return;
    const average = duration / count;
    duration = count = 0;
    const next = Math.max(0.6, Math.min(1, scale + (average > 0.02 ? -0.1 : average < 0.0172 ? 0.05 : 0)));
    if (Math.abs(next - scale) > 0.01) apply((scale = next));
  };
}

export function renderRatio(width: number, height: number, software: boolean) {
  return Math.min(
    software ? 0.8 : Math.min(1.75, devicePixelRatio),
    Math.sqrt((software ? 310000 : 2304000) / (width * height)),
  );
}
