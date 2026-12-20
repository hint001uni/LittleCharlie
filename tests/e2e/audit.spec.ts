import { expect, test } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'tests/e2e/screenshots');

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
});

test('captures Dark and Light screenshots and verifies Huckleberry redesign metrics', async ({ page }, testInfo) => {
  const device = testInfo.project.name;
  await page.goto('/?demo=1');
  await expect(page.getByRole('button', { name: /Sleep/i }).first()).toBeVisible();

  const tabs = ['Home', 'Reports', 'Health', 'Shop'];

  for (const theme of ['dark', 'light'] as const) {
    if (theme === 'light') {
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('button', { name: 'light' }).click();
      await page.getByRole('button', { name: 'Close settings' }).click();
    }

    for (const tab of tabs) {
      await page.getByRole('button', { name: tab }).click();
      await expect(page.getByText('Loading...')).toHaveCount(0);
      await page.waitForTimeout(150);

      // 1. No horizontal overflow
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth
      }));
      expect(overflow.scrollWidth, `${device} ${theme} ${tab} horizontal overflow`).toBeLessThanOrEqual(overflow.clientWidth + 1);

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${device}-${theme}-${tab.toLowerCase()}.png`),
        fullPage: false
      });
    }
  }
});

test('first-run setup: every field stays inside its card (no date input overflow)', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Create Child Profile')).toBeVisible();
  const overflows = await page.evaluate(() => {
    const bad: string[] = [];
    document.querySelectorAll('form').forEach((form) => {
      const card = form.getBoundingClientRect();
      form.querySelectorAll('input, select, button').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && (r.right > card.right + 0.5 || r.left < card.left - 0.5)) {
          bad.push(`${el.tagName}[${el.getAttribute('type') ?? ''}] right=${r.right.toFixed(1)} card=${card.right.toFixed(1)}`);
        }
      });
    });
    return bad;
  });
  expect(overflows).toEqual([]);
});

test('end-to-end flows: Sleep pause/review/save, Nappy returns Home, persistent alert hide, Health Q&A', async ({ page }) => {
  await page.goto('/?demo=1');

  // Hide alert and verify it stays hidden after reload
  const hideBtn = page.getByRole('button', { name: 'Hide' }).first();
  if (await hideBtn.isVisible()) {
    await hideBtn.click();
    await page.reload();
    await expect(page.getByRole('alert')).toHaveCount(0);
  }

  // Sleep modal: Start -> Pause -> Save
  await page.getByRole('button', { name: /Sleep/i }).first().click();
  await expect(page.getByRole('dialog', { name: 'Add sleep' })).toBeVisible();
  await page.getByRole('button', { name: 'START', exact: true }).click();
  await page.getByRole('button', { name: 'PAUSE', exact: true }).click();
  await expect(page.getByRole('button', { name: 'RESUME', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Sleep saved');

  // Home tile order: Nappy appears above Solids
  const nappyBox = await page.getByRole('button', { name: /^Nappy/i }).first().boundingBox();
  const solidsBox = await page.getByRole('button', { name: /^Solids/i }).first().boundingBox();
  expect(nappyBox && solidsBox && nappyBox.y < solidsBox.y).toBeTruthy();

  // Nappy modal: Save returns straight to Home
  await page.getByRole('button', { name: /Nappy/i }).first().click();
  await expect(page.getByRole('dialog', { name: 'Add nappy' })).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog', { name: 'Add nappy' })).toHaveCount(0);

  // Solids modal: AU Top-9 Allergens chips
  await page.getByRole('button', { name: /Solids/i }).first().click();
  await expect(page.getByRole('dialog', { name: 'Add solids' })).toBeVisible();
  await expect(page.getByText('AU Top-9 Allergens')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  // Reports: Day / Week / List / Summary + Calendar selection & Today jump
  await page.getByRole('button', { name: 'Reports', exact: true }).click();
  await expect(page.getByRole('button', { name: /^week$/i })).toBeVisible();

  const dateBtns = page.locator('button[data-date-key]');
  const initialWeekKeys = await dateBtns.evaluateAll((els) => els.map((el) => el.getAttribute('data-date-key')));
  expect(initialWeekKeys.length).toBe(7);

  // Tapping an earlier date selects it without shifting the week
  await dateBtns.nth(2).click();
  const afterPickKeys = await dateBtns.evaluateAll((els) => els.map((el) => el.getAttribute('data-date-key')));
  expect(afterPickKeys).toEqual(initialWeekKeys);
  await expect(dateBtns.nth(2)).toHaveAttribute('aria-pressed', 'true');

  // Previous week shifts the strip; Today jumps back to the original week with today selected
  await page.getByRole('button', { name: 'Previous week' }).click();
  const prevWeekKeys = await dateBtns.evaluateAll((els) => els.map((el) => el.getAttribute('data-date-key')));
  expect(prevWeekKeys).not.toEqual(initialWeekKeys);

  await page.getByRole('button', { name: 'Today', exact: true }).click();
  const afterTodayKeys = await dateBtns.evaluateAll((els) => els.map((el) => el.getAttribute('data-date-key')));
  expect(afterTodayKeys).toEqual(initialWeekKeys);
  await expect(dateBtns.nth(6)).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: /^summary$/i }).click();
  await expect(page.getByText('7d Avg Sleep')).toBeVisible();

  // Health sub-tabs: Q&A, Sleepwear TOG Guide, Insights (Tummy Time & Milestones)
  await page.getByRole('button', { name: 'Health', exact: true }).click();
  await page.getByLabel('Search offline Australian health guidance').fill('fever');
  await expect(page.getByRole('heading', { name: 'Fever in babies and children', exact: true })).toBeVisible();
  await page.getByLabel('Search offline Australian health guidance').fill('tummy time');
  await expect(page.getByRole('heading', { name: /Tummy time/i }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Sleepwear', exact: true }).click();
  await expect(page.getByText('Nursery Room Temp')).toBeVisible();
  await page.getByRole('button', { name: 'Insights', exact: true }).click();
  await expect(page.getByText('Milestones Checklist')).toBeVisible();
});

test('mobile back button / edge-swipe navigation stack and double-back guard on Home', async ({ page }) => {
  await page.goto('/?demo=1');
  await expect(page.getByRole('button', { name: /Sleep/i }).first()).toBeVisible();

  // 1. Nested overlays: Home -> Add sleep -> TOG Guide -> Back closes TOG -> Back closes Sleep
  await page.getByRole('button', { name: /Sleep/i }).first().click();
  await expect(page.getByRole('dialog', { name: 'Add sleep' })).toBeVisible();
  await page.getByRole('button', { name: /TOG Guide/i }).click();
  await expect(page.getByRole('dialog', { name: 'Sleepwear TOG Guide' })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('dialog', { name: 'Sleepwear TOG Guide' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Add sleep' })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('dialog', { name: 'Add sleep' })).toHaveCount(0);

  // 2. Settings drawer: open -> Back closes Settings
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toHaveCount(0);

  // 3. Tab history stack: Home -> Reports -> Health -> Shop -> Back -> Health -> Back -> Reports -> Back -> Home
  await page.getByRole('button', { name: 'Reports', exact: true }).click();
  await expect(page.getByRole('button', { name: /^week$/i })).toBeVisible();
  await page.getByRole('button', { name: 'Health', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sleepwear', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Shop', exact: true }).click();
  await expect(page.getByRole('button', { name: /Add Product/i })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('button', { name: 'Sleepwear', exact: true })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('button', { name: /^week$/i })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('button', { name: /Sleep/i }).first()).toBeVisible();

  // 4. First Back on Home shows "Press back again to exit" and keeps user in app
  await page.goBack();
  await expect(page.getByRole('status')).toContainText('Press back again to exit');
  await expect(page.getByRole('button', { name: /Sleep/i }).first()).toBeVisible();
});
