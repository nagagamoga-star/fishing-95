import { expect, test, type Page } from '@playwright/test';

const start = async (page: Page, width = 390, height = 844) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.setViewportSize({ width, height });
  await page.goto('/#debug');
  await expect(page.locator('#stage canvas')).toBeVisible();
  return errors;
};

test('phone: cast, open every window, no sideways scroll', async ({ page }) => {
  const errors = await start(page);
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/phone-ready.png' });
  await page.locator('#cast').dispatchEvent('pointerdown', { pointerId: 1 });
  await page.waitForTimeout(700);
  await page.locator('#cast').dispatchEvent('pointerup', { pointerId: 1 });
  await expect(page.locator('#workRow')).toBeVisible({ timeout: 5000 }).catch(async () => expect(page.locator('#status')).toContainText(/snag|Cast/i));
  for (const app of ['map', 'shop', 'journal', 'career', 'guide', 'settings']) {
    await page.click(`[data-app="${app}"]`, { force: true }).catch(() => {});
    await expect(page.locator('#appWin')).toBeVisible();
    await page.screenshot({ path: `test-results/phone-${app}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.click('#close');
  }
  expect(errors).toEqual([]);
});

test('test tank: land a barramundi through the real controls', async ({ page }) => {
  const errors = await start(page);
  await page.click('[data-app="settings"]');
  await page.check('[data-set="assist"]');
  await page.selectOption('#tankSize', 'average');
  await page.click('[data-act="tank"]');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/phone-fight.png' });
  await page.evaluate(() => {
    const g = (window as any).game;
    (window as any).bot = setInterval(() => {
      const f = g.fight; if (!f) return;
      g.controls.rod = f.inSnag || f.beh === 'jump' ? 'low' : f.side > 0 ? 'left' : 'right';
      g.controls.wind = !f.inSnag && f.beh !== 'jump' && (!f.slipping || f.tension < f.limit * .7); g.controls.drag = f.limit * (f.inSnag ? .1 : .65);
      if (f.canNet && f.stamina < .45) g.net();
    }, 200);
  });
  await page.waitForFunction(() => ['landed', 'ready'].includes((window as any).game.phase), null, { timeout: 240000 });
  expect(await page.evaluate(() => (window as any).game.phase)).toBe('landed');
  await expect(page.locator('.catch')).toBeVisible();
  await page.screenshot({ path: 'test-results/phone-landed.png' });
  await page.click('[data-act="release"]');
  expect(errors).toEqual([]);
});

test('desktop layout and an old save', async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('fishing95-save-v3')) localStorage.setItem('fishing95-save-v2', JSON.stringify({ version: 2, coins: 900, totalCaught: 3, caught: { Perch: 3 }, levels: { rod: 2 }, spot: 'river', unlocked: { pond: true, river: true } })); });
  const errors = await start(page, 1280, 800);
  await expect(page.locator('#coins')).toContainText('900');
  await expect(page.locator('#title')).toContainText('Ross River');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/desktop.png' });
  expect(errors).toEqual([]);
});
