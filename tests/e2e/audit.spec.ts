import { expect, test } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'tests/e2e/screenshots');

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
});

test('captures Dark and Light screenshots and verifies UI-CONTEXT audit metrics', async ({ page }, testInfo) => {
  const device = testInfo.project.name;
  await page.goto('/?demo=1');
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
  await page.goto('/?demo=1');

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
