import type { RandomSource } from '../game/dice';
import { clampSavedExpedition } from '../game/expedition-save';
import { changeExpedition, type ExpeditionStoreAction } from '../game/expedition-transactions';
import { bossStats } from '../game/bosses';
import { BossRoomAccess } from '../game/boss-room';
import { validateSettlements } from '../game/consumable-save';
import { ExplorationItems, clampConsumableCaps, type EncounterSettlement } from '../game/consumable-effects';
import type { ConsumableId } from '../game/consumables';
import { applyShopTrade, type ShopTrade } from '../game/shop-transactions';
import { CURRENT_ROSTER_VERSION, type PreviousRosterVersion } from '../game/save-keys';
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
  type SharedCharacterState,
} from '../game/roster';
import type { CharacterData, Checkpoint, WorldDefinition } from '../game/types';
import { Character, isValidCharacter } from '../game/character';
import { startingResources } from '../game/combat-actions';
import { isStartingAllocation, type SkillRatings } from '../game/skills';
import { World, createCheckpoint, generateWorld, restartCheckpoint } from '../game/world';
import { Progression, type Rating } from '../game/progression';
import { Wave } from '../game/waves';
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
  | { type: 'create'; character: CharacterData }
  | { type: 'createCharacter'; character: CharacterData }
  | { type: 'reset'; expectedRaw: string; source?: PreviousRosterVersion }
  | (SlotRevision & SlotCommand);

type SlotCommand =
  | { type: 'newAdventure' }
  | { type: 'updateExpedition'; action: ExpeditionStoreAction }
  | {
      type: 'update';
      checkpoint: Checkpoint;
      status: 'active' | 'defeated';
      awards: readonly VictoryAward[];
      settlements?: readonly EncounterSettlement[];
    }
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
  { type: 'reset' | 'create' | 'createCharacter' | 'delete' | 'updateExpedition' }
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
      let roster = observation.roster,
        slot: RosterSlot | null = null;
      let featureOutcome: MapFeatureOutcome | undefined;
      if (command.type === 'reset') {
        if (observation.raw !== command.expectedRaw || observation.source !== command.source)
          return fail(SaveResultKind.Stale);
        if (observation.status !== 'invalid') return fail(SaveResultKind.Invalid);
        roster = { version: CURRENT_ROSTER_VERSION, slots: [] };
      } else {
        if (!roster) return fail(SaveResultKind.Invalid);
        if (command.type === 'create' || command.type === 'createCharacter') {
          if (roster.slots.length >= MAX_CHARACTERS) return fail(SaveResultKind.Full);
          slot = this.createSlot(command);
          if (!slot) return fail(SaveResultKind.Invalid);
          roster = { ...roster, slots: [...roster.slots, slot] };
        } else {
          const index = roster.slots.findIndex((s) => s.id === command.id),
            previous = roster.slots[index];
          if (!previous) return fail(SaveResultKind.Missing);
          if (previous.revision !== command.expectedRevision) return fail(SaveResultKind.Stale);
          if (command.type === 'delete')
            roster = { ...roster, slots: roster.slots.filter((s) => s.id !== command.id) };
          else {
            const update = this.updateSlot(previous, command);
            if (!update) return fail(SaveResultKind.Invalid);
            slot = update.slot;
            featureOutcome = update.featureOutcome;
            roster = { ...roster, slots: roster.slots.map((s, i) => (i === index ? update.slot : s)) };
          }
        }
      }
      return {
        kind: SaveResultKind.Saved,
        roster,
        slot,
        ...(featureOutcome ? { featureOutcome } : {}),
      };
    });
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
  private changeActiveAdventure(savedAdventure: Checkpoint, command: ActiveCommand): AdventureChange | null {
    let checkpoint: Checkpoint;
    switch (command.type) {
      case 'findMoreMonsters':
      case 'findAndSpawnBoss': {
        if (command.type === 'findAndSpawnBoss' && !this.options.allowEarlyBiome) return null;
        if (
          command.type === 'findMoreMonsters' &&
          command.early &&
          (!this.options.allowEarlyBiome || savedAdventure.wave < 2)
        )
          return null;
        checkpoint =
          command.type === 'findAndSpawnBoss'
            ? new World(savedAdventure).findAndSpawnBoss(this.options.newWaveRandom)
            : new World(savedAdventure).findMoreMonsters({
                random: this.options.newWaveRandom,
                early: command.early,
              });
        if (checkpoint === savedAdventure) return null;
        break;
      }
      case 'useItem': {
        const used = new ExplorationItems(savedAdventure).use(command.item);
        if (!used) return null;
        checkpoint = discoverMapTrap(used);
        break;
      }
      case 'stepOnTrap':
      case 'openChest': {
        const outcome = resolveMapFeature(savedAdventure, command);
        if (!outcome) return null;
        return { checkpoint: outcome.checkpoint, status: outcome.status, featureOutcome: outcome };
      }
      case 'buyGear':
      case 'sellGear':
      case 'buyConsumable':
      case 'sellConsumable': {
        const traded = applyShopTrade(savedAdventure, command);
        if (!traded) return null;
        checkpoint = traded;
        break;
      }
      case 'equip': {
        const { equipment, inventory } = savedAdventure;
        const swapped = new Equipment(equipment).swap(inventory, command.loadout);
        if (!swapped) return null;
        checkpoint = discoverMapTrap(clampConsumableCaps({ ...savedAdventure, ...swapped }));
        break;
      }
      case 'spendPoint': {
        const progression = new Progression(savedAdventure.progression).spendPoint(command.rating);
        if (
          progression === savedAdventure.progression ||
          !new Character(new Progression(progression).applyTo(savedAdventure.character))
            .hasSupportedCombatPools
        )
          return null;
        checkpoint = discoverMapTrap({ ...savedAdventure, progression });
        break;
      }
      default: {
        const parsed = parseCheckpoint(JSON.stringify(command.checkpoint));
        if (
          !parsed ||
          !validUpdate(savedAdventure, parsed, command.awards, command.status, command.settlements)
        )
          return null;
        checkpoint = command.settlements?.length
          ? discoverAfterCombat(savedAdventure, parsed, command.settlements)
          : parsed;
        return { checkpoint, status: command.status };
      }
    }
    return { checkpoint, status: 'active' };
  }

  private changeAdventure(previous: RosterSlot, command: AdventureCommand): AdventureChange | null {
    if (previous.revision === Number.MAX_SAFE_INTEGER) return null;
    let checkpoint: Checkpoint;
    const savedAdventure = projectAdventure(previous);
    let status = previous.adventure?.status ?? 'active';
    if (command.type === 'newAdventure') {
      if (savedAdventure || previous.needsSkillRespec) return null;
      checkpoint = this.startAdventure(previous.shared);
    } else {
      if (!savedAdventure) return null;
      if (command.type === 'respecSkills') {
        if (!previous.needsSkillRespec || !isStartingAllocation(command.skills)) return null;
        checkpoint = {
          ...savedAdventure,
          character: { ...savedAdventure.character, skills: command.skills },
        };
        const feature = checkpoint.mapFeatures;
        if (feature && !feature.trapDetected && !feature.trapSpent) {
          checkpoint = discoverMapTrap({
            ...checkpoint,
            mapFeatures: { ...feature, checkedPairs: [] },
          });
        }
      } else if (previous.needsSkillRespec) return null;
      else if (command.type === 'restart') {
        checkpoint = restartCheckpoint(savedAdventure, this.options.newAdventureRandom);
        status = 'active';
      } else {
        if (status === 'defeated') return null;
        return this.changeActiveAdventure(savedAdventure, command);
      }
    }
    return { checkpoint, status };
  }

  private createSlot(command: Extract<RosterCommand, { type: 'create' | 'createCharacter' }>) {
    if (!isValidCharacter(command.character)) return null;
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
    command: AdventureCommand | Extract<RosterCommand, { type: 'updateExpedition' }>,
  ): { slot: RosterSlot; featureOutcome?: MapFeatureOutcome } | null {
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

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function validMovement(previous: Checkpoint, next: Checkpoint): boolean {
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
  if (!validateSettlements(previous, next, defeated, status, settlements)) return false;

  const wave = new Wave(previous.wave);
  let expected = previous;
  let xp = 0;
  for (const [i, id] of defeated.entries()) {
    const award = awards[i];
    if (award?.encounterId !== id) return false;
    if (id === 'boss') {
      const room = previous.world.bossRoom;
      if (!room || new BossRoomAccess(previous).status !== 'open') return false;
      const threat = bossStats(room.bossId, previous.wave).xp;
      if (!isValidBossVictoryLoot(award.loot, previous.wave, threat, room.bossId)) return false;
      xp += threat;
    } else {
      const encounter = previous.world.encounters.find((entry) => entry.id === id);
      if (
        !encounter ||
        !isValidVictoryLoot(award.loot, previous.wave, monsterThreat(encounter), encounter.rarity)
      )
        return false;
      xp += wave.monsterStats(encounter, previous.waveRules).xp;
    }
    expected = applyVictoryLoot(expected, award.loot);
  }
  return (
    same(new Progression(previous.progression).awardXp(xp), next.progression) &&
    expected.gold === next.gold &&
    same(Object.entries(expected.inventory).sort(), Object.entries(next.inventory).sort())
  );
}

function hasAwardCount(awards: readonly VictoryAward[], count: number) {
  return Array.isArray(awards) && awards.length === count;
}
