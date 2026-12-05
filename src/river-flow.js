export const cycle = 5400;
const wrap = (position) => Math.max(0, position) % cycle;
const smooth = (value) => value * value * (3 - 2 * value);

export function riverElevation(position) {
  const phase = wrap(position);
  if (phase < 1050) return 0;
  if (phase < 2550) return -9 * smooth((phase - 1050) / 1500);
  if (phase < 3400) return -9;
  if (phase < 4800) return -9;
  return -9 + 9 * smooth((phase - 4800) / 600);
}

export function riverReach(position) {
  const phase = wrap(position);
  const fall = (riverElevation(position - 45) - riverElevation(position + 45)) / .8;
  return {
    name: phase < 1050 || (phase >= 2550 && phase < 4800) ? 'Flat water' : phase < 2550 ? 'Downstream' : 'Upstream',
    flow: Math.max(-1, Math.min(1, fall)),
  };
}

export const isUpstream = position => riverReach(position).name === 'Upstream';
export function raceSpeed(progress,x,paddle,brake){
 const current=.55*Math.sin(progress/85)+.35*Math.cos(progress/173+x*.55);
 if(isUpstream(progress*11-500))return paddle?Math.max(3,5+current): -2.4;
 return Math.max(2.7,Math.min(18,7+Math.min(8,progress/3200)+current+(paddle?2.4:0)-(brake?2.7:0)));
}
export function upstreamSlip(previous,position,paddle,dt){return isUpstream(position)&&!paddle?previous+dt:0;}
