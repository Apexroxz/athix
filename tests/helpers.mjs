import { expect } from '@playwright/test';

export const URL = process.env.ATHIX_URL || 'http://127.0.0.1:4173/';

/** Opens the app on a phone-sized screen, finishes the welcome steps and collects every error. */
export async function openApp(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => errors.push(`failed: ${r.url()}`));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  await page.getByLabel(/Name/i).fill('Test Athlete');
  await page.getByLabel(/Weight/i).fill('80');
  await page.getByLabel(/Age/i).fill('25');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: /& Start/i }).click();
  await expect(page.getByRole('tab', { name: 'Plan' })).toBeVisible();
  return errors;
}

export const openTab = (page, name) => page.getByRole('tab', { name }).click();

export async function pastePlan(page, text) {
  await openTab(page, 'Plan');
  const first = page.getByRole('button', { name: 'Paste a plan I have' });
  const options = page.getByRole('button', { name: 'Plan options' });
  await expect(first.or(options).first()).toBeVisible();
  if (await first.isVisible()) await first.click();
  else {
    await options.click();
    await page.getByRole('button', { name: 'Paste a new plan' }).click();
  }
  await page.getByLabel('Paste your plan').fill(text);
  await page.getByRole('button', { name: 'Make my plan' }).click();
  await expect(page.getByLabel('Paste your plan')).toBeHidden();
}

export async function expectNoOverflow(page) {
  const [full, seen] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(full).toBeLessThanOrEqual(seen);
}

export async function finish(page) {
  const top = page.locator('.session-dock').getByRole('button', { name: 'Finish workout' });
  await top.click();
  const confirm = page.getByRole('alertdialog').getByRole('button', { name: 'Finish workout' });
  const compare = page.locator('#tab-compare[aria-selected="true"]');
  await expect(confirm.or(compare).first()).toBeVisible();
  if (await confirm.isVisible()) await confirm.click();
  await expect(compare).toBeVisible();
}
