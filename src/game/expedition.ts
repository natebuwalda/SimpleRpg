import { wildSenses } from './character';
import { rollMaterial, type MaterialId } from './materials';
import {
  EXPEDITION_ROUTES,
  expeditionSites,
  type ExpeditionDifficulty,
  type ExpeditionSite,
} from './expedition-routes';
import type { CharacterData } from './character';
import {
  MAX_COMBAT_POOL,
  rollOpposed,
  rollPool,
  type OpposedRoll,
  type PoolRoll,
  type RandomSource,
} from './dice';
import type { KitTier } from './roster';
import { MAX_WAVE } from './waves';

type NodeReward = { kitTier: KitTier | null; materialReward: MaterialId | null };

type NodeDefinition = ExpeditionSite &
  NodeReward & {
    effectiveWave: number;
    maximumHealth: number;
    defense: number;
    pressure: number;
  };

const nodeStatuses = ['hidden', 'scouting', 'bypassable', 'bypassed', 'required', 'cleared'] as const;
type NodeStatus = (typeof nodeStatuses)[number];
export function isNodeStatus(value: unknown): value is NodeStatus {
  return nodeStatuses.some((candidate) => candidate === value);
}

export type ExpeditionNode = NodeDefinition & { health: number; status: NodeStatus };
export type ExpeditionOffer = {
  difficulty: ExpeditionDifficulty;
  biome: (typeof EXPEDITION_ROUTES)[ExpeditionDifficulty]['biome'];
  discovery: PoolRoll;
  nodes: readonly NodeDefinition[];
};

const endReasons = ['cleared', 'bypassed', 'defeated', 'retreated'] as const;
type EndReason = (typeof endReasons)[number];
export function isEndReason(value: unknown): value is EndReason {
  return endReasons.some((candidate) => candidate === value);
}

export type ExpeditionState = {
  runId: string;
  offer: ExpeditionOffer;
  phase: 'route' | 'map' | 'ended';
  nodes: readonly ExpeditionNode[];
  cursor: number;
  finale: number;
  mapNode: number | null;
  endReason: EndReason | null;
  bypassWarning: boolean;
  equippedKitTier: KitTier;
  fortitude: number;
  maximumFortitude: number;
};

export type ExpeditionAction =
  | { type: 'bypass' | 'confirmBypass' | 'cancelBypass' | 'advance' | 'mapCleared' | 'defeat' | 'retreat' }
  | { type: 'enter'; node: number };

export type ScoutingResult = {
  pressure: OpposedRoll;
  scouting: OpposedRoll;
  state: ExpeditionState;
};

export function effectiveWaves(successes: number, nodes: number): number[] {
  if (!Number.isSafeInteger(successes) || successes < 0 || !Number.isSafeInteger(nodes) || nodes < 2) {
    throw new RangeError('A route needs at least two nodes and a nonnegative discovery result');
  }
  const finalWave = Math.min(MAX_WAVE, Math.max(2, successes));
  const span = finalWave - 2;
  const totalWeight = (nodes * (nodes - 1)) / 2;
  const gaps = Array.from({ length: nodes - 1 }, (_, index) => {
    const weightedSpan = span * (index + 1);
    return { index, points: Math.floor(weightedSpan / totalWeight), remainder: weightedSpan % totalWeight };
  });
  const remaining = span - gaps.reduce((total, gap) => total + gap.points, 0);
  const byRemainder = [...gaps].sort((a, b) => b.remainder - a.remainder || b.index - a.index);
  for (const gap of byRemainder.slice(0, remaining)) gap.points++;

  const backward = [finalWave];
  for (const { points } of gaps) backward.push(backward[backward.length - 1] - points);
  return backward.reverse();
}

function cappedPool(attribute: number, skill: number): number {
  return Math.min(MAX_COMBAT_POOL, attribute + skill);
}

export function createOffer(
  hero: CharacterData,
  rng: RandomSource = Math.random,
  difficulty: ExpeditionDifficulty = 'easy',
): ExpeditionOffer {
  const discovery = rollPool(
    cappedPool(hero.attributes.cunning, hero.skills.navigation + wildSenses(hero)),
    rng,
  );
  const { nodes, kitTier, materialTier } = EXPEDITION_ROUTES[difficulty];
  if (difficulty === 'easy') {
    return offerFromDiscovery(discovery, difficulty, [
      { kitTier, materialReward: null },
      { kitTier: null, materialReward: rollMaterial(rng) },
    ]);
  }
  const count = 2 + Math.floor(rng() * (nodes.length - 1));
  const rewards = Array.from({ length: count }, (_, index): NodeReward => {
    if (index === count - 1) return { kitTier, materialReward: null };
    const materialReward = index === 0 || rng() < 0.5 ? rollMaterial(rng, materialTier) : null;
    return { kitTier: null, materialReward };
  });
  return offerFromDiscovery(discovery, difficulty, rewards);
}

export function offerFromDiscovery(
  discovery: PoolRoll,
  difficulty: ExpeditionDifficulty,
  rewards: readonly NodeReward[],
): ExpeditionOffer {
  const waves = effectiveWaves(discovery.successes, rewards.length);
  const nodes = expeditionSites(difficulty, rewards.length).map((site, index) => {
    const effectiveWave = waves[index];
    const { kitTier, materialReward } = rewards[index];
    return {
      ...site,
      effectiveWave,
      maximumHealth: effectiveWave + 1,
      defense: effectiveWave + 1,
      pressure: effectiveWave + 2,
      kitTier,
      materialReward,
    };
  });
  return { difficulty, biome: EXPEDITION_ROUTES[difficulty].biome, discovery, nodes };
}

export function maximumExpeditionFortitude(hero: CharacterData, tier: KitTier): number {
  return 2 * tier + Math.floor(hero.skills.willpower / 2);
}

export function startExpedition(
  runId: string,
  offer: ExpeditionOffer,
  hero: CharacterData,
  equippedKitTier: KitTier,
): ExpeditionState {
  const maximumFortitude = maximumExpeditionFortitude(hero, equippedKitTier);
  return {
    runId,
    offer,
    equippedKitTier,
    maximumFortitude,
    fortitude: maximumFortitude,
    phase: 'route',
    cursor: 0,
    finale: offer.nodes.length - 1,
    mapNode: null,
    endReason: null,
    bypassWarning: false,
    nodes: offer.nodes.map((node, index) => ({
      ...node,
      health: node.maximumHealth,
      status: index === 0 ? 'scouting' : 'hidden',
    })),
  };
}

function updateNode(
  state: ExpeditionState,
  index: number,
  update: Partial<Pick<ExpeditionNode, 'health' | 'status'>>,
): ExpeditionState {
  return { ...state, nodes: state.nodes.map((node, i) => (i === index ? { ...node, ...update } : node)) };
}

function end(state: ExpeditionState, endReason: EndReason): ExpeditionState {
  return { ...state, phase: 'ended', endReason, mapNode: null, bypassWarning: false };
}

export class Expedition {
  constructor(private readonly state: Readonly<ExpeditionState>) {}

  scout(hero: CharacterData, rng: RandomSource = Math.random): ScoutingResult | null {
    const state = this.state;
    const node = state.nodes[state.cursor];
    if (state.phase !== 'route' || node.status !== 'scouting') return null;

    const pressure = rollOpposed(
      node.pressure,
      cappedPool(hero.attributes.resistance, hero.skills.willpower),
      rng,
    );
    const scouting = rollOpposed(cappedPool(hero.attributes.cunning, hero.skills.evasion), node.defense, rng);
    const fortitude = Math.max(0, state.fortitude - pressure.damage);
    const health = Math.max(0, node.health - scouting.damage);
    const status = health === 0 ? 'bypassable' : fortitude === 0 ? 'required' : 'scouting';
    const next = updateNode(state, state.cursor, { health, status });
    return {
      pressure,
      scouting,
      state: { ...next, fortitude, finale: fortitude === 0 ? state.cursor : state.finale },
    };
  }

  equipKit(tier: KitTier, ownedTiers: readonly KitTier[], hero: CharacterData): ExpeditionState | null {
    const state = this.state;
    if (state.phase !== 'route' || state.bypassWarning || !ownedTiers.includes(tier)) return null;
    const maximumFortitude = maximumExpeditionFortitude(hero, tier);
    return {
      ...state,
      equippedKitTier: tier,
      maximumFortitude,
      fortitude: Math.min(state.fortitude, maximumFortitude),
    };
  }

  apply(action: ExpeditionAction): ExpeditionState | null {
    const state = this.state;
    if (state.phase === 'ended') return null;
    if (action.type === 'retreat') return end(state, 'retreated');

    if (state.phase === 'map') {
      if (state.mapNode === null) return null;
      if (action.type === 'defeat') return end(state, 'defeated');
      if (action.type !== 'mapCleared') return null;
      const cleared = updateNode(state, state.mapNode, { status: 'cleared' });
      return state.mapNode === state.finale
        ? end(cleared, 'cleared')
        : { ...cleared, phase: 'route', mapNode: null };
    }

    if (state.bypassWarning) {
      if (action.type === 'cancelBypass') return { ...state, bypassWarning: false };
      if (action.type === 'confirmBypass')
        return end(updateNode(state, state.cursor, { status: 'bypassed' }), 'bypassed');
      return null;
    }

    return this.applyRouteAction(action);
  }

  private applyRouteAction(action: ExpeditionAction): ExpeditionState | null {
    const state = this.state;
    const current = state.nodes[state.cursor];
    switch (action.type) {
      case 'bypass':
        if (current.status !== 'bypassable') return null;
        if (state.cursor === state.finale) return { ...state, bypassWarning: true };
        return updateNode(state, state.cursor, { status: 'bypassed' });
      case 'advance': {
        if (state.cursor >= state.finale || (current.status !== 'bypassed' && current.status !== 'cleared'))
          return null;
        const cursor = state.cursor + 1;
        return updateNode({ ...state, cursor }, cursor, { status: 'scouting' });
      }
      case 'enter': {
        const target = state.nodes[action.node];
        const currentMap =
          action.node === state.cursor && (target?.status === 'bypassable' || target?.status === 'required');
        const revisit = action.node <= state.cursor && target?.status === 'bypassed' && state.fortitude > 0;
        if (!currentMap && !revisit) return null;
        return { ...state, phase: 'map', mapNode: action.node };
      }
      default:
        return null;
    }
  }
}
