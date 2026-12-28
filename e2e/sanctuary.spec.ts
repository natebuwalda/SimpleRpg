import { expect, test } from '@playwright/test';
import { createStarterCharacter } from '../src/game/character';
import { createCheckpoint, generateWorld } from '../src/game/world';
import { STEP_OFFSETS, isWalkable } from '../src/game/terrain';
import { failNextSave, readCheckpoint, seed, steps } from './helpers';

for (const [classId, name, label, result] of [
  ['warrior', 'Weapon Master', 'Hone weapon', 'Weapon honed to Tier 2'],
  ['wizard', 'Ancient Library', 'Forbidden Knowledge', 'Epic'],
  ['cleric', 'Holy Shrine', 'Blessing', 'above maximum'],
  ['rogue', 'Thieves’ Guild', 'Rare Resource Potion', 'Paid 12 gold'],
] as const) {
  test(
    classId + ' discovers the sanctuary, uses its service once and keeps the treasure room',
    async ({ page }) => {
      await page.setViewportSize(
        classId === 'rogue' ? { width: 320, height: 568 } : { width: 1280, height: 800 },
      );
      const world = generateWorld(() => 0);
      const room = world.sanctuary!;
      room.seed = 28;
      const cp = createCheckpoint(world, { ...createStarterCharacter(), classId });
      const { approach, entrance } = room;
      const [from, offset] = Object.entries(STEP_OFFSETS).find(([, step]) =>
        isWalkable(world, { x: approach.x - step.x, y: approach.y - step.y }),
      )!;
      const [into] = Object.entries(STEP_OFFSETS).find(
        ([, step]) => approach.x + step.x === entrance.x && approach.y + step.y === entrance.y,
      )!;
      await seed(page, {
        ...cp,
        gold: '20',
        position: { x: approach.x - offset.x, y: approach.y - offset.y },
        completedEncounterIds: world.encounters.map((e) => e.id),
      });
      await steps(page, from);
      await expect(page.getByLabel('Map result')).toContainText(name + ' found');
      await expect(page.locator('#canvas')).toHaveAttribute('aria-description', new RegExp(name));
      await steps(page, into, 2);
      const panel = page.getByRole('region', { name: 'Class sanctuary' });
      await expect(panel.getByRole('heading')).toHaveText(name);
      if (classId === 'rogue') await failNextSave(page);
      await panel.getByRole('button', { name: new RegExp(label) }).click();
      if (classId === 'rogue') {
        await expect(page.getByRole('button', { name: 'Retry save' })).toBeVisible();
        expect((await readCheckpoint(page)).gold).toBe('20');
        await page.getByRole('button', { name: 'Retry save' }).click();
      }
      await expect(page.getByLabel('Map result')).toContainText(result);
      const saved = await readCheckpoint(page);
      expect(saved.secretSearch).toBeUndefined();
      await page.reload();
      await page.getByRole('button', { name: 'Resume', exact: true }).click();
      await expect(page.getByLabel('Position')).toBeVisible();
      await expect(panel).toHaveCount(0);
      expect(await readCheckpoint(page)).toEqual(saved);
    },
  );
}
