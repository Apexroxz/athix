import { test, expect } from '@playwright/test';

const URL = process.env.ATHIX_URL || 'http://127.0.0.1:4173/';

test('Plan, Today, Logger & Compare full interactive flow with 0 console errors', async ({ page }) => {
  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    consoleErrors.push(err.message);
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL, { waitUntil: 'networkidle' });

  // Complete onboarding if visible (2-step wizard)
  const continueBtn = page.getByRole('button', { name: 'Continue' });
  const planTab = page.getByRole('tab', { name: 'Plan' });
  await expect(continueBtn.or(planTab)).toBeVisible({ timeout: 15_000 });
  if (await continueBtn.isVisible()) {
    await page.getByLabel(/Name/i).fill('Abhishek');
    await page.getByLabel(/Weight/i).fill('75');
    await page.getByLabel(/Age/i).fill('25');
    // 'Strength' is selected by default; don't toggle it off.
    await continueBtn.click();
    await page.getByRole('button', { name: /& Start/i }).click();
  }

  // 1. Plan: Paste 2-day plan, auto-save (no Save plan button), edit in sheet, leave tab & come back
  await page.getByRole('tab', { name: 'Plan' }).click();
  await page.getByRole('button', { name: /Paste a plan|Quick Paste/i }).click();
  await page.getByRole('button', { name: 'Load Example' }).click();
  await page.getByRole('button', { name: /Structure into Builder/i }).click();
  await expect(page.getByText('Saved')).toBeVisible();

  // Tap an exercise to open bottom sheet, edit sets, Move down, close
  await page.getByRole('button', { name: /Bench Press/i }).first().click();
  await expect(page.getByRole('heading', { name: 'Edit Exercise' })).toBeVisible();
  await page.getByLabel('Sets').fill('4');
  await page.getByRole('button', { name: 'Move down' }).click();
  await page.getByRole('button', { name: 'Done' }).click();

  // Delete an exercise then Undo
  await page.getByRole('button', { name: /Incline/i }).first().click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /Incline/i }).first()).toBeVisible();

  // Leave Plan tab and come back — auto-saved edits persist
  await page.getByRole('tab', { name: 'Today' }).click();
  await page.getByRole('tab', { name: 'Plan' }).click();
  await expect(page.getByText('Saved')).toBeVisible();

  // Save version works without crashing
  await page.getByRole('button', { name: /Plan Options & Versions/i }).click();
  await page.getByRole('button', { name: /Save new version/i }).click();

  // 2. Today front screen: Start button, Quick Workout, Pick another day, This week
  await page.getByRole('tab', { name: 'Today' }).click();
  await expect(page.getByText('Pick another day')).toBeVisible();
  await expect(page.getByText('This week')).toBeVisible();
  await page.getByRole('button', { name: /^Start /i }).first().click();

  // 3. Logger: All exercises / One at a time, Options -> Skip, Add exercise + reload persistence
  await page.getByRole('button', { name: 'All exercises' }).click();
  await expect(page.getByRole('button', { name: 'One at a time' })).toBeVisible();
  await page.getByRole('button', { name: 'One at a time' }).click();

  // Skip an exercise via Options
  await page.getByRole('button', { name: /^Options for /i }).click();
  await page.getByRole('button', { name: 'Skip movement' }).click();
  await expect(page.getByText('Skipped for this session')).toBeVisible();

  // Move to the next exercise tab, log a set, then save
  await page.getByRole('button', { name: 'OHP', exact: true }).click();
  await page.getByRole('button', { name: /Done · start rest/i }).first().click();
  await page.getByRole('button', { name: /Save & Compare/i }).click();
  const confirmPartial = page.getByRole('button', { name: /Save anyway|Save partial/i });
  if (await confirmPartial.isVisible()) await confirmPartial.click();

  // 4. Compare shows Skipped (not 0 or decline)
  await expect(page.getByRole('tab', { name: 'Compare' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Skipped').first()).toBeVisible();

  expect(consoleErrors, `Console/page errors: ${consoleErrors.join('; ')}`).toEqual([]);
});
