import { validSlots } from './preparation';
import { applyVault, poolVault } from './vault';
import { validArmy } from './undead';
import { parseMaterialInventory } from './materials';
import { parseExpedition, parseExpeditionOffers, parseExpeditionPreview } from './expedition-save';
import { parseConsumables } from './consumable-save';
import { Consumables, withElixir } from './consumable-effects';
import { parseConsumableInventory, starterConsumables } from './consumables';
import { parseShops } from './shop-save';
import { BOSS_IDS_BY_BIOME, TUTORIAL_BOSS_ID } from './bosses';
import { validateBossRoom } from './boss-room';
import { isBiomeCapstone, parseBiomeRotation } from './biome-rotation';
import type { Checkpoint } from './types';
import { decodeRecord, parsePlacedProgress, parseInitialWorld } from './save-validation';
import { Character, createStarterCharacter, isValidCharacter, isValidLegacyCharacter } from './character';
import { canChoosePath, validMomentum } from './specialization';
import { migrateEquipment } from './legacy-equipment';
import { Equipment, parseGearInventory, parseGearLoadout } from './gear';
import { CURRENT_ROSTER_VERSION, type PreviousRosterVersion } from './save-keys';
import {
  adventureFields,
  createSharedCharacter,
  MAX_CHARACTERS,
  withAdventure,
  isKitTier,
  type RosterSave,
  type Vault,
  type SharedCharacterState,
} from './roster';
import { Progression, parseProgression } from './progression';
import { Wave, isWave } from './waves';
import { SKILL_KEYS, type SkillRatings } from './skills';
import { readSecretSearch, readFeatureLayout, readFeatureProgress } from './map-feature-save';
export function parseCheckpoint(raw: string | null): Checkpoint | null {
  return parseVersionedCheckpoint(raw, CURRENT_ROSTER_VERSION);
}

type SaveVersion = typeof CURRENT_ROSTER_VERSION | PreviousRosterVersion;
type RawSave = Record<string, unknown>;
function parseHero(v: RawSave, version: SaveVersion) {
  const expandedSkills = version >= 24;
  const legacyCharacter = !expandedSkills && isValidLegacyCharacter(v.character) ? v.character : undefined;
  const incomingCharacter =
    expandedSkills && version < 27 ? addNavigation(v.character, 'skills') : v.character;
  const sourceCharacter =
    expandedSkills && isValidCharacter(incomingCharacter) ? incomingCharacter : legacyCharacter;
  if (!sourceCharacter) return null;
  const { name, classId, attributes: a, skills: s } = sourceCharacter;
  const skills = expandedSkills
    ? (Object.fromEntries(SKILL_KEYS.map((key) => [key, (s as SkillRatings)[key]])) as SkillRatings)
    : createStarterCharacter().skills;
  const character = {
    name,
    classId,
    ...(sourceCharacter.specialization && { specialization: sourceCharacter.specialization }),
    attributes: { prowess: a.prowess, cunning: a.cunning, resistance: a.resistance },
    skills,
  };
  const incomingProgression =
    expandedSkills && version < 27 && isRecord(v.progression)
      ? { ...v.progression, investments: addNavigation(v.progression.investments, 'skills') }
      : v.progression;
  const savedProgression = parseProgression(incomingProgression, false, !expandedSkills, legacyCharacter);
  return { character, savedProgression };
}

function parseBelongings(
  v: RawSave,
  version: SaveVersion,
  wave: number,
  classId: Checkpoint['character']['classId'],
) {
  const legacy = version <= 18;
  const allowAffixes = version >= 20;
  const expandedSkills = version >= 24;
  const equipment = legacy
    ? migrateEquipment(v.equipment, wave, classId)
    : parseGearLoadout(v.equipment, allowAffixes, expandedSkills ? undefined : classId);
  const inventory = legacy
    ? {}
    : parseGearInventory(v.inventory, allowAffixes, expandedSkills ? undefined : classId);
  const gold = legacy ? '0' : v.gold;
  if (!equipment || !inventory || typeof gold !== 'string' || !/^(?:0|[1-9][0-9]*)$/.test(gold)) return null;
  const hasConsumables = version >= 22;
  const items = hasConsumables
    ? parseConsumables(v)
    : { ...Consumables.empty(), consumables: wave === 1 ? starterConsumables() : {} };
  if (!items) return null;
  return { equipment, inventory, gold, items };
}

function parseResources(
  save: RawSave,
  character: Checkpoint['character'],
  resourceCapacity: number,
  items: NonNullable<ReturnType<typeof parseBelongings>>['items'],
) {
  if (
    !validSlots(save.preparations, character) ||
    !validArmy(save.army, character.specialization) ||
    !validMomentum(save.bankedMomentum, character.specialization) ||
    items.warriorCharge > resourceCapacity ||
    (items.warriorCharge > 0 && (character.classId !== 'warrior' || !items.overextended))
  )
    return null;
  const { currentResources, bankedMomentum } = save;
  const { classId } = character;
  const resources: Pick<Checkpoint, 'currentResources' | 'preparations' | 'army' | 'bankedMomentum'> = {};
  if (save.preparations) resources.preparations = save.preparations;
  if (save.army) resources.army = save.army;
  if (typeof bankedMomentum === 'string') resources.bankedMomentum = bankedMomentum;
  if (classId === 'cleric' || classId === 'rogue') {
    if (
      typeof currentResources !== 'number' ||
      !Number.isSafeInteger(currentResources) ||
      currentResources < 0 ||
      currentResources > resourceCapacity
    )
      return null;
    resources.currentResources = currentResources;
  } else if (currentResources !== undefined) return null;
  return resources;
}

function parseLocation(
  v: RawSave,
  version: SaveVersion,
  wave: number,
  waveRules: Checkpoint['waveRules'],
  maxHp: number,
) {
  const sourceWorldVersion = version >= 26 ? 6 : version === 25 ? 5 : 4;
  const shortcut = v.bossShortcutFromWave;
  if (
    shortcut !== undefined &&
    (typeof shortcut !== 'number' ||
      !Number.isInteger(shortcut) ||
      shortcut < 1 ||
      shortcut >= wave ||
      sourceWorldVersion !== 6 ||
      waveRules !== 'rarity')
  )
    return null;
  const bossOnly = shortcut !== undefined;
  const progress = parsePlacedProgress(
    v,
    maxHp,
    sourceWorldVersion,
    waveRules === 'rarity' && wave > 1,
    bossOnly,
  );
  if (!progress || (!bossOnly && !new Wave(wave).acceptsEncounters(progress.world.encounters, waveRules)))
    return null;
  const initialWorld = parseInitialWorld(v.initialWorld, sourceWorldVersion);
  const biomeRotation = parseBiomeRotation(
    version === 16 ? null : v.biomeRotation,
    shortcut ?? wave,
    progress.world.tileset,
  );
  if (!initialWorld || biomeRotation === undefined) return null;
  return { progress, initialWorld, biomeRotation, shortcut, bossOnly };
}
type LocationState = NonNullable<ReturnType<typeof parseLocation>>;

function parseStores(
  v: RawSave,
  version: SaveVersion,
  wave: number,
  classId: Checkpoint['character']['classId'],
  { progress, biomeRotation, bossOnly }: LocationState,
) {
  const expandedSkills = version >= 24;
  const hasConsumables = version >= 22;
  const hasShops = version >= 21;
  const scheduled = hasShops ? v.earlyBlackMarketWave : null;
  if (scheduled !== null && scheduled !== 2 && scheduled !== 3 && scheduled !== 4 && scheduled !== 5)
    return null;
  const shops = hasShops
    ? parseShops(
        v.shops,
        progress.world,
        wave,
        biomeRotation?.blockStartWave === wave,
        bossOnly ? null : scheduled,
        hasConsumables,
        expandedSkills ? undefined : classId,
      )
    : [];
  if (!shops) return null;
  return { shops, scheduled };
}

function parseLayouts(
  v: RawSave,
  version: SaveVersion,
  wave: number,
  { progress, initialWorld, biomeRotation, bossOnly }: LocationState,
  shops: Checkpoint['shops'],
) {
  const hasFeatures = version >= 23;
  const layout = hasFeatures ? readFeatureLayout(v.world, progress.world, wave, shops) : undefined;
  const initialLayout = hasFeatures ? readFeatureLayout(v.initialWorld, initialWorld, 1, []) : undefined;
  if (layout === null || initialLayout === null) return null;
  const { bossRoom } = progress.world;
  if (bossOnly && (!bossRoom || shops.length || layout)) return null;
  const expectedBoss =
    wave === 1
      ? TUTORIAL_BOSS_ID
      : bossOnly || isBiomeCapstone(wave, biomeRotation)
        ? BOSS_IDS_BY_BIOME[progress.world.tileset]
        : undefined;
  if (
    bossRoom &&
    (bossRoom.bossId !== expectedBoss ||
      !validateBossRoom(progress.world, bossRoom, [
        ...progress.world.encounters.map((entry) => entry.position),
        ...shops.map((shop) => shop.position),
        ...(layout ? [layout.chest.position, ...(layout.trap ? [layout.trap.position] : [])] : []),
      ]))
  )
    return null;
  if (
    initialWorld.bossRoom &&
    !validateBossRoom(initialWorld, initialWorld.bossRoom, [
      ...initialWorld.encounters.map((entry) => entry.position),
      ...(initialLayout ? [initialLayout.chest.position] : []),
    ])
  )
    return null;
  return { layout, initialLayout };
}

function parseMapState(
  v: RawSave,
  version: SaveVersion,
  wave: number,
  { progress, initialWorld }: LocationState,
  { layout, initialLayout }: NonNullable<ReturnType<typeof parseLayouts>>,
) {
  const hasFeatures = version >= 23;
  const expandedSkills = version >= 24;
  const { bossRoom } = progress.world;
  const mapFeatures = layout ? readFeatureProgress(v.mapFeatures, layout, !expandedSkills) : undefined;
  if (mapFeatures === null || (!layout && hasFeatures && v.mapFeatures !== undefined)) return null;
  const initialSecretSearch = readSecretSearch(v.initialSecretSearch, initialWorld, 1);
  const initialSanctuarySearch = readSecretSearch(v.initialSanctuarySearch, initialWorld, 1, 'sanctuary');
  if (initialSanctuarySearch === null || initialSecretSearch === null) return null;
  const initialChestOpened = initialLayout ? v.initialChestOpened : undefined;
  if (
    initialLayout
      ? typeof initialChestOpened !== 'boolean'
      : hasFeatures && v.initialChestOpened !== undefined
  )
    return null;
  if (
    wave === 1 &&
    (JSON.stringify([
      progress.world.sanctuary,
      progress.sanctuarySearch,
      progress.world.secretRoom,
      progress.secretSearch,
      bossRoom,
      layout,
    ]) !==
      JSON.stringify([
        initialWorld.sanctuary,
        initialSanctuarySearch,
        initialWorld.secretRoom,
        initialSecretSearch,
        initialWorld.bossRoom,
        initialLayout,
      ]) ||
      mapFeatures?.chestOpened !== initialChestOpened)
  )
    return null;
  if (layout) progress.world.features = layout;
  if (initialLayout) initialWorld.features = initialLayout;
  return { mapFeatures, initialChestOpened, initialSecretSearch, initialSanctuarySearch };
}

function parseHeroState(v: RawSave, version: SaveVersion) {
  const legacy = version <= 18;
  const expandedSkills = version >= 24;
  const hero = parseHero(v, version);
  if (!hero) return null;
  const { character, savedProgression } = hero;
  const { classId } = character;
  const { wave, waveRules } = v;
  if (
    !savedProgression ||
    (character.specialization && !canChoosePath(classId, savedProgression.level)) ||
    !isWave(wave) ||
    (waveRules !== 'bestiary' && !(version >= 25 && waveRules === 'rarity'))
  )
    return null;
  if (!legacy && Object.values(savedProgression.investments.attributes).some((rating) => rating !== 0))
    return null;
  const belongings = parseBelongings(v, version, wave, classId);
  if (!belongings) return null;
  const { equipment, items } = belongings;
  const savedHero = new Progression(savedProgression).applyTo(character);
  if (expandedSkills && !new Character(savedHero).hasSupportedCombatPools) return null;
  const { maxHp, resourceCapacity } = new Character(
    legacy ? savedHero : withElixir(new Equipment(equipment).applyTo(savedHero), items.activeElixir),
  ).stats;
  const resources = parseResources(v, character, resourceCapacity, items);
  if (!resources) return null;
  return {
    character,
    savedProgression,
    wave,
    waveRules,
    maxHp,
    resourceCapacity,
    resources,
    ...belongings,
  } as const;
}

function parseBlessing(v: RawSave, classId: string, maxHp: number) {
  const { blessing } = v;
  if (blessing === undefined) return 0;
  if (
    classId !== 'cleric' ||
    typeof blessing !== 'number' ||
    !Number.isSafeInteger(blessing) ||
    blessing < 1 ||
    v.hp !== maxHp + blessing ||
    !Number.isSafeInteger(v.hp)
  )
    return null;
  return blessing;
}

function parseVersionedCheckpoint(
  raw: string | null,
  version: typeof CURRENT_ROSTER_VERSION | PreviousRosterVersion,
): Checkpoint | null {
  const v = decodeRecord(raw);
  const legacy = version <= 18;
  const checkpointVersion = version === 16 ? 15 : legacy ? 16 : Math.min(version, 26) - 2;
  if (!v || v.version !== checkpointVersion) return null;
  const hero = parseHeroState(v, version);
  if (!hero) return null;
  const {
    character,
    savedProgression,
    wave,
    waveRules,
    maxHp,
    resourceCapacity,
    resources,
    equipment,
    inventory,
    gold,
    items,
  } = hero;
  const blessing = parseBlessing(v, character.classId, maxHp);
  if (blessing === null) return null;
  const location = parseLocation(v, version, wave, waveRules, maxHp + blessing);
  if (!location) return null;
  const { progress, initialWorld, biomeRotation, shortcut } = location;
  const stores = parseStores(v, version, wave, character.classId, location);
  if (!stores) return null;
  const { shops, scheduled } = stores;
  const layouts = parseLayouts(v, version, wave, location, shops);
  if (!layouts) return null;
  const features = parseMapState(v, version, wave, location, layouts);
  if (!features) return null;
  const { mapFeatures, initialChestOpened, initialSecretSearch, initialSanctuarySearch } = features;
  const progression = legacy ? new Progression(savedProgression).refundAttributePoints() : savedProgression;
  const limits = legacy
    ? new Character(new Equipment(equipment).applyTo(new Progression(progression).applyTo(character))).stats
    : { maxHp, resourceCapacity };
  return {
    ...progress,
    ...items,
    version: 24,
    shops,
    earlyBlackMarketWave: scheduled,
    equipment,
    inventory,
    gold,
    character,
    progression,
    initialWorld,
    wave,
    waveRules,
    biomeRotation,
    ...(shortcut === undefined ? {} : { bossShortcutFromWave: shortcut }),
    ...(mapFeatures ? { mapFeatures } : {}),
    ...(initialSanctuarySearch && { initialSanctuarySearch }),
    ...(initialSecretSearch && { initialSecretSearch }),
    ...(typeof initialChestOpened === 'boolean' ? { initialChestOpened } : {}),
    ...(blessing && { blessing }),
    ...resources,
    hp: Math.min(progress.hp, limits.maxHp + blessing),
    ...(resources.currentResources === undefined
      ? {}
      : { currentResources: Math.min(resources.currentResources, limits.resourceCapacity) }),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function addNavigation(value: unknown, key: string): unknown {
  if (!isRecord(value) || !isRecord(value[key])) return value;
  return { ...value, [key]: { ...value[key], navigation: 0 } };
}

function parseVault(value: unknown, legacyMaterials = false): Vault | null {
  if (!isRecord(value)) return null;
  const { gold, ownedKitTiers } = value;
  const inventory = parseGearInventory(value.inventory);
  const consumables = parseConsumableInventory(value.consumables);
  const materials = legacyMaterials ? {} : parseMaterialInventory(value.materials);
  if (
    typeof gold !== 'string' ||
    !/^(?:0|[1-9][0-9]*)$/.test(gold) ||
    !inventory ||
    !consumables ||
    !materials ||
    !Array.isArray(ownedKitTiers) ||
    !ownedKitTiers.every(isKitTier) ||
    new Set(ownedKitTiers).size !== ownedKitTiers.length ||
    !ownedKitTiers.length
  )
    return null;
  return { gold, inventory, consumables, ownedKitTiers: [...ownedKitTiers], materials };
}

function parseShared(value: unknown, legacyMaterials: boolean, vault?: Vault): SharedCharacterState | null {
  if (!isRecord(value)) return null;
  const { character, equippedKitTier } = value;
  const belongings = vault ?? parseVault(value, legacyMaterials);
  const progression = parseProgression(value.progression);
  const equipment = parseGearLoadout(value.equipment);
  if (
    !isValidCharacter(character) ||
    !belongings ||
    !progression ||
    (character.specialization && !canChoosePath(character.classId, progression.level)) ||
    Object.values(progression.investments.attributes).some(Boolean) ||
    !new Character(new Progression(progression).applyTo(character)).hasSupportedCombatPools ||
    !equipment ||
    !isKitTier(equippedKitTier) ||
    !belongings.ownedKitTiers.includes(equippedKitTier)
  )
    return null;
  return {
    character,
    progression,
    ...belongings,
    equipment,
    equippedKitTier,
  };
}

export function parseRoster(raw: string | null): RosterSave | null {
  return parseVersionedRoster(raw, CURRENT_ROSTER_VERSION);
}

function parseSlotExpedition(item: RawSave, version: SaveVersion, shared: SharedCharacterState) {
  const legacy = version === 27 || version === 28 ? version : undefined;
  const oldPreview =
    legacy && isRecord(item.expedition) && item.expedition.kind === 'offer'
      ? parseExpeditionPreview(item.expedition, legacy)
      : null;
  const expedition =
    item.expedition === null || oldPreview ? null : parseExpedition(item.expedition, shared, legacy);
  const expeditionOffers = legacy
    ? oldPreview
      ? { easy: oldPreview }
      : {}
    : parseExpeditionOffers(item.expeditionOffers);
  if (
    !expeditionOffers ||
    (expedition && expedition.run.route.phase !== 'ended' && Object.keys(expeditionOffers).length) ||
    Object.values(expeditionOffers).some((offer) => offer.runId === expedition?.run.route.runId)
  )
    return null;
  return { expedition, expeditionOffers, oldPreview };
}

type SlotIdentity = Pick<RosterSave['slots'][number], 'id' | 'revision' | 'needsSkillRespec'>;
function parseSlot(
  item: RawSave,
  version: SaveVersion,
  identity: SlotIdentity,
  vault?: Vault,
): RosterSave['slots'][number] | null {
  const pending = identity.needsSkillRespec === true;
  if (version < 27) {
    if (item.status !== 'active' && item.status !== 'defeated') return null;
    const checkpoint = parseVersionedCheckpoint(JSON.stringify(item.checkpoint), version);
    if (!checkpoint) return null;
    return withAdventure(
      {
        ...identity,
        shared: createSharedCharacter(checkpoint.character),
        adventure: null,
        expedition: null,
        expeditionOffers: {},
      },
      checkpoint,
      item.status,
    );
  }
  const legacyMaterials = version === 27;
  const shared = parseShared(item.shared, legacyMaterials, vault);
  if (!shared) return null;
  const state = parseSlotExpedition(item, version, shared);
  if (!state) return null;
  const { expedition, expeditionOffers, oldPreview } = state;
  if (
    (item.expedition !== null && !expedition && !oldPreview) ||
    (pending && (expedition || Object.keys(expeditionOffers).length))
  )
    return null;
  const slot = { ...identity, shared, adventure: null, expedition, expeditionOffers };
  if (item.adventure === null) {
    if (pending) return null;
    return slot;
  }
  if (
    !isRecord(item.adventure) ||
    !isRecord(item.adventure.checkpoint) ||
    (item.adventure.status !== 'active' && item.adventure.status !== 'defeated')
  )
    return null;
  const checkpoint = parseCheckpoint(
    JSON.stringify({ ...item.adventure.checkpoint, ...adventureFields(shared) }),
  );
  if (!checkpoint) return null;
  return withAdventure(slot, checkpoint, item.adventure.status);
}

function readSlotIdentity(item: RawSave, version: SaveVersion): SlotIdentity | null {
  if (
    !isCharacterId(item.id) ||
    typeof item.revision !== 'number' ||
    !Number.isSafeInteger(item.revision) ||
    item.revision < 1 ||
    (version >= 24 && item.needsSkillRespec !== undefined && item.needsSkillRespec !== true) ||
    (version >= 30 && item.playtest !== undefined && item.playtest !== true)
  )
    return null;
  const pending = version < 24 || item.needsSkillRespec === true;
  return { id: item.id, revision: item.revision, ...(pending ? { needsSkillRespec: true } : {}) };
}

export function parseVersionedRoster(
  raw: string | null,
  version: typeof CURRENT_ROSTER_VERSION | PreviousRosterVersion,
): RosterSave | null {
  const value = decodeRecord(raw);
  if (
    !value ||
    value.version !== version ||
    !Array.isArray(value.slots) ||
    value.slots.length > MAX_CHARACTERS
  )
    return null;
  const vault = version >= 30 ? parseVault(value.vault) : undefined;
  if (vault === null) return null;
  const ids = new Set<string>(),
    slots: RosterSave['slots'] = [];
  for (const item of value.slots) {
    if (!isRecord(item)) return null;
    const identity = readSlotIdentity(item, version);
    if (!identity || ids.has(identity.id)) return null;
    ids.add(identity.id);
    const playtest = vault && item.playtest === true;
    const slot = parseSlot(item, version, identity, playtest ? undefined : vault);
    if (!slot) return null;
    if (!vault && slot.shared.character.name.startsWith('Test ')) continue;
    if (playtest) slot.playtest = true;
    slots.push(slot);
  }
  if (vault) return { version: CURRENT_ROSTER_VERSION, slots, vault };
  const pooled = poolVault(slots.map((s) => s.shared));
  return pooled && applyVault({ version: CURRENT_ROSTER_VERSION, slots, vault: pooled }, pooled);
}

function isCharacterId(value: unknown): value is SlotIdentity['id'] {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
  );
}
