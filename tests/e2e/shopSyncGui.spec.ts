import { expect, test } from '@playwright/test';

test.describe('Shop, Sync/Reset, and GUI verification', () => {
  test('Shop: no stock/restock UI, URL detect/clean, desired price deal, Compare AU, and multi-store Cheapest badge', async ({ page }) => {
    await page.goto('/?demo=1');
    await expect(page.getByRole('button', { name: /Sleep/i }).first()).toBeVisible();

    await page.getByRole('button', { name: 'Shop', exact: true }).click();
    await expect(page.getByText('Monthly Spend')).toBeVisible();

    // 1. Verify ZERO Stock / Low Stock / + Restock UI elements exist
    await expect(page.getByText(/low stock|\+ restock|\bstock\b/i)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /restock/i })).toHaveCount(0);

    // 2. Track Item -> paste Chemist Warehouse URL with tracking params -> Detect
    await page.getByRole('button', { name: /Track Item/i }).click();
    const urlInput = page.getByPlaceholder('Paste AU product URL to auto-detect...');
    await urlInput.fill('https://www.chemistwarehouse.com.au/buy/12345/huggies-ultra-dry-nappies?utm_source=test&gclid=abc123');
    await page.getByRole('button', { name: 'Detect', exact: true }).click();

    await expect(urlInput).toHaveValue('https://www.chemistwarehouse.com.au/buy/12345/huggies-ultra-dry-nappies');
    await expect(page.getByPlaceholder('Item name (e.g. Huggies Size 3 108pk)')).toHaveValue('Huggies Ultra Dry Nappies');

    // Expand optional fields to verify store auto-detected as Chemist Warehouse
    await page.getByRole('button', { name: /\+ More options/i }).click();
    await expect(page.getByPlaceholder('Retailer (e.g. Woolworths)')).toHaveValue('Chemist Warehouse');

    await page.getByLabel('Current Price ($)').fill('28.00');
    await page.getByLabel('Desired Price ($)').fill('30.00');
    await page.getByRole('button', { name: 'Save Item', exact: true }).click();

    // 3. Verify tracked item card, Desired price! indicator, and 1-tap Compare AU link
    const itemCard = page.locator('.surface-card', { hasText: 'Huggies Ultra Dry Nappies' });
    await expect(itemCard).toBeVisible();
    await expect(itemCard).toContainText('$28.00');
    await expect(itemCard).toContainText('Best: Chemist Warehouse');
    await expect(itemCard).toContainText('Desired $30.00');
    await expect(itemCard).toContainText('Desired price!');

    const compareAuLink = itemCard.getByRole('link', { name: 'Compare AU' });
    await expect(compareAuLink).toBeVisible();
    await expect(compareAuLink).toHaveAttribute(
      'href',
      /https:\/\/www\.google\.com\.au\/search\?tbm=shop&q=Huggies%20Ultra%20Dry%20Nappies/
    );

    // 4. + Store: paste competing URL -> Detect -> Save Store -> verify both listings and Cheapest badge
    await itemCard.getByRole('button', { name: /\+ Store/i }).click();
    const competingUrlInput = itemCard.getByPlaceholder('Paste competing store URL to auto-detect...');
    await expect(competingUrlInput).toBeVisible();
    await competingUrlInput.fill('https://www.woolworths.com.au/shop/productdetails/99999/huggies-ultra-dry-nappies?utm_medium=cpc');
    await itemCard.getByRole('button', { name: 'Detect', exact: true }).click();

    await expect(competingUrlInput).toHaveValue('https://www.woolworths.com.au/shop/productdetails/99999/huggies-ultra-dry-nappies');
    await expect(itemCard.getByPlaceholder('Store name')).toHaveValue('Woolworths');

    await itemCard.getByPlaceholder('Price ($)').fill('26.50');
    await itemCard.getByRole('button', { name: 'Save Store', exact: true }).click();

    await expect(itemCard).toContainText('Woolworths');
    await expect(itemCard).toContainText('$26.50');
    await expect(itemCard).toContainText('Chemist Warehouse');
    await expect(itemCard).toContainText('$28.00');
    await expect(itemCard.getByText('Cheapest', { exact: true })).toHaveCount(1);
    await expect(itemCard.getByText('Cheapest', { exact: true })).toBeVisible();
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
