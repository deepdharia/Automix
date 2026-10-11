import type { Analysis } from '../audio/types';
import { ANALYSIS_VERSION } from './cache';
/** Runs in a Worker: energy, silence edges, conservative onset-grid confidence. */
export function analyzePCM(
  channels: Float32Array[],
  sampleRate: number,
  bpmHint: number | null,
  progress: (value: number) => void = () => {},
): Analysis {
  const data = channels[0],
    duration = data.length / sampleRate,
    hop = Math.max(1, Math.round(sampleRate * 0.005));
  const frames = Math.ceil(data.length / hop),
    envelope = new Float32Array(frames),
    waveform = Array(240).fill(0),
    energy = Array(120).fill(0);
  let square = 0,
    peak = 0,
    first = -1,
    last = 0;
  for (let f = 0; f < frames; f++) {
    let e = 0;
    const end = Math.min(data.length, (f + 1) * hop);
    for (let i = f * hop; i < end; i++) {
      let v = 0;
      for (const channel of channels) {
        square += channel[i] ** 2;
        peak = Math.max(peak, Math.abs(channel[i]));
        v = Math.max(v, Math.abs(channel[i]));
      }
      e = Math.max(e, v);
    }
    envelope[f] = e;
    waveform[Math.min(239, Math.floor((f / frames) * 240))] = Math.max(
      waveform[Math.min(239, Math.floor((f / frames) * 240))],
      e,
    );
    energy[Math.min(119, Math.floor((f / frames) * 120))] += e * e;
    if (e > 0.008) {
      if (first < 0) first = (f * hop) / sampleRate;
      last = end / sampleRate;
    }
    if (f % Math.max(1, Math.floor(frames / 5)) === 0) progress(0.4 + (0.5 * f) / frames);
  }
  const threshold = Math.max(0.025, peak * 0.16),
    peaks: { time: number; value: number }[] = [];
  for (let i = 1; i < frames - 1; i++) {
    const v = envelope[i];
    if (v < threshold || v < envelope[i - 1] || v <= envelope[i + 1]) continue;
    const time = (i * hop) / sampleRate;
    const prior = peaks.at(-1);
    if (prior && time - prior.time < 0.18) {
      if (v > prior.value) peaks[peaks.length - 1] = { time, value: v };
    } else peaks.push({ time, value: v });
  }
  let bpm = bpmHint,
    confidence = 0,
    firstBeat = first < 0 ? 0 : first;
  if (peaks.length >= 8) {
    // Refine the library's rounded BPM with a median onset interval when unambiguous.
    const gaps = peaks
      .slice(1)
      .map((p, i) => p.time - peaks[i].time)
      .filter((x) => x > 0.25 && x < 1.1)
      .sort((a, b) => a - b);
    const median = gaps[Math.floor(gaps.length / 2)];
    const measured = median ? 60 / median : (bpmHint ?? 0);
    const hint = bpmHint ?? measured;
    const octave = [hint / 2, hint, hint * 2].sort(
      (a, b) => Math.abs(a - measured) - Math.abs(b - measured),
    )[0];
    if (Math.abs(measured - octave) < 2) bpm = measured;
    let period = 60 / bpm!;
    // Regress onset times against beat indices to avoid accumulating frame quantisation error.
    const indices: number[] = [0];
    for (let i = 1; i < peaks.length; i++)
      indices.push(
        indices[i - 1] + Math.max(1, Math.round((peaks[i].time - peaks[i - 1].time) / period)),
      );
    const xMean = indices.reduce((a, b) => a + b, 0) / indices.length,
      yMean = peaks.reduce((a, b) => a + b.time, 0) / peaks.length;
    const denominator = indices.reduce((a, x) => a + (x - xMean) ** 2, 0);
    const slope =
      peaks.reduce((a, p, i) => a + (indices[i] - xMean) * (p.time - yMean), 0) / denominator;
    if (Number.isFinite(slope) && Math.abs(slope - period) < 0.015) {
      period = slope;
      bpm = 60 / slope;
    }
    const anchor = peaks.reduce((a, b) => (a.value >= b.value ? a : b));
    // An amplitude accent is a downbeat hypothesis, not a musical metre detector.
    firstBeat =
      anchor.time - Math.floor((anchor.time - (first < 0 ? 0 : first)) / (4 * period)) * 4 * period;
    const errors = peaks.map(
      (p) =>
        Math.abs((p.time - firstBeat) / period - Math.round((p.time - firstBeat) / period)) *
        period,
    );
    const regular = errors.filter((e) => e < 0.025).length / peaks.length;
    const mean = errors.reduce((a, b) => a + b, 0) / errors.length;
    const accent =
      anchor.value / Math.max(0.0001, peaks.reduce((a, p) => a + p.value, 0) / peaks.length);
    confidence =
      regular >= 0.85 && mean < 0.02 && accent > 1.18
        ? Math.min(0.98, regular * (1 - mean / 0.08))
        : Math.min(0.45, regular * 0.45);
    if (regular < 0.55) bpm = null;
  }
  const energyMax = Math.max(...energy, 0.00001);
  for (let i = 0; i < energy.length; i++) energy[i] /= energyMax;
  // Search the final quarter for lower energy, never before half of the track.
  let outro = last || duration;
  for (let i = 90; i < 118; i++)
    if (energy[i] < 0.5 && energy[i] > 0.015) {
      outro = Math.min(outro, (i / 120) * duration);
      break;
    }
  progress(1);
  return {
    version: ANALYSIS_VERSION,
    duration,
    bpm,
    confidence,
    firstBeat,
    intro: Math.max(0, (first < 0 ? 0 : first) - 0.01),
    outro: Math.max(duration * 0.5, outro),
    rms: Math.sqrt(square / Math.max(1, data.length * channels.length)),
    peak,
    waveform,
    energy,
  };
}
