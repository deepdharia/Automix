import type { Analysis, MixMode } from './types';
export interface TransitionPlan { start: number; duration: number; incomingOffset: number; rate: number; smart: boolean; reason: string; }
export function equalPower(length = 129): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  return [Float32Array.from({length},(_,i)=>Math.cos(i/(length-1)*Math.PI/2)), Float32Array.from({length},(_,i)=>Math.sin(i/(length-1)*Math.PI/2))];
}
export function planTransition(out: Analysis, incoming: Analysis, mode: MixMode, seconds: number, _limit: number, position = 0): TransitionPlan {
  const duration = mode === 'off' ? 0 : Math.max(0, Math.min(seconds, (out.duration-position)/2, incoming.duration/2));
  return { start: out.duration-duration, duration, incomingOffset: 0, rate: 1, smart: false, reason: mode === 'off' ? 'Gapless · original tempo' : 'Equal-power crossfade' };
}
export function basicAnalysis(duration: number): Analysis { return { version:1, duration, bpm:null, confidence:0, firstBeat:0, intro:0, outro:duration, rms:0, peak:0, waveform:[], energy:[] }; }
