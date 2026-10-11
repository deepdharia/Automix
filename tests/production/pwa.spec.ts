import { test, expect, chromium } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { wav } from '../fixtures';
test('built app: real service worker, app-shell-only cache, offline reload + Smart playback', async () => {
  const profile = await mkdtemp(join(tmpdir(), 'automix-pwa-'));
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    headless: true,
    args: ['--no-sandbox'],
    baseURL: 'http://127.0.0.1:4173',
  });
  const page = await context.newPage();
  try {
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const cdp = await context.newCDPSession(page);
    const version = await cdp.send('Browser.getVersion');
    const manifest = await cdp.send('Page.getAppManifest');
    expect(manifest.errors).toEqual([]);
    const parsed = JSON.parse(manifest.data!);
    expect(parsed.display).toBe('standalone');
    expect(parsed.icons).toHaveLength(2);
    const installability = await cdp.send('Page.getInstallabilityErrors');
    expect(installability.installabilityErrors).toEqual([]);
    const cache = await page.evaluate(async () => {
      const keys = await caches.keys();
      const c = await caches.open(keys.find((k) => k.startsWith('automix-shell-'))!);
      return (await c.keys()).map((r) => new URL(r.url).pathname);
    });
    expect(cache).toContain('/index.html');
    expect(cache.some((p) => p.endsWith('.wasm'))).toBe(true);
    expect(
      cache.every(
        (p) =>
          p === '/' ||
          p === '/index.html' ||
          p === '/manifest.webmanifest' ||
          /^\/icon/.test(p) ||
          p.startsWith('/assets/'),
      ),
    ).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Add music', exact: true })).toBeVisible();
    await page.getByLabel('Audio files').setInputFiles([
      { name: 'Offline 120.wav', mimeType: 'audio/wav', buffer: wav(120, 14) },
      { name: 'Offline 128.wav', mimeType: 'audio/wav', buffer: wav(128, 14, 0.375) },
    ]);
    await page.getByLabel('Mix mode').selectOption('smart');
    await page.getByLabel('Play', { exact: true }).click();
    await expect(page.getByLabel('Pause', { exact: true })).toBeVisible();
    await expect(page.locator('.transition-caption')).toContainText('Beat aligned');
    const media = await page.evaluate(() => ({
      title: navigator.mediaSession.metadata?.title,
      state: navigator.mediaSession.playbackState,
    }));
    expect(media).toEqual({ title: 'Offline 120', state: 'playing' });
    const after = await page.evaluate(async () => {
      const c = await caches.open(
        (await caches.keys()).find((k) => k.startsWith('automix-shell-'))!,
      );
      return (await c.keys()).length;
    });
    expect(after).toBe(cache.length);
    console.log(
      'PWA',
      JSON.stringify({
        browser: version.product,
        manifestErrors: manifest.errors.length,
        installabilityErrors: installability.installabilityErrors,
        cachedShellResources: cache.length,
        offlineReload: true,
        offlineSmartPlayback: true,
        media,
        localAudioAddedToShellCache: 0,
      }),
    );
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
