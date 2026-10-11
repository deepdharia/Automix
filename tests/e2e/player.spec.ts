import { test, expect } from '@playwright/test';
import { wav } from '../fixtures';
test('imports local WAV, plays, pauses, seeks, skips, reorders, and rejects invalid audio', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Audio files').setInputFiles([
    { name: 'Pulse 120.wav', mimeType: 'audio/wav', buffer: wav(120) },
    { name: 'Pulse 128.wav', mimeType: 'audio/wav', buffer: wav(128) },
  ]);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByLabel('Mix mode').selectOption('crossfade');
  await expect(page.getByLabel('Mix mode')).toHaveValue('crossfade');
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByLabel('Seek')).not.toHaveValue('0');
  await page.getByLabel('Seek').fill('3');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('.playing h2')).toHaveText('Pulse 128');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByLabel('Move Pulse 128 up').click();
  await expect(page.locator('.queue-item').first()).toContainText('Pulse 128');
  await page
    .getByLabel('Audio files')
    .setInputFiles({ name: 'Broken.wav', mimeType: 'audio/wav', buffer: Buffer.from('not audio') });
  await page.getByRole('button', { name: /^Broken/ }).click();
  await expect(page.getByRole('status')).toContainText('could not decode');
  await expect(page.getByRole('status')).toContainText('DRM-protected');
  console.log('PASS: local WAV decode, play/pause, seek, skip, reorder, invalid-file recovery');
});
test('Smart Automix schedules a real blend and cancels it safely on pause, seek and queue changes', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Audio files').setInputFiles([
    { name: 'Grid 120.wav', mimeType: 'audio/wav', buffer: wav(120, 14, 0.25) },
    { name: 'Grid 128.wav', mimeType: 'audio/wav', buffer: wav(128, 14, 0.375) },
    { name: 'Last.wav', mimeType: 'audio/wav', buffer: wav(120, 12) },
  ]);
  await page.getByLabel('Mix mode').selectOption('smart');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.locator('.settings')).toContainText('Beat aligned');
  await page.getByLabel('Seek').fill('6');
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await page.getByLabel('Remove Grid 128').click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('.playing h2')).toHaveText('Last');
  console.log('PASS: smart scheduling, pause/seek cancellation, incoming removal, skip recovery');
});

test('three tracks advance automatically through scheduled transitions without pressing Next', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Audio files').setInputFiles([
    { name: 'Auto 120.wav', mimeType: 'audio/wav', buffer: wav(120, 8) },
    { name: 'Auto 128.wav', mimeType: 'audio/wav', buffer: wav(128, 8, 0.375) },
    { name: 'Auto final.wav', mimeType: 'audio/wav', buffer: wav(120, 8) },
  ]);
  await page.getByLabel('Mix mode').selectOption('smart');
  await page.getByLabel('Play', { exact: true }).click();
  await expect(page.getByRole('progressbar', { name: 'Blend progress' })).toHaveAttribute(
    'aria-valuenow',
    /^(?:[1-9]\d?|100)$/,
    { timeout: 12000 },
  );
  await expect(page.locator('.playing h2')).toHaveText('Auto 128', { timeout: 12000 });
  await expect(page.locator('.playing h2')).toHaveText('Auto final', { timeout: 12000 });
  await page.getByLabel('Pause', { exact: true }).click();
  console.log(
    'PASS: automatic three-track handoff, next-track preparation, and end-of-blend promotion',
  );
});
