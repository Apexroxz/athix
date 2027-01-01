import { test, expect } from '@playwright/test';
import { expectNoOverflow, finish, openApp, openTab, pastePlan } from './helpers.mjs';

const PUSH = 'Day 1: Push day\nBench Press 3x8 @ 60kg\nOverhead Press 2x8 @ 40kg\nDay 2: Pull day\nBarbell Row 3x8 @ 60kg';
const number = (page, label) => page.locator('.stepper-card', { hasText: label }).locator('.stepper-value');
const startDay = async (page, name) => {
  await openTab(page, 'Plan');
  const row = page.locator('.plan-day-row', { hasText: name });
  if (await row.isVisible()) await row.click();
  await page.getByRole('button', { name: 'Start this day' }).click();
};
const logAllSets = async (page) => {
  const main = page.locator('.focus-card .btn-main');
  for (let i = 0; i < 20; i += 1) {
    const text = (await main.textContent()).trim();
    if (text === 'Finish workout') return;
    await main.click();
    await page.waitForTimeout(60);
  }
  throw new Error('never reached the end of the workout');
};

test('plan, log, compare and wrap in one go', async ({ page }) => {
  const errors = await openApp(page);
  await pastePlan(page, PUSH);
  await expect(page.getByText('2 days, saved')).toBeVisible();

  // Edit an exercise and leave at once: the change must still be there.
  await page.getByRole('button', { name: /Bench Press/ }).first().click();
  await page.getByLabel('Sets').fill('4');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await openTab(page, 'Today');
  await openTab(page, 'Plan');
  await expect(page.getByText(/4 × 8 · 60/)).toBeVisible();

  // Start on a plan day opens that day.
  await startDay(page, 'Pull day');
  await expect(page.locator('.session-head h2')).toHaveText('Pull day');
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await startDay(page, 'Push day');
  await expect(page.locator('.session-head h2')).toHaveText('Push day');

  await page.getByRole('button', { name: 'Done set' }).click();
  await expect(page.getByText(/Set 2 of 4/)).toBeVisible();
  await page.locator('.session-dock').getByRole('button', { name: 'Skip' }).click();
  await finish(page);
  await expect(page.getByRole('heading', { name: 'First one done' })).toBeVisible();
  await expectNoOverflow(page);

  await page.getByRole('button', { name: 'See your week' }).click();
  await expect(page.locator('.wrap-count')).toHaveText('1');
  await expectNoOverflow(page);
  expect(errors).toEqual([]);
});

test('changing one set leaves the other sets alone', async ({ page }) => {
  const errors = await openApp(page);
  await pastePlan(page, PUSH);
  await startDay(page, 'Push day');
  await page.getByRole('button', { name: 'Increase weight' }).click();
  await expect(number(page, 'Weight')).toHaveText('62.5');
  await page.locator('.set-bar').nth(1).click();
  await expect(number(page, 'Weight')).toHaveText('60');
  expect(errors).toEqual([]);
});

test('an exercise you add but never do is not saved', async ({ page }) => {
  const errors = await openApp(page);
  await pastePlan(page, PUSH);
  await startDay(page, 'Push day');
  await page.getByRole('button', { name: 'Done set' }).click();
  await page.getByRole('button', { name: 'Add exercise' }).click();
  const box = page.getByRole('dialog').getByRole('textbox').first();
  await box.fill('Deadlift');
  await page.getByRole('dialog').locator('.pick-row').first().click();
  await finish(page);
  await expect(page.locator('.verdict-list')).not.toContainText(/deadlift/i);
  await expect(page.locator('.verdict-list')).toContainText('Bench Press');
  expect(errors).toEqual([]);
});

test('editing the plan keeps an unfinished workout, and discard really discards', async ({ page }) => {
  const errors = await openApp(page);
  await pastePlan(page, PUSH);
  await startDay(page, 'Push day');
  await page.getByRole('button', { name: 'Done set' }).click();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await openTab(page, 'Plan');
  await page.getByRole('button', { name: /Overhead Press/ }).first().click();
  await page.getByLabel('Reps').fill('6');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.waitForTimeout(500);
  await openTab(page, 'Today');
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.locator('.set-bar.is-done')).toHaveCount(1);
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await page.getByRole('button', { name: 'Discard' }).click();
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeHidden();
  expect(errors).toEqual([]);
});

test('pasting a second plan keeps the first', async ({ page }) => {
  const errors = await openApp(page);
  await pastePlan(page, PUSH);
  const name = await page.getByLabel('Plan name').inputValue();
  await pastePlan(page, 'Day 1: Legs\nBarbell Squat 4x5 @ 100kg');
  await expect(page.getByLabel('Plan name')).not.toHaveValue(name);
  await page.getByRole('button', { name: 'Plan options' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name, exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('doing a workout again shows what moved', async ({ page }) => {
  const errors = await openApp(page);
  await pastePlan(page, PUSH);
  await startDay(page, 'Push day');
  await logAllSets(page);
  await finish(page);
  await page.getByRole('button', { name: 'Workout options' }).click();
  await page.getByRole('button', { name: 'Do again today' }).click();
  await page.getByRole('button', { name: 'Increase weight' }).click();
  await logAllSets(page);
  await finish(page);
  await expect(page.getByRole('heading', { name: 'You beat last Push day' })).toBeVisible();
  await expect(page.locator('.verdict-list')).toContainText('+2.5 kg');
  await expect(page.locator('.verdict-list')).toContainText('Held');
  await page.getByRole('button', { name: 'Share card' }).click();
  await expect(page.getByRole('img', { name: /share card preview/i })).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save picture' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^athix-today-\d{4}-\d{2}-\d{2}\.png$/);
  expect(errors).toEqual([]);
});

test('a run, boxing rounds and a plank are saved as what they are', async ({ page }) => {
  const errors = await openApp(page);
  await pastePlan(page, 'Day 1: Mixed\n5K Run\nHeavy Bag 6 rounds\nPlank 2x60s');
  await startDay(page, 'Mixed');
  await page.getByLabel(/^Time/).first().fill('25');
  await page.getByLabel(/^Time/).first().blur();
  await expect(page.locator('.run-pace')).toContainText('5:00');
  await page.locator('.focus-card .btn-main').click();
  await expect(page.locator('.focus-name')).toContainText('Heavy Bag');
  for (let i = 0; i < 4; i += 1) await page.getByRole('button', { name: 'Increase rounds' }).click();
  await expect(number(page, 'Rounds')).toHaveText('10');
  await logAllSets(page);
  await finish(page);
  const list = page.locator('.verdict-list');
  await expect(list).toContainText('5:00');
  await expect(list).toContainText('10');
  await expect(list).toContainText('1:00 hold');
  await openTab(page, 'Wrap');
  await expect(page.locator('.sport-key')).toContainText('Strength 1');
  await expect(page.locator('.sport-key')).toContainText('Running 1');
  await expect(page.locator('.sport-key')).toContainText('Boxing 1');
  await expectNoOverflow(page);
  expect(errors).toEqual([]);
});

test('a deleted workout is gone from every page', async ({ page }) => {
  const errors = await openApp(page);
  await pastePlan(page, PUSH);
  await startDay(page, 'Push day');
  await page.getByRole('button', { name: 'Done set' }).click();
  await finish(page);
  await page.getByRole('button', { name: 'Workout options' }).click();
  await page.getByRole('button', { name: 'Delete workout' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'See what moved' })).toBeVisible();
  await openTab(page, 'Wrap');
  await expect(page.getByRole('heading', { name: 'Your week starts here' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('going straight back to Today after finishing does not reopen the workout', async ({ page }) => {
  const errors = await openApp(page);
  await pastePlan(page, PUSH);
  await startDay(page, 'Push day');
  await page.getByRole('button', { name: 'Done set' }).click();
  await finish(page);
  await openTab(page, 'Today');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await page.getByRole('button', { name: 'Done set' }).click();
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  expect(errors).toEqual([]);
});
