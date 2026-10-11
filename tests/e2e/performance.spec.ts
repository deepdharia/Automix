import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
test('performance: 20 five-minute stereo WAV files, analysis and playback', async ({
  page,
  browser,
}) => {
  test.setTimeout(120000);
  await page.goto('/');
  // Generated real PCM WAV, shared Blob backing across 20 distinct File objects.
  // Fixture generation is excluded from measured main-thread long tasks.
  await page.evaluate(() => {
    const rate = 44100,
      seconds = 300,
      frames = rate * seconds,
      bytes = new ArrayBuffer(44 + frames * 4),
      v = new DataView(bytes);
    const str = (s: string, p: number) => {
      for (let i = 0; i < s.length; i++) v.setUint8(p + i, s.charCodeAt(i));
    };
    str('RIFF', 0);
    v.setUint32(4, bytes.byteLength - 8, true);
    str('WAVEfmt ', 8);
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 2, true);
    v.setUint32(24, rate, true);
    v.setUint32(28, rate * 4, true);
    v.setUint16(32, 4, true);
    v.setUint16(34, 16, true);
    str('data', 36);
    v.setUint32(40, frames * 4, true);
    for (let i = 0; i < frames; i++) {
      const t = i / rate,
        p = (t - 0.25) % 0.5;
      const signal =
        0.025 * Math.sin(t * 2 * Math.PI * 220) +
        (t >= 0.25 && p >= 0 && p < 0.01
          ? 0.35 * Math.exp(-p * 300) * (Math.floor((t - 0.25) * 2) % 4 === 0 ? 1 : 0.65)
          : 0);
      const sample = Math.round(signal * 32767);
      v.setInt16(44 + i * 4, sample, true);
      v.setInt16(46 + i * 4, sample, true);
    }
    const blob = new Blob([bytes], { type: 'audio/wav' });
    (window as unknown as { perfFiles: File[] }).perfFiles = Array.from(
      { length: 20 },
      (_, i) => new File([blob], `Long ${i}.wav`, { type: 'audio/wav', lastModified: 1000 + i }),
    );
  });
  // Resume through a real keyboard user gesture; no autoplay-policy bypass.
  await page.keyboard.press('Space');
  await page.getByLabel('Dismiss message').click();
  const cdp = await browser.newBrowserCDPSession();
  const processes = await cdp.send('SystemInfo.getProcessInfo');
  let peakPssKiB = 0,
    peakRssKiB = 0,
    peakHeap = 0;
  const sample = async () => {
    const list = await Promise.all(
      processes.processInfo.map(async (p: { id: number }) => {
        try {
          const text = await readFile(`/proc/${p.id}/smaps_rollup`, 'utf8');
          return {
            pss: Number(text.match(/^Pss:\s+(\d+)/m)?.[1] ?? 0),
            rss: Number(text.match(/^Rss:\s+(\d+)/m)?.[1] ?? 0),
          };
        } catch {
          return { pss: 0, rss: 0 };
        }
      }),
    );
    peakPssKiB = Math.max(
      peakPssKiB,
      list.reduce((n, p) => n + p.pss, 0),
    );
    peakRssKiB = Math.max(
      peakRssKiB,
      list.reduce((n, p) => n + p.rss, 0),
    );
  };
  const interval = setInterval(() => void sample(), 100);
  let result;
  try {
    result = await page.evaluate(async (path) => {
      const { player } = await import(path);
      const log: { start: number; duration: number }[] = [],
        frames: number[] = [];
      const observer = new PerformanceObserver((list) =>
        list.getEntries().forEach((e) => log.push({ start: e.startTime, duration: e.duration })),
      );
      observer.observe({ type: 'longtask', buffered: false });
      let peakHeap = 0;
      const poll = setInterval(() => {
        const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
        peakHeap = Math.max(peakHeap, mem?.usedJSHeapSize ?? 0);
      }, 50);
      const start = performance.now();
      await player.add((window as unknown as { perfFiles: File[] }).perfFiles);
      const analysisMs = performance.now() - start;
      const analysisEnd = performance.now();
      await player.settings({ mode: 'smart' });
      const playbackStart = performance.now();
      await player.play();
      const steadyPlaybackStart = performance.now();
      let last = performance.now(),
        raf = 0;
      const tick = (now: number) => {
        frames.push(now - last);
        last = now;
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      await new Promise((r) => setTimeout(r, 4000));
      cancelAnimationFrame(raf);
      const plannedTransition = player.snapshot().transition?.label;
      player.pause();
      clearInterval(poll);
      observer.disconnect();
      return {
        plannedTransition,
        queue: player.snapshot().tracks.length,
        analysisMs,
        longTasks: log.map((t) => ({
          phase:
            t.start < analysisEnd
              ? 'analysis'
              : t.start < playbackStart
                ? 'preparation'
                : t.start < steadyPlaybackStart
                  ? 'playback startup'
                  : 'steady playback',
          duration: t.duration,
        })),
        frameCount: frames.length,
        frameP95Ms: frames.sort((a, b) => a - b)[Math.floor(frames.length * 0.95)],
        peakJsHeapBytes: peakHeap,
        ...player.diagnostics(),
      };
    }, '/src/audio/engine.ts');
    peakHeap = result.peakJsHeapBytes;
    await sample();
  } finally {
    clearInterval(interval);
    await cdp.detach();
  }
  console.log(
    'PERFORMANCE',
    JSON.stringify({
      ...result,
      peakBrowserPssMiB: peakPssKiB / 1024,
      peakBrowserRssMiB: peakRssKiB / 1024,
      peakJsHeapMiB: peakHeap / 1048576,
      measurement:
        '100ms sampled PSS/RSS for initial Chromium process set; 50ms JS heap; 20 shared-Blob 5min stereo 44.1kHz WAVs',
    }),
  );
  expect(result.plannedTransition).toContain('Beat aligned');
  expect(result.queue).toBe(20);
  expect(result.decodedTracks).toBeLessThanOrEqual(2);
  expect(result.decodedBytes).toBeLessThan(256 * 1048576);
  expect(result.frameCount).toBeGreaterThan(60);
});
