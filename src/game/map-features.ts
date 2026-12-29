import { wildSenses } from './character';
import { useSanctuary, type SanctuaryAction } from './sanctuary';
import { featureRandom, MAX_COMBAT_POOL, rollOpposed, rollPool, type RandomSource } from './dice';
import { canOpenSecret, recordSearch, searchOnApproach } from './secret-room';
import { applyVictoryLoot, LootRoller, type ChestReward, type SecretTreasure } from './loot';
import { getDefensePool } from './combat-actions';
import { Wave } from './waves';
import { adventureCharacter, clampConsumableCaps } from './consumable-effects';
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

export type MapFeatureAction =
  | SanctuaryAction
  | { type: 'searchPassage'; direction: Direction }
  | { type: 'stepOnTrap'; direction: Direction }
  | { type: 'openChest' };
export type MapFeatureOutcome = {
  service?: string;
  checkpoint: Checkpoint;
  status: 'active' | 'defeated';
  trapRoll: ReturnType<typeof rollOpposed> | null;
  reward: ChestReward | SecretTreasure | null;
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
  if (canOpenSecret(checkpoint)) return true;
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
function openSecretChest(checkpoint: Checkpoint): MapFeatureOutcome | null {
  const room = checkpoint.world.secretRoom!;
  // Keep the loot stream independent of how many Navigation dice were rolled.
  const reward = new LootRoller(checkpoint.wave, featureRandom(room.seed ^ 0x9e3779b9)).secretChest();
  const next = applyVictoryLoot(checkpoint, reward);
  if (!Number.isSafeInteger(next.inventory[reward.gear])) return null;
  next.consumables = { ...next.consumables };
  for (const item of reward.items) {
    const count = (next.consumables[item] ?? 0) + 1;
    if (!Number.isSafeInteger(count)) return null;
    next.consumables[item] = count;
  }
  return {
    checkpoint: recordSearch(next, { ...checkpoint.secretSearch!, opened: true }),
    status: 'active',
    trapRoll: null,
    reward,
  };
}

export function resolveMapFeature(
  checkpoint: Checkpoint,
  action: MapFeatureAction,
): MapFeatureOutcome | null {
  if (action.type === 'useSanctuary') {
    const result = useSanctuary(checkpoint, action);
    return (
      result && {
        ...result,
        checkpoint: discoverMapTrap(result.checkpoint),
        status: 'active',
        trapRoll: null,
      }
    );
  }
  if (action.type === 'searchPassage') {
    const step = STEP_OFFSETS[action.direction];
    if (!step) return null;
    const position = { x: checkpoint.position.x + step.x, y: checkpoint.position.y + step.y };
    const moved = { ...checkpoint, position };
    const searched = searchOnApproach(moved);
    return moved === searched
      ? null
      : { checkpoint: searched, status: 'active', trapRoll: null, reward: null };
  }
  if (action.type === 'openChest' && canOpenSecret(checkpoint)) return openSecretChest(checkpoint);
  return resolveChestOrTrap(checkpoint, action);
}

function resolveChestOrTrap(
  checkpoint: Checkpoint,
  action: Exclude<MapFeatureAction, SanctuaryAction | { type: 'searchPassage' }>,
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
  let next: Checkpoint = {
    ...checkpoint,
    mapFeatures: { ...progress, trapSpent: progress.trapSpent || !!triggered },
  };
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
  if (next.blessing) next = clampConsumableCaps(next);
  if (action.type === 'stepOnTrap') return { checkpoint: next, status: 'active', trapRoll, reward: null };

  const reward = new LootRoller(checkpoint.wave, featureRandom(layout.chest.seed)).chest();
  if (reward.kind === 'gear') {
    const count = (next.inventory[reward.item] ?? 0) + 1;
    if (!Number.isSafeInteger(count)) return null;
    next.inventory = { ...next.inventory, [reward.item]: count };
  } else {
    const count = (next.consumables[reward.item] ?? 0) + 1;
    if (!Number.isSafeInteger(count)) return null;
    next.consumables = { ...next.consumables, [reward.item]: count };
  }
  next.mapFeatures!.chestOpened = true;
  if (checkpoint.wave === 1) next.initialChestOpened = true;
  return { checkpoint: next, status: 'active', trapRoll, reward };
}

export function initializeMapFeatures({
  secretSearch: _search,
  sanctuarySearch: _sanctuary,
  ...saved
}: Checkpoint): Checkpoint {
  const checkpoint = {
    ...saved,
    ...(saved.wave === 1 && saved.initialSecretSearch && { secretSearch: saved.initialSecretSearch }),
    ...(saved.wave === 1 &&
      saved.initialSanctuarySearch && { sanctuarySearch: saved.initialSanctuarySearch }),
  };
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
    detection: hero.skills.detection + wildSenses(hero),
  });
  return next === progress ? checkpoint : { ...checkpoint, mapFeatures: next };
}

export { featureRandom } from './dice';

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
  return rollOpposed(new Wave(wave).trapAttackPool(trap.tier), defense, rng);
}
