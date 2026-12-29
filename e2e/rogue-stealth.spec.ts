import { expect, test, type Page } from '@playwright/test';
import { attack, checkpoint, seed, setCombatFaces, steps } from './helpers';

const rogue = { ...checkpoint.character, classId: 'rogue' as const };
const adjacent = { x: 14, y: 15 };
const opening = (page: Page) => page.getByRole('button', { name: 'Opening Prepare', exact: true });
const melee = (page: Page) => page.getByRole('button', { name: 'Strike', exact: true });
const result = (page: Page) => page.getByRole('status', { name: 'Combat result', exact: true });
const resources = (page: Page) => page.getByLabel('Opportunity', { exact: true });
const order = (page: Page) => page.getByRole('list', { name: 'Turn Order' }).getByRole('listitem');
const misses = (length: number): number[] => Array(length).fill(1);
const behind = [8, ...misses(5), 8, 8, 8];
const hidden = [8, 1, 1, 1, 1, 1];

test('a Rogue who wins initiative can choose Strike immediately', async ({ page }) => {
  await seed(page, { ...checkpoint, character: rogue, position: adjacent, currentResources: 0 });
  await steps(page, 'right', 1, [8, ...misses(8)]);
  await expect(order(page).first()).toContainText('You');
  await expect(opening(page)).toBeEnabled();
  await expect(resources(page)).toHaveText('1 / 5 Opportunity');
  await attack(page, misses(16));
  await expect(opening(page)).toHaveCount(0);
  await expect(resources(page)).toHaveText('1 / 5 Opportunity');
  await expect(result(page)).toHaveText(/^Turn 1\./);
});

test('Opening Prepare spends once and Stealth can protect a Rogue who still acts second', async ({
  page,
}) => {
  await seed(page, { ...checkpoint, character: rogue, position: adjacent, currentResources: 0 });
  await steps(page, 'right', 1, behind);
  await expect(order(page)).toHaveText(['Slime · 3 successes', 'You · 1 success']);
  await expect(opening(page)).toHaveAccessibleDescription(
    /1 Opportunity.*Slime would act first.*Slime acts on a Stealth tie/,
  );
  await opening(page).tap();
  await expect(result(page)).toHaveText(/^Opening Prepare:/);
  await expect(order(page)).toHaveText(['Slime · 3 successes', 'You · 2 successes']);
  await expect(resources(page)).toHaveText('0 / 5 Opportunity');
  await expect(page.getByRole('button', { name: 'Stealth', exact: true })).toBeVisible();
  await expect(opening(page)).toHaveCount(0);
  await attack(page, [...hidden, ...misses(9)]);
  await expect(result(page)).toHaveText(/^Turn 1\. Stealth:.*slime skips its action/i);
  await expect(page.getByLabel('Hero health')).toHaveText('5 / 5 Health');
  await expect(page.getByRole('button', { name: 'Stealth', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Exploit ×1' })).toBeVisible();
  await page.getByText('Roll details', { exact: true }).click();
  await expect(page.getByLabel('Your Stealth dice')).toContainText('Successes: 1');
  await expect(page.getByLabel('Slime detection dice')).toContainText('Successes: 0');
  await expect(page.getByLabel('Slime attack dice')).toHaveCount(0);
});

test('the preview shows when Opening Prepare would win the initiative tiebreaker', async ({ page }) => {
  await seed(page, { ...checkpoint, character: rogue, position: adjacent, currentResources: 2 });
  await steps(page, 'right', 1, [8, ...misses(5), 8, 8, 1]);
  await expect(order(page)).toHaveText(['Slime · 2 successes', 'You · 1 success']);
  await expect(opening(page)).toHaveAccessibleDescription(/You would act first.*Slime acts on a Stealth tie/);
  await expect(resources(page)).toHaveText('2 / 5 Opportunity');
  await opening(page).tap();
  await expect(order(page)).toHaveText(['You · 2 successes', 'Slime · 2 successes']);
  await expect(resources(page)).toHaveText('1 / 5 Opportunity');
});

test('an undetected Rogue can Run and still see the check that prevented the hit', async ({ page }) => {
  await seed(page, { ...checkpoint, character: rogue, position: adjacent, currentResources: 2 });
  await steps(page, 'right', 1, behind);
  await opening(page).tap();
  await expect(result(page)).toHaveText(/^Opening Prepare:/);
  await setCombatFaces(page, hidden);
  await page.getByRole('button', { name: 'Run', exact: true }).tap();
  await expect(page.getByLabel('Position')).toHaveText('14, 15');
  await expect(result(page)).toHaveText(/^Turn 1\. Stealth:.*slime skips its action/i);
  await expect(resources(page)).toHaveText('1 / 5 Opportunity');
  await page.getByText('Roll details', { exact: true }).click();
  await expect(page.getByLabel('Slime detection dice')).toContainText('Successes: 0');
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`Opening Prepare stays reachable and held input spends once at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await seed(page, { ...checkpoint, character: rogue, position: adjacent, currentResources: 3 });
    await steps(page, 'right', 1, behind);
    const button = opening(page);
    if (viewport.width === 320) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(button).toBeInViewport({ ratio: 1 });
      for (const name of ['Strike', 'Prepare', 'Exploit', 'Run'])
        await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({
          ratio: 1,
          timeout: 2000,
        });
    }
    await button.evaluate((node) => node.scrollIntoView({ block: 'center' }));
    const box = (await button.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(48);
    await expect(button).toBeInViewport({ ratio: 1 });
    const now = new Date();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(new Date(now.getTime() + 60_000));
    await button.focus();
    await page.keyboard.down('Enter');
    await expect(result(page)).toHaveText(/^Opening Prepare:/);
    await page.keyboard.down('Enter');
    await page.clock.runFor(300);
    await expect(melee(page)).toBeFocused();
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(resources(page)).toHaveText('2 / 5 Opportunity');
    await expect(result(page)).toHaveText(/^Opening Prepare:/);
    await expect(page.getByRole('button', { name: /^Exploit ×/ })).toHaveCount(0);
  });
}
