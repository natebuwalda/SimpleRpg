import { expect, test } from 'vitest';
import { createRosterStore, type RosterCommand } from '../src/game/roster-store';
import { createStarterCharacter } from '../src/game/character';
import { featureRandom } from '../src/game/map-features';
import { loadRoster, parseRoster } from '../src/game/save';
import { resolveScouting } from '../src/game/expedition';
import { equippedCharacter } from '../src/game/gear';
import { isWalkable, STEP_OFFSETS } from '../src/game/terrain';
import type { Direction, Position } from '../src/game/types';
import { makeWorld } from './fixtures';

const key = 'fernwood.save.v28';
const id = '00000000-0000-4000-8000-000000000001';
const runId = '00000000-0000-4000-8000-000000000002';
const locks = { request: async <T>(_key: string, work: () => T | Promise<T>) => work() };
type Operation = Extract<RosterCommand, { type: 'updateExpedition' }>['action'];

async function fixture() {
  let raw: string | null = null;
  let failing = false;
  const storage = { getItem: () => raw, setItem: (_key: string, content: string) => { if (failing) throw Error('quota'); raw = content; } };
  const makeStore = () => createRosterStore(storage, locks, key, { newId: () => id, newWorld: makeWorld, newAdventureRandom: () => 0 });
  const store = makeStore();
  expect((await store.transact({ type: 'create', character: createStarterCharacter() })).kind).toBe('saved');
  function read() { return makeStore().read().roster!.slots[0]; }
  function command(action: Operation): RosterCommand { return { type: 'updateExpedition', id, expectedRevision: read().revision, action }; }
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
    const seed = Array.from({ length: 1000 }, (_, n) => n).find(n =>
      resolveScouting(route, hero, featureRandom(n))?.state.nodes[0].status === 'required');
    if (seed === undefined) throw new Error('Expected a required encounter fixture');
    await send({ type: 'scout', runId, seed });
    return send({ type: 'enter', runId, node: 0, seed: 4 });
  }
  async function nextFight(node: 'moss-hollow' | 'briar-crossing' = 'moss-hollow') {
    const slot = read();
    if (slot.expedition?.kind !== 'run') throw new Error('Expected expedition map');
    const map = slot.expedition.run.maps[node]!;
    const living = map.world.encounters.filter(monster => !map.completedEncounterIds.includes(monster.id));
    const queue: Array<Position & { path: Direction[] }> = [{ ...map.position, path: [] }];
    const seen = new Set([JSON.stringify(map.position)]);
    for (const position of queue) {
      const monster = living.find(entry => entry.position.x === position.x && entry.position.y === position.y);
      if (monster) {
        for (const direction of position.path) await send({ type: 'move', runId, direction, seed: 6 });
        expect(read().expedition).toMatchObject({ pendingFight: { encounterId: monster.id, seed: 6 } });
        return monster.id;
      }
      for (const direction of Object.keys(STEP_OFFSETS) as Direction[]) {
        const offset = STEP_OFFSETS[direction], next = { x: position.x + offset.x, y: position.y + offset.y };
        const coord = JSON.stringify(next);
        if (seen.has(coord) || !isWalkable(map.world, next)) continue;
        seen.add(coord);
        queue.push({ ...next, path: [...position.path, direction] });
      }
    }
    throw new Error('Expected reachable monster');
  }
  return { read, store, send, command, start, enterRequired, nextFight, raw: () => raw, block: (value: boolean) => { failing = value; } };
}

test('a declined preview and its discovery draw reload without advancing the offer', async () => {
  const f = await fixture();
  const saved = await f.send({ type: 'offer', runId, seed: 42 });
  expect(saved.expedition).toMatchObject({ kind: 'offer', runId, offer: { difficulty: 'easy' } });
  const retry = await fixture();
  const offer = { type: 'offer', runId, seed: 42 } as const;
  retry.block(true);
  expect((await retry.store.transact(retry.command(offer))).kind).toBe('write-failed');
  retry.block(false);
  expect((await retry.send(offer)).expedition).toEqual(saved.expedition);
  const repeat = await f.store.transact(f.command({ type: 'offer', runId, seed: 2 }));
  expect(repeat.kind).toBe('invalid');
  expect(f.read()).toEqual(saved);
  await f.send({ type: 'start', runId });
  const scouted = await f.send({ type: 'scout', runId, seed: 8 });
  expect(scouted.expedition).toMatchObject({ kind: 'run', lastScouting: { pressure: expect.any(Object), scouting: expect.any(Object) } });
  expect(f.read()).toEqual(scouted);
});

test('a failed win can retry the same loot, and concurrent final wins award one kit', async () => {
  const f = await fixture();
  await f.enterRequired();
  const first = await f.nextFight();
  const win = (encounterId: typeof first) => ({ type: 'settle', runId, outcome: { result: 'victory', encounterId, used: [] }, hp: 3,
    currentResources: 1, loot: { gold: 1, gear: 'armor:resistance:1' } }) satisfies Operation;
  const retry = f.command(win(first));
  const before = f.raw();
  f.block(true);
  expect((await f.store.transact(retry)).kind).toBe('write-failed');
  expect(f.raw()).toBe(before);
  f.block(false);
  expect((await f.store.transact(retry)).kind).toBe('saved');
  expect(f.read().shared).toMatchObject({ gold: '1', inventory: { 'armor:resistance:1': 1 }, ownedKitTiers: [1] });
  expect(f.read().expedition).toMatchObject({ pendingFight: null, run: { maps: { 'moss-hollow': { completedEncounterIds: [first] } } } });
  for (;;) {
    const monster = await f.nextFight();
    const pending = f.read().expedition!;
    if (pending.kind !== 'run') throw new Error('Expected expedition');
    const map = pending.run.maps['moss-hollow']!;
    if (map.world.encounters.length - map.completedEncounterIds.length > 1) { await f.send(win(monster)); continue; }
    const last = f.command(win(monster));
    const results = await Promise.all([f.store.transact(last), f.store.transact(last)]);
    expect(results.map(result => result.kind).sort()).toEqual(['saved', 'stale']);
    expect(f.read().shared.ownedKitTiers).toEqual([1, 2]);
    const finished = f.read().expedition;
    expect(finished).toMatchObject({ run: { route: { phase: 'ended', endReason: 'cleared' } } });
    if (finished?.kind !== 'run') throw new Error('Expected ledger');
    expect(finished.rewards.filter(reward => reward.kind === 'clear')).toHaveLength(1);
    expect(finished.rewards.filter(reward => reward.kind === 'monster')).toHaveLength(map.world.encounters.length);
    expect(f.read().shared.gold).toBe(String(map.world.encounters.length));
    expect(f.read().shared.inventory['armor:resistance:1']).toBe(map.world.encounters.length);
    expect(f.read().shared.progression.xp).toBeGreaterThan(0);
    const nextId = '00000000-0000-4000-8000-000000000003';
    const preview = await f.send({ type: 'offer', runId: nextId, seed: 42 });
    const equipped = await f.send({ type: 'kit', runId: nextId, tier: 2 });
    expect(equipped.expedition).toEqual(preview.expedition);
    expect((await f.send({ type: 'start', runId: nextId })).expedition).toMatchObject({ run: { route: { fortitude: 4 } } });
    break;
  }
});

test('a reload before defeat retains earlier rewards and withholds the clear reward', async () => {
  const f = await fixture();
  await f.enterRequired();
  const first = await f.nextFight();
  expect((await f.store.transact(f.command({ type: 'settle', runId, outcome: { result: 'victory', encounterId: first, used: [] },
    hp: 3, currentResources: 0, loot: { gold: 999, gear: null } }))).kind).toBe('invalid');
  await f.send({ type: 'settle', runId, outcome: { result: 'victory', encounterId: first, used: [] }, hp: 3, currentResources: 0, loot: { gold: 1, gear: 'armor:resistance:1' } });
  const second = await f.nextFight();
  expect(f.read().expedition).toMatchObject({ pendingFight: { encounterId: second }, run: { maps: { 'moss-hollow': { completedEncounterIds: [first] } } } });
  const lost = await f.send({ type: 'settle', runId, outcome: { result: 'defeat', encounterId: second, used: [] }, hp: 0, currentResources: 0 });
  expect(lost.expedition).toMatchObject({ run: { route: { endReason: 'defeated' } }, rewards: [{ kind: 'monster' }] });
  expect(lost.shared).toMatchObject({ gold: '1', inventory: { 'armor:resistance:1': 1 }, ownedKitTiers: [1] });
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
  expect(fight).toMatchObject({ kind: 'battle', encounterId: monster, checkpoint: { completedEncounterIds: [], position: { x: 3, y: 3 } } });
  const again = f.read();
  if (again.expedition?.kind !== 'run') throw new Error('Expected saved run');
  expect(resumeExpeditionFight(again.expedition, again.shared)).toEqual(fight);
  await f.send({ type: 'settle', runId, outcome: { result: 'escaped', encounterId: monster, used: ['health-potion:common:1'] },
    hp: fight.battle.maxHeroHp, currentResources: 0 });
  const settled = f.read();
  expect(settled.shared.consumables).toEqual({ 'health-potion:common:1': 1 });
  expect(settled.expedition).toMatchObject({ pendingFight: null, run: { maps: { 'moss-hollow': { completedEncounterIds: [] } } } });
  expect(settled.expedition?.kind === 'run' && settled.expedition.run.maps['moss-hollow']?.world).toEqual(fight.checkpoint.world);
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
  const bypassSeed = seeds.find(seed => {
    const result = resolveScouting(route, hero, featureRandom(seed))?.state;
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
    await f.send({ type: 'settle', runId, outcome: { result: 'victory', encounterId, used: [] }, hp: 3,
      currentResources: 0, loot: { gold: 1, gear: 'armor:resistance:1' } });
  }
  const returned = f.read();
  if (returned.expedition?.kind !== 'run') throw new Error('Expected active route');
  expect(returned.expedition.run.route).toMatchObject({ phase: 'route', cursor: 1 });
  const lastRoute = returned.expedition.run.route;
  const requiredSeed = seeds.find(seed => resolveScouting(lastRoute, hero, featureRandom(seed))?.state.nodes[1].status === 'required');
  if (requiredSeed === undefined) throw new Error('Cannot force final encounter');
  await f.send({ type: 'scout', runId, seed: requiredSeed });
  await f.send({ type: 'enter', runId, node: 1, seed: 9 });
  const encounterId = await f.nextFight('briar-crossing');
  const ended = await f.send({ type: 'settle', runId, outcome: { result: 'defeat', encounterId, used: [] }, hp: 0, currentResources: 0 });
  expect(ended.shared.ownedKitTiers).toEqual([1, 2]);
  expect(ended.expedition).toMatchObject({ run: { route: { phase: 'ended', endReason: 'defeated' } }, rewards: returned.expedition.rewards });
});

test('a failed or duplicated Briar clear grants its stored material exactly once', async () => {
  const f = await fixture();
  await f.start();
  for (const node of [0, 1]) {
    const slot = f.read();
    if (slot.expedition?.kind !== 'run') throw new Error('Expected an active route');
    const { route } = slot.expedition.run;
    const seed = Array.from({ length: 2000 }, (_, seed) => seed).find(seed => {
      const result = resolveScouting(route,
        equippedCharacter(slot.shared), featureRandom(seed))?.state;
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
  const offered = entered.expedition.run.route.offer.materialReward;
  expect(offered).toMatch(/^(weapon|armor|kit|item):1$/);
  const { world } = entered.expedition.run.maps['briar-crossing']!;
  for (let index = 0; index < world.encounters.length; index++) {
    const encounterId = await f.nextFight('briar-crossing');
    const action = { type: 'settle', runId, outcome: { result: 'victory', encounterId, used: [] },
      hp: 3, currentResources: 0, loot: { gold: 1, gear: 'armor:resistance:1' } } satisfies Operation;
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
    rewards: expect.arrayContaining([{ kind: 'clear', nodeId: 'briar-crossing', kitTier: null, materialReward: offered }]),
  });
  const tampered = parseRoster(f.raw())!;
  const savedExpedition = tampered.slots[0].expedition;
  if (savedExpedition?.kind !== 'run') throw new Error('Expected saved expedition');
  const clear = savedExpedition.rewards.find(reward => reward.kind === 'clear' && reward.nodeId === 'briar-crossing');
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
    const raw = JSON.stringify({ version: 27, slots: [slot] }, (key, value) =>
      key === 'materials' || key === 'materialReward' ? undefined : value);
    const storage = new Map([[legacyKey, raw]]);
    const loaded = loadRoster({ getItem: key => storage.get(key) ?? null }, key);
    expect(loaded).toMatchObject({ status: 'ready', source: 27, roster: { version: 28 } });
    expect(storage.get(legacyKey)).toBe(raw);
    expect(storage.has(key)).toBe(false);
    const migrated = loaded.roster!.slots[0];
    expect(migrated.adventure).toEqual(slot.adventure);
    expect(migrated.shared).toEqual({ ...slot.shared, materials: {} });
    return migrated.expedition;
  }

  const offered = await fixture();
  const offer = await offered.send({ type: 'offer', runId, seed: 1 });
  expect(migrate(offer)).toMatchObject({ kind: 'offer', offer: { materialReward: null } });

  const active = await fixture();
  const entered = await active.enterRequired();
  if (entered.expedition?.kind !== 'run') throw new Error('Expected a map');
  for (const _ of entered.expedition.run.maps['moss-hollow']!.world.encounters) {
    const encounterId = await active.nextFight();
    const fighting = active.read();
    if (fighting.expedition?.kind !== 'run') throw new Error('Expected a pending fight');
    const expected = structuredClone(fighting.expedition);
    expected.run.route.offer.materialReward = null;
    expect(migrate(fighting)).toEqual(expected);
    await active.send({ type: 'settle', runId, outcome: { result: 'victory', encounterId, used: [] },
      hp: 3, currentResources: 0, loot: { gold: 1, gear: 'armor:resistance:1' } });
  }
  expect(migrate(active.read())).toMatchObject({
    kind: 'run', run: { route: { endReason: 'cleared', offer: { materialReward: null } } },
    rewards: expect.arrayContaining([{ kind: 'clear', nodeId: 'moss-hollow', kitTier: 2, materialReward: null }]),
  });
});
