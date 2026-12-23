import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import {
  attack,
  createCharacter,
  checkpoint as currentCheckpoint,
  fixtureGeometry,
  setCombatFaces,
  steps,
  readCheckpoint,
  walkToEncounter,
} from '../e2e/helpers.ts';
import { iteration20World } from '../e2e/iteration20-world.ts';
import { interiorTrail } from '../e2e/interior-route.ts';
import { BIOME_IDS } from '../src/game/biomes.ts';
import { BESTIARY } from '../src/game/monsters.ts';

function previousWorld(world) {
  return {
    ...world,
    version: 4,
    encounters: world.encounters.map(({ id, species, position }) => ({ id, species, position })),
  };
}

const checkpoint = {
  ...currentCheckpoint,
  version: 21,
  world: previousWorld(currentCheckpoint.world),
  initialWorld: previousWorld(currentCheckpoint.initialWorld),
  character: { ...currentCheckpoint.character, skills: { combat: 2, subterfuge: 2, lore: 1 } },
  progression: {
    ...currentCheckpoint.progression,
    investments: {
      ...currentCheckpoint.progression.investments,
      skills: { combat: 0, subterfuge: 0, lore: 0 },
    },
  },
};

const root = new URL(process.argv[2] ?? 'http://127.0.0.1:4181/SimpleRpg/');
const expectedMainScript = process.argv[3],
  browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage(),
    failures = [];
  page.on('pageerror', (e) => failures.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) failures.push(r.status() + ' ' + r.url());
  });
  page.on('requestfailed', (r) => failures.push(`${r.failure()?.errorText} ${r.url()}`));
  const snapshot = (prefix) =>
    page.evaluate(
      (prefix) => Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith(prefix))),
      prefix,
    );
  async function open(url, expected) {
    const response = await page.goto(url.href);
    assert.equal(response.status(), 200);
    const html = await response.text();
    if (expected) assert.ok(html.includes(expected), 'Main entry changed');
    if (url.pathname.includes('acceptance')) assert.ok(html.includes('/SimpleRpg/acceptance/assets/'));
    await page.waitForLoadState('networkidle');
    return await page.locator('.edition').innerText();
  }
  async function begin(name = 'Adventurer', warrior = false, worldRoll = 0.5, classId = 'warrior') {
    const roster = (await page.getByRole('button', { name: 'New Character', exact: true }).count()) > 0;
    await page.getByRole('button', { name: roster ? 'New Character' : 'New Game', exact: true }).click();
    await createCharacter(
      page,
      warrior
        ? {
            name,
            classId,
            attributes: { prowess: 5, cunning: 1, resistance: 2 },
            skills: { combat: 5, subterfuge: 0, lore: 0 },
          }
        : { ...checkpoint.character, name, classId },
    );
    // Keep generated fixtures reproducible and clear of the first movement tile.
    await page.evaluate((roll) => {
      window.__smokeRandom = Math.random;
      Math.random = () => roll;
    }, worldRoll);
    await page.getByRole('button', { name: 'Begin adventure', exact: true }).click();
    if ((await page.locator('.edition').textContent()) === 'ITERATION 19')
      await expect(page.getByLabel('Position')).toBeVisible();
    else await expect(page.getByLabel('Position')).toHaveText('3, 3');
    await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
    await page.evaluate(() => {
      Math.random = window.__smokeRandom;
    });
    return roster;
  }
  async function resume(name) {
    const row = page.getByRole('article', { name, exact: true });
    if (await row.count()) await row.getByRole('button', { name: 'Resume', exact: true }).click();
    else await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
  }
  async function exerciseForest() {
    const prefix = new URL(page.url()).pathname.includes('/acceptance/')
      ? 'simple-rpg.acceptance.save.'
      : 'simple-rpg.save.';
    const key = prefix + 'v16',
      old = prefix + 'v15';
    if ((await snapshot(prefix))[old] === undefined)
      await page.evaluate((old) => localStorage.setItem(old, 'pre-pilot roster'), old);
    const previousRoster = (await snapshot(prefix))[old];
    const dimensions = await page.evaluate(async () => {
      const atlas = new Image();
      atlas.src = './sprites/terrain/forest.png';
      await atlas.decode();
      return [atlas.naturalWidth, atlas.naturalHeight];
    });
    assert.deepEqual(dimensions, [64, 32]);
    await expect(page.getByLabel('Roster capacity')).toHaveText('0 / 10 slots');
    await begin('Smoke two', true, 0);
    const initial = await readCheckpoint(page, key);
    assert.equal(initial.world.tileset, 'forest');
    assert.deepEqual(
      initial.world.encounters.map((entry) => entry.species),
      ['slime', 'slime', 'slime'],
    );
    assert.deepEqual(initial.position, initial.world.spawn);
    for (let i = 0; i < 3; i++) {
      await walkToEncounter(page, 'slime', key);
      await attack(page, [...Array(10).fill(8), ...Array(4).fill(1)]);
      await page.getByRole('button', { name: 'Back to clearing' }).click();
    }
    await page.evaluate(() => {
      Math.random = () => 0.99;
    });
    await page.getByRole('button', { name: 'Find more monsters' }).click();
    await expect(page.getByLabel('Current wave')).toHaveText('Wave 2');
    const found = await readCheckpoint(page, key);
    assert.notDeepEqual(found.world.tiles, initial.world.tiles);
    assert.deepEqual(found.position, found.world.spawn);
    assert.deepEqual(found.initialWorld, initial.world);
    assert.equal(found.progression.xp, 3);
    await page.reload();
    await resume('Smoke two');
    assert.deepEqual(await readCheckpoint(page, key), found);
    assert.equal((await snapshot(prefix))[old], previousRoster);
    return { roster: true, verifiedForestAtlas: true, freshWaveMap: true, persistedForest: true };
  }
  async function exerciseBiomes(interiorTrails = false) {
    const acceptance = new URL(page.url()).pathname.includes('/acceptance/');
    const prefix = acceptance ? 'simple-rpg.acceptance.save.' : 'simple-rpg.save.';
    const key = prefix + (interiorTrails ? 'v18' : 'v17'),
      previous = prefix + (interiorTrails ? 'v17' : 'v16');
    const readyWorld = () =>
      expect(page.locator('#canvas')).toHaveAttribute('aria-description', /^World columns/);
    await readyWorld();
    const originalWorld = interiorTrails ? previousWorld(iteration20World) : checkpoint.world;
    const { inventory, gold, ...legacy } = checkpoint;
    const starter = {
      ...legacy,
      version: 16,
      equipment: { unlockedTier: 1, weapon: null, armor: null },
      world: originalWorld,
      initialWorld: originalWorld,
      position: originalWorld.spawn,
      character: {
        ...checkpoint.character,
        name: 'Smoke two',
        attributes: { prowess: 5, cunning: 1, resistance: 2 },
        skills: { combat: 5, subterfuge: 0, lore: 0 },
      },
      hp: 7,
      completedEncounterIds: checkpoint.world.encounters.map((entry) => entry.id),
    };
    const old = JSON.stringify({
      version: interiorTrails ? 17 : 16,
      slots: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          revision: 1,
          status: 'active',
          checkpoint: interiorTrails ? starter : { ...starter, version: 15, biomeRotation: undefined },
        },
      ],
    });
    const sourceKey = previous;
    await page.evaluate(({ sourceKey, old }) => localStorage.setItem(sourceKey, old), { sourceKey, old });
    await page.reload();
    await expect(page.getByLabel('Roster capacity')).toHaveText('1 / 10 slots');
    await resume('Smoke two');
    await readyWorld();
    if (interiorTrails) {
      assert.equal((await snapshot(prefix))[key], undefined);
      assert.deepEqual(await readCheckpoint(page, previous), starter);
      await expect(page.getByLabel('Position')).toHaveText(`${starter.position.x}, ${starter.position.y}`);
      assert.equal(interiorTrail(starter.world), null);
    } else assert.equal((await snapshot(prefix))[key], undefined);
    assert.deepEqual(
      await page.evaluate(
        async (ids) =>
          Promise.all(
            ids.map(async (id) => {
              const atlas = new Image();
              atlas.src = `./sprites/terrain/${id}.png`;
              await atlas.decode();
              return [atlas.naturalWidth, atlas.naturalHeight];
            }),
          ),
        BIOME_IDS,
      ),
      BIOME_IDS.map(() => [64, 32]),
    );
    const shortcut = page.getByRole('button', { name: 'Find in next biome', exact: true });
    const find = page.getByRole('button', { name: 'Find more monsters', exact: true });
    async function next(wave, button = find) {
      await page.evaluate(() => {
        Math.random = () => 0;
      });
      await button.click();
      await expect(page.getByLabel('Current wave')).toHaveText(`Wave ${wave}`);
      const saved = await readCheckpoint(page, key);
      assert.deepEqual(saved.position, saved.world.spawn);
      if (interiorTrails) assert.ok(interiorTrail(saved.world), `Wave ${wave} needs a central through-trail`);
      await expect(shortcut).toHaveCount(0);
      return saved;
    }
    async function markCleared(shortcutAvailable = acceptance) {
      await page.evaluate((key) => {
        const roster = JSON.parse(localStorage.getItem(key));
        const saved = roster.slots[0].checkpoint;
        saved.completedEncounterIds = saved.world.encounters.map((entry) => entry.id);
        localStorage.setItem(key, JSON.stringify(roster));
      }, key);
      await page.reload();
      await resume('Smoke two');
      await readyWorld();
      await expect(shortcut).toHaveCount(shortcutAvailable ? 1 : 0);
    }
    await expect(shortcut).toHaveCount(0);
    let latest = await next(2);
    if (interiorTrails) {
      const { x, y } = latest.position;
      // The zero-draw cross adds a three-step spur north of its western return trail.
      const branch = latest.world.tiles
        .slice(3, 6)
        .map((row) => row[x])
        .join('');
      assert.match(branch, /^[23]{3}$/);
      assert.match(latest.world.tiles[3].slice(x - 1, x + 2), /^[4-7][23][4-7]$/);
      const farSide = latest.world.width - 3 - Math.floor((latest.world.width - 6) / 3);
      assert.match(latest.world.tiles[y].slice(x, farSide + 1), /^[23]+$/);
      await steps(page, 'right', farSide - x);
      await expect(page.getByLabel('Position')).toHaveText(`${farSide}, ${y}`);
    }
    const { order } = latest.biomeRotation;
    assert.notEqual(latest.world.tileset, 'forest');
    assert.deepEqual(latest.initialWorld, starter.world);
    assert.deepEqual([...new Set(order)].sort(), [...BIOME_IDS].sort());
    const collision = (world) => world.tiles.join('|').replace(/[0-3]/g, '0').replace(/[4-7]/g, '4');
    for (let wave = 3; wave <= 26; wave++) {
      const prior = latest.world;
      await markCleared();
      latest = await next(wave);
      assert.equal(latest.world.tileset, order[Math.floor((wave - 2) / 3) % 8]);
      assert.notEqual(collision(latest.world), collision(prior));
    }
    if (acceptance) {
      await markCleared();
      const beforeEarlyFind = (await snapshot(prefix))[key];
      await page.evaluate((key) => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (name, value) {
          if (name !== key) return original.call(this, name, value);
          Storage.prototype.setItem = original;
          throw Error('Simulated storage quota');
        };
      }, key);
      await shortcut.click();
      await expect(page.getByRole('status', { name: 'Save status' })).toContainText('cannot be saved');
      await expect(page.getByLabel('Current wave')).toHaveText('Wave 26');
      await expect(shortcut).toBeFocused();
      assert.equal((await snapshot(prefix))[key], beforeEarlyFind);
      latest = await next(27, shortcut);
      assert.equal(latest.world.tileset, order[1]);
      assert.equal(latest.biomeRotation.blockStartWave, 27);
      await walkToEncounter(page, undefined, key);
      await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible();
      await expect(shortcut).toHaveCount(0);
      await page.getByRole('button', { name: 'Run', exact: true }).click();
      await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
      const escaped = await readCheckpoint(page, key);
      assert.deepEqual(escaped.world, latest.world);
      assert.deepEqual(escaped.biomeRotation, latest.biomeRotation);
      for (let wave = 28; wave <= 34; wave++) {
        await markCleared();
        latest = await next(wave, shortcut);
        assert.equal(latest.world.tileset, order[(wave - 26) % order.length]);
      }
      for (let wave = 35; wave <= 37; wave++) {
        await markCleared();
        latest = await next(wave);
        assert.equal(latest.world.tileset, order[wave === 37 ? 1 : 0]);
      }
    }
    await page.reload();
    await resume('Smoke two');
    await readyWorld();
    assert.deepEqual(await readCheckpoint(page, key), latest);
    await page.evaluate((key) => {
      const roster = JSON.parse(localStorage.getItem(key));
      roster.slots[0].status = 'defeated';
      localStorage.setItem(key, JSON.stringify(roster));
    }, key);
    await page.reload();
    await page
      .getByRole('article', { name: 'Smoke two', exact: true })
      .getByRole('button', { name: 'Restart', exact: true })
      .click();
    await expect(page.getByLabel('Current wave')).toHaveText('Wave 1');
    await readyWorld();
    const restarted = await readCheckpoint(page, key);
    assert.deepEqual(restarted.world, starter.world);
    assert.deepEqual(restarted.biomeRotation, { order, index: 0, blockStartWave: 2 });
    await markCleared(false);
    assert.deepEqual((await next(2)).biomeRotation, { order, index: 0, blockStartWave: 2 });
    await markCleared();
    assert.equal((await next(3)).world.tileset, order[0]);
    assert.equal((await snapshot(prefix))[previous], old);
    return {
      roster: true,
      verifiedBiomeAtlases: true,
      fullRotation: true,
      acceptanceShortcut: acceptance,
      ...(interiorTrails
        ? { verifiedInteriorTrails: true, verifiedSidePath: true, legacyMapPreserved: true }
        : { migratedForest: true }),
      restartedForest: true,
    };
  }
  async function exerciseAttributeGear() {
    const acceptance = new URL(page.url()).pathname.includes('/acceptance/');
    const prefix = acceptance ? 'simple-rpg.acceptance.save.' : 'simple-rpg.save.';
    const key = prefix + 'v19',
      prior = prefix + 'v18';
    const readyWorld = () =>
      expect(page.locator('#canvas')).toHaveAttribute('aria-description', /^World columns/);
    await readyWorld();
    const world = iteration20World;
    const { inventory, gold, ...base } = checkpoint;
    const legacy = {
      ...base,
      version: 16,
      world,
      initialWorld: world,
      position: world.spawn,
      character: {
        ...base.character,
        name: 'Smoke two',
        attributes: { prowess: 5, cunning: 1, resistance: 2 },
        skills: { combat: 5, subterfuge: 0, lore: 0 },
      },
      hp: 8,
      equipment: { unlockedTier: 1, weapon: 't1-weapon-1', armor: null },
      progression: {
        ...base.progression,
        level: 2,
        investments: {
          ...base.progression.investments,
          attributes: { prowess: 1, cunning: 0, resistance: 0 },
        },
      },
      completedEncounterIds: world.encounters.slice(0, 2).map((entry) => entry.id),
    };
    const old = JSON.stringify({
      version: 18,
      slots: [
        { id: '00000000-0000-4000-8000-000000000001', revision: 1, status: 'active', checkpoint: legacy },
      ],
    });
    await page.evaluate(({ prior, old }) => localStorage.setItem(prior, old), { prior, old });
    await page.reload();
    await resume('Smoke two');
    await readyWorld();
    await expect(page.getByLabel('Hero health')).toHaveText('8 / 11 HP');
    await page.getByText('Character', { exact: true }).click();
    await expect(page.getByLabel('Equipped weapon')).toHaveText('Tier 1 Weapon · +1 Prowess, +1 Resistance');
    await expect(page.getByLabel('Equipped armor')).toHaveText('Tier 1 Armor · +1 Prowess, +1 Resistance');
    await expect(page.getByRole('button', { name: 'Raise Combat' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Raise Prowess' })).toHaveCount(0);
    await page.getByText('Character', { exact: true }).click();
    assert.equal((await snapshot(prefix))[key], undefined);
    await page.getByRole('button', { name: 'Move right', exact: true }).click();
    await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
    if ((await page.getByRole('button', { name: 'Melee', exact: true }).count()) === 0) {
      // A blocked step does not create a save. Try the other directions from the spawn.
      for (const direction of ['down', 'left', 'up']) {
        if ((await snapshot(prefix))[key] !== undefined) break;
        await steps(page, direction);
      }
      await walkToEncounter(page, 'slime', key);
    }
    await attack(page, [...Array(12).fill(8), ...Array(4).fill(1)]);
    await expect(
      page.locator('#screen .description').filter({ hasText: /\+1 XP\. \+1 gold\./ }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Back to clearing' }).click();
    const durable = await readCheckpoint(page, key);
    assert.equal(durable.gold, '1');
    assert.equal(durable.progression.xp, 1);
    assert.equal(durable.completedEncounterIds.length, 3);
    assert.deepEqual(durable.world, world);
    await page.reload();
    await resume('Smoke two');
    await readyWorld();
    assert.deepEqual(await readCheckpoint(page, key), durable);
    assert.equal((await snapshot(prefix))[prior], old);
    return { roster: true, migratedGear: true, skillOnly: true, persistedVictoryLoot: true };
  }
  async function exerciseAffixGear() {
    const acceptance = new URL(page.url()).pathname.includes('/acceptance/');
    const prefix = acceptance ? 'simple-rpg.acceptance.save.' : 'simple-rpg.save.';
    const key = prefix + 'v20',
      prior = prefix + 'v19';
    const readyWorld = () =>
      expect(page.locator('#canvas')).toHaveAttribute('aria-description', /^World columns/);
    await readyWorld();
    const world = {
      ...checkpoint.world,
      encounters: checkpoint.world.encounters.map((entry, i) => ({
        ...entry,
        position: { x: 4 + i, y: 3 },
      })),
    };
    const legacy = {
      ...checkpoint,
      version: 17,
      world,
      initialWorld: world,
      position: world.spawn,
      character: {
        ...checkpoint.character,
        name: 'Smoke two',
        attributes: { prowess: 5, cunning: 1, resistance: 2 },
        skills: { combat: 5, subterfuge: 0, lore: 0 },
      },
      hp: 8,
      gold: '12',
      equipment: { weapon: 'weapon:prowess-resistance:1', armor: 'armor:prowess-resistance:1' },
      inventory: { 'armor:cunning:1': 2 },
    };
    const source = JSON.stringify({
      version: 19,
      slots: [
        { id: '00000000-0000-4000-8000-000000000001', revision: 1, status: 'active', checkpoint: legacy },
      ],
    });
    await page.addInitScript(() => {
      const random = Math.random;
      Math.random = () => window.__smokeLootDraws?.shift() ?? random();
    });
    await page.evaluate(({ prior, source }) => localStorage.setItem(prior, source), { prior, source });
    await page.reload();
    await resume('Smoke two');
    await readyWorld();
    await expect(page.getByLabel('Hero health')).toHaveText('8 / 11 HP');
    await page.getByText('Character', { exact: true }).click();
    await expect(page.getByLabel('Equipped weapon')).toHaveText(/Common$/);
    await expect(page.getByLabel('Inventory')).toContainText('Common ×2');
    await expect(page.getByLabel('Gold balance')).toHaveText('Gold 12');
    assert.equal((await snapshot(prefix))[key], undefined);
    await steps(page, 'right');
    await page.evaluate(() => {
      window.__smokeLootDraws = [0, 0, 0.5, 0, 0, 0.99, 0.3, 0.5];
    });
    await attack(page, [...Array(12).fill(8), ...Array(4).fill(1)]);
    await expect(
      page.locator('#screen .description').filter({ hasText: /Found Tier 1 Weapon.*Epic.*Harm.*Growth/ }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Back to clearing' }).click();
    const epic = 'weapon:prowess:1:epic:harm,growth';
    const won = await readCheckpoint(page, key);
    assert.equal(won.gold, '13');
    assert.equal(won.inventory[epic], 1);
    assert.equal(won.progression.xp, 1);
    assert.equal(won.completedEncounterIds.length, 1);
    assert.deepEqual(won.world, world);
    const weapon = page.getByRole('combobox', { name: 'Weapon setup' });
    if (!(await weapon.isVisible())) await page.getByText('Character', { exact: true }).click();
    await weapon.selectOption(epic);
    await page.getByRole('button', { name: 'Apply equipment' }).click();
    await expect(page.getByLabel('Equipped weapon')).toHaveText(/Epic · Harm · Growth$/);
    await steps(page, 'right', 2);
    await setCombatFaces(page, Array(11).fill(1));
    await page.getByRole('button', { name: 'Growth', exact: true }).click();
    await expect(page.getByLabel('Resources at turn start')).toContainText('1 Resource');
    await expect(page.getByRole('button', { name: 'Harm', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(page.getByLabel('Position')).toHaveText('4, 3');
    await expect(page.getByRole('status', { name: 'Save status' })).toContainText('Adventure saved');
    const durable = await readCheckpoint(page, key);
    await page.reload();
    await resume('Smoke two');
    await readyWorld();
    assert.deepEqual(await readCheckpoint(page, key), durable);
    assert.equal(durable.equipment.weapon, epic);
    assert.equal((await snapshot(prefix))[prior], source);
    return { roster: true, migratedGear: true, persistedVictoryLoot: true, exercisedGearActions: true };
  }
  async function exerciseShops() {
    const acceptance = new URL(page.url()).pathname.includes('/acceptance/');
    const prefix = acceptance ? 'simple-rpg.acceptance.save.' : 'simple-rpg.save.';
    const key = prefix + 'v21',
      prior = prefix + 'v20';
    const readyWorld = () =>
      expect(page.locator('#canvas')).toHaveAttribute('aria-description', /^World columns/);
    await readyWorld();
    const spare = 'armor:cunning:1:rare:aid';
    const legacy = {
      ...checkpoint,
      version: 18,
      character: {
        ...checkpoint.character,
        name: 'Smoke two',
        attributes: { prowess: 5, cunning: 1, resistance: 2 },
      },
      hp: 11,
      gold: '12',
      equipment: { weapon: 'weapon:prowess-resistance:1', armor: 'armor:prowess-resistance:1' },
      inventory: { [spare]: 2 },
      completedEncounterIds: checkpoint.world.encounters.map((encounter) => encounter.id),
    };
    delete legacy.shops;
    delete legacy.earlyBlackMarketWave;
    const source = JSON.stringify({
      version: 20,
      slots: [
        { id: '00000000-0000-4000-8000-000000000001', revision: 1, status: 'active', checkpoint: legacy },
      ],
    });
    await page.evaluate(({ prior, source }) => localStorage.setItem(prior, source), { prior, source });
    await page.reload();
    await resume('Smoke two');
    await readyWorld();
    await expect(page.getByLabel('Hero health')).toHaveText('11 / 11 HP');
    await expect(page.getByRole('button', { name: 'Visit General Store' })).toHaveCount(0);
    assert.equal((await snapshot(prefix))[key], undefined);
    await page.evaluate(() => {
      Math.random = () => 0;
    });
    await page.getByRole('button', { name: 'Find more monsters' }).click();
    await expect(page.getByLabel('Current wave')).toHaveText('Wave 2');
    const before = await readCheckpoint(page, key);
    assert.deepEqual(before.initialWorld, legacy.initialWorld);
    assert.equal(before.earlyBlackMarketWave, 2);
    assert.deepEqual(
      before.shops.map((shop) => shop.kind),
      ['general', 'traveling', 'black-market'],
    );
    const general = page.getByRole('button', { name: 'Visit General Store' });
    await general.click();
    await expect(page.getByLabel('Shop gold')).toHaveText('12 gold');
    await page.getByRole('button', { name: 'Buy for 6 gold' }).click();
    await expect(page.getByLabel('Shop gold')).toHaveText('6 gold');
    await expect(page.getByRole('button', { name: 'Sold out' })).toBeDisabled();
    await page.getByRole('button', { name: 'Sell', exact: true }).click();
    await page.getByRole('combobox', { name: 'Item to sell' }).selectOption(spare);
    await expect(page.getByLabel('Item preview')).toContainText('Restore 1 Health');
    await page.getByRole('button', { name: 'Sell for 4 gold' }).click();
    await expect(page.getByLabel('Shop gold')).toHaveText('10 gold');
    await page.getByRole('button', { name: 'Back to map' }).click();
    await readyWorld();
    const durable = await readCheckpoint(page, key);
    assert.deepEqual(durable.position, before.position);
    assert.equal(durable.inventory[spare], 1);
    assert.equal(durable.inventory[before.shops[0].offers[0].item], 1);
    assert.deepEqual(durable.shops[0].offers[0], { ...before.shops[0].offers[0], sold: true });
    await page.reload();
    await resume('Smoke two');
    await readyWorld();
    assert.deepEqual(await readCheckpoint(page, key), durable);
    assert.equal((await snapshot(prefix))[prior], source);
    await general.click();
    await expect(page.getByRole('button', { name: 'Sold out' })).toBeDisabled();
    await page.getByRole('button', { name: 'Back to map' }).click();
    return { roster: true, migratedGear: true, exercisedShops: true, persistedTrade: true };
  }
  async function exerciseConsumables() {
    const prefix = new URL(page.url()).pathname.includes('/acceptance/')
      ? 'simple-rpg.acceptance.save.'
      : 'simple-rpg.save.';
    const key = prefix + 'v22',
      prior = prefix + 'v21';
    const potion = 'health-potion:common:1';
    const legacy = {
      ...checkpoint,
      version: 19,
      character: {
        ...checkpoint.character,
        name: 'Smoke two',
        attributes: { prowess: 5, cunning: 1, resistance: 2 },
        skills: { combat: 5, subterfuge: 0, lore: 0 },
      },
      hp: 7,
      gold: '12',
      equipment: { weapon: 'weapon:prowess-resistance:1', armor: 'armor:prowess-resistance:1' },
      position: { x: 15, y: 14 },
      completedEncounterIds: ['slime-2', 'slime-3'],
    };
    for (const field of ['consumables', 'activeElixir', 'overextended', 'warriorCharge'])
      delete legacy[field];
    const source = JSON.stringify({
      version: 21,
      slots: [
        { id: '00000000-0000-4000-8000-000000000001', revision: 1, status: 'active', checkpoint: legacy },
      ],
    });
    await page.evaluate(({ prior, source }) => localStorage.setItem(prior, source), { prior, source });
    await page.reload();
    await resume('Smoke two');
    await expect(page.getByLabel('Hero health')).toHaveText('7 / 11 HP');
    assert.equal((await snapshot(prefix))[key], undefined);
    await steps(page, 'down');
    await attack(page, [...Array(12).fill(8), ...Array(4).fill(1)]);
    await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
    await expect(page.getByLabel('Hero health')).toHaveText('7 / 11 HP');
    await page.getByRole('button', { name: 'Back to clearing' }).click();
    await page.evaluate(() => {
      Math.random = () => 0;
    });
    await page.getByRole('button', { name: 'Find more monsters' }).click();
    await page.getByRole('button', { name: 'Visit General Store' }).click();
    await page.getByRole('combobox', { name: 'Offer' }).selectOption('item:0');
    await expect(page.getByLabel('Item preview')).toContainText('Restores up to 2 Health.');
    await page.getByRole('button', { name: 'Buy for 3 gold' }).click();
    await expect(page.getByRole('button', { name: 'Sold out' })).toBeDisabled();
    await page.getByRole('button', { name: 'Back to map' }).click();
    assert.equal((await readCheckpoint(page, key)).consumables[potion], 3);
    await page.getByText('Items', { exact: true }).click();
    const use = page.getByRole('button', { name: 'Use item' });
    await use.click();
    await expect(page.getByLabel('Hero health')).toHaveText('9 / 11 HP');
    await use.click();
    await expect(page.getByLabel('Hero health')).toHaveText('11 / 11 HP');
    await expect(use).toBeDisabled();
    const durable = await readCheckpoint(page, key);
    assert.equal(durable.consumables[potion], 1);
    assert.equal(durable.shops.find((shop) => shop.kind === 'general').consumableOffers[0].sold, true);
    await page.reload();
    await resume('Smoke two');
    await expect(page.getByLabel('Hero health')).toHaveText('11 / 11 HP');
    assert.deepEqual(await readCheckpoint(page, key), durable);
    assert.equal((await snapshot(prefix))[prior], source);
    await page.waitForLoadState('networkidle');
    return { roster: true, migratedGear: true, retainedDamage: true, verifiedConsumablePurchaseAndUse: true };
  }
  async function exerciseMapFeatures() {
    const prefix = new URL(page.url()).pathname.includes('/acceptance/')
      ? 'simple-rpg.acceptance.save.'
      : 'simple-rpg.save.';
    const key = prefix + 'v23',
      prior = prefix + 'v22';
    const legacy = {
      ...checkpoint,
      version: 20,
      earlyBlackMarketWave: 2,
      character: {
        ...checkpoint.character,
        name: 'Smoke two',
        attributes: { prowess: 5, cunning: 1, resistance: 2 },
        skills: { combat: 5, subterfuge: 0, lore: 0 },
      },
      hp: 11,
      gold: '12',
      equipment: { weapon: 'weapon:prowess-resistance:1', armor: 'armor:prowess-resistance:1' },
      completedEncounterIds: checkpoint.world.encounters.map(({ id }) => id),
    };
    const source = JSON.stringify({
      version: 22,
      slots: [
        { id: '00000000-0000-4000-8000-000000000001', revision: 1, status: 'active', checkpoint: legacy },
      ],
    });
    await page.evaluate(({ prior, source }) => localStorage.setItem(prior, source), { prior, source });
    await page.reload();
    await resume('Smoke two');
    await expect(page.getByLabel('Hero health')).toHaveText('11 / 11 HP');
    assert.equal((await snapshot(prefix))[key], undefined);
    await page.evaluate(() => {
      Math.random = () => 0;
    });
    await page.getByRole('button', { name: 'Find more monsters' }).click();
    await expect(page.getByLabel('Current wave')).toHaveText('Wave 2');
    const before = await readCheckpoint(page, key);
    assert.equal(before.world.features.trap.kind, 'chest');
    assert.equal(before.mapFeatures.chestOpened, false);
    await page.waitForLoadState('networkidle');
    // Position the smoke fixture at the generated chest. Route traversal is covered by Playwright.
    await page.evaluate((key) => {
      const roster = JSON.parse(localStorage.getItem(key));
      const checkpoint = roster.slots[0].checkpoint;
      checkpoint.position = checkpoint.world.features.chest.position;
      localStorage.setItem(key, JSON.stringify(roster));
    }, key);
    await page.reload();
    await resume('Smoke two');
    const openChest = page.getByRole('button', { name: 'Open chest' });
    await openChest.click();
    await expect(page.getByRole('status', { name: 'Map result' })).toContainText(/Trap \(Tier 1\).*Found/);
    const after = await readCheckpoint(page, key);
    assert.equal(after.mapFeatures.chestOpened, true);
    assert.equal(after.mapFeatures.trapSpent, true);
    assert.deepEqual(after.progression, before.progression);
    assert.equal(after.gold, before.gold);
    await page.reload();
    await resume('Smoke two');
    await expect(openChest).toHaveCount(0);
    assert.deepEqual(await readCheckpoint(page, key), after);
    assert.equal((await snapshot(prefix))[prior], source);
    await page.waitForLoadState('networkidle');
    return {
      roster: true,
      migratedGear: true,
      verifiedChestAndTrap: true,
      expectedHealth: `${after.hp} / 11 HP`,
    };
  }
  async function exerciseSkillRespec() {
    const prefix = new URL(page.url()).pathname.includes('/acceptance/')
      ? 'simple-rpg.acceptance.save.'
      : 'simple-rpg.save.';
    const key = prefix + 'v24',
      prior = prefix + 'v23';
    const world = {
      ...checkpoint.world,
      encounters: checkpoint.world.encounters.map((monster, index) => ({
        ...monster,
        position: { x: 4 + index, y: 3 },
      })),
    };
    const legacy = {
      ...checkpoint,
      character: { ...checkpoint.character, name: 'Smoke two' },
      initialWorld: world,
      world,
      hp: 4,
      gold: '17',
      progression: { ...checkpoint.progression, level: 2, xp: 6 },
      equipment: { weapon: 'weapon:prowess-resistance:1', armor: null },
    };
    const source = JSON.stringify({
      version: 23,
      slots: [
        { id: '00000000-0000-4000-8000-000000000001', revision: 1, status: 'active', checkpoint: legacy },
      ],
    });
    await page.evaluate(({ prior, source }) => localStorage.setItem(prior, source), { prior, source });
    await page.reload();
    await page.getByRole('button', { name: 'Choose Skills' }).click();
    assert.equal((await snapshot(prefix))[key], undefined);
    for (const [skill, points] of [
      ['melee', 5],
      ['ranged', 5],
      ['defense', 2],
    ]) {
      for (let count = 0; count < points; count++)
        await page.getByRole('button', { name: 'Increase ' + skill }).click();
    }
    await page.getByRole('button', { name: 'Review character' }).click();
    await page.getByRole('button', { name: 'Save Skills' }).click();
    await expect(page.getByLabel('Hero health')).toHaveText('4 / 7 HP');
    await page.getByText('Character', { exact: true }).click();
    await expect(page.getByLabel('Character progression')).toContainText('2 points available');
    const converted = await readCheckpoint(page, key);
    assert.equal(converted.equipment.weapon, 'weapon:melee:prowess-resistance:1');
    assert.equal(converted.gold, '17');
    assert.equal((await snapshot(prefix))[prior], source);
    const ranged = 'weapon:ranged:prowess-resistance:1';
    await page.evaluate(
      ({ key, ranged }) => {
        const roster = JSON.parse(localStorage.getItem(key));
        roster.slots[0].checkpoint.inventory[ranged] = 1;
        localStorage.setItem(key, JSON.stringify(roster));
      },
      { key, ranged },
    );
    await page.reload();
    await resume('Smoke two');
    await page.getByText('Character', { exact: true }).click();
    await page.getByRole('combobox', { name: 'Weapon setup' }).selectOption(ranged);
    await page.getByRole('button', { name: 'Apply equipment' }).click();
    await expect(page.getByLabel('Combat pools')).toHaveText('Ranged 9d10 · Defense 5d10');
    await steps(page, 'right');
    await expect(page.getByRole('button', { name: 'Ranged', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Momentum', exact: true })).toBeDisabled();
    await page.reload();
    await resume('Smoke two');
    assert.equal((await readCheckpoint(page, key)).equipment.weapon, ranged);
    return {
      roster: true,
      migratedGear: true,
      verifiedSkillRespec: true,
      verifiedWeaponType: true,
      expectedHealth: '4 / 7 HP',
    };
  }
  async function exerciseMonsterRarity() {
    const prefix = new URL(page.url()).pathname.includes('/acceptance/')
      ? 'simple-rpg.acceptance.save.'
      : 'simple-rpg.save.';
    const key = prefix + 'v25',
      prior = prefix + 'v24';
    const world = previousWorld(currentCheckpoint.world);
    const species = ['slime', 'thug', 'warg'];
    const legacy = {
      ...currentCheckpoint,
      version: 22,
      wave: 2,
      waveRules: 'bestiary',
      earlyBlackMarketWave: 4,
      hp: 4,
      world: {
        ...world,
        encounters: world.encounters.map((encounter, index) => ({ ...encounter, species: species[index] })),
      },
      initialWorld: world,
      completedEncounterIds: world.encounters.map(({ id }) => id),
      character: {
        ...currentCheckpoint.character,
        name: 'Smoke two',
        attributes: { prowess: 5, cunning: 1, resistance: 2 },
        skills: {
          ...currentCheckpoint.character.skills,
          melee: 5,
          magic: 0,
          defense: 5,
          detection: 0,
          evasion: 0,
          medicine: 0,
          arcana: 0,
          speed: 2,
        },
      },
      equipment: { weapon: 'weapon:melee:prowess:1', armor: null },
    };
    const source = JSON.stringify({
      version: 24,
      slots: [
        { id: '00000000-0000-4000-8000-000000000001', revision: 1, status: 'active', checkpoint: legacy },
      ],
    });
    await page.evaluate(({ prior, source }) => localStorage.setItem(prior, source), { prior, source });
    await page.reload();
    await resume('Smoke two');
    await expect(page.getByLabel('Current wave')).toHaveText('Wave 2');
    await expect(page.getByRole('button', { name: 'Choose Skills' })).toHaveCount(0);
    assert.equal((await snapshot(prefix))[key], undefined);
    await page.evaluate(() => {
      Math.random = () => 0;
    });
    await page.getByRole('button', { name: 'Find more monsters' }).click();
    await expect(page.getByLabel('Current wave')).toHaveText('Wave 3');
    const next = await readCheckpoint(page, key);
    assert.equal(next.waveRules, 'rarity');
    const rare = next.world.encounters.find((entry) => entry.rarity === 'rare');
    assert.ok(rare, 'Generated wave should include a Rare monster');
    assert.equal(rare.affixes.length, 1);
    await page.reload();
    await resume('Smoke two');
    assert.deepEqual(await readCheckpoint(page, key), next);
    await walkToEncounter(page, rare.species, key);
    await expect(page.getByLabel('Monster rarity')).toHaveText('Rare');
    await expect(page.getByLabel('Monster affixes')).toContainText('Swift');
    await attack(page, [...Array(12).fill(8), ...Array(BESTIARY[rare.species].defense).fill(1)]);
    await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
    const won = await readCheckpoint(page, key);
    assert.ok(won.completedEncounterIds.includes(rare.id));
    assert.equal(
      Object.values(won.inventory).reduce((total, count) => total + count, 0),
      1,
    );
    assert.equal(won.progression.xp, 2);
    assert.equal((await snapshot(prefix))[prior], source);
    return {
      roster: true,
      verifiedMonsterRarity: true,
      verifiedGuaranteedGear: true,
      verifiedOldWaveMigration: true,
      expectedHealth: '4 / 9 HP',
    };
  }
  async function exerciseBossPilot() {
    const prefix = new URL(page.url()).pathname.includes('/acceptance/')
      ? 'simple-rpg.acceptance.save.'
      : 'simple-rpg.save.';
    const key = prefix + 'v26';
    const geometry = fixtureGeometry(24, 24);
    const bossRoom = {
      bossId: 'dire-boar',
      entrance: { x: 10, y: 12 },
      bossPosition: { x: 12, y: 12 },
      footprint: Array.from({ length: 9 }, (_, index) => ({
        x: 11 + (index % 3),
        y: 11 + Math.floor(index / 3),
      })),
    };
    const tiles = geometry.tiles.map((row, y) =>
      [...row]
        .map((tile, x) => {
          if (x < 10 || x > 14 || y < 10 || y > 14) return tile;
          return (x === 10 && y === 12) || bossRoom.footprint.some((cell) => cell.x === x && cell.y === y)
            ? '0'
            : '4';
        })
        .join(''),
    );
    const encounters = [
      { id: 'monster-1', species: 'slime', rarity: 'common', affixes: [], position: { x: 9, y: 11 } },
      {
        id: 'monster-2',
        species: 'pudding',
        rarity: 'epic',
        affixes: ['swift', 'guarded'],
        position: { x: 5, y: 4 },
      },
      {
        id: 'monster-3',
        species: 'raider',
        rarity: 'epic',
        affixes: ['swift', 'guarded'],
        position: { x: 6, y: 4 },
      },
    ];
    const order = [...BIOME_IDS.filter((biome) => biome !== 'forest'), 'forest'];
    const fixture = {
      ...currentCheckpoint,
      wave: 7,
      waveRules: 'rarity',
      hp: 9,
      position: { x: 9, y: 12 },
      biomeRotation: { order, index: 7, blockStartWave: 5 },
      world: { ...geometry, tiles, encounters, bossRoom },
      completedEncounterIds: ['monster-2', 'monster-3'],
      equipment: { weapon: 'weapon:melee:prowess:3', armor: null },
      character: {
        ...currentCheckpoint.character,
        name: 'Smoke two',
        attributes: { prowess: 5, cunning: 1, resistance: 2 },
        skills: { ...currentCheckpoint.character.skills, melee: 5, evasion: 0 },
      },
    };
    const raw = JSON.stringify({
      version: 26,
      slots: [
        { id: '00000000-0000-4000-8000-000000000001', status: 'active', revision: 1, checkpoint: fixture },
      ],
    });
    await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key, raw });
    await page.reload();
    await resume('Smoke two');
    const status = page.getByLabel('Boss room status');
    await expect(status).toContainText('Boss room sealed');
    await steps(page, 'right');
    await expect(page.getByLabel('Position')).toHaveText('9, 12');
    await steps(page, 'up');
    await attack(page, [...Array(16).fill(8), ...Array(4).fill(1)]);
    await page.getByRole('button', { name: /^(Back to clearing|Return to map)$/ }).click();
    await expect(status).toContainText('Boss room unlocked');
    await expect(page.getByRole('button', { name: /^Find (more monsters|in next biome)$/ })).toHaveCount(0);
    await steps(page, 'right', 3);
    await expect(page.getByRole('heading', { name: 'Dire Boar' })).toBeVisible();
    const polishedCombat = (await page.locator('.combat-stats').count()) > 0;
    await attack(page, Array(34).fill(1));
    await expect(page.getByLabel('Next boss action')).toContainText('Wind-up');
    if (polishedCombat) {
      await setCombatFaces(page, Array(22).fill(1));
      await page.getByRole('button', { name: 'Momentum', exact: true }).tap();
      const momentum = page
        .getByRole('group', { name: 'Hero effects' })
        .getByRole('button', { name: 'Momentum ×1' });
      await momentum.tap();
      await expect(momentum).toHaveAttribute('aria-expanded', 'true');
    } else await attack(page, Array(22).fill(1));
    await expect(page.getByLabel('Next boss action')).toContainText('Charge');
    const before = await readCheckpoint(page, key);
    await attack(page, [...Array(16).fill(8), ...Array(40).fill(1)]);
    await attack(page, [...Array(16).fill(8), ...Array(20).fill(1)]);
    await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
    if (polishedCombat) await expect(page.locator('#screen .description .rarity-epic')).toHaveText('Epic');
    await expect(page.getByRole('status', { name: 'Save status' })).toContainText('Adventure saved');
    const after = await readCheckpoint(page, key);
    assert.equal(after.completedEncounterIds.at(-1), 'boss');
    assert.deepEqual({ level: after.progression.level, xp: after.progression.xp }, { level: 2, xp: 7 });
    const added = Object.entries(after.inventory).filter(
      ([id, count]) => count > (before.inventory[id] ?? 0),
    );
    assert.equal(added.length, 1);
    assert.ok(added[0][0].includes(':epic:'));
    await page.reload();
    await resume('Smoke two');
    await expect(status).toContainText('Dire Boar defeated');
    const find = page.getByRole('button', { name: /^Find (more monsters|in next biome)$/ });
    await expect(find).toBeEnabled();
    if (polishedCombat) await expect(find).toHaveText('Find in next biome');
    return {
      roster: true,
      verifiedBossRoom: true,
      verifiedBossCharge: true,
      verifiedEpicBossAward: true,
      ...(polishedCombat
        ? { verifiedStatusChit: true, verifiedRewardRarity: true, verifiedNextBiomeLabel: true }
        : {}),
      expectedHealth: '9 / 13 HP',
    };
  }
  async function exercise() {
    const currentEdition = await page.locator('.edition').textContent();
    if (
      [
        'ITERATION 29',
        'ITERATION 30',
        'ITERATION 31',
        'ITERATION 32',
        'ITERATION 33',
        'ITERATION 34',
      ].includes(currentEdition)
    )
      return exerciseBossPilot();
    if (currentEdition === 'ITERATION 28') return exerciseMonsterRarity();
    if (currentEdition === 'ITERATION 27') return exerciseSkillRespec();
    if (currentEdition === 'ITERATION 26') return exerciseMapFeatures();
    if (currentEdition === 'ITERATION 25') return exerciseConsumables();
    if (currentEdition === 'ITERATION 24') return exerciseShops();
    if (currentEdition === 'ITERATION 23') return exerciseAffixGear();
    if (currentEdition === 'ITERATION 22') return exerciseAttributeGear();
    if (currentEdition === 'ITERATION 21') return exerciseBiomes(true);
    if (currentEdition === 'ITERATION 20') return exerciseBiomes();
    if ((await page.locator('.edition').textContent()) === 'ITERATION 19') return exerciseForest();
    const roster = (await page.getByRole('button', { name: 'New Character', exact: true }).count()) > 0;
    if (roster) await expect(page.getByLabel('Roster capacity')).toHaveText('0 / 10 slots');
    else await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled();
    await begin('Smoke one');
    if (!roster) {
      await page.reload();
      await resume('Smoke one');
      await expect(page.getByLabel('Hero health')).toHaveText('5 / 5 HP');
      return { roster: false };
    }
    await steps(page, 'right');
    await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
    await page.getByRole('button', { name: 'Return to characters', exact: true }).click();
    await begin('Smoke two', true);
    await page.getByRole('button', { name: 'Move down', exact: true }).click();
    await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
    await page.getByRole('button', { name: 'Return to characters', exact: true }).click();
    await expect(page.getByLabel('Roster capacity')).toHaveText('2 / 10 slots');
    await resume('Smoke one');
    await expect(page.getByLabel('Position')).toHaveText('4, 3');
    await expect(page.getByLabel('Hero health')).toHaveText('5 / 5 HP');
    await page.reload();
    await resume('Smoke two');
    await expect(page.getByLabel('Position')).toHaveText('3, 4');
    await expect(page.getByLabel('Hero health')).toHaveText('7 / 7 HP');
    const edition = await page.locator('.edition').textContent();
    const hasMonsterSprites = edition === 'ITERATION 18';
    const hasClassSprites = edition === 'ITERATION 17' || hasMonsterSprites;
    const hasBestiary = edition === 'ITERATION 16' || hasClassSprites;
    if (hasClassSprites) {
      const dimensions = await page.evaluate(async () =>
        Promise.all(
          ['warrior', 'wizard', 'rogue', 'cleric'].flatMap((classId) =>
            [classId, `${classId}-battle`].map(async (file) => {
              const image = new Image();
              image.src = `./sprites/classes/${file}.png`;
              await image.decode();
              return [image.naturalWidth, image.naturalHeight];
            }),
          ),
        ),
      );
      assert.deepEqual(
        dimensions,
        Array.from({ length: 4 }, () => [
          [64, 32],
          [32, 32],
        ]).flat(),
      );
    }
    if (hasMonsterSprites) {
      const dimensions = await page.evaluate(
        async (ids) =>
          Promise.all(
            ids.flatMap((id) =>
              ['map', 'battle'].map(async (view) => {
                const image = new Image();
                image.src = `./sprites/monsters/${id}-${view}.png`;
                await image.decode();
                return [image.naturalWidth, image.naturalHeight];
              }),
            ),
          ),
        Object.keys(BESTIARY),
      );
      assert.deepEqual(
        dimensions,
        Array.from({ length: Object.keys(BESTIARY).length }, () => [
          [16, 16],
          [40, 40],
        ]).flat(),
      );
    }
    const hasEquipment = edition === 'ITERATION 15' || hasBestiary;
    const slimeName = hasBestiary ? 'Slime' : 'Meadow slime';
    const enemyHealthLabel = hasBestiary ? 'Enemy health' : 'Slime health';
    const hasCumulativeXp = edition === 'ITERATION 14' || hasEquipment;
    const hasClassResources = edition === 'ITERATION 13' || hasCumulativeXp;
    const hasCleric = edition === 'ITERATION 12' || hasClassResources;
    const hasNewClassActions = edition === 'ITERATION 11' || hasCleric;
    const hasRogue = edition === 'ITERATION 10' || hasNewClassActions;
    const hasInitiative = edition === 'ITERATION 09' || hasRogue;
    if (
      [
        'ITERATION 06',
        'ITERATION 07',
        'ITERATION 08',
        'ITERATION 09',
        'ITERATION 10',
        'ITERATION 11',
        'ITERATION 12',
        'ITERATION 13',
        'ITERATION 14',
        'ITERATION 15',
        'ITERATION 16',
        'ITERATION 17',
        'ITERATION 18',
      ].includes(edition)
    ) {
      await page.getByRole('button', { name: 'Return to characters', exact: true }).click();
      await begin('Smoke progression', true, 0);
      await steps(page, 'right');
      const openingHealth = await page.getByLabel(enemyHealthLabel).innerText();
      const tuned = hasBestiary && openingHealth === '4 / 4 HP';
      const slimeHealth = tuned ? 4 : 3;
      const enemyDefenseMisses = Array(slimeHealth).fill(1);
      if (hasNewClassActions) {
        await expect(page.getByLabel('Momentum stacks')).toHaveText('Momentum stacks · 0');
        await setCombatFaces(page, Array(11).fill(1));
        await page.getByRole('button', { name: 'Momentum', exact: true }).tap();
        await expect(page.getByLabel('Momentum stacks')).toHaveText('Momentum stacks · 1');
        await expect(page.getByLabel('Battle Melee and Defense')).toHaveText('Melee 11d10 · Defense 8d10');
      }
      await attack(page, [...Array(hasNewClassActions ? 11 : 10).fill(8), ...enemyDefenseMisses]);
      await expect(page.locator('#screen')).toContainText('+1 XP.');
      if (edition !== 'ITERATION 06') {
        const back = page.getByRole('button', { name: 'Back to clearing', exact: true });
        for (let remaining = 2; remaining > 0; remaining--) {
          await back.click();
          await steps(page, 'right');
          await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
          await steps(page, 'right');
          await attack(page, [...Array(10).fill(8), ...enemyDefenseMisses]);
        }
        await back.click();
        await page.evaluate(() => {
          Math.random = () => 0;
        });
        await page
          .getByRole('button', { name: hasBestiary ? 'Find more monsters' : 'Find more slimes', exact: true })
          .click();
        await expect(page.locator('header').getByLabel('Current wave', { exact: true })).toHaveText('Wave 2');
        await steps(page, hasBestiary ? 'left' : 'right');
        await expect(page.getByLabel(enemyHealthLabel)).toHaveText(
          hasBestiary && !tuned ? '3 / 3 HP' : '4 / 4 HP',
        );
        if (hasBestiary) await expect(page.getByRole('heading', { name: 'Thug', exact: true })).toBeVisible();
        if (edition === 'ITERATION 08' || hasInitiative)
          await expect(page.getByRole('button', { name: 'Melee', exact: true })).toBeVisible();
        await attack(page, [...Array(10).fill(8), ...Array(hasBestiary ? slimeHealth : 4).fill(1)]);
        await expect(page.locator('#screen')).toContainText(hasBestiary ? '+1 XP.' : '+2 XP.');
        if (hasBestiary) {
          await back.click();
          await steps(page, 'right');
          await expect(page.getByRole('heading', { name: 'Warg', exact: true })).toBeVisible();
          await attack(page, [...Array(10).fill(8), ...enemyDefenseMisses]);
          await expect(page.locator('#screen')).toContainText('+1 XP.');
        }
        await page.reload();
        await resume('Smoke progression');
        await expect(page.locator('header').getByLabel('Current wave', { exact: true })).toHaveText('Wave 2');
        if (hasBestiary) {
          await page.getByText('Monsters', { exact: true }).click();
          await expect(page.locator('[data-wave-monsters] li')).toHaveText([
            'Thug · Easy · (4, 3) · Defeated',
            'Warg · Easy · (6, 3) · Defeated',
            'Slime · Easy · (7, 3)',
          ]);
        }
        await page.getByText('Character', { exact: true }).click();
        const progression = hasCumulativeXp
          ? 'Level 2 · 5 / 15 total XP · 1 point available'
          : 'Level 2 · 0 / 5 XP · 1 point available';
        await expect(page.getByLabel('Character progression')).toContainText(progression);
        const checks = {
          roster: true,
          independentPlaythroughs: 2,
          persistedVictoryXp: true,
          persistedWave: 2,
          ...(hasBestiary ? { verifiedBestiary: true } : {}),
          ...(hasClassSprites ? { verifiedClassSpriteFiles: true } : {}),
          ...(hasMonsterSprites ? { verifiedMonsterSpriteFiles: true } : {}),
          ...(hasCumulativeXp ? { verifiedCumulativeXp: true } : {}),
        };
        if (edition !== 'ITERATION 08' && !hasInitiative) return checks;
        await page.getByRole('button', { name: 'Return to characters', exact: true }).click();
        if (hasClassResources) {
          await begin('Smoke Execute', false, 0);
          await steps(page, 'right');
          for (let i = 0; i < slimeHealth + 1; i++) await attack(page, Array(12 + slimeHealth).fill(1));
          await expect(page.getByLabel('Resources', { exact: true })).toHaveText(
            `${slimeHealth + 1} / 5 Resources`,
          );
          await page.getByRole('button', { name: 'Execute', exact: true }).tap();
          await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
          await expect(page.getByRole('status', { name: 'Combat result' })).toContainText(
            'Execute: Target defeated.',
          );
          await page.getByRole('button', { name: 'Return to characters', exact: true }).click();
        }
        await begin('Smoke Wizard', false, 0, 'wizard');
        if (hasInitiative) {
          await steps(page, 'right', 1, [1, 1, 1, 1, 1, 1, 8, 1, 1]);
          const order = page.getByRole('list', { name: 'Turn Order', exact: true }).getByRole('listitem');
          await expect(order).toHaveText([`${slimeName} · 1 success`, 'You · 0 successes']);
          await expect(page.getByLabel('Hero health')).toHaveText('5 / 5 HP');
          await setCombatFaces(page, [8, 1, 1, 1, 1, 1, 1]);
          await page.getByRole('button', { name: 'Run', exact: true }).tap();
          await expect(page.getByLabel('Hero health')).toHaveText('4 / 5 HP');
          await steps(page, 'right', 1, [8, 1, 1, 1, 1, 1, 1, 1, 1]);
          await expect(order.first()).toHaveText('You · 1 success');
        } else await steps(page, 'right');
        await expect(page.getByRole('button', { name: 'Magic', exact: true })).toBeVisible();
        await expect(page.locator('.combat-result')).toHaveText(`Magic 4d10 vs ${slimeHealth}d10 defense.`);
        await attack(page, [8, 8, 8, tuned ? 8 : 1, ...enemyDefenseMisses]);
        await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
        if (hasNewClassActions) {
          await back.click();
          await steps(page, 'right', 2);
          await expect(page.getByLabel('Nuke damage', { exact: true })).toHaveText(
            hasClassResources ? 'Nuke · 4 base damage' : 'Nuke · 4 damage',
          );
          if (hasClassResources) {
            await page.getByRole('spinbutton', { name: 'Resources to reserve' }).fill('2');
            await setCombatFaces(page, [8, 8, 1, 1, 1, 1, 1]);
            await page.getByRole('button', { name: 'Study', exact: true }).tap();
            await expect(page.getByLabel('Shield reservation')).toHaveText(
              'Shield · 2 reserved · blocks up to 2 damage per hit',
            );
            await expect(page.getByLabel('Resources', { exact: true })).toHaveText('3 / 5 Resources');
            await expect(page.getByLabel('Hero health')).toHaveText('5 / 5 HP');
            const release = page.getByRole('button', { name: 'Release Shield', exact: true });
            await expect(release).toBeEnabled();
            await setCombatFaces(page, Array(7).fill(1));
            await release.tap();
            await expect(page.getByLabel('Resources', { exact: true })).toHaveText('5 / 5 Resources');
          }
          const nuke = page.getByRole('button', { name: 'Nuke', exact: true });
          const combatResult = page.getByRole('status', { name: 'Combat result' });
          if (hasClassResources) {
            await setCombatFaces(page, [8, 8, ...Array(slimeHealth - 2 + 7).fill(1)]);
            await nuke.tap();
            await expect(combatResult).toContainText('Nuke: 2 damage. Slime blocked 2 of 4.');
            await expect(page.getByLabel(enemyHealthLabel)).toHaveText(
              `${slimeHealth - 2} / ${slimeHealth} HP`,
            );
            await setCombatFaces(page, enemyDefenseMisses);
          }
          await nuke.tap();
          await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
          await expect(combatResult).toContainText(
            hasClassResources ? 'Nuke: 4 damage. Slime blocked 0 of 4.' : 'Nuke: 4 direct damage.',
          );
        }
        const verifiedClasses = ['Warrior', 'Wizard'];
        if (hasRogue) {
          await page.getByRole('button', { name: 'Return to characters', exact: true }).click();
          await begin('Smoke Rogue', false, 0, 'rogue');
          await steps(page, 'right');
          const exploit = page.getByRole('button', { name: 'Exploit', exact: true });
          if (hasClassResources) {
            await expect(page.getByLabel('Resources', { exact: true })).toHaveText('1 / 5 Resources');
            await expect(page.getByRole('button', { name: 'Prepare', exact: true })).toBeEnabled();
            await expect(exploit).toBeDisabled();
            for (let i = 0; i < slimeHealth - 1; i++) await attack(page, Array(12 + slimeHealth).fill(1));
            await expect(page.getByLabel('Exploit stacks')).toHaveText(`Exploit stacks · ${slimeHealth - 1}`);
            await exploit.tap();
            await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
            await expect(page.getByRole('status', { name: 'Combat result' })).toContainText(
              `Exploit: ${slimeHealth} direct damage.`,
            );
            await page.reload();
            await resume('Smoke Rogue');
            await expect(page.getByLabel('Resources', { exact: true })).toHaveText(
              `${slimeHealth} / 5 Resources`,
            );
          } else {
            await expect(exploit).toBeEnabled();
            await setCombatFaces(page, [8, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
            await exploit.tap();
            await expect(page.getByLabel('Exploit stacks')).toHaveText('Exploit stacks · 2');
            await attack(page, [8, 1, 1, 1, 1, 1, 1, 1]);
            await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
            await expect(page.getByRole('status', { name: 'Combat result' })).toContainText(
              '3 damage (1 base + 2 Exploit)',
            );
          }
          verifiedClasses.push('Rogue');
        }
        if (hasCleric) {
          await page.getByRole('button', { name: 'Return to characters', exact: true }).click();
          await begin('Smoke Cleric', false, 0, 'cleric');
          const resources = page.getByLabel('Resources', { exact: true });
          await expect(resources).toHaveText('3 / 5 Resources');
          await steps(page, 'right');
          for (const current of tuned ? [2, 1, 0] : [2, 1]) {
            await setCombatFaces(page, Array(10).fill(1));
            await page.getByRole('button', { name: 'Heal', exact: true }).tap();
            await expect(resources).toHaveText(`${current} / 5 Resources`);
          }
          await setCombatFaces(page, tuned ? [10, 8, 8, 8] : [8, 8, 8]);
          await page.getByRole('button', { name: 'Smite', exact: true }).tap();
          await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
          await expect(resources).toHaveText(tuned ? '1 / 5 Resources' : '2 / 5 Resources');
          await page.reload();
          await resume('Smoke Cleric');
          await expect(resources).toHaveText(tuned ? '1 / 5 Resources' : '2 / 5 Resources');
          verifiedClasses.push('Cleric');
        }
        if (hasEquipment) {
          await page.getByRole('button', { name: 'Return to characters', exact: true }).click();
          await begin('Smoke Stealth', false, 0, 'rogue');
          await steps(page, 'right', 1, [1, 1, 1, 1, 1, 1, 8, 8, 1]);
          const order = page.getByRole('list', { name: 'Turn Order' }).getByRole('listitem');
          await expect(order).toHaveText([`${slimeName} · 2 successes`, 'You · 0 successes']);
          const opening = page.getByRole('button', { name: 'Opening Prepare', exact: true });
          const combatResult = page.getByRole('status', { name: 'Combat result' });
          await expect(opening).toHaveAccessibleDescription(
            /slime would act first.*slime acts on a Stealth tie/i,
          );
          await opening.tap();
          await expect(combatResult).toHaveText(/^Opening Prepare:/);
          await expect(order).toHaveText([`${slimeName} · 2 successes`, 'You · 1 success']);
          await expect(page.getByLabel('Resources', { exact: true })).toHaveText('0 / 5 Resources');
          await expect(page.getByLabel('Stealth', { exact: true })).toHaveText('Stealth active');
          await expect(opening).toHaveCount(0);
          await attack(page, [8, 1, 1, 1, 1, 1, 8, 8, 8, tuned ? 8 : 1, 1, ...enemyDefenseMisses]);
          await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
          await expect(combatResult).toHaveText(/^Turn 1\. Stealth:.*slime skips its action/i);
          await page.getByRole('button', { name: 'Return to characters', exact: true }).click();
          await begin('Smoke equipment', false, 0);
          await page.getByText('Character', { exact: true }).click();
          const weapon = page.getByRole('combobox', { name: 'Weapon setup', exact: true });
          const armor = page.getByRole('combobox', { name: 'Armor', exact: true });
          const apply = page.getByRole('button', { name: 'Apply equipment', exact: true });
          await expect(apply).toBeDisabled();
          await expect(weapon.getByRole('option', { name: /Tier 2 Weapon 1.*Wave 4/ })).toBeDisabled();
          await weapon.selectOption('t1-weapon-1');
          await armor.selectOption('t1-armor-1');
          await expect(page.getByRole('status', { name: 'Equipment preview' })).toHaveText(
            'Melee 6d10 · Defense 4d10 · Initiative 7d10',
          );
          await expect(page.getByLabel('Combat pools')).toHaveText('Melee 5d10 · Defense 4d10');
          await apply.tap();
          await expect(page.getByRole('status', { name: 'Save status' })).toHaveText('Equipment saved.');
          await page.reload();
          await resume('Smoke equipment');
          await page.getByText('Character', { exact: true }).click();
          await expect(page.getByLabel('Equipped weapon')).toHaveText('Tier 1 Weapon 1');
          await expect(page.getByLabel('Equipped armor')).toHaveText('Tier 1 Armor 1');
          await steps(page, 'right');
          await expect(page.locator('.combat-result')).toHaveText(`Melee 6d10 vs ${slimeHealth}d10 defense.`);
        }
        return {
          ...checks,
          verifiedClasses,
          ...(hasEquipment ? { verifiedEquipment: true, verifiedRogueStealth: true } : {}),
          ...(hasInitiative ? { verifiedTurnOrder: true } : {}),
          ...(hasRogue ? { verifiedExploit: true } : {}),
          ...(hasNewClassActions ? { verifiedMomentum: true, verifiedNuke: true } : {}),
          ...(hasCleric ? { verifiedClericResources: true } : {}),
          ...(hasClassResources ? { verifiedClassResources: true } : {}),
        };
      }
      await page.reload();
      await resume('Smoke progression');
      await page.getByText('Character', { exact: true }).click();
      await expect(page.getByLabel('Character progression')).toContainText('1 / 5 XP');
      return { roster: true, independentPlaythroughs: 2, persistedVictoryXp: true };
    }
    return { roster: true, independentPlaythroughs: 2 };
  }
  const mainEdition = await open(root, expectedMainScript);
  assert.ok(
    [
      'ITERATION 04',
      'ITERATION 05',
      'ITERATION 06',
      'ITERATION 07',
      'ITERATION 08',
      'ITERATION 09',
      'ITERATION 10',
      'ITERATION 11',
      'ITERATION 12',
      'ITERATION 13',
      'ITERATION 14',
      'ITERATION 15',
      'ITERATION 16',
      'ITERATION 17',
      'ITERATION 18',
      'ITERATION 19',
      'ITERATION 20',
      'ITERATION 21',
      'ITERATION 22',
      'ITERATION 23',
      'ITERATION 24',
      'ITERATION 25',
      'ITERATION 26',
      'ITERATION 27',
      'ITERATION 28',
      'ITERATION 29',
      'ITERATION 30',
      'ITERATION 31',
      'ITERATION 32',
      'ITERATION 33',
      'ITERATION 34',
    ].includes(mainEdition),
    `Unexpected main edition: ${mainEdition}`,
  );
  const mainChecks = await exercise();
  const mainSaves = await snapshot('simple-rpg.save.');
  const acceptance = new URL('acceptance/', root);
  const acceptanceEdition = await open(acceptance);
  assert.ok(
    ['ITERATION 29', 'ITERATION 30', 'ITERATION 31', 'ITERATION 32', 'ITERATION 33', 'ITERATION 34'].includes(
      acceptanceEdition,
    ),
    `Unexpected Acceptance edition: ${acceptanceEdition}`,
  );
  const acceptanceChecks = await exercise();
  assert.deepEqual(await snapshot('simple-rpg.save.'), mainSaves, 'Acceptance changed main saves');
  const acceptanceSaves = await snapshot('simple-rpg.acceptance.save.');
  assert.ok(Object.keys(acceptanceSaves).length > 0, 'No acceptance save');
  await open(root);
  await resume(mainChecks.roster ? 'Smoke two' : 'Smoke one');
  if (mainChecks.migratedGear)
    await expect(page.locator('#canvas')).toHaveAttribute('aria-description', /^World columns/);
  await expect(page.getByLabel('Hero health')).toHaveText(
    mainChecks.expectedHealth ??
      (mainChecks.migratedGear ? '11 / 11 HP' : mainChecks.roster ? '7 / 7 HP' : '5 / 5 HP'),
  );
  assert.deepEqual(
    await snapshot('simple-rpg.acceptance.save.'),
    acceptanceSaves,
    'Main changed acceptance saves',
  );
  assert.deepEqual(failures, [], 'Runtime or asset errors');
  console.log(
    JSON.stringify(
      {
        main: root.href,
        mainEdition,
        mainChecks,
        acceptance: acceptance.href,
        acceptanceEdition,
        acceptanceChecks,
        isolatedSaves: true,
        failures,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
