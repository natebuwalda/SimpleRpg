import { World } from './world';
import { Character } from './character';
import { startingResources } from './combat-actions';
import { Consumables, type ConsumableState, type EncounterSettlement } from './consumable-effects';
import type { RandomSource } from './dice';
import {
  Expedition,
  startExpedition,
  type ExpeditionNode,
  type ExpeditionOffer,
  type ExpeditionState,
} from './expedition';
import { createEncounterMap } from './expedition-maps';
import { equippedCharacter } from './gear';
import type { VictoryAward } from './loot';
import { adventureFields, type SharedCharacterState } from './roster';
import { transition } from './session';
import { GameStateKind, type GameCommand, type Checkpoint, type GameState } from './types';

type ExpeditionVitals = Pick<Checkpoint, 'hp' | 'preparations' | 'army' | 'bankedMomentum'> &
  Omit<ConsumableState, 'consumables'> & { currentResources: number };
type MapProgress = Pick<Checkpoint, 'world' | 'position' | 'completedEncounterIds'>;
type NodeId = ExpeditionNode['id'];
type MapPlay = Extract<GameState, { kind: 'exploring' | 'battle' | 'victory' | 'defeat' }>;

export type ExpeditionRun = {
  route: ExpeditionState;
  vitals: ExpeditionVitals;
  maps: Partial<Record<NodeId, MapProgress>>;
};

type ExpeditionSettlement = {
  runId: string;
  nodeId: NodeId;
  outcome: EncounterSettlement;
  clearedMap: boolean;
  award?: VictoryAward;
  xpAwarded?: number;
};

type MapTransition = {
  run: ExpeditionRun;
  shared: SharedCharacterState;
  play: MapPlay;
  settlement?: ExpeditionSettlement;
};

export function createExpeditionRun(
  runId: string,
  offer: ExpeditionOffer,
  shared: SharedCharacterState,
): ExpeditionRun {
  const character = equippedCharacter(shared);
  const { maxHp, resourceCapacity } = new Character(character).stats;
  const currentResources =
    character.classId === 'wizard'
      ? resourceCapacity
      : character.classId === 'cleric'
        ? startingResources(resourceCapacity)
        : 0;
  const { activeElixir, overextended, warriorCharge } = Consumables.empty();
  return {
    route: startExpedition(runId, offer, character, shared.equippedKitTier),
    maps: {},
    vitals: { hp: maxHp, currentResources, activeElixir, overextended, warriorCharge },
  };
}

export function enterExpeditionMap(
  run: ExpeditionRun,
  index: number,
  rng: RandomSource = Math.random,
): ExpeditionRun | null {
  const route = new Expedition(run.route).apply({ type: 'enter', node: index });
  if (!route) return null;
  const node = route.nodes[index];
  if (run.maps[node.id]) return { ...run, route };
  const world = createEncounterMap(node, rng);
  return {
    ...run,
    route,
    maps: { ...run.maps, [node.id]: { world, position: { ...world.spawn }, completedEncounterIds: [] } },
  };
}

export function projectExpeditionMap(run: ExpeditionRun, shared: SharedCharacterState): Checkpoint | null {
  const { phase, mapNode, nodes } = run.route;
  if (phase !== 'map' || mapNode === null) return null;
  const node = nodes[mapNode];
  const map = run.maps[node.id];
  if (!map) return null;
  return {
    ...adventureFields(shared),
    ...run.vitals,
    ...map,
    version: 24,
    wave: node.effectiveWave,
    waveRules: 'rarity',
    initialWorld: map.world,
    shops: [],
    earlyBlackMarketWave: null,
    biomeRotation: null,
  };
}

export function transitionExpeditionMap(
  run: ExpeditionRun,
  shared: SharedCharacterState,
  play: MapPlay,
  action: GameCommand,
  rng: RandomSource = Math.random,
  lootRng: RandomSource = Math.random,
): MapTransition | null {
  const checkpoint = projectExpeditionMap(run, shared);
  const { mapNode } = run.route;
  if (!checkpoint || mapNode === null || play.kind === GameStateKind.Defeat) return null;

  const input: MapPlay = play.kind === GameStateKind.Exploring ? { ...play, checkpoint } : play;
  const next = transition(input, action, rng, lootRng, 'expedition');
  if (next === input || next.kind === GameStateKind.Title || next.kind === GameStateKind.Shopping)
    return null;
  if (next.kind === GameStateKind.Battle) return { run, shared, play: next };

  const nodeId = run.route.nodes[mapNode].id;
  const {
    hp,
    currentResources = 0,
    activeElixir,
    overextended,
    warriorCharge,
    position,
    completedEncounterIds,
    world,
    progression,
    gold,
    inventory,
    consumables,
  } = next.checkpoint;
  const clearedMap =
    next.kind === GameStateKind.Victory && new World(next.checkpoint).remainingMonsterCount === 0;
  const route =
    next.kind === GameStateKind.Defeat
      ? new Expedition(run.route).apply({ type: 'defeat' })!
      : clearedMap
        ? new Expedition(run.route).apply({ type: 'mapCleared' })!
        : run.route;
  return {
    run: {
      route,
      vitals: {
        hp,
        currentResources,
        activeElixir,
        overextended,
        warriorCharge,
        preparations: next.checkpoint.preparations,
        ...(next.checkpoint.army && { army: next.checkpoint.army }),
        ...(next.checkpoint.bankedMomentum && { bankedMomentum: next.checkpoint.bankedMomentum }),
      },
      maps: { ...run.maps, [nodeId]: { world, position, completedEncounterIds } },
    },
    shared: { ...shared, progression, gold, inventory, consumables },
    play: next,
    ...(next.settlement
      ? {
          settlement: {
            runId: route.runId,
            nodeId,
            outcome: next.settlement,
            clearedMap,
            ...(next.kind === GameStateKind.Victory ? { award: next.award, xpAwarded: next.xpAwarded } : {}),
          },
        }
      : {}),
  };
}
