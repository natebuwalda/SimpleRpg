import { Expedition } from '../src/game/expedition';
import { expect, test } from 'vitest';
import { localRoster } from './local-roster';
import type { RosterCommand } from '../src/application/roster-service';
import { createStarterCharacter } from '../src/game/character';
import { featureRandom } from '../src/game/map-features';
import type { NodeId } from '../src/game/expedition-save';
import { parseRoster } from '../src/game/save';
import { loadRoster } from '../src/infrastructure/roster-storage';
import { equippedCharacter } from '../src/game/gear';
import { isWalkable, STEP_OFFSETS } from '../src/game/terrain';
import type { Direction, Position } from '../src/game/types';
import { makeWorld } from './fixtures';

const key = 'fernwood.save.v29';
const id = '00000000-0000-4000-8000-000000000001';
const runId = '00000000-0000-4000-8000-000000000002';
const locks = { request: async <T>(_key: string, work: () => T | Promise<T>) => work() };
type Operation = Extract<RosterCommand, { type: 'updateExpedition' }>['action'];

async function fixture() {
  let raw: string | null = null;
  let failing = false;
  const storage = {
    getItem: () => raw,
    setItem: (_key: string, content: string) => {
      if (failing) throw Error('quota');
      raw = content;
    },
  };
  const makeStore = () =>
    localRoster({
      storage,
      locks,
      key,
      newId: () => id,
      newWorld: makeWorld,
      newAdventureRandom: () => 0,
    });
  const store = makeStore();
  expect((await store.transact({ type: 'create', character: createStarterCharacter() })).kind).toBe('saved');
  function read() {
    return makeStore().read().roster!.slots[0];
  }
  function command(action: Operation): RosterCommand {
    return { type: 'updateExpedition', id, expectedRevision: read().revision, action };
  }
  async function send(action: Operation) {
    const result = await store.transact(command(action));
    expect(result.kind).toBe('saved');
    return read();
  }
  async function start() {
    await send({ type: 'offer', runId, seed: 1 });
    return send({ type: 'start', runId });
  }
  async function enterRequired() {
    const slot = await start();
    if (slot.expedition?.kind !== 'run') throw new Error('Expected expedition');
    const hero = equippedCharacter(slot.shared);
    const { route } = slot.expedition.run;
    const seed = Array.from({ length: 1000 }, (_, n) => n).find(
      (n) => new Expedition(route).scout(hero, featureRandom(n))?.state.nodes[0].status === 'required',
    );
    if (seed === undefined) throw new Error('Expected a required encounter fixture');
    await send({ type: 'scout', runId, seed });
    return send({ type: 'enter', runId, node: 0, seed: 4 });
  }
  async function nextFight(node: NodeId = 'moss-hollow') {
    const slot = read();
    if (slot.expedition?.kind !== 'run') throw new Error('Expected expedition map');
    const map = slot.expedition.run.maps[node]!;
    const living = map.world.encounters.filter((monster) => !map.completedEncounterIds.includes(monster.id));
    const queue: Array<Position & { path: Direction[] }> = [{ ...map.position, path: [] }];
    const seen = new Set([JSON.stringify(map.position)]);
    for (const position of queue) {
      const monster = living.find(
        (entry) => entry.position.x === position.x && entry.position.y === position.y,
      );
      if (monster) {
        for (const direction of position.path) await send({ type: 'move', runId, direction, seed: 6 });
        expect(read().expedition).toMatchObject({ pendingFight: { encounterId: monster.id, seed: 6 } });
        return monster.id;
      }
      for (const direction of Object.keys(STEP_OFFSETS) as Direction[]) {
        const offset = STEP_OFFSETS[direction],
          next = { x: position.x + offset.x, y: position.y + offset.y };
        const coord = JSON.stringify(next);
        if (seen.has(coord) || !isWalkable(map.world, next)) continue;
        seen.add(coord);
        queue.push({ ...next, path: [...position.path, direction] });
      }
    }
    throw new Error('Expected reachable monster');
  }
  return {
    read,
    store,
    send,
    command,
    start,
    enterRequired,
    nextFight,
    raw: () => raw,
    block: (value: boolean) => {
      failing = value;
    },
  };
}

test('a declined preview and its discovery draw reload without advancing the offer', async () => {
  const f = await fixture();
  const saved = await f.send({ type: 'offer', runId, seed: 42 });
  expect(saved.expeditionOffers.easy).toMatchObject({ kind: 'offer', runId, offer: { difficulty: 'easy' } });
  const retry = await fixture();
  const offer = { type: 'offer', runId, seed: 42 } as const;
  retry.block(true);
  expect((await retry.store.transact(retry.command(offer))).kind).toBe('write-failed');
  retry.block(false);
  expect((await retry.send(offer)).expeditionOffers).toEqual(saved.expeditionOffers);
  const repeat = await f.store.transact(f.command({ type: 'offer', runId, seed: 2 }));
  expect(repeat.kind).toBe('invalid');
  expect(f.read()).toEqual(saved);
  await f.send({ type: 'start', runId });
  const scouted = await f.send({ type: 'scout', runId, seed: 8 });
  expect(scouted.expedition).toMatchObject({
    kind: 'run',
    lastScouting: { pressure: expect.any(Object), scouting: expect.any(Object) },
  });
  expect(f.read()).toEqual(scouted);
});

test('a failed win can retry the same loot, and concurrent final wins award one kit', async () => {
  const f = await fixture();
  await f.enterRequired();
  const first = await f.nextFight();
  const win = (encounterId: typeof first) =>
    ({
      type: 'settle',
      runId,
      outcome: { result: 'victory', encounterId, used: [] },
      hp: 3,
      currentResources: 1,
      loot: { gold: 1, gear: 'armor:resistance:1' },
    }) satisfies Operation;
  const retry = f.command(win(first));
  const before = f.raw();
  f.block(true);
  expect((await f.store.transact(retry)).kind).toBe('write-failed');
  expect(f.raw()).toBe(before);
  f.block(false);
  expect((await f.store.transact(retry)).kind).toBe('saved');
  expect(f.read().shared).toMatchObject({
    gold: '1',
    inventory: { 'armor:resistance:1': 1 },
    ownedKitTiers: [1],
  });
  expect(f.read().expedition).toMatchObject({
    pendingFight: null,
    run: { maps: { 'moss-hollow': { completedEncounterIds: [first] } } },
  });
  for (;;) {
    const monster = await f.nextFight();
    const pending = f.read().expedition!;
    if (pending.kind !== 'run') throw new Error('Expected expedition');
    const map = pending.run.maps['moss-hollow']!;
    if (map.world.encounters.length - map.completedEncounterIds.length > 1) {
      await f.send(win(monster));
      continue;
    }
    const last = f.command(win(monster));
    const results = await Promise.all([f.store.transact(last), f.store.transact(last)]);
    expect(results.map((result) => result.kind).sort()).toEqual(['saved', 'stale']);
    expect(f.read().shared.ownedKitTiers).toEqual([1, 2]);
    const finished = f.read().expedition;
    expect(finished).toMatchObject({ run: { route: { phase: 'ended', endReason: 'cleared' } } });
    if (finished?.kind !== 'run') throw new Error('Expected ledger');
    expect(finished.rewards.filter((reward) => reward.kind === 'clear')).toHaveLength(1);
    expect(finished.rewards.filter((reward) => reward.kind === 'monster')).toHaveLength(
      map.world.encounters.length,
    );
    expect(f.read().shared.gold).toBe(String(map.world.encounters.length));
    expect(f.read().shared.inventory['armor:resistance:1']).toBe(map.world.encounters.length);
    expect(f.read().shared.progression.xp).toBeGreaterThan(0);
    const nextId = '00000000-0000-4000-8000-000000000003';
    const preview = await f.send({ type: 'offer', runId: nextId, seed: 42 });
    const equipped = await f.send({ type: 'kit', runId: nextId, tier: 2 });
    expect(equipped.expedition).toEqual(preview.expedition);
    expect((await f.send({ type: 'start', runId: nextId })).expedition).toMatchObject({
      run: { route: { fortitude: 4 } },
    });
    break;
  }
});

test('a reload before defeat retains earlier rewards and withholds the clear reward', async () => {
  const f = await fixture();
  await f.enterRequired();
  const first = await f.nextFight();
  expect(
    (
      await f.store.transact(
        f.command({
          type: 'settle',
          runId,
          outcome: { result: 'victory', encounterId: first, used: [] },
          hp: 3,
          currentResources: 0,
          loot: { gold: 999, gear: null },
        }),
      )
    ).kind,
  ).toBe('invalid');
  await f.send({
    type: 'settle',
    runId,
    outcome: { result: 'victory', encounterId: first, used: [] },
    hp: 3,
    currentResources: 0,
    loot: { gold: 1, gear: 'armor:resistance:1' },
  });
  const second = await f.nextFight();
  expect(f.read().expedition).toMatchObject({
    pendingFight: { encounterId: second },
    run: { maps: { 'moss-hollow': { completedEncounterIds: [first] } } },
  });
  const lost = await f.send({
    type: 'settle',
    runId,
    outcome: { result: 'defeat', encounterId: second, used: [] },
    hp: 0,
    currentResources: 0,
  });
  expect(lost.expedition).toMatchObject({
    defeatedAt: 'moss-hollow',
    run: { route: { endReason: 'defeated' } },
    rewards: [{ kind: 'monster' }],
  });
  expect(f.read().expedition).toMatchObject({ defeatedAt: 'moss-hollow' });
  const legacy = JSON.parse(f.raw()!);
  delete legacy.slots[0].expedition.defeatedAt;
  expect(parseRoster(JSON.stringify(legacy))).not.toBeNull();
  legacy.slots[0].expedition.defeatedAt = 'briar-crossing';
  expect(parseRoster(JSON.stringify(legacy))).toBeNull();
  expect(lost.shared).toMatchObject({
    gold: '1',
    inventory: { 'armor:resistance:1': 1 },
    ownedKitTiers: [1],
  });
  const corrupt = JSON.parse(f.raw()!);
  corrupt.slots[0].expedition.run.route.nodes[0].effectiveWave++;
  expect(parseRoster(JSON.stringify(corrupt))).toBeNull();
});

test('reloading a pending fight reconstructs its exact pre-fight position and initiative', async () => {
  const f = await fixture();
  await f.enterRequired();
  const monster = await f.nextFight();
  const slot = f.read();
  if (slot.expedition?.kind !== 'run') throw new Error('Expected run');
  const { resumeExpeditionFight } = await import('../src/game/expedition-transactions');
  const fight = resumeExpeditionFight(slot.expedition, slot.shared)!;
  expect(fight).toMatchObject({
    kind: 'battle',
    encounterId: monster,
    checkpoint: { completedEncounterIds: [], position: { x: 3, y: 3 } },
  });
  const again = f.read();
  if (again.expedition?.kind !== 'run') throw new Error('Expected saved run');
  expect(resumeExpeditionFight(again.expedition, again.shared)).toEqual(fight);
  await f.send({
    type: 'settle',
    runId,
    outcome: { result: 'escaped', encounterId: monster, used: ['health-potion:common:1'] },
    hp: fight.battle.maxHeroHp,
    currentResources: 0,
  });
  const settled = f.read();
  expect(settled.shared.consumables).toEqual({ 'health-potion:common:1': 1 });
  expect(settled.expedition).toMatchObject({
    pendingFight: null,
    run: { maps: { 'moss-hollow': { completedEncounterIds: [] } } },
  });
  expect(settled.expedition?.kind === 'run' && settled.expedition.run.maps['moss-hollow']?.world).toEqual(
    fight.checkpoint.world,
  );
});

test('shared gear changes cap both modes without refilling either', async () => {
  const f = await fixture();
  const started = await f.start();
  const loadout = started.shared.equipment;
  expect(started.adventure?.checkpoint.hp).toBeGreaterThan(5);
  const lowered = await f.send({ type: 'gear', runId, loadout: { weapon: null, armor: null } });
  expect(lowered.adventure?.checkpoint.hp).toBe(5);
  expect(lowered.expedition).toMatchObject({ run: { vitals: { hp: 5 } } });
  const raised = await f.send({ type: 'gear', runId, loadout });
  expect(raised.adventure?.checkpoint.hp).toBe(5);
  expect(raised.expedition).toMatchObject({ run: { vitals: { hp: 5 } } });
  expect(raised.adventure?.checkpoint.position).toEqual(started.adventure?.checkpoint.position);
  expect(f.read()).toEqual(raised);
});

test('an earlier clear reward survives defeat on a later node', async () => {
  const f = await fixture();
  const started = await f.start();
  if (started.expedition?.kind !== 'run') throw new Error('Expected run');
  const { route } = started.expedition.run;
  const hero = equippedCharacter(started.shared);
  const seeds = Array.from({ length: 1000 }, (_, seed) => seed);
  const bypassSeed = seeds.find((seed) => {
    const result = new Expedition(route).scout(hero, featureRandom(seed))?.state;
    return result && result.fortitude > 0 && result.nodes[0].status === 'bypassable';
  });
  if (bypassSeed === undefined) throw new Error('Cannot force successful scouting');
  await f.send({ type: 'scout', runId, seed: bypassSeed });
  await f.send({ type: 'bypass', runId });
  await f.send({ type: 'advance', runId });
  const entered = await f.send({ type: 'enter', runId, node: 0, seed: 4 });
  if (entered.expedition?.kind !== 'run') throw new Error('Expected revisit');
  const map = entered.expedition.run.maps['moss-hollow']!;
  for (const _ of map.world.encounters) {
    const encounterId = await f.nextFight();
    await f.send({
      type: 'settle',
      runId,
      outcome: { result: 'victory', encounterId, used: [] },
      hp: 3,
      currentResources: 0,
      loot: { gold: 1, gear: 'armor:resistance:1' },
    });
  }
  const returned = f.read();
  if (returned.expedition?.kind !== 'run') throw new Error('Expected active route');
  expect(returned.expedition.run.route).toMatchObject({ phase: 'route', cursor: 1 });
  const lastRoute = returned.expedition.run.route;
  const requiredSeed = seeds.find(
    (seed) =>
      new Expedition(lastRoute).scout(hero, featureRandom(seed))?.state.nodes[1].status === 'required',
  );
  if (requiredSeed === undefined) throw new Error('Cannot force final encounter');
  await f.send({ type: 'scout', runId, seed: requiredSeed });
  await f.send({ type: 'enter', runId, node: 1, seed: 9 });
  const encounterId = await f.nextFight('briar-crossing');
  const ended = await f.send({
    type: 'settle',
    runId,
    outcome: { result: 'defeat', encounterId, used: [] },
    hp: 0,
    currentResources: 0,
  });
  expect(ended.shared.ownedKitTiers).toEqual([1, 2]);
  expect(ended.expedition).toMatchObject({
    run: { route: { phase: 'ended', endReason: 'defeated' } },
    rewards: returned.expedition.rewards,
  });
});

test('a failed or duplicated Briar clear grants its stored material exactly once', async () => {
  const f = await fixture();
  await f.start();
  for (const node of [0, 1]) {
    const slot = f.read();
    if (slot.expedition?.kind !== 'run') throw new Error('Expected an active route');
    const { route } = slot.expedition.run;
    const seed = Array.from({ length: 2000 }, (_, seed) => seed).find((seed) => {
      const result = new Expedition(route).scout(equippedCharacter(slot.shared), featureRandom(seed))?.state;
      return result?.nodes[node].status === 'bypassable' && result.fortitude > 0;
    });
    if (seed === undefined) throw new Error('Expected a bypass seed');
    await f.send({ type: 'scout', runId, seed });
    if (node === 0) {
      await f.send({ type: 'bypass', runId });
      await f.send({ type: 'advance', runId });
    }
  }
  const entered = await f.send({ type: 'enter', runId, node: 1, seed: 9 });
  if (entered.expedition?.kind !== 'run') throw new Error('Expected Briar Crossing');
  const offered = entered.expedition.run.route.nodes[1].materialReward;
  expect(offered).toMatch(/^(weapon|armor|kit|item):1$/);
  const { world } = entered.expedition.run.maps['briar-crossing']!;
  for (let index = 0; index < world.encounters.length; index++) {
    const encounterId = await f.nextFight('briar-crossing');
    const action = {
      type: 'settle',
      runId,
      outcome: { result: 'victory', encounterId, used: [] },
      hp: 3,
      currentResources: 0,
      loot: { gold: 1, gear: 'armor:resistance:1' },
    } satisfies Operation;
    const command = f.command(action);
    if (index === world.encounters.length - 1) {
      const before = f.read();
      f.block(true);
      expect((await f.store.transact(command)).kind).toBe('write-failed');
      expect(f.read()).toEqual(before);
      f.block(false);
      expect((await f.store.transact(command)).kind).toBe('saved');
      expect((await f.store.transact(command)).kind).toBe('stale');
    } else {
      await f.send(action);
      expect(f.read().shared.materials).toEqual({});
    }
  }
  expect(f.read().shared.materials).toEqual({ [offered!]: 1 });
  expect(f.read().expedition).toMatchObject({
    rewards: expect.arrayContaining([
      { kind: 'clear', nodeId: 'briar-crossing', kitTier: null, materialReward: offered },
    ]),
  });
  const tampered = parseRoster(f.raw())!;
  const savedExpedition = tampered.slots[0].expedition;
  if (savedExpedition?.kind !== 'run') throw new Error('Expected saved expedition');
  const clear = savedExpedition.rewards.find(
    (reward) => reward.kind === 'clear' && reward.nodeId === 'briar-crossing',
  );
  if (clear?.kind !== 'clear') throw new Error('Expected Briar clear');
  clear.materialReward = offered === 'weapon:1' ? 'item:1' : 'weapon:1';
  expect(parseRoster(JSON.stringify(tampered))).toBeNull();

  const nextRunId = '00000000-0000-4000-8000-000000000003';
  await f.send({ type: 'offer', runId: nextRunId, seed: 1 });
  await f.send({ type: 'start', runId: nextRunId });
  await f.send({ type: 'retreat', runId: nextRunId });
  expect(f.read().shared.materials).toEqual({ [offered!]: 1 });
});

test('v27 offers, pending fights, and completed routes retain their original rewards', async () => {
  const legacyKey = 'fernwood.save.v27';
  function migrate(slot: ReturnType<Awaited<ReturnType<typeof fixture>>['read']>) {
    const { expeditionOffers, ...legacySlot } = slot;
    const expedition = slot.expedition ?? expeditionOffers.easy ?? null;
    const old = { ...legacySlot, expedition };
    const raw = JSON.stringify({ version: 27, slots: [old] }, (key, value) => {
      if (key === 'materials' || key === 'materialReward') return undefined;
      if (key === 'nodes') return value.map(({ kitTier, ...node }: Record<string, unknown>) => node);
      return value;
    });
    const storage = new Map([[legacyKey, raw]]);
    const loaded = loadRoster({ getItem: (key) => storage.get(key) ?? null }, key);
    expect(loaded).toMatchObject({ status: 'ready', source: 27, roster: { version: 29 } });
    expect(storage.get(legacyKey)).toBe(raw);
    expect(storage.has(key)).toBe(false);
    const migrated = loaded.roster!.slots[0];
    expect(migrated.adventure).toEqual(slot.adventure);
    expect(migrated.shared).toEqual({ ...slot.shared, materials: {} });
    return migrated.expedition ?? migrated.expeditionOffers.easy;
  }

  const offered = await fixture();
  const offer = await offered.send({ type: 'offer', runId, seed: 1 });
  expect(migrate(offer)).toMatchObject({
    kind: 'offer',
    offer: {
      nodes: expect.arrayContaining([
        {
          id: 'briar-crossing',
          name: 'Briar Crossing',
          effectiveWave: 2,
          maximumHealth: 3,
          defense: 3,
          pressure: 4,
          kitTier: null,
          materialReward: null,
        },
      ]),
    },
  });

  const active = await fixture();
  const entered = await active.enterRequired();
  if (entered.expedition?.kind !== 'run') throw new Error('Expected a map');
  for (const _ of entered.expedition.run.maps['moss-hollow']!.world.encounters) {
    const encounterId = await active.nextFight();
    const fighting = active.read();
    if (fighting.expedition?.kind !== 'run') throw new Error('Expected a pending fight');
    const expected = structuredClone(fighting.expedition);
    expected.run.route.offer = {
      ...expected.run.route.offer,
      nodes: expected.run.route.offer.nodes.map((node) => ({ ...node, materialReward: null })),
    };
    expected.run.route.nodes = expected.run.route.nodes.map((node) => ({ ...node, materialReward: null }));
    expect(migrate(fighting)).toEqual(expected);
    await active.send({
      type: 'settle',
      runId,
      outcome: { result: 'victory', encounterId, used: [] },
      hp: 3,
      currentResources: 0,
      loot: { gold: 1, gear: 'armor:resistance:1' },
    });
  }
  expect(migrate(active.read())).toMatchObject({
    kind: 'run',
    run: {
      route: {
        endReason: 'cleared',
        offer: {
          nodes: expect.arrayContaining([
            expect.objectContaining({ id: 'briar-crossing', materialReward: null }),
          ]),
        },
      },
    },
    rewards: expect.arrayContaining([
      { kind: 'clear', nodeId: 'moss-hollow', kitTier: 2, materialReward: null },
    ]),
  });
});

test('previews all difficulties independently and starts one saved offer', async () => {
  const f = await fixture();
  const mediumId = '00000000-0000-4000-8000-000000000003';
  const hardId = '00000000-0000-4000-8000-000000000004';
  const first = await f.send({ type: 'offer', difficulty: 'easy', runId, seed: 1 });
  const mediumAction = { type: 'offer', difficulty: 'medium', runId: mediumId, seed: 2 } as const;
  const pending = f.command(mediumAction);
  f.block(true);
  expect((await f.store.transact(pending)).kind).toBe('write-failed');
  expect(f.read()).toEqual(first);
  f.block(false);
  const medium = await f.send(mediumAction);
  const all = await f.send({ type: 'offer', difficulty: 'hard', runId: hardId, seed: 3 });
  expect((await f.store.transact(pending)).kind).toBe('stale');
  expect(all.expeditionOffers).toMatchObject({
    easy: first.expeditionOffers.easy,
    medium: medium.expeditionOffers.medium,
    hard: { runId: hardId, offer: { biome: 'badlands' } },
  });
  const started = await f.send({ type: 'start', runId: hardId });
  expect(started.expeditionOffers).toEqual({});
  expect(started.expedition?.run.route.offer).toEqual(all.expeditionOffers.hard?.offer);
});

for (const [difficulty, kitTier] of [
  ['medium', 3],
  ['hard', 4],
] as const) {
  test(`the ${difficulty} finale awards its kit and equipping it preserves the ended summary`, async () => {
    const f = await fixture();
    await f.send({ type: 'offer', runId, difficulty, seed: 0 });
    await f.send({ type: 'start', runId });
    const kit = f.command({ type: 'kit', tier: kitTier });
    expect((await f.store.transact(kit)).kind).toBe('invalid');
    const first = f.read().expedition!.run.route;
    for (let node = 0; node < first.nodes.length; node++) {
      const slot = f.read();
      const route = slot.expedition!.run.route;
      const hero = equippedCharacter(slot.shared);
      const seed = Array.from({ length: 3000 }, (_, seed) => seed).find((seed) => {
        const next = new Expedition(route).scout(hero, featureRandom(seed))?.state;
        return next?.nodes[node].status === 'bypassable' && next.fortitude > 0;
      });
      if (seed === undefined) throw new Error('No scouting seed for finale fixture');
      await f.send({ type: 'scout', runId, seed });
      if (node < first.finale) {
        await f.send({ type: 'bypass', runId });
        await f.send({ type: 'advance', runId });
      }
    }
    const entered = await f.send({ type: 'enter', runId, node: first.finale, seed: 4 });
    const finale = entered.expedition!.run.route.nodes[first.finale];
    const map = entered.expedition!.run.maps[finale.id]!;
    for (let count = 0; count < map.world.encounters.length; count++) {
      const encounterId = await f.nextFight(finale.id);
      const settle = f.command({
        type: 'settle',
        runId,
        outcome: { result: 'victory', encounterId, used: [] },
        hp: 3,
        currentResources: 0,
        loot: { gold: 1, gear: 'armor:resistance:1' },
      });
      if (count === map.world.encounters.length - 1) {
        f.block(true);
        expect((await f.store.transact(settle)).kind).toBe('write-failed');
        expect(f.read().shared.ownedKitTiers).toEqual([1]);
        f.block(false);
      }
      expect((await f.store.transact(settle)).kind).toBe('saved');
      expect((await f.store.transact(settle)).kind).toBe('stale');
    }
    const ended = f.read();
    expect(ended.shared.ownedKitTiers).toEqual([1, kitTier]);
    expect(ended.expedition).toMatchObject({
      run: { route: { phase: 'ended' } },
      rewards: expect.arrayContaining([{ kind: 'clear', nodeId: finale.id, kitTier, materialReward: null }]),
    });
    const equipped = await f.send({ type: 'kit', tier: kitTier });
    expect(equipped.shared.equippedKitTier).toBe(kitTier);
    expect(equipped.expedition).toEqual(ended.expedition);
    const nextId = '00000000-0000-4000-8000-000000000003';
    await f.send({ type: 'offer', runId: nextId, difficulty, seed: 1 });
    const next = await f.send({ type: 'start', runId: nextId });
    expect(next.expedition!.run.route.fortitude).toBe(next.expedition!.run.route.maximumFortitude);
    expect(next.expedition!.run.route.equippedKitTier).toBe(kitTier);
  });
}

test('a v28 saved preview keeps its material when moved into the Easy cache', async () => {
  const f = await fixture();
  const saved = await f.send({ type: 'offer', runId, seed: 1 });
  const preview = saved.expeditionOffers.easy!;
  const { expeditionOffers, ...slot } = saved;
  const materialReward = preview.offer.nodes[1].materialReward;
  const nodes = preview.offer.nodes.map(({ kitTier, materialReward, ...node }) => node);
  const raw = JSON.stringify({
    version: 28,
    slots: [{ ...slot, expedition: { ...preview, offer: { ...preview.offer, nodes, materialReward } } }],
  });
  const legacyKey = 'fernwood.save.v28';
  const storage = { getItem: (requested: string) => (requested === legacyKey ? raw : null) };
  expect(loadRoster(storage, key)).toMatchObject({
    status: 'ready',
    source: 28,
    raw,
    roster: { version: 29, slots: [{ ...slot, expedition: null, expeditionOffers }] },
  });
});

test('an early required Badlands map pays its material and leaves the Tier 4 kit on the planned finale', async () => {
  const f = await fixture();
  await f.send({ type: 'offer', runId, difficulty: 'hard', seed: 0 });
  const started = await f.send({ type: 'start', runId });
  const { route } = started.expedition!.run;
  const hero = equippedCharacter(started.shared);
  const seed = Array.from({ length: 1500 }, (_, seed) => seed).find(
    (seed) => new Expedition(route).scout(hero, featureRandom(seed))?.state.nodes[0].status === 'required',
  );
  if (seed === undefined) throw new Error('Expected an early required map');
  const scouted = await f.send({ type: 'scout', runId, seed });
  expect(scouted.expedition!.run.route.finale).toBe(0);
  const entered = await f.send({ type: 'enter', runId, node: 0, seed: 4 });
  const node = entered.expedition!.run.route.nodes[0];
  for (const _ of entered.expedition!.run.maps[node.id]!.world.encounters) {
    const encounterId = await f.nextFight(node.id);
    await f.send({
      type: 'settle',
      runId,
      outcome: { result: 'victory', encounterId, used: [] },
      hp: 3,
      currentResources: 0,
      loot: { gold: 1, gear: 'armor:resistance:1' },
    });
  }
  const ended = f.read();
  expect(ended.expedition!.run.route.endReason).toBe('cleared');
  expect(ended.shared.ownedKitTiers).toEqual([1]);
  expect(ended.shared.materials).toEqual({ [node.materialReward!]: 1 });
  expect(ended.expedition!.run.route.nodes.at(-1)?.kitTier).toBe(4);
});
