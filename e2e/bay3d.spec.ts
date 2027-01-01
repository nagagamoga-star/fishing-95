import { expect, test, type Page } from '@playwright/test';
/* software 3D, so it also runs on machines with no graphics chip */
test.use({ launchOptions: { ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'] } });
const tap = (page: Page, s: string) => page.evaluate((q) => document.querySelector<HTMLElement>(q)!.click(), s); /* slow frames can starve a real click */
test('the menu opens Island Bay in 3D and comes back, and the two saves never mix', async ({ page }) => {
  const errors: string[] = [], missing: string[] = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('response', (r) => { if (r.status() >= 400) missing.push(r.url()); });
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/#debug'); await page.waitForFunction(() => (window as any).game); await page.evaluate(() => { (window as any).game.save.coins = 77; }); await page.waitForTimeout(300);
  await page.click('[data-app="shop"]'); await page.waitForTimeout(300); await page.screenshot({ path: 'test-results/menu.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await tap(page, '#otherPage'); await expect(page).toHaveURL(/\/3d\/$/); await expect(page.locator('.wait')).toBeHidden({ timeout: 90000 }); await expect(page.locator('[data-view="flat"]')).toHaveText('Classic view');
  await expect(page.locator('#coins')).toContainText('2000'); 
  await page.evaluate(() => { location.hash = 'debug'; location.reload(); }); await page.waitForTimeout(2000); await page.waitForFunction(() => (window as any).announcer && (window as any).game && !(window as any).announcer.waiting);
  await expect(page.locator('.wait')).toBeHidden({ timeout: 90000 }); await tap(page, '[data-view="flat"]'); await page.click('#title'); await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).announcer.can('You caught a Perch!'))).toBe(true);
  await page.evaluate(() => { const g = (window as any).game; g.hookTank('Mangrove Jack', 'average'); g.tank = false; setInterval(() => { const f = g.fight; if (!f) return; f.stamina = .02; f.beh = 'rest'; f.dist = Math.min(f.dist, 3); if (f.canNet) g.net(); g.controls.wind = true; g.controls.rod = 'up'; }, 30); });
  await expect(page.locator('.catch')).toBeVisible({ timeout: 90000 }); await page.click('[data-act="release"]'); await tap(page, '#otherPage');
  await expect(page).toHaveURL('http://localhost:4173/'); await expect(page.locator('#coins')).toContainText('77');
  expect(errors).toEqual([]); expect(missing).toEqual([]);
});
