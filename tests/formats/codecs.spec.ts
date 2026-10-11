import { test, expect } from '@playwright/test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { wav } from '../fixtures';
const formats = [
  { ext: 'wav', codec: 'pcm_s16le' },
  { ext: 'mp3', codec: 'libmp3lame' },
  { ext: 'm4a', codec: 'aac' },
  { ext: 'aac', codec: 'aac' },
  { ext: 'flac', codec: 'flac' },
  { ext: 'ogg', codec: 'libvorbis' },
];
for (const format of formats)
  test(`real synthetic ${format.ext} import, browser decode, playback or honest error`, async ({
    page,
  }) => {
    const dir = await mkdtemp(join(tmpdir(), 'automix-codec-'));
    try {
      const input = join(dir, 'input.wav'),
        output = join(dir, `synthetic.${format.ext}`);
      await writeFile(input, wav(120, 12));
      execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-i',
        input,
        '-c:a',
        format.codec,
        output,
      ]);
      await page.goto('/');
      await page.getByLabel('Audio files').setInputFiles(output);
      await expect(page.locator('.track-title small')).toContainText(/Ready|Failed/);
      const failed = await page.locator('.track-title small').textContent();
      if (failed?.includes('Failed')) {
        await expect(page.getByRole('status')).toContainText('could not decode');
        console.log(
          'CODEC',
          JSON.stringify({
            format: format.ext,
            decoded: false,
            fallback: 'clear unsupported/damaged/DRM error; use unprotected WAV',
          }),
        );
        return;
      }
      await page.getByLabel('Play', { exact: true }).click();
      await expect(page.getByLabel('Pause', { exact: true })).toBeVisible();
      const readSpectrum = () =>
        page.locator('.visualizer').evaluate((el) => {
          const canvas = el as HTMLCanvasElement,
            ctx = canvas.getContext('2d')!,
            data = ctx.getImageData(
              0,
              Math.round((canvas.height * 202) / 252),
              canvas.width,
              Math.floor((canvas.height * 44) / 252),
            ).data;
          let count = 0;
          for (let i = 3; i < data.length; i += 4) if (data[i]) count++;
          return count;
        });
      await expect.poll(readSpectrum, { timeout: 4000 }).toBeGreaterThan(20);
      const spectrumPixels = await readSpectrum();
      console.log(
        'CODEC',
        JSON.stringify({
          format: format.ext,
          decoded: true,
          playing: true,
          nonzeroLiveSpectrumPixels: spectrumPixels,
        }),
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
