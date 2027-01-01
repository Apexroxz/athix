import { test, expect } from '@playwright/test';
import { expectNoOverflow, finish, openApp, openTab, pastePlan } from './helpers.mjs';

test('the built app keeps everything after a reload, with no errors', async ({ page }) => {
  const errors = await openApp(page);
  await pastePlan(page, 'Day 1 Push / bench press 2x8 60kg');
  await page.waitForTimeout(400);
  await page.reload();
  for (const name of ['Today', 'Plan', 'Compare', 'Wrap']) {
    await openTab(page, name);
    await expectNoOverflow(page);
  }
  await openTab(page, 'Today');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await page.getByRole('button', { name: 'Done set' }).click();
  await finish(page);
  await page.reload();
  await openTab(page, 'Compare');
  await expect(page.locator('.verdict-list')).toContainText('60 kg × 8');
  await openTab(page, 'Wrap');
  await expect(page.locator('.wrap-count')).toHaveText('1');
  expect(errors).toEqual([]);
});
