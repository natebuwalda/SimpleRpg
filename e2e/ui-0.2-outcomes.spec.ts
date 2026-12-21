import { expect, test } from '@playwright/test';
import { attack, checkpoint, losingFaces, readCheckpoint, seed, steps } from './helpers';

for (const [width, height] of [
  [360, 640],
  [640, 360],
  [1280, 720],
]) {
  test(`victory returns focus and position to the map at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await seed(page, { ...checkpoint, position: { x: 14, y: 15 } });
    const before = await readCheckpoint(page);
    await steps(page, 'right');
    const stage = page.locator('#canvas');
    const activeStage = await stage.boundingBox();
    await attack(page, [8, 8, 8, 8, 8, 1, 1, 1, 1]);
    const returnToMap = page.getByRole('button', { name: 'Return to map', exact: true });
    await expect(returnToMap).toBeFocused();
    if (width === 1280) {
      const outcomeStage = await stage.boundingBox();
      expect(outcomeStage!.width).toBe(activeStage!.width);
      expect(outcomeStage!.height).toBe(activeStage!.height);
    }
    await expect(returnToMap).toBeInViewport();
    const rewards = page.getByLabel('Battle rewards');
    await expect(rewards.locator('.reward-xp')).toHaveText('+1 XP');
    await expect(rewards.locator('.reward-xp')).toHaveCSS('color', 'rgb(168, 192, 219)');
    await expect(rewards.locator('.reward-gold')).toHaveText(/^\+\d+ gold$/);
    await expect(rewards.locator('.reward-gold')).toHaveCSS('color', 'rgb(217, 180, 91)');
    await expect(page.getByRole('region', { name: 'Current turn' })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Move up' })).toBeFocused();
    await expect(page.getByLabel('Position')).toHaveText('14, 15');
    const after = await readCheckpoint(page);
    expect(after.position).toEqual(before.position);
    expect(after.progression.xp).toBe(before.progression.xp + 1);
  });
}

test('restart restores the original spawn and preserves advancement', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seed(page, {
    ...checkpoint,
    position: { x: 14, y: 15 },
    hp: 1,
    gold: '5',
    progression: { ...checkpoint.progression, xp: 2 },
    equipment: { weapon: 'weapon:melee:cunning:1', armor: null },
  });
  const before = await readCheckpoint(page);
  await steps(page, 'right');
  await attack(page, losingFaces);
  await expect(page.getByRole('heading', { name: 'Defeated', exact: true })).toBeVisible();
  await expect(page.getByText('Defeated by Slime.')).toBeVisible();
  await expect(page.getByText('Start again on the original map at Wave 1', { exact: false })).toBeVisible();
  const restart = page.getByRole('button', { name: 'Restart adventure', exact: true });
  await expect(page.getByLabel('Hero health')).toHaveText(/^0 \/ \d+ Health$/);
  await expect(restart).toBeFocused();
  await expect(restart).toBeInViewport({ ratio: 1 });
  expect((await restart.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Move up' })).toBeFocused();
  const after = await readCheckpoint(page);
  expect(after.position).toEqual(before.initialWorld.spawn);
  expect(after.wave).toBe(1);
  expect(after.progression).toEqual(before.progression);
  expect(after.equipment).toEqual(before.equipment);
  expect(after.gold).toBe(before.gold);
});

test('keeping an unsaved victory preserves the open combat history', async ({ page }) => {
  await seed(page, { ...checkpoint, position: { x: 14, y: 15 } });
  await steps(page, 'right');
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.save.v29')) throw Error('Quota');
      write.call(this, key, value);
    };
  });
  await attack(page, [8, 8, 8, 8, 8, 1, 1, 1, 1]);
  const history = page.locator('[data-combat-log]');
  await history.locator('summary').click();
  const roster = page.getByRole('button', { name: 'Return to characters' });
  await roster.click();
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await expect(roster).toBeFocused();
  await expect(roster).toBeInViewport();
  await expect(history).toHaveAttribute('open', '');
  await expect(history.getByRole('heading', { name: 'Round 1' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry save' })).toBeVisible();
});

test('a stale victory directs the player back to characters without an unavailable retry', async ({
  page,
}) => {
  await seed(page, { ...checkpoint, position: { x: 14, y: 15 } });
  await steps(page, 'right');
  await page.evaluate(() => {
    const key = 'simple-rpg.save.v29';
    const roster = JSON.parse(localStorage.getItem(key)!);
    roster.slots[0].revision++;
    localStorage.setItem(key, JSON.stringify(roster));
  });
  await attack(page, [8, 8, 8, 8, 8, 1, 1, 1, 1]);
  await expect(page.getByRole('status', { name: 'Save status' })).toContainText('changed in another tab');
  await expect(page.getByRole('region', { name: 'Saved character changed' })).toContainText(
    'Return to characters to load the latest saved roster.',
  );
  await expect(page.getByRole('button', { name: 'Retry save' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Return to characters' })).toBeVisible();
});
