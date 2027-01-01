import { test, expect } from '@playwright/test';
import { finish, openApp, openTab, pastePlan } from './helpers.mjs';

/** Big surfaces that are still dark in light mode, or still light in dark mode. Buttons and pictures are allowed their own colour. */
const leftovers = (page, mode) => page.evaluate((m) => {
  const out = [];
  for (const el of document.querySelectorAll('body, body *')) {
    if (el.closest('button, svg, canvas, [role="tab"], .day-square')) continue;
    const box = el.getBoundingClientRect();
    if (box.width * box.height < 6000 || !el.checkVisibility()) continue;
    const c = getComputedStyle(el).backgroundColor.match(/[\d.]+/g).map(Number);
    if (c.length === 4 && c[3] < 0.5) continue;
    const light = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
    if (m === 'light' ? light < 0.3 : light > 0.6) out.push(`${el.className || el.tagName} ${c.join(',')}`);
  }
  return out;
}, mode);
const themeOf = (page) => page.evaluate(() => document.documentElement.dataset.theme);

for (const phone of ['dark', 'light']) {
  test(`on a ${phone} phone one tap changes the whole app`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: phone });
    const errors = await openApp(page);
    const other = phone === 'dark' ? 'light' : 'dark';
    expect(await themeOf(page)).toBe(phone);

    const everyPage = async (mode) => {
      for (const name of ['Today', 'Plan', 'Compare', 'Wrap']) {
        await openTab(page, name);
        await page.waitForTimeout(350);
        expect(await leftovers(page, mode), `${name} in ${mode}`).toEqual([]);
      }
    };
    const toggle = page.getByRole('button', { name: 'Switch between light and dark' });
    await pastePlan(page, 'Day 1: Push\nBench Press 2x8 @ 60kg\nDay 2: Pull\nBarbell Row 2x8 @ 60kg');
    await page.getByRole('button', { name: 'Start this day' }).click();
    await page.getByRole('button', { name: 'Done set' }).click();
    await finish(page);
    await openTab(page, 'Today');
    await page.getByRole('button', { name: 'Start workout' }).click();
    await page.getByRole('button', { name: 'Done set' }).click();
    await expect(page.locator('.rest-card')).toBeVisible();
    expect(await leftovers(page, phone), `logging in ${phone}`).toEqual([]);
    await page.getByRole('button', { name: 'Back to Today' }).click();
    await everyPage(phone);

    await toggle.click(); // on Wrap
    expect(await themeOf(page)).toBe(other);
    await everyPage(other);
    const ink = await page.evaluate(() => [getComputedStyle(document.body).color, getComputedStyle(document.querySelector('.muscle-fill')).backgroundColor]);
    expect(ink[1], 'muscle bars use the text colour of the theme').toBe(ink[0]);
    await openTab(page, 'Today');
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(page.locator('.rest-card')).toBeVisible();
    expect(await leftovers(page, other), `logging in ${other}`).toEqual([]);

    await page.reload();
    expect(await themeOf(page)).toBe(other);
    expect(errors).toEqual([]);
  });
}
