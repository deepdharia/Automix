import { test, expect } from '@playwright/test';
import { wav } from '../fixtures';
test('responsive layouts, keyboard controls, drag reorder, reduced motion', async ({ page }) => {
  await page.goto('/');
  await page.screenshot({ path: '/tmp/automix-empty-desktop.png', fullPage: true });
  await page.getByLabel('Audio files').setInputFiles([
    { name: 'Night Pulse.wav', mimeType: 'audio/wav', buffer: wav(120, 14) },
    { name: 'Dawn Signal.wav', mimeType: 'audio/wav', buffer: wav(128, 14) },
  ]);
  await page.locator('h1').click();
  await page.keyboard.press('Space');
  await expect(page.getByLabel('Pause', { exact: true })).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.getByLabel('Play', { exact: true })).toBeVisible();
  await page.locator('.queue-item').first().dragTo(page.locator('.queue-item').last());
  await expect(page.locator('.queue-item').first()).toContainText('Dawn Signal');
  await page.getByLabel('Volume').fill('0.5');
  await expect(page.getByLabel('Volume')).toHaveValue('0.5');
  await page.getByLabel('Crossfade seconds').fill('8');
  await page.getByLabel('Tempo match limit').fill('10');
  await page.screenshot({ path: '/tmp/automix-player-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.getByLabel('Play', { exact: true })).toBeVisible();
  const layout = await page.evaluate(() => ({
    viewport: innerWidth,
    width: document.documentElement.scrollWidth,
    transition: getComputedStyle(document.querySelector('.play-glyph')!).transitionDuration,
  }));
  expect(layout.width).toBeLessThanOrEqual(layout.viewport);
  expect(layout.transition).toBe('0s');
  await page.getByRole('button', { name: /Hide queue/ }).click();
  await expect(page.locator('.queue')).not.toBeVisible();
  await page.getByRole('button', { name: /Show queue/ }).click();
  await expect(page.locator('.queue')).toBeVisible();
  await page.screenshot({ path: '/tmp/automix-player-mobile.png', fullPage: true });
  console.log(
    'UI',
    JSON.stringify(layout),
    'PASS: keyboard, drag reorder, volume, settings, queue panel, 390px layout and reduced motion',
  );
});

test('ID3 metadata and embedded art produce a real adaptive accent; file operations make no outbound requests', async ({
  page,
}) => {
  const { taggedWav } = await import('../fixtures');
  await page.goto('/');
  const requests: { url: string; method: string }[] = [];
  page.on('request', (r) => requests.push({ url: r.url(), method: r.method() }));
  await page
    .getByLabel('Audio files')
    .setInputFiles({ name: 'Tagged.wav', mimeType: 'audio/wav', buffer: taggedWav() });
  await expect(page.locator('.playing h2')).toHaveText('Amber Current');
  await expect(page.locator('.track-info p')).toHaveText('Synthetic Artist');
  await expect(page.locator('.deck-artwork img').first()).toBeVisible();
  await expect
    .poll(() => page.locator('main').evaluate((el) => el.style.getPropertyValue('--accent')))
    .not.toBe('#cbbbff');
  const accent = await page.locator('main').evaluate((el) => el.style.getPropertyValue('--accent'));
  await page.getByLabel('Play', { exact: true }).click();
  await expect(page.getByLabel('Pause', { exact: true })).toBeVisible();
  expect(
    requests.filter(
      (r) => !r.url.startsWith('http://127.0.0.1:5173/') && !r.url.startsWith('blob:'),
    ),
  ).toEqual([]);
  expect(requests.filter((r) => r.method !== 'GET')).toEqual([]);
  console.log(
    'METADATA',
    JSON.stringify({
      title: 'Amber Current',
      artist: 'Synthetic Artist',
      accent,
      outboundRequests: 0,
      nonGetRequests: 0,
    }),
  );
});
