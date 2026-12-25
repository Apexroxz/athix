import { test, expect } from '@playwright/test';

const URL = process.env.ATHIX_URL || 'http://127.0.0.1:4173/';

test('Production build: paste plan, reload, open all tabs, log workout, reload again — zero console errors', async ({ page }) => {
  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    consoleErrors.push(err.message);
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL, { waitUntil: 'networkidle' });

  // Complete onboarding if visible (first launch)
  const continueBtn = page.getByRole('button', { name: 'Continue' });
  const planTab = page.getByRole('tab', { name: 'Plan' });
  await expect(continueBtn.or(planTab)).toBeVisible({ timeout: 15_000 });
  if (await continueBtn.isVisible()) {
    await page.getByLabel(/Name/i).fill('Test Athlete');
    await page.getByLabel(/Weight/i).fill('75');
    await page.getByLabel(/Age/i).fill('25');
    await continueBtn.click();
    await page.getByRole('button', { name: /& Start/i }).click();
  }

  // 1. Paste plan in Plan tab
  await page.getByRole('tab', { name: 'Plan' }).click();
  await page.getByRole('button', { name: /Paste a plan/i }).click();
  await page.getByLabel('Paste Workout Text').fill('Day 1 Push / bench press 2x8 60kg');
  await page.getByRole('button', { name: /Structure into Builder/ }).click();
  // Wait for builder view to return (paste view closes after parse)
  await expect(page.getByLabel('Paste Workout Text')).toBeHidden({ timeout: 10_000 });

  // 2. Reload — plan must persist
  await page.reload({ waitUntil: 'networkidle' });

  // 3. Open every tab
  await page.getByRole('tab', { name: 'Today' }).click();
  await page.getByRole('tab', { name: 'Plan' }).click();
  await page.getByRole('tab', { name: 'Compare' }).click();
  await page.getByRole('tab', { name: 'Wrap' }).click();

  // 4. Log a workout — Today → Start → log a set → save
  await page.getByRole('tab', { name: 'Today' }).click();
  await page.getByRole('button', { name: /^Start /i }).first().click();
  await page.getByRole('button', { name: /Done set/i }).first().click();
  await page.getByRole('button', { name: /Save & Compare/i }).click();

  // 5. Reload again — everything must still work
  await page.reload({ waitUntil: 'networkidle' });

  // 6. Open all tabs again after reload
  await page.getByRole('tab', { name: 'Today' }).click();
  await page.getByRole('tab', { name: 'Plan' }).click();
  await page.getByRole('tab', { name: 'Compare' }).click();
  await page.getByRole('tab', { name: 'Wrap' }).click();

  expect(consoleErrors, `Console/page errors: ${consoleErrors.join('; ')}`).toEqual([]);
});
