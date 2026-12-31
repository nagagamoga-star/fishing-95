import { expect, test, type Page } from '@playwright/test';
/** Records speech and flags any line that starts while another is still going. */
const listen = (page: Page) => page.addInitScript(() => {
  const log: { t: number; text: string; cut?: boolean }[] = []; let cur: any = null, timer: any, overlaps = 0;
  const fake = { get speaking() { return !!cur; }, pending: false, getVoices: () => [], addEventListener() {}, cancel() { clearTimeout(timer); const u = cur; if (u) log[log.length - 1]!.cut = true; cur = null; u?.onerror?.(new Event('error')); },
    speak(u: any) { if (cur) overlaps++; cur = u; log.push({ t: Math.round(performance.now()), text: u.text }); timer = setTimeout(() => { cur = null; u.onend?.(new Event('end')); }, u.text.length * 45 / u.rate); } };
  Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
  (window as any).speech = { log, overlaps: () => overlaps };
});
/** Lines are spoken a phrase at a time, so look at everything said as one string. */
const all = async (p: Page) => (await heard(p)).join(' ');
const heard = (p: Page) => p.evaluate(() => (window as any).speech.log.map((x: any) => x.text) as string[]);
const land = (page: Page) => page.evaluate(() => {
  const g = (window as any).game; g.tank = false; const f = g.fight;
  const t = setInterval(() => { if (!g.fight) return clearInterval(t); f.stamina = .02; f.beh = 'rest'; f.dist = Math.min(f.dist, 3); g.controls.wind = true; if (f.canNet) g.net(); }, 60);
});
const open = async (page: Page) => { const errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e))); await listen(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/#debug'); await page.waitForFunction(() => (window as any).game); return errors; };

test('catch: cheer, then name and coins, with a picture and no overlap', async ({ page }) => {
  const errors = await open(page);
  await page.click('#title'); await page.evaluate(() => { const g = (window as any).game; g.hookTank('Coral Trout', 'trophy'); }); await land(page);
  await expect(page.locator('.catch img.photo')).toBeVisible({ timeout: 60000 }); await expect(page.locator('#catchFish')).toBeHidden(); await expect(page.locator('.credit')).toContainText('CC BY 2.0'); await page.waitForTimeout(9000);
  const said = await heard(page), i = said.indexOf('You caught a Coral Trout!');
  expect(i).toBeGreaterThan(0); expect(said[i - 1]).toMatch(/[!?]$/); expect(said.join(' ')).toMatch(/You caught a Coral Trout! [a-z-]+ (hundred and [a-z-]+ )?centimetres long\..*coins/); expect(await page.locator('.catch .fact').count()).toBe(1); /* first of its kind */ expect(await page.evaluate(() => (window as any).speech.overlaps())).toBe(0);
  await page.screenshot({ path: 'test-results/catch-card.png' });
  const n = said.length; await page.click('#hearCatch'); await page.waitForTimeout(300); expect((await heard(page))[n]).toContain('Coral Trout');
  await page.click('[data-act="release"]'); await page.click('[data-app="journal"]'); await page.waitForTimeout(1200);
  await expect(page.locator('canvas[data-fish="Coral Trout"]:not([data-locked])')).toHaveCount(1); await expect(page.locator('canvas[data-locked]')).toHaveCount(20);
  await page.locator('.log').scrollIntoViewIfNeeded(); await page.screenshot({ path: 'test-results/collection.png' });
  await page.locator('.log .ear').first().click(); await page.waitForTimeout(200); expect((await heard(page)).slice(-3).join(' ')).toContain('Coral Trout');
  expect(errors).toEqual([]);
});

test('shop and map read aloud; silent when off; one hint per idle spell', async ({ page }) => {
  const errors = await open(page);
  await page.click('#title'); await page.click('[data-app="shop"]'); await page.locator('.card', { hasText: 'Lucky Lure' }).locator('b').first().click(); await page.waitForTimeout(9000);
  expect(await all(page)).toMatch(/Lucky Lure\. .*costs one hundred and fifty coins\. You need one hundred and fifty more/); await expect(page.locator('#appCaption')).toContainText('Lucky Lure');
  await page.screenshot({ path: 'test-results/shop.png' });
  await page.click('#close'); await page.click('[data-app="map"]'); await page.locator('.card', { hasText: 'Ross River' }).locator('button[disabled]').click({ force: true, noWaitAfter: true }).catch(() => {}); await page.locator('.card', { hasText: 'Ross River' }).locator('.ear').click(); await page.waitForTimeout(9000);
  expect(await all(page)).toMatch(/Ross River\..*five hundred coins/);
  await page.click('#close'); await page.waitForTimeout(46000);
  expect((await heard(page)).filter((x) => x === 'Hold the big button to cast!')).toHaveLength(1); await expect(page.locator('#status')).toHaveText('Hold the big button to cast!');
  await page.click('[data-app="settings"]'); await page.selectOption('#speed95', 'slow'); await page.uncheck('[data-set="voice"]'); await page.waitForTimeout(300); const quiet = (await heard(page)).length;
  await page.click('#close'); await page.click('[data-app="shop"]'); await page.locator('.card .ear').first().click(); await page.click('#close');
  await page.evaluate(() => (window as any).game.hookTank('Bream', 'average')); await land(page); await expect(page.locator('.catch')).toBeVisible({ timeout: 60000 }); await expect(page.locator('.catch .name')).toHaveText('Bream'); await page.click('[data-act="release"]');
  expect((await heard(page)).length).toBe(quiet);
  await page.reload(); await page.waitForFunction(() => (window as any).game); const s = await page.evaluate(() => (window as any).game.save); expect(s.settings.slow).toBe(true); expect(s.settings.voice).toBe(false); expect(s.version).toBe(3); expect(s.caught.Bream).toBe(1);
  expect(await page.evaluate(() => (window as any).speech.overlaps())).toBe(0); expect(errors).toEqual([]);
});
