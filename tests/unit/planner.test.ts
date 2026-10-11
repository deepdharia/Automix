import { expect, test } from 'vitest';
import {
  basicAnalysis,
  equalPower,
  planTransition,
  barAtOrBefore,
  beatsInRange,
  resolveOctave,
  clampTempo,
} from '../../src/audio/planner';
test('equal power sums squared gains to unity including endpoints', () => {
  const [a, b] = equalPower();
  for (let i = 0; i < a.length; i++) expect(a[i] * a[i] + b[i] * b[i]).toBeCloseTo(1, 6);
  expect(a[0]).toBe(1);
  expect(b[0]).toBe(0);
});
test('crossfade clamps to short tracks and Off has zero overlap', () => {
  expect(planTransition(basicAnalysis(4), basicAnalysis(2), 'crossfade', 6, 8).duration).toBe(1);
  expect(planTransition(basicAnalysis(4), basicAnalysis(2), 'off', 6, 8).duration).toBe(0);
});
const a = (bpm: number, duration = 30) => ({
  ...basicAnalysis(duration),
  bpm,
  confidence: 0.98,
  firstBeat: 0.25,
  outro: duration - 6,
});
test('bar and beat math preserves offset', () => {
  expect(barAtOrBefore(8, 0.25, 120)).toBe(6.25);
  expect(beatsInRange(0.25, 120, 1, 2)).toEqual([1.25, 1.75]);
});
test('half and double-time choose the closest tempo octave', () => {
  expect(resolveOctave(120, 64)).toBe(128);
  expect(resolveOctave(120, 240)).toBe(120);
});
test('tempo clamp enforces a symmetric percentage limit', () => {
  expect(clampTempo(0.8, 8)).toBe(0.92);
  expect(clampTempo(1.2, 8)).toBe(1.08);
  expect(clampTempo(1.03, 8)).toBe(1.03);
});
test('smart planner aligns a bar and matches 128 to 120 within 8 percent', () => {
  const p = planTransition(a(120), a(128), 'smart', 6, 8);
  expect(p.smart).toBe(true);
  expect(p.rate).toBe(0.9375);
  expect((p.start - 0.25) % 2).toBe(0);
  expect(p.incomingOffset).toBe(0.25);
});
test('low confidence, large tempo gaps and short tracks fall back with reasons', () => {
  expect(planTransition(a(120), a(150), 'smart', 6, 8).reason).toContain('tempo gap');
  expect(planTransition(a(120), { ...a(128), confidence: 0.2 }, 'smart', 6, 8).smart).toBe(false);
  expect(planTransition(a(120, 1), a(128, 1), 'smart', 6, 8).smart).toBe(false);
});
