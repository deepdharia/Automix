import { expect, test } from 'vitest';
import { analyzePCM } from '../../src/analysis/math';
import { cacheKey } from '../../src/analysis/cache';
function clicks() {
  const rate = 24000,
    data = new Float32Array(rate * 12);
  for (let beat = 0; beat < 23; beat++)
    for (let j = 0; j < 240; j++)
      data[Math.round((0.25 + beat * 0.5) * rate) + j] =
        Math.exp(-j / 30) * (beat % 4 === 0 ? 1 : 0.6);
  return data;
}
test('cache keys distinguish file size and timestamp and cannot collide on delimiters', () => {
  expect(cacheKey({ name: 'a:1', size: 2, lastModified: 3 })).not.toBe(
    cacheKey({ name: 'a', size: 1, lastModified: 23 }),
  );
  expect(cacheKey({ name: 'a', size: 1, lastModified: 2 })).not.toBe(
    cacheKey({ name: 'a', size: 1, lastModified: 3 }),
  );
});
test('onset grid finds 120 BPM accent offset and silence edges', () => {
  const a = analyzePCM([clicks()], 24000, 120);
  expect(a.bpm).toBeCloseTo(120);
  expect(a.firstBeat).toBeCloseTo(0.25, 2);
  expect(a.confidence).toBeGreaterThan(0.8);
  expect(a.intro).toBeCloseTo(0.24, 2);
  expect(a.waveform).toHaveLength(240);
});
test('silent and very short files have no beat confidence', () => {
  const a = analyzePCM([new Float32Array(1000)], 24000, null);
  expect(a.bpm).toBeNull();
  expect(a.confidence).toBe(0);
  expect(a.rms).toBe(0);
});
test('five-minute grids do not accumulate hop-quantisation drift', () => {
  const rate = 11025,
    data = new Float32Array(rate * 300);
  for (let i = 0; i < 599; i++) data[Math.round((0.25 + i * 0.5) * rate)] = i % 4 === 0 ? 1 : 0.6;
  const a = analyzePCM([data], rate, 120);
  expect(a.bpm).toBeCloseTo(120, 2);
  expect(a.confidence).toBeGreaterThan(0.9);
});
