import { test, expect } from '@playwright/test';
test('OfflineAudioContext: gapless and equal-power crossfade have no empty windows or clipping',async({page})=>{
  await page.goto('/tests/harness.html');await page.waitForFunction(()=>!!window.audioHarness);
  for(const mode of ['off','crossfade'] as const) { const result=await page.evaluate(mode=>window.audioHarness.continuity(mode),mode);expect(result.minRms).toBeGreaterThan(.12);expect(result.peak).toBeLessThan(1);expect(result.maxJump).toBeLessThan(.025);console.log('OFFLINE',JSON.stringify(result)); }
});
