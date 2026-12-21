import { MAX_COMBAT_POOL, rollOpposed, rollPool, type RandomSource } from './dice';
import { ELIXIR_KINDS, POTION_KINDS, type ConsumableId } from './consumables';
import { baseGearTier, type GearId } from './gear';
import { gearRarityForWave, rollMonsterGear } from './loot';
import { getDefensePool } from './combat-actions';
import { trapAttackPool } from './waves';
import { adventureCharacter } from './consumable-effects';
import { isWalkable, STEP_OFFSETS } from './terrain';
import type { CharacterData, Checkpoint, Direction, Position } from './types';

export type TrapTier = 1 | 2 | 3;
export type DetectionPair = { cunning: number; detection: number };
export type MapFeatureLayout = {
  chest: { position: Position; seed: number };
  trap: { kind: 'floor' | 'chest'; position: Position; tier: TrapTier; seed: number } | null;
};
export type MapFeatureProgress = {
  chestOpened: boolean;
  trapSpent: boolean;
  trapDetected: boolean;
  checkedPairs: DetectionPair[];
};
export type ChestReward = { kind: 'gear'; item: GearId } | { kind: 'consumable'; item: ConsumableId };
export type MapFeatureAction = { type: 'stepOnTrap'; direction: Direction } | { type: 'openChest' };
export type MapFeatureOutcome = {
  checkpoint: Checkpoint;
  status: 'active' | 'defeated';
  trapRoll: ReturnType<typeof rollOpposed> | null;
  reward: ChestReward | null;
};

export function isUnspentFloorTrapAt(checkpoint: Checkpoint, position: Position): boolean {
  const trap = checkpoint.world.features?.trap;
  return (
    !!checkpoint.mapFeatures &&
    !checkpoint.mapFeatures.trapSpent &&
    trap?.kind === 'floor' &&
    trap.position.x === position.x &&
    trap.position.y === position.y
  );
}

export function canOpenChest(checkpoint: Checkpoint): boolean {
  const chest = checkpoint.world.features?.chest;
  if (!chest || !checkpoint.mapFeatures || checkpoint.mapFeatures.chestOpened) return false;
  return (
    Math.abs(chest.position.x - checkpoint.position.x) + Math.abs(chest.position.y - checkpoint.position.y) <=
    1
  );
}

function featureDestination(checkpoint: Checkpoint, action: MapFeatureAction) {
  let destination = checkpoint.position;
  if (action.type === 'stepOnTrap') {
    const offset = STEP_OFFSETS[action.direction];
    if (!offset) return null;
    destination = { x: destination.x + offset.x, y: destination.y + offset.y };
    if (!isWalkable(checkpoint.world, destination) || !isUnspentFloorTrapAt(checkpoint, destination))
      return null;
  } else if (!canOpenChest(checkpoint)) return null;
  return destination;
}
export function resolveMapFeature(
  checkpoint: Checkpoint,
  action: MapFeatureAction,
): MapFeatureOutcome | null {
  const layout = checkpoint.world.features;
  const progress = checkpoint.mapFeatures;
  if (!layout || !progress) return null;
  const destination = featureDestination(checkpoint, action);
  if (!destination) return null;

  const trap = layout.trap;
  const triggered = trap && !progress.trapSpent && (action.type === 'stepOnTrap' || trap.kind === 'chest');
  const trapRoll = triggered
    ? resolveTrapAttack(trap, checkpoint.wave, adventureCharacter(checkpoint))
    : null;
  const hp = checkpoint.hp - (trapRoll?.damage ?? 0);
  const next = { ...checkpoint, mapFeatures: { ...progress, trapSpent: progress.trapSpent || !!triggered } };
  if (hp <= 0) {
    return {
      checkpoint: { ...next, overextended: 0, warriorCharge: 0 },
      status: 'defeated',
      trapRoll,
      reward: null,
    };
  }
  next.hp = hp;
  next.position = destination;
  if (action.type === 'stepOnTrap') return { checkpoint: next, status: 'active', trapRoll, reward: null };

  const reward = rollChestLoot(checkpoint.wave, featureRandom(layout.chest.seed));
  if (reward.kind === 'gear') {
    const count = (next.inventory[reward.item] ?? 0) + 1;
    if (!Number.isSafeInteger(count)) return null;
    next.inventory = { ...next.inventory, [reward.item]: count };
  } else {
    const count = (next.consumables[reward.item] ?? 0) + 1;
    if (!Number.isSafeInteger(count)) return null;
    next.consumables = { ...next.consumables, [reward.item]: count };
  }
  next.mapFeatures.chestOpened = true;
  if (checkpoint.wave === 1) next.initialChestOpened = true;
  return { checkpoint: next, status: 'active', trapRoll, reward };
}

export function initializeMapFeatures(checkpoint: Checkpoint): Checkpoint {
  if (!checkpoint.world.features) {
    const { mapFeatures, ...rest } = checkpoint;
    return rest;
  }
  return discoverMapTrap({
    ...checkpoint,
    mapFeatures: {
      chestOpened: checkpoint.wave === 1 && checkpoint.initialChestOpened === true,
      trapSpent: false,
      trapDetected: false,
      checkedPairs: [],
    },
  });
}

export function discoverMapTrap(checkpoint: Checkpoint, hero = adventureCharacter(checkpoint)): Checkpoint {
  const layout = checkpoint.world.features;
  const progress = checkpoint.mapFeatures;
  if (!layout?.trap || !progress) return checkpoint;
  const next = checkTrapDetection(layout, progress, {
    cunning: hero.attributes.cunning,
    detection: hero.skills.detection,
  });
  return next === progress ? checkpoint : { ...checkpoint, mapFeatures: next };
}

export function featureRandom(seed: number): RandomSource {
  // Mulberry32 gives each stored seed a reproducible sequence of dice.
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mix = Math.imul(state ^ (state >>> 15), state | 1);
    mix ^= mix + Math.imul(mix ^ (mix >>> 7), mix | 61);
    return ((mix ^ (mix >>> 14)) >>> 0) / 0x100000000;
  };
}

export function rollChestLoot(wave: number, rng: RandomSource): ChestReward {
  if (rng() >= 0.8) return { kind: 'gear', item: rollMonsterGear(wave, rng) };
  const kindIndex = Math.floor(rng() * 3);
  const kind =
    kindIndex === 2 ? ELIXIR_KINDS[Math.floor(rng() * ELIXIR_KINDS.length)] : POTION_KINDS[kindIndex];
  return { kind: 'consumable', item: `${kind}:${gearRarityForWave(wave, rng())}:${baseGearTier(wave)}` };
}

export function checkTrapDetection(
  layout: MapFeatureLayout,
  progress: MapFeatureProgress,
  pair: DetectionPair,
  rng?: RandomSource,
): MapFeatureProgress {
  const { trap } = layout;
  if (
    !trap ||
    progress.trapSpent ||
    progress.trapDetected ||
    progress.checkedPairs.some(
      (previous) => previous.cunning === pair.cunning && previous.detection === pair.detection,
    )
  )
    return progress;
  const seed = trap.seed ^ Math.imul(pair.cunning, 0x9e3779b1) ^ Math.imul(pair.detection + 1, 0x85ebca77);
  const roll = rollPool(Math.min(MAX_COMBAT_POOL, pair.cunning + pair.detection), rng ?? featureRandom(seed));
  return {
    ...progress,
    trapDetected: roll.successes > trap.tier,
    checkedPairs: [...progress.checkedPairs, pair],
  };
}

export function resolveTrapAttack(
  trap: NonNullable<MapFeatureLayout['trap']>,
  wave: number,
  hero: CharacterData,
  rng = featureRandom(trap.seed),
): ReturnType<typeof rollOpposed> {
  const defense = Math.min(MAX_COMBAT_POOL, getDefensePool(hero));
  return rollOpposed(trapAttackPool(wave, trap.tier), defense, rng);
}
