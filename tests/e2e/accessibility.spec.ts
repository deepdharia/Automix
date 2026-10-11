import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { wav } from '../fixtures';
test('axe WCAG AA, visible focus and 44px controls in desktop and narrow viewport', async ({
  page,
}) => {
  await page.goto('/');
  const empty = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(empty.violations).toEqual([]);
  await page
    .getByLabel('Audio files')
    .setInputFiles({ name: 'Accessible.wav', mimeType: 'audio/wav', buffer: wav(120, 12) });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    // Assess the fully visible panel, after its intentional opacity entry motion.
    await expect(page.locator('.queue-column')).toHaveCSS('opacity', '1');
    const r = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    console.log(
      'AXE',
      width,
      JSON.stringify(r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))),
    );
    expect(r.violations).toEqual([]);
    const small = await page
      .locator('button,input[type=range],select,summary')
      .evaluateAll((els) =>
        els
          .filter((el) => el.getClientRects().length && el.getBoundingClientRect().height < 44)
          .map((el) => el.getAttribute('aria-label') ?? el.textContent),
      );
    expect(small).toEqual([]);
  }
  await page.getByLabel('Play', { exact: true }).focus();
  expect(
    await page
      .getByLabel('Play', { exact: true })
      .evaluate((el) => getComputedStyle(el).outlineStyle),
  ).toBe('solid');
  console.log('PASS: axe AA checks (empty/player), visible keyboard focus, 44px controls');
});
