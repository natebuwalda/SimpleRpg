import { materialLabel, parseMaterialInventory, rollMaterial } from '../src/game/materials';
import { expect, test } from 'vitest';
import { createStarterCharacter } from '../src/game/character';
import { MAX_WAVE } from '../src/game/waves';
import {
  Expedition,
  createOffer,
  effectiveWaves,
  startExpedition,
  type ExpeditionState,
} from '../src/game/expedition';

const base = createStarterCharacter();
const hero = { ...base, skills: { ...base.skills, navigation: 5, willpower: 2 } };
const offer = createOffer(hero, () => 0.75);
const begin = () => startExpedition('test-run', offer, hero, 1);

function roll(state: ExpeditionState, pressureSuccesses: number, attackSuccesses: number) {
  const current = state.nodes[state.cursor];
  const p = Array.from({ length: current.pressure }, (_, i) => (i < pressureSuccesses ? 0.75 : 0));
  const d = Array.from({ length: hero.attributes.resistance + hero.skills.willpower }, () => 0);
  const a = Array.from({ length: hero.attributes.cunning + hero.skills.evasion }, (_, i) =>
    i < attackSuccesses ? 0.75 : 0,
  );
  const e = Array.from({ length: current.defense }, () => 0);
  const draws = [...p, ...d, ...a, ...e];
  const result = new Expedition(state).scout(hero, () => {
    const next = draws.shift();
    if (next === undefined) throw new Error('Unexpected extra die');
    return next;
  })!;
  expect(draws).toEqual([]);
  return result;
}

test('integer Wave gaps grow toward the start and respect engine bounds', () => {
  expect(effectiveWaves(8, 4)).toEqual([2, 5, 7, 8]);
  expect(effectiveWaves(4, 4)).toEqual([2, 3, 4, 4]);
  expect(effectiveWaves(0, 2)).toEqual([2, 2]);
  expect(effectiveWaves(1, 4)).toEqual([2, 2, 2, 2]);
  expect(effectiveWaves(MAX_WAVE + 1, 2)).toEqual([2, MAX_WAVE]);
  for (let successes = 0; successes <= 40; successes++) {
    for (let nodes = 2; nodes <= 8; nodes++) {
      const waves = effectiveWaves(successes, nodes);
      const gaps = waves.slice(1).map((wave, i) => wave - waves[i]);
      expect(waves[0]).toBe(2);
      expect(waves.at(-1)).toBe(Math.max(2, successes));
      expect(gaps.every((gap, i) => gap >= 0 && (i === 0 || gap <= gaps[i - 1]))).toBe(true);
    }
  }
});

test('Easy offers the two Forest nodes and snapshots the discovery roll', () => {
  expect(offer).toMatchObject({
    difficulty: 'easy',
    discovery: { successes: 8 },
    nodes: [
      { id: 'moss-hollow', effectiveWave: 2 },
      { id: 'briar-crossing', effectiveWave: 8 },
    ],
  });
  expect(begin()).toMatchObject({ fortitude: 3, maximumFortitude: 3, cursor: 0 });
});

test('scouting resolves pressure first and awards a bypass on both-zero', () => {
  const before = begin();
  const result = roll(before, 3, 3);
  expect(result.pressure).toMatchObject({ attack: { successes: 3 }, defense: { successes: 0 }, damage: 3 });
  expect(result.scouting).toMatchObject({ attack: { successes: 3 }, defense: { successes: 0 }, damage: 3 });
  expect(result.state).toMatchObject({
    fortitude: 0,
    finale: 0,
    nodes: [{ status: 'bypassable', health: 0 }, { status: 'hidden' }],
  });
  expect(before.nodes[0]).toMatchObject({ status: 'scouting', health: 3 });
  expect(new Expedition(result.state).apply({ type: 'enter', node: 0 })?.phase).toBe('map');
  expect(new Expedition(result.state).apply({ type: 'bypass' })?.bypassWarning).toBe(true);
});

test('depletion alone requires a clear at that node’s original Wave', () => {
  const result = roll(begin(), 3, 1).state;
  expect(result).toMatchObject({
    fortitude: 0,
    finale: 0,
    nodes: [
      { status: 'required', effectiveWave: 2, health: 2 },
      { status: 'hidden', effectiveWave: 8 },
    ],
  });
  expect(new Expedition(result).apply({ type: 'bypass' })).toBeNull();
  expect(new Expedition(result).apply({ type: 'enter', node: 0 })?.mapNode).toBe(0);
  expect(new Expedition(result).equipKit(2, [1, 2], hero)).toMatchObject({
    fortitude: 0,
    maximumFortitude: 5,
    finale: 0,
    nodes: [{ status: 'required' }, { status: 'hidden' }],
  });
});

test('an unresolved exchange leaves the same node available and Retreat ends immediately', () => {
  const first = roll(begin(), 0, 0).state;
  expect(first).toMatchObject({
    phase: 'route',
    fortitude: 3,
    nodes: [{ health: 3, status: 'scouting' }, { status: 'hidden' }],
  });
  expect(roll(first, 1, 1).state).toMatchObject({
    fortitude: 2,
    nodes: [{ health: 2 }, { status: 'hidden' }],
  });
  const ended = new Expedition(first).apply({ type: 'retreat' })!;
  expect(ended).toMatchObject({ phase: 'ended', endReason: 'retreated' });
  expect(new Expedition(ended).scout(hero, () => 0)).toBeNull();
  expect(new Expedition(ended).apply({ type: 'retreat' })).toBeNull();
});

test('revisits keep the active route cursor and close on depletion or final bypass', () => {
  const won = roll(begin(), 0, 3).state;
  const bypassed = new Expedition(won).apply({ type: 'bypass' })!;
  const advanced = new Expedition(bypassed).apply({ type: 'advance' })!;
  const revisit = new Expedition(advanced).apply({ type: 'enter', node: 0 })!;
  expect(revisit).toMatchObject({ phase: 'map', cursor: 1, mapNode: 0 });
  const returned = new Expedition(revisit).apply({ type: 'mapCleared' })!;
  expect(returned).toMatchObject({
    phase: 'route',
    cursor: 1,
    mapNode: null,
    nodes: [{ status: 'cleared' }, { status: 'scouting' }],
  });
  const exhausted = roll(advanced, 3, 0).state;
  expect(new Expedition(exhausted).apply({ type: 'enter', node: 0 })).toBeNull();
  let final = advanced;
  for (let i = 0; i < 3; i++) final = roll(final, 0, 3).state;
  expect(new Expedition(final).apply({ type: 'confirmBypass' })).toBeNull();
  const warning = new Expedition(final).apply({ type: 'bypass' })!;
  expect(warning).toMatchObject({ phase: 'route', bypassWarning: true });
  expect(new Expedition(warning).apply({ type: 'cancelBypass' })).toEqual(final);
  const ended = new Expedition(warning).apply({ type: 'confirmBypass' })!;
  expect(ended).toMatchObject({ phase: 'ended', endReason: 'bypassed' });
  expect(new Expedition(ended).apply({ type: 'enter', node: 0 })).toBeNull();
});

test('only owned Kit tiers can equip and increasing the cap never refills', () => {
  const low = roll(begin(), 2, 0).state;
  expect(new Expedition(low).equipKit(2, [1], hero)).toBeNull();
  const upgraded = new Expedition(low).equipKit(2, [1, 2], hero)!;
  expect(upgraded).toMatchObject({ equippedKitTier: 2, fortitude: 1, maximumFortitude: 5 });
  const full = startExpedition('full-kit', offer, hero, 2);
  expect(new Expedition(full).equipKit(1, [1, 2], hero)).toMatchObject({
    equippedKitTier: 1,
    fortitude: 3,
    maximumFortitude: 3,
  });
});

test('clearing a final map or losing a revisited fight ends the run', () => {
  const required = roll(begin(), 3, 1).state;
  const finalMap = new Expedition(required).apply({ type: 'enter', node: 0 })!;
  expect(new Expedition(finalMap).apply({ type: 'mapCleared' })).toMatchObject({
    phase: 'ended',
    endReason: 'cleared',
    mapNode: null,
    nodes: [{ status: 'cleared' }, { status: 'hidden' }],
  });
  const bypassed = new Expedition(roll(begin(), 0, 3).state).apply({ type: 'bypass' })!;
  const map = new Expedition(bypassed).apply({ type: 'enter', node: 0 })!;
  expect(map).toMatchObject({ phase: 'map', cursor: 0, mapNode: 0 });
  expect(new Expedition(map).apply({ type: 'defeat' })).toMatchObject({
    phase: 'ended',
    endReason: 'defeated',
    mapNode: null,
  });
});

test('Fernwood offers one of four equally likely Tier 1 materials', () => {
  const ids = [0, 0.25, 0.5, 0.75].map((face) => rollMaterial(() => face));
  expect(ids).toEqual(['weapon:1', 'armor:1', 'kit:1', 'item:1']);
  expect(ids.map(materialLabel)).toEqual([
    'Weapon Material (Tier 1)',
    'Armor Material (Tier 1)',
    'Kit Material (Tier 1)',
    'Item Material (Tier 1)',
  ]);
  expect(parseMaterialInventory({ 'kit:1': 0, 'item:2': 1 })).toEqual({ 'item:2': 1 });
  expect(parseMaterialInventory({ 'weapon:1': 2, 'item:3': 1 })).toEqual({ 'weapon:1': 2, 'item:3': 1 });
  for (const invalid of [
    { 'ore:1': 0 },
    { 'ore:1': 1 },
    { 'kit:0': 1 },
    { 'kit:1': -1 },
    { 'kit:1': 0.5 },
    { 'kit:1': Number.MAX_SAFE_INTEGER + 1 },
  ]) {
    expect(parseMaterialInventory(invalid)).toBeNull();
  }
});

test('Medium and Hard keep their endpoints and draw the advertised route lengths', () => {
  const warrior = createStarterCharacter();
  for (const [difficulty, biome, lengths, kit] of [
    ['medium', 'swamp', [2, 3], 3],
    ['hard', 'badlands', [2, 3, 4], 4],
  ] as const) {
    const offers = lengths.map((length, index) => {
      const rolls = [0, 0, 0].slice(0, warrior.attributes.cunning + warrior.skills.navigation);
      const next = [...rolls, (index + 0.1) / lengths.length];
      const offer = createOffer(warrior, () => next.shift() ?? 0.51, difficulty);
      expect(offer).toMatchObject({ difficulty, biome });
      expect(offer.nodes).toHaveLength(length);
      expect(offer.nodes.map((node) => node.effectiveWave)).toEqual(Array(length).fill(2));
      expect(offer.nodes[0].materialReward).toMatch(new RegExp(':' + (kit - 1) + '$'));
      expect(offer.nodes.at(-1)?.kitTier).toBe(kit);
      return offer;
    });
    expect(new Set(offers.map((offer) => offer.nodes[0].id)).size).toBe(1);
    expect(new Set(offers.map((offer) => offer.nodes.at(-1)?.id)).size).toBe(1);
  }
});

test('intermediate reward odds apply independently of the first reward and final kit', () => {
  const hero = createStarterCharacter();
  const discoveryDice = hero.attributes.cunning + hero.skills.navigation;
  const prefix = [...Array(discoveryDice).fill(0), 0.99, 0.1];
  const rolls = [...prefix, 0.49, 0.8, 0.5];
  const offer = createOffer(hero, () => rolls.shift()!, 'hard');
  expect(offer.nodes.map((node) => [node.kitTier, node.materialReward])).toEqual([
    [null, 'weapon:3'],
    [null, 'item:3'],
    [null, null],
    [4, null],
  ]);
});
