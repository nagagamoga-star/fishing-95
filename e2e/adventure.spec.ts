import { expect, test } from '@playwright/test';
test.use({ launchOptions: { ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'] } });

test('Saltwake loads on a phone and a catch can happen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/adventure/#debug');
  await expect(page.locator('#estuary')).toBeVisible({ timeout: 30000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 60000 });
  await expect(page.locator('#quest')).toContainText("Mara");
  await page.waitForFunction(() => (window as unknown as { adventure?: unknown }).adventure);
  const landed = await page.evaluate(() => (window as unknown as { adventure: { debugCatchJack: () => boolean; journal: { name: string }[] } }).adventure.debugCatchJack());
  expect(landed).toBe(true);
  await expect(page.locator('#catch')).toBeVisible();
  await expect(page.locator('#catch')).toContainText('Mangrove Jack');
  expect(errors).toEqual([]);
});

test('Saltwake loads on desktop', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/adventure/');
  await expect(page.locator('#estuary')).toBeVisible({ timeout: 30000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 60000 });
  await expect(page.locator('#cast')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});
