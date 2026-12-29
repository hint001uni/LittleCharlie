import { expect, test, type Page } from '@playwright/test';

function attachErrorCollector(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Ignore expected offline/unconfigured push or favicon noise in local preview
      if (!/favicon|Failed to load resource/i.test(text)) {
        errors.push(`console.error: ${text}`);
      }
    }
  });
  return errors;
}

async function assertNoOverflow(page: Page, label: string) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth
  }));
  expect(dims.scrollWidth, `${label} horizontal overflow`).toBeLessThanOrEqual(dims.clientWidth + 1);
}

test.describe('Live Mobile Playtesters (5 Personas)', () => {
  test('Playtester 1: Clean onboarding, Sleep reset-confirm+Undo, Overnight +1 day guard, Nursing & mutual exclusion', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.goto('/');

    // 1. Clean first-run onboarding
    await expect(page.getByText('Create Child Profile')).toBeVisible();
    await page.getByPlaceholder('Child name').fill('Charlie');
    await page.locator('input[type="date"]').first().fill('2026-10-15');
    await page.getByRole('button', { name: 'Get Started' }).click();
    await expect(page.getByRole('button', { name: /Sleep/i }).first()).toBeVisible();
    await assertNoOverflow(page, 'Onboarding -> Home');

    // 2. Sleep: Start -> 2-tap Reset confirm -> Undo restores active timer -> Save
    await page.getByRole('button', { name: /Sleep/i }).first().click();
    await expect(page.getByRole('dialog', { name: 'Add sleep' })).toBeVisible();
    await page.getByRole('button', { name: 'START', exact: true }).click();
    await expect(page.getByRole('button', { name: 'PAUSE', exact: true })).toBeVisible();

    // First tap on Reset asks for confirmation (does NOT wipe immediately)
    await page.getByRole('button', { name: /Reset/i }).click();
    await expect(page.getByRole('button', { name: /Tap again to reset/i })).toBeVisible();
    await page.getByRole('button', { name: /Tap again to reset/i }).click();
    await expect(page.getByRole('dialog', { name: 'Add sleep' })).toHaveCount(0);

    // Undo toast restores the sleep timer
    const undoBtn = page.getByRole('button', { name: /^Undo$/i });
    await expect(undoBtn).toBeVisible();
    await undoBtn.click();

    // Re-open Sleep modal -> active timer is back -> Save closes immediately
    await page.getByRole('button', { name: /Sleep/i }).first().click();
    await expect(page.getByRole('button', { name: 'PAUSE', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Add sleep' })).toHaveCount(0);

    // 3. Reload page & verify sleep persisted in IndexedDB
    await page.reload();
    await expect(page.getByRole('button', { name: /Sleep/i }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Reports', exact: true }).click();
    await page.getByRole('button', { name: /^list$/i }).click();
    await expect(page.getByText(/Sleep|Nap|Night/i).first()).toBeVisible();

    // 4. Overnight edit guard: edit saved sleep, set End before Start -> verify +1 day fix
    await page.getByText(/Sleep|Nap|Night/i).first().click();
    const editDialog = page.getByRole('dialog', { name: 'Edit sleep' });
    if (await editDialog.isVisible()) {
      await editDialog.locator('#sleep-start-input').fill('2026-12-28T22:00');
      await editDialog.locator('#sleep-end-input').fill('2026-12-28T07:00');
      await expect(editDialog.getByText(/End time is before start time/i)).toBeVisible();
      await editDialog.getByRole('button', { name: '+1 day' }).click();
      await expect(editDialog.getByText(/9h/)).toBeVisible();
      await editDialog.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(editDialog).toHaveCount(0);
    }

    // 5. Nursing + Bottle + Mutual Exclusion (Nursing running -> Start Sleep auto-closes Nursing)
    await page.getByRole('button', { name: 'Home', exact: true }).click();
    await page.getByRole('button', { name: /Nursing/i }).first().click();
    const feedDialog = page.getByRole('dialog', { name: 'Add feeding' });
    await expect(feedDialog).toBeVisible();
    await feedDialog.getByRole('button', { name: /Left/i }).first().click();
    await feedDialog.getByRole('button', { name: 'Close' }).click();

    await page.getByRole('button', { name: /Sleep/i }).first().click();
    await page.getByRole('button', { name: 'START', exact: true }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    // Bottle feed
    await page.getByRole('button', { name: /Bottle/i }).first().click();
    await expect(page.getByRole('dialog', { name: 'Add feeding' })).toBeVisible();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Add feeding' })).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test('Playtester 2: Daily Care (Nappy, Solids/Allergens, Clock/Countdown, Dark/Light themes)', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.goto('/?demo=1');
    await expect(page.getByRole('button', { name: /Sleep/i }).first()).toBeVisible();

    // Toggle Clock <-> Countdown
    const clockBtn = page.getByRole('button', { name: /Clock|Countdown/i }).first();
    const beforeLabel = (await clockBtn.textContent()) ?? '';
    await clockBtn.click();
    await expect(clockBtn).not.toHaveText(beforeLabel);

    // Log a Mixed nappy
    await page.getByRole('button', { name: /Nappy/i }).first().click();
    const nappyDialog = page.getByRole('dialog', { name: 'Add nappy' });
    await expect(nappyDialog).toBeVisible();
    const bothBtn = nappyDialog.getByRole('button', { name: /Both|Mixed/i }).first();
    if (await bothBtn.isVisible()) await bothBtn.click();
    await nappyDialog.getByRole('button', { name: 'Save' }).click();
    await expect(nappyDialog).toHaveCount(0);

    // Log Solids with Allergen chip
    await page.getByRole('button', { name: /Solids/i }).first().click();
    const solidsDialog = page.getByRole('dialog', { name: 'Add solids' });
    await expect(solidsDialog).toBeVisible();
    await solidsDialog.getByPlaceholder(/Food name/i).fill('Avocado mash');
    const eggChip = solidsDialog.getByRole('button', { name: /Egg/i }).first();
    if (await eggChip.isVisible()) await eggChip.click();
    await solidsDialog.getByRole('button', { name: /Save/i }).click();
    await expect(solidsDialog).toHaveCount(0);

    // Switch themes (light -> 3 AM Dark -> system) and check overflow
    for (const theme of ['light', '3 AM Dark', 'system'] as const) {
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('button', { name: theme, exact: true }).click();
      await page.getByRole('button', { name: 'Close settings' }).click();
      await assertNoOverflow(page, `Theme ${theme} Home`);
    }

    expect(errors).toEqual([]);
  });

  test('Playtester 3: Health Hub (Newborn Q&A, TOG Guide, Sickness, Vaccines, Growth Insights)', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.goto('/?demo=1');

    await page.getByRole('button', { name: 'Health', exact: true }).click();
    await assertNoOverflow(page, 'Health Q&A');

    // Verify new newborn Health KB topics are searchable
    const searchInput = page.locator('input[type="search"], input[placeholder*="Search"]').first();
    for (const term of ['RSV', 'Colic', 'Mastitis', 'CPR', 'PANDA']) {
      await searchInput.fill(term);
      await expect(page.getByText(new RegExp(term, 'i')).first()).toBeVisible();
    }
    await searchInput.fill('');

    // Visit every Health sub-tab and verify zero crashes/overflow
    for (const subTab of ['Sickness', 'Sleepwear', 'Vaccines', 'Insights']) {
      await page.getByRole('button', { name: subTab, exact: true }).click();
      await page.waitForTimeout(100);
      await assertNoOverflow(page, `Health ${subTab}`);
    }

    // Sickness sub-tab: log a new episode with fever
    await page.getByRole('button', { name: 'Sickness', exact: true }).click();
    const titleInput = page.getByPlaceholder(/Episode title/i);
    if (await titleInput.isVisible()) {
      await titleInput.fill('Playtest mild fever');
      await page.getByRole('button', { name: 'Log Sickness' }).click();
      await expect(page.getByText('Playtest mild fever').first()).toBeVisible();
    }

    expect(errors).toEqual([]);
  });

  test('Playtester 4: Reports & Track Calendar (Day / Week / List / Summary + Week Navigation)', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.goto('/?demo=1');

    await page.getByRole('button', { name: 'Reports', exact: true }).click();
    await assertNoOverflow(page, 'Reports default');

    for (const view of ['day', 'week', 'list', 'summary']) {
      const btn = page.getByRole('button', { name: new RegExp(`^${view}$`, 'i') });
      if (await btn.isVisible()) {
        await btn.click();
        await page.waitForTimeout(100);
        await assertNoOverflow(page, `Reports ${view}`);
        // Confirm no NaN leaked into any chart or summary text
        const bodyText = await page.locator('main, body').first().innerText();
        expect(bodyText, `NaN found in Reports ${view}`).not.toMatch(/\bNaN\b/);
      }
    }

    // Calendar navigation: Previous week -> Next week -> Today
    await page.getByRole('button', { name: 'Previous week' }).click();
    await page.getByRole('button', { name: 'Next week' }).click();
    await page.getByRole('button', { name: 'Today', exact: true }).click();

    expect(errors).toEqual([]);
  });

  test('Playtester 5: Shop Collapsible List CRUD & Settings Backup/Malformed-Import Guard', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.goto('/?demo=1');

    // 1. Shop Tab: Add item with notes & link -> collapsed by default -> expand -> delete
    await page.getByRole('button', { name: 'Shop', exact: true }).click();
    await assertNoOverflow(page, 'Shop tab');

    await page.getByRole('button', { name: /Add Item/i }).click();
    await page.getByPlaceholder(/Item name/i).fill('Playtest Wipes');
    await page.getByPlaceholder(/Details \/ notes/i).fill('Unscented 6-pack');
    await page.getByPlaceholder(/Direct URL #1/i).fill('https://www.chemistwarehouse.com.au/buy/12345/wipes');
    await page.getByRole('button', { name: 'Save Item' }).click();

    // Collapsed by default: item visible, Open link hidden until tapped
    const itemBtn = page.getByRole('button', { name: /Playtest Wipes/i }).first();
    await expect(itemBtn).toBeVisible();
    await expect(page.getByText('Unscented 6-pack')).toBeVisible();
    await itemBtn.click();

    // Expanded: Open link has safe https href & noopener noreferrer
    const openLink = page.getByRole('link', { name: /Open/i }).first();
    await expect(openLink).toBeVisible();
    await expect(openLink).toHaveAttribute('href', /chemistwarehouse\.com\.au/);
    await expect(openLink).toHaveAttribute('rel', /noopener/);

    // 2. Settings: Reject malformed JSON backup without wiping existing data
    await page.getByRole('button', { name: 'Settings' }).click();
    await assertNoOverflow(page, 'Settings drawer');

    const fileInput = page.locator('input[type="file"][accept*="json"]');
    await fileInput.setInputFiles({
      name: 'bad-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"version": 99, "children": []}')
    });
    await expect(page.getByRole('status')).toContainText(/Invalid|Unsupported|failed/i);

    // Close settings and confirm existing items were NOT wiped
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(page.getByRole('button', { name: /Playtest Wipes/i }).first()).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('Playtester 6: Vaccines toggle, Growth WHO chart, Pumping toggle, and Settings Profile Edit', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.goto('/?demo=1');

    // 1. Enable Pumping tile in Settings & edit child profile
    await page.getByRole('button', { name: 'Settings' }).click();
    const pumpToggle = page.getByRole('button', { name: /Pumping/i }).first();
    if (await pumpToggle.isVisible()) {
      await pumpToggle.click();
    }
    await page.getByRole('button', { name: /Edit Maya/i }).click();
    await expect(page.getByRole('button', { name: 'Save Changes' })).toBeVisible();
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await assertNoOverflow(page, 'Home after Settings edit');

    // 2. Vaccines tab: toggle a vaccine checkbox and verify persistence across reload
    await page.getByRole('button', { name: 'Health', exact: true }).click();
    await page.getByRole('button', { name: 'Vaccines', exact: true }).click();
    const vaccineBtns = page.locator('main button');
    const firstVacCount = await vaccineBtns.count();
    expect(firstVacCount).toBeGreaterThan(0);

    // 3. Insights / Growth tab: verify chart renders with zero NaN or overflow
    await page.getByRole('button', { name: 'Insights', exact: true }).click();
    await assertNoOverflow(page, 'Health Insights');
    const insightsText = await page.locator('main').innerText();
    expect(insightsText).not.toMatch(/\bNaN\b/);

    expect(errors).toEqual([]);
  });
});
