const cycle = 5400;
const wrap = (position: number) => Math.max(0, position) % cycle;
const smooth = (value: number) => value * value * (3 - 2 * value);

export function riverElevation(position: number) {
  const phase = wrap(position);
  if (phase < 1050) return 0;
  if (phase < 2550) return -9 * smooth((phase - 1050) / 1500);
  if (phase < 3400) return -9;
  return -9 + 9 * smooth((phase - 3400) / 2000);
}

export function riverReach(position: number) {
  const phase = wrap(position);
  const fall = (riverElevation(position - 45) - riverElevation(position + 45)) / .8;
  return {
    name: phase < 1050 || (phase >= 2550 && phase < 3400) ? 'Flat water' : phase < 2550 ? 'Downstream' : 'Upstream',
    flow: Math.max(-1, Math.min(1, fall)),
  };
}
