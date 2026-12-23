import { test, expect } from '@playwright/test';

const URL = process.env.ATHIX_URL || 'http://127.0.0.1:4173/';

test('paste plan, save, start workout, tap +, tap Done above bottom bar, save, and open Compare & Wrap with 0 console errors', async ({ page }) => {
  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    consoleErrors.push(err.message);
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL, { waitUntil: 'networkidle' });

  // Complete onboarding if visible
  const nameInput = page.getByLabel(/Name/i);
  if (await nameInput.isVisible()) {
    await nameInput.fill('Abhishek');
    await page.getByLabel(/Weight/i).fill('75');
    await page.getByLabel(/Age/i).fill('25');
    await page.getByRole('button', { name: 'Strength' }).click();
    await page.getByRole('button', { name: /Save Profile|Start Training/i }).click();
  }

  // Go to Plan -> Quick Paste -> Load Example -> Structure -> Save plan
  await page.getByRole('tab', { name: 'Plan' }).click();
  await page.getByRole('button', { name: /Paste a plan|Quick Paste/i }).click();
  await page.getByRole('button', { name: 'Load Example' }).click();
  await page.getByRole('button', { name: /Structure into Builder/i }).click();
  await page.getByRole('button', { name: 'Save plan' }).click();

  // Switch to Today and start Day 1
  await page.getByRole('tab', { name: 'Today' }).click();
  await page.getByRole('button', { name: /^Start /i }).first().click();

  // Check short exercise tab names (Bench, OHP, Incline)
  await expect(page.getByRole('button', { name: 'Bench' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'OHP' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Incline' })).toBeVisible();

  // Verify Done button is fully visible above the bottom nav bar on 390x844
  const doneBtn = page.getByRole('button', { name: /Done · start rest|Set logged · start rest/i });
  const navTab = page.getByRole('tab', { name: 'Today' });
  const doneBox = await doneBtn.boundingBox();
  const navBox = await navTab.boundingBox();
  expect(doneBox.y + doneBox.height).toBeLessThanOrEqual(navBox.y);

  // Tap + (Increase weight) and Done
  await page.getByRole('button', { name: 'Increase weight' }).click();
  await doneBtn.click();

  // Save & Compare
  await page.getByRole('button', { name: /Save & Compare/i }).click();
  const confirmPartial = page.getByRole('button', { name: /Save anyway|Save partial/i });
  if (await confirmPartial.isVisible()) await confirmPartial.click();

  await expect(page.getByRole('tab', { name: 'Compare' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Wrap' }).click();
  await expect(page.getByText(/On track/i)).toBeVisible();

  expect(consoleErrors, `Console/page errors: ${consoleErrors.join('; ')}`).toEqual([]);
});
