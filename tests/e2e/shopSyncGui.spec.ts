import { expect, test } from '@playwright/test';

test.describe('Shop, Sync/Reset, and GUI verification', () => {
  test('Shop: Shopping item list with details, multiple direct links, and offline URL auto-fill', async ({ page }) => {
    await page.goto('/?demo=1');
    await expect(page.getByRole('button', { name: /Sleep/i }).first()).toBeVisible();

    await page.getByRole('button', { name: 'Shop', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Shopping List/i })).toBeVisible();

    // 1. Add Item: enter URL first -> blur auto-fills Item Name + Store label offline
    await page.getByRole('button', { name: /Add Item/i }).click();
    const firstUrlInput = page.getByPlaceholder('Direct URL #1 (paste link)');
    await firstUrlInput.fill('https://www.chemistwarehouse.com.au/buy/12345/huggies-ultra-dry-nappies?utm_source=test');
    await firstUrlInput.blur();
    await expect(page.getByPlaceholder('Item name (e.g. Huggies Size 3 108pk)')).toHaveValue('Huggies Ultra Dry Nappies');
    await expect(firstUrlInput).toHaveValue('https://www.chemistwarehouse.com.au/buy/12345/huggies-ultra-dry-nappies');

    await page.getByPlaceholder('Details / notes (size, brand, target price, aisle...)').fill('Size 3 unisex box, grab on half-price special');
    await page.getByRole('button', { name: /\+ Add another link/i }).click();
    await page.getByPlaceholder('Direct URL #2 (paste link)').fill('https://www.woolworths.com.au/shop/productdetails/99999/huggies-ultra-dry-nappies');
    await page.getByRole('button', { name: 'Save Item', exact: true }).click();

    // 2. Verify item card is collapsed by default, then click to expand and show links
    const itemCard = page.locator('.surface-card', { hasText: 'Huggies Ultra Dry Nappies' });
    await expect(itemCard).toBeVisible();
    await expect(itemCard).toContainText('Size 3 unisex box, grab on half-price special');
    await expect(itemCard).toContainText('2 links');
    await expect(itemCard.getByRole('link', { name: 'Open' })).toHaveCount(0);

    await itemCard.getByRole('button', { name: /Huggies Ultra Dry Nappies/i }).click();
    await expect(itemCard).toContainText('Chemist Warehouse');
    await expect(itemCard).toContainText('Woolworths');
    await expect(itemCard.getByRole('link', { name: 'Open' })).toHaveCount(2);

    // 3. Add a 3rd link via + Link
    await itemCard.getByRole('button', { name: /\+ Link/i }).click();
    await itemCard.getByPlaceholder('Paste direct product URL...').fill('https://www.bigw.com.au/product/huggies-nappies/p/123');
    await itemCard.getByRole('button', { name: 'Save Link', exact: true }).click();
    await expect(itemCard).toContainText('Big W');
    await expect(itemCard.getByRole('link', { name: 'Open' })).toHaveCount(3);
  });

  test('Single Child Profile, Vaccines Due Dates, and Clean Reset', async ({ page }) => {
    await page.goto('/?demo=1');
    await expect(page.getByRole('button', { name: /Sleep/i }).first()).toBeVisible();

    // 1. Settings: Child Profile (singular) with Edit button and NO Add Child Profile button
    await page.getByRole('button', { name: 'Settings' }).click();
    const settingsDialog = page.getByRole('dialog', { name: 'Settings' });
    await expect(settingsDialog).toBeVisible();
    await expect(settingsDialog.getByRole('heading', { name: 'Child Profile', exact: true })).toBeVisible();
    await expect(settingsDialog.getByRole('button', { name: /^Edit\b/i })).toBeVisible();
    await expect(settingsDialog.getByRole('button', { name: /Add Child Profile/i })).toHaveCount(0);
    await expect(settingsDialog.getByText(/Add Child Profile/i)).toHaveCount(0);
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(settingsDialog).toHaveCount(0);

    // 2. Health -> Vaccines: calculated due dates appear on all milestones
    await page.getByRole('button', { name: 'Health', exact: true }).click();
    await page.getByRole('button', { name: 'Vaccines', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Vaccination Schedule/i })).toBeVisible();
    const milestonesWithDueDates = page.locator('button', { hasText: /· Due \d{1,2} [A-Za-z]+ \d{4}/ });
    await expect(milestonesWithDueDates).toHaveCount(7);

    // 3. Settings -> Reset -> Confirm?: clears all local data and returns to onboarding
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(settingsDialog).toBeVisible();
    await settingsDialog.getByRole('button', { name: 'Reset', exact: true }).click();
    const confirmBtn = settingsDialog.getByRole('button', { name: 'Confirm?', exact: true });
    await expect(confirmBtn).toBeVisible();
    await confirmBtn.click();

    await expect(page.getByRole('heading', { name: 'Welcome to LittleCharlie' })).toBeVisible();
    await expect(page.getByText('Create Child Profile')).toBeVisible();
    await expect(page.getByText('Maya')).toHaveCount(0);

    // Verify all IndexedDB tables are empty with zero leftover demo records
    const dbCounts = await page.evaluate(async () => {
      const req = indexedDB.open('BabyTrackerDB');
      const idb = await new Promise<IDBDatabase>((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const stores = ['children', 'sleeps', 'feeds', 'nappies', 'shopItems', 'expenses', 'vaccines', 'settings'];
      const tx = idb.transaction(stores, 'readonly');
      const counts: Record<string, number> = {};
      await Promise.all(
        stores.map(
          (name) =>
            new Promise<void>((resolve, reject) => {
              const countReq = tx.objectStore(name).count();
              countReq.onsuccess = () => {
                counts[name] = countReq.result;
                resolve();
              };
              countReq.onerror = () => reject(countReq.error);
            })
        )
      );
      idb.close();
      return counts;
    });
    expect(dbCounts).toEqual({
      children: 0,
      sleeps: 0,
      feeds: 0,
      nappies: 0,
      shopItems: 0,
      expenses: 0,
      vaccines: 0,
      settings: 0
    });
  });

  test('GUI / Layout: full-screen shell and zero horizontal overflow across all tabs and Settings in Dark & Light', async ({ page }, testInfo) => {
    const device = testInfo.project.name;
    await page.goto('/?demo=1');
    await expect(page.getByRole('button', { name: /Sleep/i }).first()).toBeVisible();

    const tabs = ['Home', 'Reports', 'Health', 'Shop'] as const;

    for (const theme of ['dark', 'light'] as const) {
      if (theme === 'light') {
        await page.getByRole('button', { name: 'Settings' }).click();
        await page.getByRole('button', { name: 'light', exact: true }).click();
        await page.getByRole('button', { name: 'Close settings' }).click();
      }

      for (const tab of tabs) {
        await page.getByRole('button', { name: tab, exact: true }).click();
        await expect(page.getByText('Loading...')).toHaveCount(0);
        await page.waitForTimeout(100);

        const metrics = await page.evaluate(() => {
          const nav = document.querySelector('nav[aria-label="Primary navigation"]');
          const shell = nav?.parentElement;
          const main = shell?.querySelector('main');
          const navRect = nav?.getBoundingClientRect();
          const shellRect = shell?.getBoundingClientRect();
          return {
            innerHeight: window.innerHeight,
            shellBottom: shellRect?.bottom ?? 0,
            navBottom: navRect?.bottom ?? 0,
            docScrollWidth: document.documentElement.scrollWidth,
            docClientWidth: document.documentElement.clientWidth,
            mainScrollWidth: main?.scrollWidth ?? 0,
            mainClientWidth: main?.clientWidth ?? 0
          };
        });

        expect(metrics.shellBottom, `${device} ${theme} ${tab} shell bottom`).toBeGreaterThanOrEqual(metrics.innerHeight - 1);
        expect(metrics.navBottom, `${device} ${theme} ${tab} nav bottom`).toBeGreaterThanOrEqual(metrics.innerHeight - 1);
        expect(metrics.docScrollWidth, `${device} ${theme} ${tab} doc overflow`).toBeLessThanOrEqual(metrics.docClientWidth + 1);
        expect(metrics.mainScrollWidth, `${device} ${theme} ${tab} main overflow`).toBeLessThanOrEqual(metrics.mainClientWidth + 1);
      }

      // Also check Settings drawer full-height and horizontal overflow
      await page.getByRole('button', { name: 'Settings' }).click();
      const settingsDialog = page.getByRole('dialog', { name: 'Settings' });
      await expect(settingsDialog).toBeVisible();

      const settingsMetrics = await page.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"][aria-label="Settings"]');
        const body = dialog?.querySelector('.overflow-y-auto');
        const rect = dialog?.getBoundingClientRect();
        return {
          innerHeight: window.innerHeight,
          dialogBottom: rect?.bottom ?? 0,
          docScrollWidth: document.documentElement.scrollWidth,
          docClientWidth: document.documentElement.clientWidth,
          bodyScrollWidth: body?.scrollWidth ?? 0,
          bodyClientWidth: body?.clientWidth ?? 0
        };
      });

      expect(settingsMetrics.dialogBottom, `${device} ${theme} Settings bottom`).toBeGreaterThanOrEqual(settingsMetrics.innerHeight - 1);
      expect(settingsMetrics.docScrollWidth, `${device} ${theme} Settings doc overflow`).toBeLessThanOrEqual(settingsMetrics.docClientWidth + 1);
      expect(settingsMetrics.bodyScrollWidth, `${device} ${theme} Settings body overflow`).toBeLessThanOrEqual(settingsMetrics.bodyClientWidth + 1);

      await page.getByRole('button', { name: 'Close settings' }).click();
      await expect(settingsDialog).toHaveCount(0);
    }
  });
});
