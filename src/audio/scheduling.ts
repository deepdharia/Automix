import { equalPower } from './planner';
export function scheduleBlend(
  out: GainNode,
  incoming: GainNode,
  start: number,
  duration: number,
  outgoingLevel = 1,
  incomingLevel = 1,
) {
  if (duration <= 0) {
    incoming.gain.setValueAtTime(incomingLevel, start);
    return;
  }
  const [a, b] = equalPower();
  out.gain.setValueCurveAtTime(
    a.map((x) => x * outgoingLevel),
    start,
    duration,
  );
  incoming.gain.setValueAtTime(0, 0);
  incoming.gain.setValueCurveAtTime(
    b.map((x) => x * incomingLevel),
    start,
    duration,
  );
}
export function loudnessLevel(rms: number, peak: number) {
  return Math.min(4, 0.08 / Math.max(0.0001, rms), 0.65 / Math.max(0.0001, peak));
}
export function bassSwap(
  out: BiquadFilterNode,
  incoming: BiquadFilterNode,
  start: number,
  duration: number,
) {
  if (duration <= 0) return;
  out.gain.setValueAtTime(0, start);
  out.gain.linearRampToValueAtTime(-18, start + duration * 0.65);
  incoming.gain.setValueAtTime(-18, start);
  incoming.gain.linearRampToValueAtTime(0, start + duration * 0.65);
}
