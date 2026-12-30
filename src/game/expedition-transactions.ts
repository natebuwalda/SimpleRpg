import { prepareMagic } from './wizard';
import { validClassSettlement } from './consumable-save';
import { Character } from './character';
import { Consumables, ExplorationItems, type EncounterSettlement } from './consumable-effects';
import type { ConsumableId } from './consumables';
import { Expedition, createOffer } from './expedition';
import { isExpeditionDifficulty, type ExpeditionDifficulty } from './expedition-routes';
import {
  clampExpeditionVitals,
  validExpeditionId,
  validExpeditionSeed,
  type ExpeditionProgress,
  type ExpeditionOffers,
} from './expedition-save';
import {
  createExpeditionRun,
  enterExpeditionMap,
  projectExpeditionMap,
  transitionExpeditionMap,
} from './expedition-session';
import { Equipment, equippedCharacter, type GearLoadout } from './gear';
import { applyVictoryLoot, isValidVictoryLoot, type VictoryAward } from './loot';
import { featureRandom } from './map-features';
import { monsterThreat } from './monster-rarity';
import { Progression, type Rating } from './progression';
import type { KitTier, SharedCharacterState } from './roster';
import { STEP_OFFSETS } from './terrain';
import { GameStateKind, type Direction, type GameState, type Checkpoint } from './types';
import { Wave } from './waves';

export type ExpeditionStoreAction =
  | { type: 'kit'; tier: KitTier; runId?: string }
  | ({ runId: string } & (
      | { type: 'offer'; seed: number; difficulty?: ExpeditionDifficulty }
      | { type: 'scout'; seed: number }
      | { type: 'start' }
      | { type: 'bypass' | 'cancelBypass' | 'confirmBypass' | 'advance' | 'retreat' }
      | { type: 'enter'; node: number; seed: number }
      | { type: 'move'; direction: Direction; seed: number }
      | import('./types').MapPreparation
      | { type: 'useItem'; item: ConsumableId }
      | { type: 'gear'; loadout: GearLoadout }
      | { type: 'spend'; rating: Rating }
      | {
          type: 'settle';
          outcome: EncounterSettlement;
          hp: number;
          currentResources: number;
          loot?: VictoryAward['loot'];
        }
    ));

type ExpeditionChange = {
  expedition: ExpeditionProgress | null;
  shared: SharedCharacterState;
  expeditionOffers?: ExpeditionOffers;
};

export function resumeExpeditionFight(
  save: ExpeditionProgress,
  shared: SharedCharacterState,
): Extract<GameState, { kind: 'battle' }> | null {
  const checkpoint = projectExpeditionMap(save.run, shared);
  if (!checkpoint || !save.pendingFight) return null;
  const { seed, direction, encounterId } = save.pendingFight;
  const resumed = transitionExpeditionMap(
    save.run,
    shared,
    { kind: GameStateKind.Exploring, checkpoint },
    { type: 'move', direction },
    featureRandom(seed),
  );
  return resumed?.play.kind === GameStateKind.Battle && resumed.play.encounterId === encounterId
    ? resumed.play
    : null;
}

export function changeExpedition(
  save: ExpeditionProgress | null,
  shared: SharedCharacterState,
  action: ExpeditionStoreAction,
  offers: ExpeditionOffers = {},
): ExpeditionChange | null {
  const hero = equippedCharacter(shared);
  const active = save && save.run.route.phase !== 'ended' ? save : null;
  if (action.type === 'kit') {
    if (!shared.ownedKitTiers.includes(action.tier)) return null;
    if (active && (active.pendingFight || (action.runId && action.runId !== active.run.route.runId)))
      return null;
    const nextShared = { ...shared, equippedKitTier: action.tier };
    if (!active) return { shared: nextShared, expedition: save };
    const route = new Expedition(active.run.route).equipKit(action.tier, shared.ownedKitTiers, hero);
    return route ? { shared: nextShared, expedition: { ...active, run: { ...active.run, route } } } : null;
  }
  if (!validExpeditionId(action.runId)) return null;
  if (action.type === 'offer' || action.type === 'start') return prepareExpedition(action);
  if (!active || action.runId !== active.run.route.runId) return null;
  const { pendingFight } = active;
  if (pendingFight) return action.type === 'settle' ? settleFight(active, shared, action) : null;
  if (action.type === 'settle') return null;
  return updateRun(active, shared, action, hero);

  function prepareExpedition(
    action: Extract<ExpeditionStoreAction, { type: 'offer' | 'start' }>,
  ): ExpeditionChange | null {
    if (action.type === 'offer') {
      const difficulty = action.difficulty ?? 'easy';
      if (
        active ||
        !isExpeditionDifficulty(difficulty) ||
        !validExpeditionSeed(action.seed) ||
        offers[difficulty] ||
        save?.run.route.runId === action.runId ||
        Object.values(offers).some((offer) => offer.runId === action.runId)
      )
        return null;
      const preview = {
        kind: 'offer' as const,
        runId: action.runId,
        offer: createOffer(hero, featureRandom(action.seed), difficulty),
      };
      return { shared, expedition: save, expeditionOffers: { ...offers, [difficulty]: preview } };
    }
    const preview = Object.values(offers).find((offer) => offer.runId === action.runId);
    if (active || !preview) return null;
    return {
      shared,
      expeditionOffers: {},
      expedition: {
        kind: 'run',
        run: createExpeditionRun(preview.runId, preview.offer, shared),
        mapSeeds: {},
        pendingFight: null,
        lastScouting: null,
        rewards: [],
      },
    };
  }
}

function updateRun(
  active: ExpeditionProgress,
  shared: SharedCharacterState,
  action: Exclude<ExpeditionStoreAction, { type: 'kit' | 'offer' | 'start' | 'settle' }>,
  hero: ReturnType<typeof equippedCharacter>,
): ExpeditionChange | null {
  const { run } = active;
  switch (action.type) {
    case 'scout': {
      if (!validExpeditionSeed(action.seed)) return null;
      const result = new Expedition(run.route).scout(hero, featureRandom(action.seed));
      if (!result) return null;
      const { pressure, scouting, state: route } = result;
      return {
        shared,
        expedition: {
          ...active,
          run: { ...run, route },
          lastScouting: { nodeId: route.nodes[route.cursor].id, pressure, scouting },
        },
      };
    }
    case 'enter': {
      if (!validExpeditionSeed(action.seed)) return null;
      const entered = enterExpeditionMap(run, action.node, featureRandom(action.seed));
      if (!entered) return null;
      const nodeId = entered.route.nodes[action.node].id;
      return {
        shared,
        expedition: {
          ...active,
          run: entered,
          mapSeeds: { ...active.mapSeeds, [nodeId]: active.mapSeeds[nodeId] ?? action.seed },
        },
      };
    }
    case 'move': {
      if (!validExpeditionSeed(action.seed) || !Object.hasOwn(STEP_OFFSETS, action.direction)) return null;
      const checkpoint = projectExpeditionMap(run, shared);
      if (!checkpoint) return null;
      const moved = transitionExpeditionMap(
        run,
        shared,
        { kind: GameStateKind.Exploring, checkpoint },
        { type: 'move', direction: action.direction },
        featureRandom(action.seed),
      );
      if (!moved) return null;
      const fight =
        moved.play.kind === GameStateKind.Battle
          ? { encounterId: moved.play.encounterId, direction: action.direction, seed: action.seed }
          : null;
      return { shared, expedition: { ...active, run: moved.run, pendingFight: fight } };
    }
    default:
      return updateHeroOrRoute(active, shared, action);
  }
}

function updateHeroOrRoute(
  active: ExpeditionProgress,
  shared: SharedCharacterState,
  action: Exclude<
    ExpeditionStoreAction,
    { type: 'kit' | 'offer' | 'start' | 'settle' | 'scout' | 'enter' | 'move' }
  >,
): ExpeditionChange | null {
  const { run } = active;
  switch (action.type) {
    case 'prepareMagic': {
      const checkpoint = projectExpeditionMap(run, shared);
      const next = checkpoint && prepareMagic(checkpoint, action);
      if (!next) return null;
      return {
        shared,
        expedition: {
          ...active,
          run: { ...run, vitals: { ...run.vitals, army: next.army, preparations: next.preparations } },
        },
      };
    }
    case 'useItem': {
      const checkpoint = projectExpeditionMap(run, shared);
      const used = checkpoint && new ExplorationItems(checkpoint, true).use(action.item);
      if (!used) return null;
      const { hp, currentResources, consumables, activeElixir, overextended, warriorCharge } = used;
      return {
        shared: { ...shared, consumables },
        expedition: {
          ...active,
          run: {
            ...run,
            vitals: {
              ...run.vitals,
              hp,
              currentResources: currentResources ?? 0,
              activeElixir,
              overextended,
              warriorCharge,
            },
          },
        },
      };
    }
    case 'gear': {
      const swapped = new Equipment(shared.equipment).swap(shared.inventory, action.loadout);
      if (!swapped) return null;
      const nextShared = { ...shared, ...swapped };
      return { shared: nextShared, expedition: { ...active, run: clampExpeditionVitals(run, nextShared) } };
    }
    case 'spend': {
      const progression = new Progression(shared.progression).spendPoint(action.rating);
      if (
        progression === shared.progression ||
        !new Character(new Progression(progression).applyTo(shared.character)).hasSupportedCombatPools
      )
        return null;
      const nextShared = { ...shared, progression };
      return { shared: nextShared, expedition: { ...active, run: clampExpeditionVitals(run, nextShared) } };
    }
    case 'bypass':
    case 'cancelBypass':
    case 'confirmBypass':
    case 'advance':
    case 'retreat': {
      const route = new Expedition(run.route).apply({ type: action.type });
      return route ? { shared, expedition: { ...active, run: { ...run, route } } } : null;
    }
  }
}

type FightSettlement = Extract<ExpeditionStoreAction, { type: 'settle' }>;

function validSettlement(action: FightSettlement, encounterId: string, checkpoint: Checkpoint) {
  const { outcome, hp, currentResources } = action;
  return !(
    !outcome ||
    !validClassSettlement(checkpoint, outcome) ||
    outcome.encounterId !== encounterId ||
    !Array.isArray(outcome.used) ||
    !Number.isSafeInteger(hp) ||
    hp < 0 ||
    !Number.isSafeInteger(currentResources) ||
    currentResources < 0 ||
    (outcome.result !== 'escaped' && outcome.result !== 'victory' && outcome.result !== 'defeat') ||
    (outcome.result === 'defeat' ? hp !== 0 : hp === 0)
  );
}

function settleFight(
  save: ExpeditionProgress,
  shared: SharedCharacterState,
  action: FightSettlement,
): ExpeditionChange | null {
  const { run, pendingFight } = save;
  const { outcome, hp, currentResources, loot } = action;
  const checkpoint = projectExpeditionMap(run, shared);
  if (!pendingFight || !checkpoint || !validSettlement(action, pendingFight.encounterId, checkpoint))
    return null;
  const node = run.route.nodes[run.route.mapNode!];
  const encounter = checkpoint.world.encounters.find((monster) => monster.id === outcome.encounterId);
  if (!encounter || checkpoint.completedEncounterIds.includes(encounter.id)) return null;

  const finished = new Consumables(checkpoint).replay(outcome);
  if (!finished) return null;
  const { consumables, ...effects } = finished;
  let nextShared = { ...shared, consumables };
  const { bankedMomentum } = outcome;
  let nextRun = {
    ...run,
    vitals: {
      hp,
      currentResources,
      ...effects,
      preparations: outcome.preparations,
      army: outcome.army,
      bankedMomentum,
    },
  };
  const rewards = [...save.rewards];
  if (outcome.result === 'victory') {
    if (
      !loot ||
      !isValidVictoryLoot(
        loot,
        node.effectiveWave,
        monsterThreat(encounter),
        encounter.rarity,
        shared.character.specialization === 'masterThief',
      )
    )
      return null;
    const { progression, creditedXp } = new Progression(shared.progression).creditXp(
      new Wave(node.effectiveWave).monsterStats(encounter, 'rarity').xp,
    );
    const { gold, inventory, consumables: bag } = applyVictoryLoot({ ...checkpoint, consumables }, loot);
    nextShared = { ...nextShared, progression, gold, inventory, consumables: bag };
    const completedEncounterIds = [...checkpoint.completedEncounterIds, encounter.id];
    nextRun = {
      ...nextRun,
      maps: {
        ...run.maps,
        [node.id]: { world: checkpoint.world, position: checkpoint.position, completedEncounterIds },
      },
    };
    rewards.push({
      kind: 'monster',
      nodeId: node.id,
      award: { encounterId: encounter.id, loot },
      xp: creditedXp,
    });
    if (completedEncounterIds.length === checkpoint.world.encounters.length) {
      nextRun = { ...nextRun, route: new Expedition(run.route).apply({ type: 'mapCleared' })! };
      const { kitTier, materialReward } = node;
      rewards.push({ kind: 'clear', nodeId: node.id, kitTier, materialReward });
      if (materialReward) {
        const count = nextShared.materials[materialReward] ?? 0;
        nextShared = {
          ...nextShared,
          materials: {
            ...nextShared.materials,
            [materialReward]: Math.min(count + 1, Number.MAX_SAFE_INTEGER),
          },
        };
      }
      if (kitTier && !nextShared.ownedKitTiers.includes(kitTier))
        nextShared = { ...nextShared, ownedKitTiers: [...nextShared.ownedKitTiers, kitTier] };
    }
  } else {
    if (loot !== undefined) return null;
    if (outcome.result === 'defeat')
      nextRun = { ...nextRun, route: new Expedition(run.route).apply({ type: 'defeat' })! };
  }
  const capped = clampExpeditionVitals(nextRun, nextShared);
  if (capped.vitals.hp !== hp || capped.vitals.currentResources !== currentResources) return null;
  return {
    shared: nextShared,
    expedition: {
      ...save,
      run: capped,
      pendingFight: null,
      rewards,
      ...(outcome.result === 'defeat' ? { defeatedAt: node.id } : {}),
    },
  };
}
