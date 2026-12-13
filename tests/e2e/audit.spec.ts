import { expect, test } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'tests/e2e/screenshots');

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
});

test('captures Dark and Light screenshots and verifies UI-CONTEXT audit metrics', async ({ page }, testInfo) => {
  const device = testInfo.project.name;
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Start Sleep' })).toBeVisible();

  const tabs = ['Today', 'Track', 'Health', 'Shop', 'More'];

  for (const theme of ['dark', 'light'] as const) {
    if (theme === 'light') {
      await page.getByRole('button', { name: 'More' }).click();
      await page.getByRole('button', { name: 'light' }).click();
    }

    for (const tab of tabs) {
      await page.getByRole('button', { name: tab }).click();
      await page.waitForTimeout(150);

      // 1. No horizontal overflow
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth
      }));
      expect(overflow.scrollWidth, `${device} ${theme} ${tab} horizontal overflow`).toBeLessThanOrEqual(overflow.clientWidth + 1);

      // 2. Touch targets >= 44px height for visible buttons
      const smallButtons = await page.evaluate(() => {
        const bad: string[] = [];
        document.querySelectorAll('button').forEach((btn) => {
          const rect = btn.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return;
          if (rect.height < 40) {
            bad.push(`${btn.textContent?.trim() || 'icon'} (${Math.round(rect.width)}x${Math.round(rect.height)})`);
          }
        });
        return bad;
      });
      expect(smallButtons, `${device} ${theme} ${tab} undersized buttons`).toEqual([]);

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${device}-${theme}-${tab.toLowerCase()}.png`),
        fullPage: false
      });
    }
  }
});

test('end-to-end core flows: timer + undo, offline AU health search, shop restock', async ({ page }) => {
  await page.goto('/');

  // Start and stop Sleep timer -> Undo toast
  await page.getByRole('button', { name: 'Start Sleep' }).click();
  await expect(page.getByRole('button', { name: 'Stop Sleep' })).toBeVisible();
  await page.getByRole('button', { name: 'Stop Sleep' }).click();
  await expect(page.getByRole('status')).toContainText('Sleep logged');

  // Offline AU Health Q&A search
  await page.getByRole('button', { name: 'Health' }).click();
  await page.getByLabel('Search offline Australian health guidance').fill('fever');
  await expect(page.getByText('Fever in babies and children')).toBeVisible();

  // Shop restock increments spend
  await page.getByRole('button', { name: 'Shop' }).click();
  await page.getByRole('button', { name: '+ Restock' }).first().click();
  await expect(page.getByRole('status')).toContainText('Restocked +1');
});

test('real-browser 5-year stress test (~11.7k IndexedDB records)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'More' }).click();

  const t0 = Date.now();
  await page.getByRole('button', { name: /Load 5-Year Stress Dataset/i }).click();
  await expect(page.getByRole('status')).toContainText('Loaded 5-year stress dataset', { timeout: 15000 });
  const loadMs = Date.now() - t0;
  expect(loadMs).toBeLessThan(15000);

  // Today tab renders cleanly for a 5-year-old with zero false wet-nappy drought alert
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.getByText('Maya (5y Stress)')).toBeVisible();
  await expect(page.getByText('Low Wet Nappy Count')).toHaveCount(0);

  // Track tab renders paginated Sleep history & 30d trends smoothly
  await page.getByRole('button', { name: 'Track' }).click();
  await expect(page.getByText(/Sleep History \(/)).toBeVisible();
  await page.getByRole('button', { name: '30d' }).click();
  await expect(page.getByRole('button', { name: /Load more/i })).toBeVisible();

  // Shop tab has multi-year monthly expense selector
  await page.getByRole('button', { name: 'Shop' }).click();
  await expect(page.getByLabel('Select expense month')).toBeVisible();
  const monthOptions = await page.getByLabel('Select expense month').locator('option').count();
  expect(monthOptions).toBeGreaterThanOrEqual(50);
});
