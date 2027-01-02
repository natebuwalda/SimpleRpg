import { prepareMagic } from '../game/wizard';
import type { RandomSource } from '../game/dice';
import { canChoosePath, isPathFor, type ClassPath } from '../game/specialization';
import { clampSavedExpedition } from '../game/expedition-save';
import { changeExpedition, type ExpeditionStoreAction } from '../game/expedition-transactions';
import { bossStats } from '../game/bosses';
import { isSearchApproach } from '../game/secret-room';
import { BossRoomAccess } from '../game/boss-room';
import { validateSettlements } from '../game/consumable-save';
import { ExplorationItems, clampConsumableCaps, type EncounterSettlement } from '../game/consumable-effects';
import type { ConsumableId } from '../game/consumables';
import { applyShopTrade, type ShopTrade } from '../game/shop-transactions';
import type { PreviousRosterVersion } from '../game/save-keys';
import { applyVault, emptyRoster, poolVault, possessions, returnEquipment } from '../game/vault';
import {
  SaveResultKind,
  type RosterRepository,
  type RosterResult,
  type SaveFailureKind,
} from './roster-repository';
import { parseCheckpoint } from '../game/save';
import {
  adventureFields,
  createSharedCharacter,
  MAX_CHARACTERS,
  projectAdventure,
  withAdventure,
  type CharacterId,
  type RosterSlot,
  type Vault,
  type SharedCharacterState,
} from '../game/roster';
import type { CharacterData, Checkpoint, WorldDefinition, TestCharacterCommand } from '../game/types';
import { Character, isValidCharacter } from '../game/character';
import { startingResources } from '../game/combat-actions';
import { isStartingAllocation, type SkillRatings } from '../game/skills';
import { World, createCheckpoint, generateWorld, restartCheckpoint, startAtTestWave } from '../game/world';
import { createProgression, parseProgression, Progression, type Rating } from '../game/progression';
import { equipPlaytestCopy, stockPlaytestCopy } from '../game/playtest-gear';
import { isWave, Wave } from '../game/waves';
import { monsterThreat } from '../game/monster-rarity';
import { Equipment, equippedCharacter, type GearLoadout } from '../game/gear';
import {
  applyVictoryLoot,
  isValidBossVictoryLoot,
  isValidVictoryLoot,
  type VictoryAward,
} from '../game/loot';
import {
  discoverMapTrap,
  initializeMapFeatures,
  isUnspentFloorTrapAt,
  resolveMapFeature,
  type MapFeatureAction,
  type MapFeatureOutcome,
} from '../game/map-features';
import { discoverAfterCombat } from '../game/map-feature-save';

export interface SlotRevision {
  readonly id: CharacterId;
  readonly expectedRevision: number;
}

export function slotRevision({ id, revision }: Pick<RosterSlot, 'id' | 'revision'>): SlotRevision {
  return { id, expectedRevision: revision };
}

export type RosterCommand =
  | TestCharacterCommand
  | { type: 'create'; character: CharacterData }
  | { type: 'createCharacter'; character: CharacterData }
  | { type: 'reset'; expectedRaw: string; source?: PreviousRosterVersion }
  | (SlotRevision & SlotCommand);

type SlotCommand =
  | { type: 'choosePath'; path: ClassPath }
  | { type: 'newAdventure' }
  | { type: 'updateExpedition'; action: ExpeditionStoreAction }
  | {
      type: 'update';
      checkpoint: Checkpoint;
      status: 'active' | 'defeated';
      awards: readonly VictoryAward[];
      settlements?: readonly EncounterSettlement[];
    }
  | import('../game/types').MapPreparation
  | { type: 'useItem'; item: ConsumableId }
  | { type: 'restart' }
  | { type: 'respecSkills'; skills: SkillRatings }
  | { type: 'delete' }
  | { type: 'findMoreMonsters'; early?: boolean }
  | { type: 'findAndSpawnBoss' }
  | { type: 'spendPoint'; rating: Rating }
  | { type: 'equip'; loadout: GearLoadout }
  | ShopTrade
  | MapFeatureAction;

type AdventureCommand = Exclude<
  RosterCommand,
  {
    type:
      | 'reset'
      | 'create'
      | 'createCharacter'
      | 'delete'
      | 'updateExpedition'
      | 'choosePath'
      | 'createTestCharacter';
  }
>;
type ActiveCommand = Exclude<AdventureCommand, { type: 'newAdventure' | 'respecSkills' | 'restart' }>;
type AdventureChange = {
  checkpoint: Checkpoint;
  status: 'active' | 'defeated';
  featureOutcome?: MapFeatureOutcome;
};

function updateExpedition(previous: RosterSlot, action: ExpeditionStoreAction) {
  if (previous.needsSkillRespec || previous.revision === Number.MAX_SAFE_INTEGER) return null;
  const updated = changeExpedition(previous.expedition, previous.shared, action, previous.expeditionOffers);
  if (!updated) return null;
  let slot: RosterSlot = { ...previous, ...updated, revision: previous.revision + 1 };
  const adventure = projectAdventure(slot);
  if (adventure && previous.adventure)
    slot = withAdventure(slot, clampConsumableCaps(adventure), previous.adventure.status);
  return slot;
}
export interface RosterServiceOptions {
  readonly newId?: () => CharacterId;
  readonly newWorld?: () => WorldDefinition;
  readonly newWaveRandom?: RandomSource;
  readonly newAdventureRandom?: RandomSource;
  readonly allowEarlyBiome?: boolean;
  readonly allowPathTesting?: boolean;
}

export class RosterService {
  constructor(
    private readonly repository: RosterRepository,
    private readonly options: RosterServiceOptions = {},
  ) {}

  read() {
    return this.repository.read();
  }
  transact(command: RosterCommand): Promise<RosterResult> {
    return this.repository.commit((observation) => {
      const fail = (kind: SaveFailureKind): RosterResult => ({ kind, observation });
      const { roster } = observation;
      if (command.type === 'reset') {
        if (observation.raw !== command.expectedRaw || observation.source !== command.source)
          return fail(SaveResultKind.Stale);
        if (observation.status !== 'invalid') return fail(SaveResultKind.Invalid);
        return {
          kind: SaveResultKind.Saved,
          roster: emptyRoster(),
          slot: null,
        };
      }
      if (!roster) return fail(SaveResultKind.Invalid);
      const saveSlots = (
        slots: RosterSlot[],
        vault: Vault | null,
        changed?: RosterSlot,
        featureOutcome?: MapFeatureOutcome,
      ): RosterResult => {
        const next = vault && applyVault({ ...roster, slots }, vault, changed?.id);
        if (!next) return fail(SaveResultKind.Invalid);
        return {
          kind: SaveResultKind.Saved,
          roster: next,
          slot: changed ? (next.slots.find((s) => s.id === changed.id) ?? null) : null,
          ...(featureOutcome ? { featureOutcome } : {}),
        };
      };
      if (command.type === 'create' || command.type === 'createCharacter') {
        if (roster.slots.length >= MAX_CHARACTERS) return fail(SaveResultKind.Full);
        const slot = this.createSlot(command);
        if (!slot) return fail(SaveResultKind.Invalid);
        return saveSlots([...roster.slots, slot], poolVault([roster.vault, slot.shared]), slot);
      }

      // Every change to an existing slot must match the revision read under the repository lock.
      const index = roster.slots.findIndex((slot) => slot.id === command.id);
      const previous = roster.slots[index];
      if (!previous) return fail(SaveResultKind.Missing);
      if (previous.revision !== command.expectedRevision) return fail(SaveResultKind.Stale);
      if (command.type === 'createTestCharacter') {
        if (roster.slots.length >= MAX_CHARACTERS) return fail(SaveResultKind.Full);
        const slot = this.testCopy(previous, command);
        if (!slot) return fail(SaveResultKind.Invalid);
        return { kind: SaveResultKind.Saved, roster: { ...roster, slots: [...roster.slots, slot] }, slot };
      }
      if (command.type === 'delete') {
        const slots = roster.slots.filter((slot) => slot.id !== command.id);
        const vault = previous.playtest ? roster.vault : returnEquipment(roster.vault, previous);
        return saveSlots(slots, vault);
      }
      const update = this.updateSlot(previous, command);
      if (!update) return fail(SaveResultKind.Invalid);
      const slots = roster.slots.slice();
      slots[index] = update.slot;
      const vault = previous.playtest ? roster.vault : possessions(update.slot.shared);
      return saveSlots(slots, vault, update.slot, update.featureOutcome);
    });
  }

  private testCopy(source: RosterSlot, { level, wave, equipment, supplies = 'keep' }: TestCharacterCommand) {
    if (!this.options.allowPathTesting || source.needsSkillRespec || !isWave(wave)) return null;
    const progression = parseProgression({ ...createProgression(source.shared.progression.curve), level });
    if (!progression) return null;
    const { specialization: _path, ...base } = source.shared.character;
    const name =
      'Test ' +
      base.name
        .slice(0, 19)
        .replace(/[\uD800-\uDBFF]$/, '')
        .trimEnd();
    const gear = equipment === undefined ? {} : equipPlaytestCopy(source.shared, wave, equipment);
    const consumables = stockPlaytestCopy(source.shared.consumables, wave, supplies);
    if (!gear || !consumables) return null;
    const shared = { ...source.shared, ...gear, consumables, character: { ...base, name }, progression };
    const initial = this.startAdventure(shared);
    const checkpoint = startAtTestWave(initial, wave, this.options.newWaveRandom);
    return withAdventure(
      {
        playtest: true,
        id: this.options.newId?.() ?? crypto.randomUUID(),
        revision: 1,
        shared,
        adventure: null,
        expedition: null,
        expeditionOffers: {},
      },
      checkpoint,
      'active',
    );
  }

  private startAdventure(shared: SharedCharacterState): Checkpoint {
    const initial = createCheckpoint(
      (this.options.newWorld ?? generateWorld)(),
      shared.character,
      this.options.newAdventureRandom,
    );
    const checkpoint = { ...initial, ...adventureFields(shared) };
    const stats = new Character(equippedCharacter(checkpoint)).stats;
    return initializeMapFeatures({
      ...checkpoint,
      hp: stats.maxHp,
      ...(shared.character.classId === 'cleric'
        ? { currentResources: startingResources(stats.resourceCapacity) }
        : {}),
    });
  }

  private advanceWorld(
    saved: Checkpoint,
    command: Extract<ActiveCommand, { type: 'findMoreMonsters' | 'findAndSpawnBoss' }>,
  ): Checkpoint | null {
    const world = new World(saved);
    const random = this.options.newWaveRandom;
    if (command.type === 'findAndSpawnBoss') {
      if (!this.options.allowEarlyBiome) return null;
      return world.findAndSpawnBoss(random);
    }
    if (command.early && (!this.options.allowEarlyBiome || saved.wave < 2)) return null;
    return world.findMoreMonsters({ random, early: command.early });
  }

  private changeActiveAdventure(saved: Checkpoint, command: ActiveCommand): AdventureChange | null {
    switch (command.type) {
      case 'findMoreMonsters':
      case 'findAndSpawnBoss': {
        const next = this.advanceWorld(saved, command);
        return next && next !== saved ? { checkpoint: next, status: 'active' } : null;
      }
      case 'useSanctuary':
      case 'searchPassage':
      case 'stepOnTrap':
      case 'openChest': {
        const outcome = resolveMapFeature(saved, command);
        return outcome && { checkpoint: outcome.checkpoint, status: outcome.status, featureOutcome: outcome };
      }
      case 'buyGear':
      case 'sellGear':
      case 'buyConsumable':
      case 'sellConsumable': {
        const checkpoint = applyShopTrade(saved, command);
        return checkpoint && { checkpoint, status: 'active' };
      }
      case 'prepareMagic':
      case 'useItem':
      case 'equip':
      case 'spendPoint': {
        const changed = changeHero(saved, command);
        return changed && { checkpoint: discoverMapTrap(changed), status: 'active' };
      }
      case 'update':
        return validateCheckpointUpdate(saved, command);
    }
  }

  private changeAdventure(previous: RosterSlot, command: AdventureCommand): AdventureChange | null {
    if (previous.revision === Number.MAX_SAFE_INTEGER) return null;
    const saved = projectAdventure(previous);
    const status = previous.adventure?.status ?? 'active';
    if (command.type === 'newAdventure') {
      if (saved || previous.needsSkillRespec) return null;
      return { checkpoint: this.startAdventure(previous.shared), status };
    }
    if (!saved) return null;
    if (command.type === 'respecSkills') {
      if (!previous.needsSkillRespec || !isStartingAllocation(command.skills)) return null;
      return { checkpoint: respecSkills(saved, command.skills), status };
    }
    if (previous.needsSkillRespec) return null;
    if (command.type === 'restart')
      return { checkpoint: restartCheckpoint(saved, this.options.newAdventureRandom), status: 'active' };
    return status === 'defeated' ? null : this.changeActiveAdventure(saved, command);
  }

  private createSlot(command: Extract<RosterCommand, { type: 'create' | 'createCharacter' }>) {
    if (!isValidCharacter(command.character) || command.character.specialization) return null;
    let slot: RosterSlot = {
      id: (this.options.newId ?? (() => crypto.randomUUID()))(),
      revision: 1,
      shared: createSharedCharacter(command.character),
      adventure: null,
      expedition: null,
      expeditionOffers: {},
    };
    if (command.type === 'create') slot = withAdventure(slot, this.startAdventure(slot.shared), 'active');

    return slot;
  }

  private updateSlot(
    previous: RosterSlot,
    command: AdventureCommand | Extract<RosterCommand, { type: 'updateExpedition' | 'choosePath' }>,
  ): { slot: RosterSlot; featureOutcome?: MapFeatureOutcome } | null {
    if (command.type === 'choosePath') {
      const { character, progression } = previous.shared;
      if (
        !this.options.allowPathTesting ||
        previous.needsSkillRespec ||
        previous.revision === Number.MAX_SAFE_INTEGER ||
        !canChoosePath(character.classId, progression.level) ||
        !isPathFor(character.classId, command.path) ||
        command.path === character.specialization
      )
        return null;
      const shared = { ...previous.shared, character: { ...character, specialization: command.path } };
      const slot = { ...previous, revision: previous.revision + 1, shared };
      if (character.specialization === 'spellsword' || character.classId === 'wizard') {
        const reset = structuredClone(slot);
        if (reset.adventure) {
          delete reset.adventure.checkpoint.army;
          delete reset.adventure.checkpoint.preparations;
          delete reset.adventure.checkpoint.bankedMomentum;
        }
        if (reset.expedition) {
          delete reset.expedition.run.vitals.army;
          delete reset.expedition.run.vitals.preparations;
          delete reset.expedition.run.vitals.bankedMomentum;
        }
        return { slot: reset };
      }
      return { slot };
    }
    if (command.type === 'updateExpedition') {
      const slot = updateExpedition(previous, command.action);
      return slot ? { slot } : null;
    }
    const change = this.changeAdventure(previous, command);
    if (!change) return null;
    const { checkpoint, status, featureOutcome } = change;
    const slot = withAdventure({ ...previous, revision: previous.revision + 1 }, checkpoint, status);
    slot.expedition = clampSavedExpedition(slot.expedition, slot.shared);
    if (command.type === 'respecSkills') delete slot.needsSkillRespec;
    return { slot, featureOutcome };
  }
}

function respecSkills(saved: Checkpoint, skills: SkillRatings): Checkpoint {
  const checkpoint = { ...saved, character: { ...saved.character, skills } };
  const feature = checkpoint.mapFeatures;
  if (!feature || feature.trapDetected || feature.trapSpent) return checkpoint;
  return discoverMapTrap({ ...checkpoint, mapFeatures: { ...feature, checkedPairs: [] } });
}

function changeHero(
  saved: Checkpoint,
  command: Extract<ActiveCommand, { type: 'prepareMagic' | 'useItem' | 'equip' | 'spendPoint' }>,
): Checkpoint | null {
  switch (command.type) {
    case 'prepareMagic':
      return prepareMagic(saved, command);
    case 'useItem':
      return new ExplorationItems(saved).use(command.item);
    case 'equip': {
      const swapped = new Equipment(saved.equipment).swap(saved.inventory, command.loadout);
      return swapped && clampConsumableCaps({ ...saved, ...swapped });
    }
    case 'spendPoint': {
      const progression = new Progression(saved.progression).spendPoint(command.rating);
      if (progression === saved.progression) return null;
      const hero = new Character(new Progression(progression).applyTo(saved.character));
      return hero.hasSupportedCombatPools ? { ...saved, progression } : null;
    }
  }
}

function validateCheckpointUpdate(
  saved: Checkpoint,
  command: Extract<ActiveCommand, { type: 'update' }>,
): AdventureChange | null {
  const parsed = parseCheckpoint(JSON.stringify(command.checkpoint));
  if (!parsed || !validUpdate(saved, parsed, command.awards, command.status, command.settlements))
    return null;
  const checkpoint = command.settlements?.length
    ? discoverAfterCombat(saved, parsed, command.settlements)
    : parsed;
  return { checkpoint, status: command.status };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function validMovement(previous: Checkpoint, next: Checkpoint): boolean {
  if (
    (next.blessing ?? 0) > (previous.blessing ?? 0) ||
    isSearchApproach(previous, next.position) ||
    !(['sanctuarySearch', 'initialSanctuarySearch', 'secretSearch', 'initialSecretSearch'] as const).every(
      (key) => same(previous[key], next[key]),
    )
  )
    return false;
  if (
    previous.wave !== next.wave ||
    previous.waveRules !== next.waveRules ||
    previous.bossShortcutFromWave !== next.bossShortcutFromWave ||
    !same(previous.character, next.character) ||
    !same(previous.world, next.world) ||
    !same(previous.initialWorld, next.initialWorld) ||
    !same(previous.biomeRotation, next.biomeRotation) ||
    !same(previous.equipment, next.equipment) ||
    !same(previous.shops, next.shops) ||
    !same(previous.mapFeatures, next.mapFeatures) ||
    previous.initialChestOpened !== next.initialChestOpened ||
    !new BossRoomAccess(previous).canEnter(next.position) ||
    isUnspentFloorTrapAt(previous, next.position) ||
    previous.earlyBlackMarketWave !== next.earlyBlackMarketWave
  )
    return false;
  return true;
}
function validUpdate(
  previous: Checkpoint,
  next: Checkpoint,
  awards: readonly VictoryAward[],
  status: 'active' | 'defeated',
  settlements?: readonly EncounterSettlement[],
): boolean {
  if (!validMovement(previous, next)) return false;
  const count = previous.completedEncounterIds.length;
  if (!same(previous.completedEncounterIds, next.completedEncounterIds.slice(0, count))) return false;
  const defeated = next.completedEncounterIds.slice(count);
  if (!hasAwardCount(awards, defeated.length)) return false;

  const wave = new Wave(previous.wave);
  let expected = previous;
  let xp = 0;
  for (const [i, id] of defeated.entries()) {
    const award = awards[i];
    if (award?.encounterId !== id) return false;
    const credit = validatedAwardXp(previous, wave, award);
    if (credit === null) return false;
    xp += credit;
    expected = applyVictoryLoot(expected, award.loot);
  }
  return (
    validateSettlements(previous, next, defeated, status, settlements, awards) &&
    same(new Progression(previous.progression).awardXp(xp), next.progression) &&
    expected.gold === next.gold &&
    same(Object.entries(expected.inventory).sort(), Object.entries(next.inventory).sort())
  );
}

function validatedAwardXp(previous: Checkpoint, wave: Wave, award: VictoryAward): number | null {
  const { encounterId, loot } = award;
  const allowMug = previous.character.specialization === 'masterThief';
  if (encounterId === 'boss') {
    const room = previous.world.bossRoom;
    if (!room || new BossRoomAccess(previous).status !== 'open') return null;
    const threat = bossStats(room.bossId, previous.wave).xp;
    return isValidBossVictoryLoot(loot, previous.wave, threat, room.bossId, allowMug) ? threat : null;
  }
  const enemy = previous.world.encounters.find((entry) => entry.id === encounterId);
  if (!enemy || !isValidVictoryLoot(loot, previous.wave, monsterThreat(enemy), enemy.rarity, allowMug))
    return null;
  return wave.monsterStats(enemy, previous.waveRules).xp;
}

function hasAwardCount(awards: readonly VictoryAward[], count: number) {
  return Array.isArray(awards) && awards.length === count;
}
