import type { Analysis, MixMode } from './types';
export interface TransitionPlan {
  start: number;
  duration: number;
  incomingOffset: number;
  rate: number;
  smart: boolean;
  reason: string;
}
export function equalPower(length = 129): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  return [
    Float32Array.from({ length }, (_, i) => Math.cos(((i / (length - 1)) * Math.PI) / 2)),
    Float32Array.from({ length }, (_, i) => Math.sin(((i / (length - 1)) * Math.PI) / 2)),
  ];
}
export function clampTempo(rate: number, limit: number) {
  const fraction = Math.max(0, Math.min(20, limit)) / 100;
  return Math.max(1 - fraction, Math.min(1 + fraction, rate));
}
export function resolveOctave(outBpm: number, inBpm: number) {
  return [inBpm / 2, inBpm, inBpm * 2].sort(
    (a, b) => Math.abs(Math.log2(outBpm / a)) - Math.abs(Math.log2(outBpm / b)),
  )[0];
}
export function barAtOrBefore(time: number, firstBeat: number, bpm: number) {
  const bar = 240 / bpm;
  return firstBeat + Math.floor((time - firstBeat + 1e-8) / bar) * bar;
}
export function beatsInRange(firstBeat: number, bpm: number, start: number, end: number) {
  const period = 60 / bpm;
  const first = Math.max(0, Math.ceil((start - firstBeat) / period));
  const result: number[] = [];
  for (let i = first; firstBeat + i * period <= end && result.length < 10000; i++)
    result.push(firstBeat + i * period);
  return result;
}
export function planTransition(
  out: Analysis,
  incoming: Analysis,
  mode: MixMode,
  seconds: number,
  limit: number,
  position = 0,
): TransitionPlan {
  const end =
    mode === 'off'
      ? out.duration
      : Math.min(out.duration, Math.max(out.intro, out.outro + (out.duration - out.outro) * 0.9));
  const incomingOffset = mode === 'off' ? 0 : incoming.intro;
  const duration =
    mode === 'off'
      ? 0
      : Math.max(
          0,
          Math.min(seconds, (end - position) / 2, (incoming.duration - incomingOffset) / 2),
        );
  const fallback = {
    start: end - duration,
    duration,
    incomingOffset,
    rate: 1,
    smart: false,
    reason: mode === 'off' ? 'Gapless · original tempo' : 'Equal-power crossfade',
  };
  if (mode !== 'smart') return fallback;
  const reason = (message: string) => ({ ...fallback, reason: `Crossfade · ${message}` });
  if (!out.bpm || !incoming.bpm || out.confidence < 0.75 || incoming.confidence < 0.75)
    return reason('beat confidence is low');
  const rate = out.bpm / resolveOctave(out.bpm, incoming.bpm);
  if (Math.abs(rate - clampTempo(rate, limit)) > 1e-8)
    return reason(`tempo gap exceeds ±${limit}%`);
  const bar = 240 / out.bpm;
  // Choose a bar near the low-energy outro, bounded by usable end and seeking position.
  const preferred = Math.min(
    end - duration,
    Math.max(out.outro, end - Math.max(duration, bar * 2)),
  );
  const start = barAtOrBefore(preferred, out.firstBeat, out.bpm);
  const blend = Math.min(
    bar * Math.max(1, Math.round(duration / bar)),
    end - start,
    (incoming.duration - incoming.firstBeat) / rate / 2,
  );
  if (start <= position + 0.15 || blend < bar || incoming.firstBeat < incoming.intro - 0.05)
    return reason('too little audio remains for a bar-aligned blend');
  return {
    start,
    duration: blend,
    incomingOffset: incoming.firstBeat,
    rate,
    smart: true,
    reason: `Beat aligned · ${out.bpm.toFixed(1)} BPM · ${(rate - 1) * 100 >= 0 ? '+' : ''}${((rate - 1) * 100).toFixed(1)}% tempo`,
  };
}
export function basicAnalysis(duration: number): Analysis {
  return {
    version: 1,
    duration,
    bpm: null,
    confidence: 0,
    firstBeat: 0,
    intro: 0,
    outro: duration,
    rms: 0,
    peak: 0,
    waveform: [],
    energy: [],
  };
}
