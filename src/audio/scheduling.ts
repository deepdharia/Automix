import { equalPower } from './planner';
export function scheduleBlend(out: GainNode, incoming: GainNode, start: number, duration: number, outgoingLevel = 1, incomingLevel = 1) {
  if (duration <= 0) { incoming.gain.setValueAtTime(incomingLevel,start); return; }
  const [a,b] = equalPower();
  out.gain.setValueCurveAtTime(a.map(x=>x*outgoingLevel),start,duration);
  incoming.gain.setValueAtTime(0,0);
  incoming.gain.setValueCurveAtTime(b.map(x=>x*incomingLevel),start,duration);
}
