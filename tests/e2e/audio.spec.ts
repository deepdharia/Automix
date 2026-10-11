import { test, expect } from '@playwright/test';
test('OfflineAudioContext: gapless and equal-power crossfade have no empty windows or clipping', async ({
  page,
}) => {
  await page.goto('/tests/harness.html');
  await page.waitForFunction(() => !!window.audioHarness);
  for (const mode of ['off', 'crossfade'] as const) {
    const result = await page.evaluate((mode) => window.audioHarness.continuity(mode), mode);
    expect(result.minRms).toBeGreaterThan(0.12);
    expect(result.peak).toBeLessThan(1);
    expect(result.maxJump).toBeLessThan(0.025);
    console.log('OFFLINE', JSON.stringify(result));
  }
});
test('real beat library + worker analysis + IndexedDB round trip', async ({ page }) => {
  await page.goto('/tests/harness.html');
  await page.waitForFunction(() => !!window.audioHarness);
  const r = await page.evaluate(() => window.audioHarness.analysisCheck());
  console.log('DETECTOR DIAGNOSIS', JSON.stringify(r));
  expect(r.bpm).toBeCloseTo(120, 0);
  expect(r.offset).toBeCloseTo(0.25, 2);
  expect(r.confidence).toBeGreaterThan(0.8);
  expect(r.firstCached).toBe(false);
  expect(r.secondCached).toBe(true);
  console.log('ANALYSIS', JSON.stringify(r));
});
test('actual WASM stretch + full offline smart blend: beats <10ms, no gaps or clipping', async ({
  page,
}) => {
  await page.goto('/tests/harness.html');
  await page.waitForFunction(() => !!window.audioHarness);
  const r = await page.evaluate(() => window.audioHarness.smartTransition());
  console.log('SMART OFFLINE', JSON.stringify(r));
  expect(r.maxBeatErrorMs).toBeLessThan(10);
  expect(r.peak).toBeLessThan(1);
  expect(r.minRms).toBeGreaterThan(0.01);
  expect(r.maxWindowJump).toBeLessThan(0.08);
  expect(r.plan.smart).toBe(true);
  expect(r.levelDifferenceDb).toBeLessThan(1.5);
  expect(r.minTempoRate).toBeGreaterThanOrEqual(0.92);
  expect(r.maxTempoRate).toBeLessThanOrEqual(1.001);
  expect(Math.abs(r.pitchHz - 330)).toBeLessThan(2);
});
