import { deriveStats } from './character';
import { withElixir } from './consumable-effects';
import { parseConsumables } from './consumable-save';
import { MAX_COMBAT_POOL, type OpposedRoll, type PoolRoll } from './dice';
import { maximumExpeditionFortitude, offerFromDiscovery, type ExpeditionNode, type ExpeditionOffer } from './expedition';
import { EXPEDITION_ROUTES, isExpeditionDifficulty, type ExpeditionDifficulty } from './expedition-routes';
import { createEncounterMap } from './expedition-maps';
import type { ExpeditionRun } from './expedition-session';
import { equippedCharacter } from './gear';
import { isValidVictoryLoot, type VictoryAward } from './loot';
import { featureRandom } from './map-features';
import { isMaterialId, type MaterialId } from './materials';
import { monsterThreat } from './monster-rarity';
import type { KitTier, SharedCharacterState } from './roster';
import { isWalkable, STEP_OFFSETS } from './terrain';
import type { Direction, EncounterId } from './types';
import { monsterStats } from './waves';

export type NodeId = ExpeditionNode['id'];
type Reward =
  | { kind: 'monster'; nodeId: NodeId; award: VictoryAward; xp: number }
  | { kind: 'clear'; nodeId: NodeId; kitTier: KitTier | null; materialReward: MaterialId | null };

export type ExpeditionProgress = {
  kind: 'run';
  run: ExpeditionRun;
  mapSeeds: Partial<Record<NodeId, number>>;
  pendingFight: { encounterId: EncounterId; direction: Direction; seed: number } | null;
  defeatedAt?: NodeId;
  lastScouting: { nodeId: NodeId; pressure: OpposedRoll; scouting: OpposedRoll } | null;
  rewards: Reward[];
};
export type ExpeditionPreview = { kind: 'offer'; runId: string; offer: ExpeditionOffer };
export type ExpeditionOffers = Partial<Record<ExpeditionDifficulty, ExpeditionPreview>>;

const nodeStatuses = new Set(['hidden', 'scouting', 'bypassable', 'bypassed', 'required', 'cleared']);
const endings = new Set(['cleared', 'bypassed', 'defeated', 'retreated']);

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function natural(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function validExpeditionSeed(value: unknown): value is number {
  return natural(value) && value <= 0xffffffff;
}

export function validExpeditionId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function pool(value: unknown): value is PoolRoll {
  if (!record(value) || !Array.isArray(value.original) || !Array.isArray(value.bonus)
    || value.original.length > MAX_COMBAT_POOL || value.bonus.length > MAX_COMBAT_POOL) return false;
  const faces = [...value.original, ...value.bonus];
  return faces.every(face => Number.isInteger(face) && face >= 1 && face <= 10)
    && value.bonus.length === value.original.filter(face => face === 10).length
    && value.successes === faces.filter(face => face >= 8).length;
}

function opposed(value: unknown): value is OpposedRoll {
  return record(value) && pool(value.attack) && pool(value.defense)
    && value.damage === Math.max(0, value.attack.successes - value.defense.successes);
}

function validOffer(value: unknown): value is ExpeditionOffer {
  if (!record(value) || !isExpeditionDifficulty(value.difficulty) || !pool(value.discovery) || !Array.isArray(value.nodes)) return false;
  const { difficulty, discovery, nodes } = value;
  const definition = EXPEDITION_ROUTES[difficulty];
  if (nodes.length < 2 || nodes.length > definition.nodes.length) return false;
  const rewards = nodes.map((node, index) => {
    if (!record(node)) return null;
    const { kitTier, materialReward } = node;
    const kitIndex = difficulty === 'easy' ? 0 : nodes.length - 1;
    const expectedKit = index === kitIndex ? definition.kitTier : null;
    const materialRequired = difficulty !== 'easy' && index === 0;
    const validMaterial = materialReward === null ? !materialRequired
      : index !== kitIndex && isMaterialId(materialReward) && materialReward.endsWith(':' + definition.materialTier);
    if (kitTier !== expectedKit || !validMaterial) return null;
    return { kitTier: expectedKit, materialReward: materialReward as MaterialId | null };
  });
  return rewards.every(reward => reward !== null) && same(value, offerFromDiscovery(discovery, difficulty, rewards));
}

function upgradeEasyOffer(raw: unknown, version: 27 | 28): unknown {
  if (!record(raw) || raw.difficulty !== 'easy' || !Array.isArray(raw.nodes)) return null;
  const { materialReward, ...offer } = raw;
  return { ...offer, nodes: raw.nodes.map(node => upgradeEasyNode(node, version === 27 ? null : materialReward)) };
}

function upgradeEasyNode(raw: unknown, materialReward: unknown): unknown {
  if (!record(raw)) return raw;
  return { ...raw, kitTier: raw.id === 'moss-hollow' ? 2 : null,
    materialReward: raw.id === 'briar-crossing' ? materialReward : null };
}

export function parseExpeditionPreview(value: unknown, legacy?: 27 | 28): ExpeditionPreview | null {
  if (!record(value) || value.kind !== 'offer' || !validExpeditionId(value.runId)) return null;
  const offer = legacy ? upgradeEasyOffer(value.offer, legacy) : value.offer;
  return validOffer(offer) ? { kind: 'offer', runId: value.runId, offer } : null;
}

export function parseExpeditionOffers(value: unknown): ExpeditionOffers | null {
  if (!record(value)) return null;
  const offers: ExpeditionOffers = {};
  const ids = new Set<string>();
  for (const [difficulty, raw] of Object.entries(value)) {
    if (!isExpeditionDifficulty(difficulty)) return null;
    const preview = parseExpeditionPreview(raw);
    if (!preview || preview.offer.difficulty !== difficulty || ids.has(preview.runId)) return null;
    offers[difficulty] = preview;
    ids.add(preview.runId);
  }
  return offers;
}

export function clampExpeditionVitals(run: ExpeditionRun, shared: SharedCharacterState): ExpeditionRun {
  const equipped = equippedCharacter(shared);
  const stats = deriveStats(withElixir(equipped, run.vitals.activeElixir));
  const maximumFortitude = maximumExpeditionFortitude(equipped, shared.equippedKitTier);
  return {
    ...run,
    route: run.route.phase === 'ended' ? run.route : {
      ...run.route, equippedKitTier: shared.equippedKitTier, maximumFortitude,
      fortitude: Math.min(run.route.fortitude, maximumFortitude),
    },
    vitals: {
      ...run.vitals, hp: Math.min(run.vitals.hp, stats.maxHp),
      currentResources: Math.min(run.vitals.currentResources, stats.resourceCapacity),
      warriorCharge: Math.min(run.vitals.warriorCharge, stats.resourceCapacity),
    },
  };
}

export function clampSavedExpedition(expedition: ExpeditionProgress | null, shared: SharedCharacterState): ExpeditionProgress | null {
  return expedition && expedition.run.route.phase !== 'ended' ? { ...expedition, run: clampExpeditionVitals(expedition.run, shared) } : expedition;
}

export function parseExpedition(value: unknown, shared: SharedCharacterState, legacy?: 27 | 28): ExpeditionProgress | null {
  if (!record(value) || value.kind !== 'run' || !record(value.run) || !record(value.run.route) || !record(value.run.vitals)
    || !record(value.run.maps) || !record(value.mapSeeds) || !Array.isArray(value.rewards)) return null;

  if (legacy) {
    const { run, rewards } = value;
    const route = run.route as Record<string, unknown>;
    const offer = upgradeEasyOffer(route.offer, legacy);
    const rawMaterial = legacy === 28 && record(route.offer) ? route.offer.materialReward : null;
    const nodes = Array.isArray(route.nodes) ? route.nodes.map(node => upgradeEasyNode(node, rawMaterial)) : route.nodes;
    return parseExpedition({ ...value, run: { ...run, route: { ...route, offer, nodes } }, rewards: rewards.map(reward =>
      legacy === 27 && record(reward) && reward.kind === 'clear' ? { ...reward, materialReward: null } : reward) }, shared);
  }

  const { route, vitals, maps } = value.run;
  if (!validExpeditionId(route.runId) || !validOffer(route.offer) || !Array.isArray(route.nodes) || route.nodes.length !== route.offer.nodes.length
    || !natural(route.cursor) || !natural(route.finale) || route.cursor > route.finale || route.finale >= route.nodes.length
    || (route.phase !== 'route' && route.phase !== 'map' && route.phase !== 'ended')
    || typeof route.bypassWarning !== 'boolean' || !natural(route.fortitude) || !natural(route.maximumFortitude)
    || !shared.ownedKitTiers.includes(route.equippedKitTier as KitTier) || route.maximumFortitude < Number(route.equippedKitTier) * 2
    || (route.phase !== 'ended' && route.equippedKitTier !== shared.equippedKitTier) || route.fortitude > route.maximumFortitude
    || (route.phase === 'ended' ? !endings.has(route.endReason as string) : route.endReason !== null)
    || (route.phase === 'map' ? !natural(route.mapNode) || route.mapNode > route.cursor : route.mapNode !== null)) return null;
  const offerNodes = route.offer.nodes;
  if (!route.nodes.every((value, i) => {
    if (!record(value)) return false;
    const { status, health, ...definition } = value;
    return same(definition, offerNodes[i]) && nodeStatuses.has(status as string) && natural(health)
      && health <= offerNodes[i].maximumHealth
      && (i > Number(route.cursor) ? status === 'hidden' && health === offerNodes[i].maximumHealth : i < Number(route.cursor) ? status === 'bypassed' || status === 'cleared' : status !== 'hidden')
      && (status === 'bypassable' || status === 'bypassed' ? health === 0 : status === 'scouting' || status === 'required' ? health > 0 : true);
  })) return null;
  if (route.nodes[route.cursor].status === 'required' && (route.fortitude !== 0 || route.finale !== route.cursor)) return null;
  if (route.fortitude === 0 ? route.finale !== route.cursor || route.nodes[route.cursor].status === 'scouting'
    : route.finale !== route.nodes.length - 1) return null;
  if (route.bypassWarning && (route.phase !== 'route' || route.cursor !== route.finale || route.nodes[route.cursor].status !== 'bypassable')) return null;
  if (!natural(vitals.hp) || !natural(vitals.currentResources) || !parseConsumables({ ...vitals, consumables: shared.consumables })
    || (route.endReason === 'defeated' ? vitals.hp !== 0 : vitals.hp === 0)
    || (vitals.warriorCharge !== 0 && (shared.character.classId !== 'warrior' || !vitals.overextended))) return null;
  if (Object.keys(maps).length !== Object.keys(value.mapSeeds).length) return null;

  const typed = value as unknown as ExpeditionProgress;
  if (value.defeatedAt !== undefined) {
    const node = typed.run.route.nodes.find(candidate => candidate.id === value.defeatedAt);
    if (route.endReason !== 'defeated' || !node || !Object.hasOwn(maps, node.id)
      || !['bypassed', 'bypassable', 'required'].includes(node.status)) return null;
  }
  const capped = clampExpeditionVitals(typed.run, shared);
  if (route.phase !== 'ended' && (!same(capped.vitals, vitals) || capped.route.maximumFortitude !== route.maximumFortitude)) return null;
  for (const [id, entry] of Object.entries(maps)) {
    const node = typed.run.route.nodes.find(candidate => candidate.id === id);
    const seed = value.mapSeeds[id];
    if (!node || node.status === 'hidden' || node.status === 'scouting' || !validExpeditionSeed(seed) || !record(entry) || !record(entry.position) || !Array.isArray(entry.completedEncounterIds)) return null;
    const world = createEncounterMap(node, featureRandom(seed));
    const position = entry.position as { x: number; y: number };
    const completed = entry.completedEncounterIds;
    if (!same(entry.world, world) || !isWalkable(world, position)
      || new Set(completed).size !== completed.length
      || !completed.every(monsterId => world.encounters.some(monster => monster.id === monsterId))
      || world.encounters.some(monster => !completed.includes(monster.id) && same(monster.position, position))
      || (node.status === 'cleared') !== (completed.length === world.encounters.length)) return null;
  }
  if (typed.run.route.nodes.some(node => node.status === 'cleared' && !typed.run.maps[node.id])) return null;
  if (route.phase === 'map') {
    const node = typed.run.route.nodes[route.mapNode as number];
    if (!typed.run.maps[node.id] || !['bypassable', 'bypassed', 'required'].includes(node.status)) return null;
  }
  if (route.endReason === 'cleared' && typed.run.route.nodes[route.finale].status !== 'cleared') return null;
  if (route.endReason === 'bypassed' && typed.run.route.nodes[route.finale].status !== 'bypassed') return null;

  if (value.pendingFight !== null) {
    if (route.phase !== 'map' || !record(value.pendingFight) || !validExpeditionSeed(value.pendingFight.seed)
      || typeof value.pendingFight.direction !== 'string' || !Object.hasOwn(STEP_OFFSETS, value.pendingFight.direction)) return null;
    const pending = typed.pendingFight!;
    const map = typed.run.maps[typed.run.route.nodes[typed.run.route.mapNode!].id]!;
    const offset = STEP_OFFSETS[pending.direction];
    if (!map.world.encounters.some(monster => monster.id === pending.encounterId && !map.completedEncounterIds.includes(monster.id)
      && monster.position.x === map.position.x + offset.x && monster.position.y === map.position.y + offset.y)) return null;
  }
  if (value.lastScouting !== null) {
    if (!record(value.lastScouting) || !opposed(value.lastScouting.pressure) || !opposed(value.lastScouting.scouting)) return null;
    const source = typed.run.route.nodes.find(node => node.id === typed.lastScouting?.nodeId);
    if (!source || value.lastScouting.pressure.attack.original.length !== source.pressure
      || value.lastScouting.scouting.defense.original.length !== source.defense) return null;
  }

  const claims = new Set<string>();
  for (const reward of value.rewards) {
    if (!record(reward)) return null;
    const node = typed.run.route.nodes.find(candidate => candidate.id === reward.nodeId);
    const map = node && typed.run.maps[node.id];
    if (!node || !map) return null;
    let key: string;
    if (reward.kind === 'clear') {
      const { materialReward, kitTier } = node;
      if (node.status !== 'cleared' || reward.kitTier !== kitTier
        || reward.materialReward !== materialReward || (materialReward && !shared.materials[materialReward])
        || (reward.kitTier !== null && !shared.ownedKitTiers.includes(reward.kitTier as KitTier))) return null;
      key = node.id + '/clear';
    } else if (reward.kind === 'monster' && record(reward.award)) {
      const monster = map.world.encounters.find(entry => entry.id === (reward.award as VictoryAward).encounterId);
      if (!monster || !map.completedEncounterIds.includes(monster.id)
        || !isValidVictoryLoot(reward.award.loot, node.effectiveWave, monsterThreat(monster), monster.rarity)
        || !natural(reward.xp) || reward.xp > monsterStats(monster, node.effectiveWave, 'rarity').xp) return null;
      key = node.id + '/' + monster.id;
    } else return null;
    if (claims.has(key)) return null;
    claims.add(key);
  }
  for (const node of typed.run.route.nodes) {
    const map = typed.run.maps[node.id];
    if (map?.completedEncounterIds.some(id => !claims.has(node.id + '/' + id))
      || (node.status === 'cleared' && !claims.has(node.id + '/clear'))) return null;
  }
  return typed;
}
