import { Battle } from '../src/game/battle';
import { Expedition } from '../src/game/expedition';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import type { ExpeditionRun } from '../src/game/expedition-session';
import { resumeExpeditionFight } from '../src/game/expedition-transactions';
import { equippedCharacter } from '../src/game/gear';
import { featureRandom } from '../src/game/map-features';
import { isWalkable, STEP_OFFSETS } from '../src/game/terrain';
import type { KitTier } from '../src/game/roster';
import type { Direction } from '../src/game/types';
import {
  checkpoint,
  createCharacter,
  readCheckpoint,
  readRoster,
  seed,
  setCombatFaces,
  steps,
  wrapCheckpoint,
} from './helpers';

test('opens and resumes a Fernwood route through the character mode menu', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(
    (save) => localStorage.setItem('simple-rpg.save.v29', JSON.stringify(save)),
    wrapCheckpoint(),
  );
  await page.reload();
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('button', { name: 'Explore', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Exploration Overview' })).toBeVisible();
  await expect(page.getByText('Swamp · Up to 3 encounters')).toBeVisible();
  await page.getByRole('button', { name: 'Preview Fernwood Trail' }).click();
  const wave = await page.getByLabel('Final Effective Wave').textContent();
  const reward = page.getByText(/Briar Crossing map clear reward:/);
  await expect(reward).toContainText('Tier 1');
  const offeredMaterial = await reward.textContent();
  await page.getByRole('button', { name: 'Back to Overview' }).click();
  await page.getByRole('button', { name: 'Preview Fernwood Trail' }).click();
  await expect(page.getByLabel('Final Effective Wave')).toHaveText(wave!);
  await expect(reward).toHaveText(offeredMaterial!);
  await page.reload();
  await openExploration(page);
  await page.getByRole('button', { name: 'Preview Fernwood Trail' }).click();
  await expect(reward).toHaveText(offeredMaterial!);
  await page.getByRole('button', { name: 'Start expedition' }).click();
  await expect(page.getByRole('heading', { name: 'Moss Hollow' })).toBeVisible();
  await page.getByRole('button', { name: 'Retreat', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Expedition Summary' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Overview' }).click();
  await expect(page.getByRole('heading', { name: 'Exploration Overview' })).toBeVisible();
});

async function openExploration(page: Page) {
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('button', { name: 'Explore', exact: true }).click();
}

async function fixture(page: Page, ownedKitTiers: KitTier[] = [1]) {
  await page.goto('./');
  const save = wrapCheckpoint({
    ...checkpoint,
    equipment: { weapon: 'weapon:melee:prowess:3', armor: 'armor:resistance:2' },
    progression: { ...checkpoint.progression, xp: 3 },
  });
  save.slots[0].shared.ownedKitTiers = ownedKitTiers;
  await page.evaluate((save) => localStorage.setItem('simple-rpg.save.v29', JSON.stringify(save)), save);
  await page.reload();
  await openExploration(page);
}

async function runSave(page: Page) {
  const { expedition, shared } = (await readRoster(page)).slots[0];
  if (expedition?.kind !== 'run') throw new Error('Expected a saved expedition');
  return { expedition, shared };
}

async function clickWithSeed(page: Page, button: Locator, seed: number) {
  await page.evaluate((seed) => {
    const original = Math.random;
    Math.random = () => {
      Math.random = original;
      return seed / 0x100000000;
    };
  }, seed);
  await button.click();
  await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
}

async function startTrail(page: Page) {
  await clickWithSeed(page, page.getByRole('button', { name: 'Preview Fernwood Trail' }), 0);
  await expect(page.getByLabel('Final Effective Wave')).toHaveText('Final Effective Wave 2');
  await page.getByRole('button', { name: 'Start expedition' }).click();
  await expect(page.getByRole('heading', { name: 'Moss Hollow' })).toBeVisible();
}

async function scoutForBypass(page: Page) {
  const scout = page.getByRole('button', { name: 'Scout', exact: true });
  await expect(scout).toBeEnabled();
  const { expedition, shared } = await runSave(page);
  const { route } = expedition.run;
  const hero = equippedCharacter(shared);
  const seed = Array.from({ length: 2000 }, (_, seed) => seed).find((seed) => {
    const next = new Expedition(route).scout(hero, featureRandom(seed))?.state;
    return next?.nodes[route.cursor].status === 'bypassable' && next.fortitude > 0;
  });
  if (seed === undefined) throw new Error('No bypass seed');
  await clickWithSeed(page, scout, seed);
  await expect(page.getByLabel('Latest scouting rolls')).toContainText('Encounter pressure');
  await expect(page.getByLabel('Latest scouting rolls')).toContainText('Scouting:');
}

function pathToEncounter(map: NonNullable<ExpeditionRun['maps']['moss-hollow']>) {
  const monsters = new Set(
    map.world.encounters
      .filter((monster) => !map.completedEncounterIds.includes(monster.id))
      .map(({ position: { x, y } }) => `${x},${y}`),
  );
  const tiles = [{ ...map.position, path: [] as Direction[] }];
  const seen = new Set([`${map.position.x},${map.position.y}`]);
  for (const { x, y, path } of tiles) {
    if (monsters.has(`${x},${y}`)) return path;
    for (const [direction, step] of Object.entries(STEP_OFFSETS)) {
      const tile = { x: x + step.x, y: y + step.y };
      const key = `${tile.x},${tile.y}`;
      if (seen.has(key) || !isWalkable(map.world, tile)) continue;
      seen.add(key);
      tiles.push({ ...tile, path: [...path, direction as Direction] });
    }
  }
  throw new Error('No reachable monster');
}

async function nextFight(page: Page) {
  const { expedition } = await runSave(page);
  const { run } = expedition;
  const node = run.route.nodes[run.route.mapNode!];
  for (const move of expedition.pendingFight ? [] : pathToEncounter(run.maps[node.id]!)) {
    await clickWithSeed(page, page.getByRole('button', { name: `Move ${move}` }), 0);
  }
  await expect(page.getByRole('button', { name: 'Strike', exact: true })).toBeEnabled();
}

async function fight(page: Page, outcome: 'win' | 'lose', checkLayout = false) {
  const { expedition, shared } = await runSave(page);
  let battle = resumeExpeditionFight(expedition, shared)!.battle;
  const melee = page.getByRole('button', { name: 'Strike', exact: true });
  let turn = 0;
  while (battle.result === 'active' && turn < 12) {
    const enemy = battle.enemy.stats;
    const pools = new Battle(battle).pools;
    const hold = checkLayout && turn === 0;
    const faces = battle.turnOrder.flatMap(({ combatant }) =>
      combatant === 'hero'
        ? [...Array(pools.attack).fill(outcome === 'win' && !hold ? 8 : 1), ...Array(enemy.defense).fill(1)]
        : [
            ...Array(
              enemy.attack +
                (battle.monsterEffects.frenzied
                  ? ('affixTier' in battle.enemy ? battle.enemy.affixTier : 0) + 1
                  : 0),
            ).fill(outcome === 'lose' ? 8 : 1),
            ...Array(pools.defense).fill(1),
          ],
    );
    let face = 0;
    battle = new Battle(battle).resolveTurn('melee', {
      rng: () => ((faces[face++] ?? 1) - 0.5) / 10,
      mode: 'expedition',
    });
    await expect(melee).toBeEnabled();
    await setCombatFaces(page, faces.slice(0, face));
    await melee.click();
    await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
    if (hold) {
      const result = page.getByRole('region', { name: 'Current turn' });
      await expect(result).toContainText('no damage');
      await expect(melee).toBeEnabled();
      await page.addStyleTag({
        content: '@media (max-width: 360px) { .wave-indicator { letter-spacing: 3px; } }',
      });
      await melee.focus();
      for (const [width, height] of [
        [320, 568],
        [640, 360],
        [1280, 720],
      ]) {
        await page.setViewportSize({ width, height });
        await expect(melee).toBeFocused();
        await expect(result).toBeVisible();
        expect((await melee.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
    }
    turn++;
  }
  expect(battle.result).toBe(outcome === 'win' ? 'victory' : 'defeat');
  await expect(
    page.getByRole('heading', { name: outcome === 'win' ? 'Victory!' : 'Defeated', exact: true }),
  ).toBeVisible();
}

async function clearMap(page: Page, checkLayout = false) {
  let remaining = true;
  while (remaining) {
    await nextFight(page);
    await fight(page, 'win', checkLayout);
    checkLayout = false;
    const next = page.getByRole('button', {
      name: /^(Return to map|Return to route|View expedition summary)$/,
    });
    remaining = (await next.textContent()) === 'Return to map';
    await next.click();
    await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
  }
}

for (const ending of ['clear', 'defeat', 'bypass'] as const) {
  test(`revisits Moss Hollow and reaches the ${ending} summary`, async ({ page }) => {
    await fixture(page);
    await startTrail(page);
    if (ending === 'clear') {
      for (const [width, height] of [
        [320, 568],
        [640, 360],
        [1280, 720],
      ]) {
        await page.setViewportSize({ width, height });
        const scout = page.getByRole('button', { name: 'Scout', exact: true });
        await page.keyboard.press('Tab');
        await scout.focus();
        await expect(scout).toBeFocused();
        expect(await scout.evaluate((element) => getComputedStyle(element).outlineWidth)).toBe('3px');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        expect((await scout.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    }
    await scoutForBypass(page);
    const decision = page.getByRole('region', { name: 'Moss Hollow' });
    await expect(decision.getByText('Map clear reward: Kit (Tier 2).')).toBeVisible();
    await expect(decision.getByRole('button', { name: 'Enter encounter' })).toBeVisible();
    await decision.getByRole('button', { name: 'Bypass', exact: true }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByText('Inspect Moss Hollow', { exact: true }).click();
    await expect(page.getByText('Map clear reward: Kit (Tier 2).')).toBeVisible();
    await clickWithSeed(page, page.getByRole('button', { name: 'Enter Moss Hollow' }), 0);
    const mapCanvas = page.locator('#canvas[data-stage="world"] canvas');
    await expect(mapCanvas).toHaveAttribute('width', '640');
    await expect(mapCanvas).toHaveAttribute('height', '640');
    await expect(page.getByLabel('Position')).toHaveText('3, 3');
    if (ending === 'clear') {
      await nextFight(page);
      await page.reload();
      await openExploration(page);
      await expect(page.getByRole('button', { name: 'Strike', exact: true })).toBeEnabled();
    }
    await clearMap(page, ending === 'clear');
    await expect(page.getByRole('heading', { name: 'Briar Crossing' })).toBeVisible();
    const { expedition } = await runSave(page);
    const fortitude = expedition.run.route.fortitude;
    await page.getByText('Exploration kits', { exact: true }).click();
    await page.getByRole('button', { name: 'Equip Kit (Tier 2)' }).click();
    await expect(page.getByLabel('Fortitude')).toHaveText(`${fortitude} / 4 Fortitude`);
    if (ending === 'clear') {
      const summary = page.locator('[data-expedition-detail="character"] summary');
      await expect(summary).toContainText('2 skill points available');
      await page.getByText('Character', { exact: true }).click();
      await page.getByRole('button', { name: 'Raise Navigation' }).click();
      await expect(summary).toContainText('1 skill point available');
      await expect(page.getByLabel('Character progression')).toContainText('1 point available');
      expect((await runSave(page)).shared.progression.investments.skills.navigation).toBe(1);
    }
    await scoutForBypass(page);
    if (ending === 'clear') {
      const briar = page.getByRole('region', { name: 'Briar Crossing' });
      const enter = briar.getByRole('button', { name: 'Enter encounter' });
      await enter.focus();
      for (const [width, height] of [
        [320, 568],
        [640, 360],
        [1280, 720],
      ]) {
        await page.setViewportSize({ width, height });
        await expect(briar.getByText(/Map clear reward: .* Material/)).toBeVisible();
        await expect(enter).toBeFocused();
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
          .toBeLessThanOrEqual(width);
      }
    }
    if (ending !== 'defeat') {
      await page.getByRole('button', { name: 'Bypass', exact: true }).click();
      await expect(page.getByRole('alert')).toContainText('closes earlier encounters');
      await page.getByRole('button', { name: 'Keep exploring' }).click();
      await expect(page.getByRole('alert')).toHaveCount(0);
    }
    if (ending === 'bypass') {
      await page.getByRole('button', { name: 'Bypass', exact: true }).click();
      await page.getByRole('button', { name: 'End expedition' }).click();
      await expect(page.getByText('Final encounter bypassed')).toBeVisible();
    } else {
      await clickWithSeed(page, page.getByRole('button', { name: 'Enter encounter' }), 0);
      if (ending === 'clear') {
        await clearMap(page);
        await expect(
          page
            .getByRole('region', { name: /Rewards (earned|kept)/ })
            .getByText(/1 × (Weapon|Armor|Kit|Item) Material \(Tier 1\)/),
        ).toBeVisible();
        await expect(page.getByText('Quest lead (placeholder)')).toBeVisible();
      } else {
        await nextFight(page);
        await fight(page, 'lose');
        await page.getByRole('button', { name: 'View expedition summary' }).click();
        await expect(page.getByRole('heading', { name: 'Defeated at Briar Crossing' })).toBeVisible();
        await expect(page.getByText('You kept the rewards earned before defeat.')).toBeVisible();
        expect((await runSave(page)).expedition.rewards).toEqual(expedition.rewards);
      }
    }
    await expect(page.getByRole('heading', { name: 'Expedition Summary' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: /Rewards (earned|kept)/ }).getByText('Kit (Tier 2)'),
    ).toBeVisible();
    if (ending !== 'clear') {
      await expect(
        page.getByRole('region', { name: /Rewards (earned|kept)/ }).getByText(/Material/),
      ).toHaveCount(0);
    }
    if (ending === 'clear') await expect(page.getByRole('heading', { name: 'Trail cleared' })).toBeVisible();
    const rewards = (await runSave(page)).expedition.rewards;
    const monsterRewards = rewards.filter((reward) => reward.kind === 'monster');
    const xp = monsterRewards.reduce((sum, reward) => sum + reward.xp, 0);
    const gold = monsterRewards.reduce((sum, reward) => sum + reward.award.loot.gold, 0);
    await expect(page.getByLabel('XP from expedition')).toHaveText(`+${xp}`);
    await expect(page.getByLabel('Gold from expedition')).toHaveText(`+${gold}`);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    const back = page.getByRole('button', { name: 'Back to Overview' });
    await expect(back).toBeInViewport({ ratio: 1 });
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    if (ending === 'clear') {
      const loot = page.getByRole('region', { name: 'Reward items' });
      await loot.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      await expect(loot.getByText('Quest lead (placeholder)')).toBeInViewport({ ratio: 1 });
      await expect(back).toBeInViewport({ ratio: 1 });
    }
    await back.click();
    await expect(page.getByRole('heading', { name: 'Exploration Overview' })).toBeFocused();
    if (ending === 'clear') {
      await page.reload();
      await page.getByRole('button', { name: 'View', exact: true }).click();
      await page.getByRole('tab', { name: 'Inventory', exact: true }).click();
      await expect(page.getByRole('region', { name: 'Materials', exact: true })).toContainText(
        /1 × (Weapon|Armor|Kit|Item) Material/,
      );
    }
  });
}

test('a new character can choose Explore before starting an Adventure', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('./');
  await page.getByRole('button', { name: 'New Character', exact: true }).click();
  await createCharacter(page);
  await page.getByRole('button', { name: 'Save and choose mode' }).click();
  await expect(page.getByRole('button', { name: 'New Adventure', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Adventurer' })).toBeFocused();
  await page.getByRole('button', { name: 'Explore', exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Exploration Overview' })).toBeFocused();
  expect((await readRoster(page)).slots[0].adventure).toBeNull();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('zero Fortitude makes the current map required and Retreat ends it', async ({ page }) => {
  await fixture(page);
  await startTrail(page);
  const { expedition, shared } = await runSave(page);
  const hero = equippedCharacter(shared);
  const seed = Array.from({ length: 2000 }, (_, seed) => seed).find(
    (seed) =>
      new Expedition(expedition.run.route).scout(hero, featureRandom(seed))?.state.nodes[0].status ===
      'required',
  );
  if (seed === undefined) throw new Error('No required map seed');
  await clickWithSeed(page, page.getByRole('button', { name: 'Scout', exact: true }), seed);
  await expect(page.getByLabel('Fortitude')).toHaveText('0 / 2 Fortitude');
  await expect(page.getByText('You’re out of Fortitude. Clear Moss Hollow or retreat.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bypass', exact: true })).toHaveCount(0);
  await clickWithSeed(page, page.getByRole('button', { name: 'Enter encounter' }), 0);
  await page.getByRole('button', { name: 'Retreat', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Expedition Summary' })).toBeFocused();
  await expect(page.getByText('Retreated from the trail')).toBeVisible();
});

test('the roster lists Exploration skills as active and Craft and Technique as unused', async ({ page }) => {
  await seed(page);
  await page.getByRole('button', { name: 'Return to characters' }).click();
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('tab', { name: 'Skills', exact: true }).click();
  await expect(page.getByText('Evasion', { exact: true })).toBeVisible();
  await expect(page.getByText('Willpower', { exact: true })).toBeVisible();
  await expect(page.getByText('Craft', { exact: true }).locator('..')).toContainText('Unused');
  await expect(page.getByText('Technique', { exact: true }).locator('..')).toContainText('Unused');
});

test('an early Redstone finale warns that clearing Dust Gate closes later stops', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const action = (name: string) => page.getByRole('button', { name, exact: true });
  await fixture(page);
  await clickWithSeed(page, action('Preview Redstone Pass'), 0);
  await action('Start expedition').click();

  const routeList = page.getByRole('region', { name: 'Route', exact: true });
  const summit = routeList.getByRole('listitem').filter({ hasText: 'Redstone Summit' });
  await expect(summit).toContainText('Ahead');
  const { expedition, shared } = await runSave(page);
  const { route } = expedition.run;
  const hero = equippedCharacter(shared);
  const seed = Array.from({ length: 2000 }, (_, seed) => seed).find(
    (seed) => new Expedition(route).scout(hero, featureRandom(seed))?.state.nodes[0].status === 'required',
  );
  if (seed === undefined) throw new Error('No required map seed');
  await clickWithSeed(page, action('Scout'), seed);

  const current = page.getByRole('region', { name: 'Dust Gate', exact: true });
  await expect(
    current.getByText('Clearing Dust Gate ends the expedition. Redstone Summit is closed.'),
  ).toBeVisible();
  await expect(summit).toContainText('Closed');
  await expect(current.getByText(/Map clear reward: .*Material \(Tier 3\)/)).toBeVisible();
  await expect(current.getByRole('button', { name: 'Enter encounter' })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await clickWithSeed(page, action('Enter encounter'), 0);
  await clearMap(page);
  const rewards = page.getByRole('region', { name: /Rewards (earned|kept)/ });
  await expect(rewards.getByText(/1 × .*Material \(Tier 3\)/)).toBeVisible();
  await expect(rewards.getByText('Kit (Tier 4)', { exact: true })).toHaveCount(0);
});

test('an injured Adventure resumes at its saved tile after earning Expedition rewards', async ({ page }) => {
  await seed(page, {
    ...checkpoint,
    hp: 3,
    gold: '17',
    overextended: 1,
    warriorCharge: 2,
    completedEncounterIds: ['slime-1'],
    equipment: { weapon: 'weapon:melee:prowess:3', armor: 'armor:resistance:2' },
    progression: { ...checkpoint.progression, xp: 3 },
  });
  await steps(page, 'right', 2);
  await expect(page.getByLabel('Position')).toHaveText('5, 3');
  const before = (await readRoster(page)).slots[0];
  const health = await page.getByLabel('Hero health').textContent();
  await page.getByRole('button', { name: 'Return to characters' }).click();

  await openExploration(page);
  await startTrail(page);
  await scoutForBypass(page);
  await clickWithSeed(page, page.getByRole('button', { name: 'Enter encounter' }), 0);
  const { expedition: started } = await runSave(page);
  expect(started.run.vitals.hp).toBeGreaterThan(3);
  expect(started.run.vitals.currentResources).toBe(0);
  await nextFight(page);
  await fight(page, 'win');
  await page.getByRole('button', { name: 'Return to map' }).click();
  await page.getByRole('button', { name: 'Retreat', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Expedition Summary' })).toBeVisible();
  const { expedition, shared } = await runSave(page);
  const reward = expedition.rewards[0];
  if (reward?.kind !== 'monster') throw new Error('Expected a monster reward');
  expect(reward.xp).toBeGreaterThan(0);
  expect(BigInt(shared.gold)).toBe(17n + BigInt(reward.award.loot.gold));
  expect(shared.progression).not.toEqual(before.shared.progression);

  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.getByLabel('Position')).toHaveText('5, 3');
  await expect(page.getByLabel('Hero health')).toHaveText(health!);
  const resumed = (await readRoster(page)).slots[0];
  expect(resumed.adventure).toEqual(before.adventure);
  expect(resumed.expedition).toEqual(expedition);
  expect(await readCheckpoint(page)).toMatchObject({
    overextended: 1,
    warriorCharge: 2,
    progression: shared.progression,
    gold: shared.gold,
    inventory: shared.inventory,
  });
});

for (const [difficulty, name, biome, kit] of [
  ['medium', 'Reedwater Reach', 'swamp', 3],
  ['hard', 'Redstone Pass', 'badlands', 4],
] as const) {
  test(`${name} restores its preview and awards its final kit`, async ({ page }) => {
    await fixture(page, [1, 2]);
    const action = (name: string) => page.getByRole('button', { name, exact: true });
    await page.getByText('Exploration kits', { exact: true }).click();
    await action('Equip Kit (Tier 2)').click();
    await expect(page.getByLabel('Fortitude')).toHaveText('4 / 4 Fortitude');

    await clickWithSeed(page, action(`Preview ${name}`), 0);
    const offered = (await readRoster(page)).slots[0].expeditionOffers[difficulty];
    if (!offered) throw new Error('Expected the saved route offer');
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(page.getByText(new RegExp(`map clear reward: Kit \\(Tier ${kit}\\)`))).toBeVisible();
    await action('Back to Overview').click();
    await clickWithSeed(page, action('Preview Fernwood Trail'), 1);
    await page.reload();
    await openExploration(page);
    await action(`Preview ${name}`).click();
    expect((await readRoster(page)).slots[0].expeditionOffers[difficulty]).toEqual(offered);
    await action('Start expedition').click();
    await expect(page.getByRole('region', { name: 'Route', exact: true })).toBeVisible();
    const started = await runSave(page);
    expect(started.expedition.run.route.offer).toEqual(offered.offer);
    expect((await readRoster(page)).slots[0].expeditionOffers).toEqual({});

    for (const node of offered.offer.nodes.slice(0, -1)) {
      await expect(page.getByRole('heading', { name: node.name, exact: true })).toBeVisible();
      await scoutForBypass(page);
      await action('Bypass').click();
      await action('Continue').click();
    }
    await scoutForBypass(page);
    const enter = action('Enter encounter');
    await enter.focus();
    for (const [width, height] of [
      [320, 568],
      [640, 360],
      [1280, 720],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(enter).toBeFocused();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
    }
    await clickWithSeed(page, enter, 0);
    await expect(page.getByLabel('Position')).toBeVisible();
    await page.reload();
    await openExploration(page);
    await expect(page.getByLabel('Position')).toBeVisible();
    const entered = await runSave(page);
    const final = offered.offer.nodes.at(-1)!;
    expect(entered.expedition.run.maps[final.id]?.world.tileset).toBe(biome);
    await clearMap(page);
    await expect(
      page.getByRole('region', { name: /Rewards (earned|kept)/ }).getByText(`Kit (Tier ${kit})`),
    ).toBeVisible();
    const ended = (await runSave(page)).expedition;
    await action('Back to Overview').click();
    await page.getByText('Exploration kits', { exact: true }).click();
    await action(`Equip Kit (Tier ${kit})`).click();
    await expect(page.getByLabel('Fortitude')).toHaveText(`${kit * 2} / ${kit * 2} Fortitude`);
    expect((await runSave(page)).expedition).toEqual(ended);
    await clickWithSeed(page, action('Preview Fernwood Trail'), 1);
    const nextOffer = (await readRoster(page)).slots[0].expeditionOffers.easy;
    await page.reload();
    await openExploration(page);
    await expect(page.getByRole('heading', { name: 'Exploration Overview' })).toBeVisible();
    await action('Preview Fernwood Trail').click();
    expect((await readRoster(page)).slots[0].expeditionOffers.easy).toEqual(nextOffer);
  });
}
