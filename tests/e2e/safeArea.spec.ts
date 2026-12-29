import { expect, test, type Locator, type Page } from '@playwright/test';

const SAFE_AREAS: Record<string, { top: number; bottom: number }> = {
  'iphone-15-pro-max': { top: 59, bottom: 34 },
  's26-ultra': { top: 38, bottom: 24 }
};

async function injectSafeAreas(page: Page, top: number, bottom: number) {
  await page.addInitScript(
    ({ t, b }) => {
      const apply = () => {
        document.documentElement.style.setProperty('--safe-area-inset-top', `${t}px`);
        document.documentElement.style.setProperty('--safe-area-inset-bottom', `${b}px`);
      };
      if (document.documentElement) apply();
      document.addEventListener('DOMContentLoaded', apply);
    },
    { t: top, b: bottom }
  );
}

async function assertClearsTopSafeArea(locator: Locator, safeTop: number, label: string, minGap = 8) {
  await expect(locator, `${label} visible`).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} boundingBox`).not.toBeNull();
  expect(box!.y, `${label} must clear top safe-area (${safeTop}px) by >= ${minGap}px`).toBeGreaterThanOrEqual(
    safeTop + minGap
  );
}

async function assertClearsBottomSafeArea(locator: Locator, viewportHeight: number, safeBottom: number, label: string) {
  await expect(locator, `${label} visible`).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} boundingBox`).not.toBeNull();
  expect(
    box!.y + box!.height,
    `${label} must clear bottom safe-area (${safeBottom}px) within viewport (${viewportHeight}px)`
  ).toBeLessThanOrEqual(viewportHeight - safeBottom + 1);
}

test.describe('Simulated Mobile Safe-Area Geometry (Dynamic Island & Gesture Bar)', () => {
  test('all headers, bottom nav, and overlays clear real device safe areas', async ({ page }, testInfo) => {
    const insets = SAFE_AREAS[testInfo.project.name] ?? { top: 59, bottom: 34 };
    const viewport = page.viewportSize()!;
    await injectSafeAreas(page, insets.top, insets.bottom);

    await page.goto('/');

    // 1. First-run setup clears top safe-area
    await assertClearsTopSafeArea(page.getByRole('heading', { name: 'Welcome to LittleCharlie' }), insets.top, 'FirstRunSetup heading');

    // Complete onboarding
    await page.getByPlaceholder('Child name').fill('Charlie');
    await page.locator('input[type="date"]').first().fill('2026-10-15');
    await page.getByRole('button', { name: 'Get Started' }).click();
    await expect(page.getByRole('button', { name: /Sleep/i }).first()).toBeVisible();

    // 2. Main Home shell: header clears Dynamic Island / status bar, bottom nav fills flush to bottom while buttons clear Home Indicator
    await assertClearsTopSafeArea(page.getByRole('button', { name: 'Settings' }), insets.top, 'Home header Settings button');
    await assertClearsBottomSafeArea(page.getByRole('button', { name: 'Home', exact: true }), viewport.height, insets.bottom, 'Bottom nav Home button');

    const navBox = await page.getByRole('navigation', { name: 'Primary navigation' }).boundingBox();
    expect(navBox, 'Bottom nav boundingBox').not.toBeNull();
    expect(navBox!.y + navBox!.height, 'Bottom nav must reach bottom of viewport (no dead band)').toBeGreaterThanOrEqual(viewport.height - 2);

    // 3. Settings drawer + Edit Child Profile overlay
    await page.getByRole('button', { name: 'Settings' }).click();
    await assertClearsTopSafeArea(page.getByRole('button', { name: 'Close settings' }), insets.top, 'Settings close button');

    const editBtn = page.getByRole('button', { name: /^Edit$/i }).first();
    if (await editBtn.isVisible()) {
      await editBtn.click();
      await assertClearsTopSafeArea(page.getByRole('button', { name: 'Back to settings' }), insets.top, 'Edit Child back button');
      await page.getByRole('button', { name: 'Back to settings' }).click();
    }
    await page.getByRole('button', { name: 'Close settings' }).click();

    // 4. Activity modals: Sleep, Feed, Nappy, Solids
    const modals: Array<{ trigger: RegExp; dialog: string; closeLabel: string }> = [
      { trigger: /Sleep/i, dialog: 'Add sleep', closeLabel: 'Close' },
      { trigger: /Nursing/i, dialog: 'Add feeding', closeLabel: 'Close' },
      { trigger: /Nappy/i, dialog: 'Add nappy', closeLabel: 'Close' },
      { trigger: /Solids/i, dialog: 'Add solids', closeLabel: 'Close' }
    ];

    for (const m of modals) {
      await page.getByRole('button', { name: m.trigger }).first().click();
      const dialog = page.getByRole('dialog', { name: m.dialog });
      await expect(dialog).toBeVisible();
      await assertClearsTopSafeArea(dialog.getByRole('button', { name: m.closeLabel }).first(), insets.top, `${m.dialog} close button`, 4);
      const saveBtn = dialog.getByRole('button', { name: /^Save/i }).last();
      if (await saveBtn.isVisible()) {
        await assertClearsBottomSafeArea(saveBtn, viewport.height, insets.bottom, `${m.dialog} Save button`);
      }
      await dialog.getByRole('button', { name: m.closeLabel }).first().click();
    }
  });
});
