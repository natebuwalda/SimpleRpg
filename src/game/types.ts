import type { Army, Host, UndeadKind } from './undead';
import type { SecretSearch } from './secret-room';
import type { RoomSite } from './room-sites';
import type { StudySlot, Preparations } from './preparation';
import type { CharacterId } from './roster';
import type { ExpeditionDifficulty } from './expedition-routes';
import type { SkillRatings } from './skills';
import type { ConsumableId } from './consumables';
import type { ConsumableState, EncounterSettlement } from './consumable-effects';
import type { ShopTrade } from './shop-transactions';
import type { Shop, ShopKind } from './shops';
import type { GearActionTiers, GearAffix } from './affixes';
import type { CombatCommand, OffensiveAction, PaladinStrike, Pact } from './combat-actions';
import type { CharacterData } from './character';
import type { OpposedRoll, PoolRoll } from './dice';
import type { ProgressionData, Rating } from './progression';
import type { GearInventory, GearLoadout } from './gear';
import type { VictoryAward, ChestReward, SecretTreasure } from './loot';
import type { MonsterId, MonsterStats } from './monsters';
import type { MonsterVariant } from './monster-rarity';
import type { PreviousRosterVersion } from './save-keys';
import type { BossId } from './bosses';
import type { freshBossEffects } from './boss-combat';
import type { BossRoom } from './boss-room';
import type { BiomeRotation } from './biome-rotation';
import type { BiomeId } from './biomes';
import type { WaveRules } from './waves';
export type { CharacterData } from './character';
export type Position = { x: number; y: number };
export const Direction = { Up: 'up', Down: 'down', Left: 'left', Right: 'right' } as const;
export type Direction = (typeof Direction)[keyof typeof Direction];
export const ENCOUNTER_IDS = ['slime-1', 'slime-2', 'slime-3'] as const;
export const RARITY_ENCOUNTER_IDS = [
  'monster-1',
  'monster-2',
  'monster-3',
  'monster-4',
  'monster-5',
  'monster-6',
] as const;
export type EncounterId = (typeof ENCOUNTER_IDS)[number] | (typeof RARITY_ENCOUNTER_IDS)[number] | 'boss';
export type EncounterPlacement = MonsterVariant & { id: EncounterId; position: Position };
export type WorldGeometry = {
  tileset: BiomeId;
  width: number;
  height: number;
  spawn: Position;
  tiles: string[];
};
export type WorldDefinition = WorldGeometry & {
  version: 6;
  encounters: EncounterPlacement[];
  features?: MapFeatureLayout;
  bossRoom?: BossRoom;
  sanctuary?: RoomSite & { seed: number };
  secretRoom?: RoomSite & { seed: number };
};
export type Checkpoint = ConsumableState & {
  version: 24;
  shops: Shop[];
  earlyBlackMarketWave: number | null;
  biomeRotation: BiomeRotation | null;
  equipment: GearLoadout;
  inventory: GearInventory;
  gold: string;
  character: CharacterData;
  world: WorldDefinition;
  position: Position;
  hp: number;
  currentResources?: number;
  preparations?: Partial<Preparations>;
  army?: Army;
  bankedMomentum?: string;
  completedEncounterIds: EncounterId[];
  progression: ProgressionData;
  initialWorld: WorldDefinition;
  wave: number;
  waveRules: WaveRules;
  mapFeatures?: MapFeatureProgress;
  initialChestOpened?: boolean;
  blessing?: number;
  sanctuarySearch?: SecretSearch;
  initialSanctuarySearch?: SecretSearch;
  secretSearch?: SecretSearch;
  initialSecretSearch?: SecretSearch;
  bossShortcutFromWave?: number;
};
export type Combatant = 'hero' | 'enemy';
export type InitiativeResult = { combatant: Combatant; rawInitiative: number; successes: number };
export type TurnOrder = readonly [InitiativeResult, InitiativeResult];
export type TimedAffix = Exclude<GearAffix, 'bind'>;
export type BattleEffects = Partial<Record<TimedAffix, { tier: number; remaining: number }>> & {
  poison?: { tier: number; remaining: number; stacks: number };
};
type ResourceActionRoll = { roll: PoolRoll; amount: number; currentResources: number };
export type TurnRolls = readonly ({
  opponent?: 'Flesh Golem' | 'Bandit Lord' | 'Slymok' | 'Cave Bear' | EncounterChild;
} & (
  | { kind: 'split' }
  | { kind: 'mendSly' }
  | { kind: 'detach' | 'fallApart' | 'reattach' | 'headbutt' }
  | { kind: 'slumber' | 'wake' }
  | { kind: 'spiritStep'; remaining: number; healed: number }
  | {
      kind: 'attack';
      attacker: Combatant;
      acid?: true;
      spray?: true;
      insideMelee?: true;
      roll: OpposedRoll;
      resourceGain?: number;
      stacksAdded?: number;
      absorbed?: number;
      priestProtection?: boolean;
    }
  | { kind: 'mug'; stacks: bigint; resourceGain: number; currentResources: number; earned: boolean }
  | { kind: 'archerShot'; shot: 'pinningShot' | 'piercingShot'; pinned: boolean; currentResources: number }
  | { kind: 'pinned' }
  | { kind: 'envenom'; tier: number; applied: boolean }
  | { kind: 'poison'; roll: PoolRoll; damage: number; remaining: number }
  | {
      kind: 'swarm';
      attacks: OpposedRoll[];
      damage: number;
      poisons: number;
      created: 'ordinary' | 'envenomed' | null;
      consumed: boolean;
    }
  | { kind: 'assassinate'; stealthed: boolean; cost: number; currentResources: number }
  | {
      kind: 'wolfAttack';
      attack: import('./combat-actions').WolfAttack;
      success: boolean;
      fromStack: boolean;
      extraDice: number;
      reverted: boolean;
    }
  | {
      kind: 'takeCover' | 'shadowstep' | 'prowl';
      stacks: bigint;
      resourceGain: number;
      currentResources: number;
    }
  | { kind: 'exploit'; damage: number; stacks: bigint; resourceGain: number; currentResources: number }
  | { kind: 'spellStrike'; enchantment: 'flame' | 'siphon'; amount: number }
  | { kind: 'momentum'; stacks: bigint; cost: number; currentResources: number }
  | { kind: 'cower' }
  | { kind: 'squireAttack'; bravery: boolean; roll: OpposedRoll; damage: number }
  | { kind: 'squireHit'; acid?: true; spray?: true; roll: OpposedRoll; damage: number; fallen?: boolean }
  | { kind: 'intercept' }
  | { kind: 'reprisal'; stacks: bigint }
  | { kind: 'squireRevived'; hp: number }
  | { kind: 'standFirm'; hero: number; squire: number }
  | { kind: 'squireHeal'; amount: number }
  | {
      kind: 'hostHit';
      acid?: true;
      spray?: true;
      type: UndeadKind;
      roll: OpposedRoll;
      damage: number;
      fallen: number;
    }
  | {
      kind: 'servant';
      type: UndeadKind;
      move: string;
      empowered?: number;
      damage: number;
      effect?: number;
      roll?: OpposedRoll;
    }
  | { kind: 'empower'; type: UndeadKind; count: number; cost: number }
  | { kind: 'servantSacrifice'; type: UndeadKind; mana: number; focus: number }
  | { kind: 'lostGroup'; type: UndeadKind }
  | { kind: 'raiseDead'; type: UndeadKind; count: number; hp: number }
  | { kind: 'meditation'; amount: number; currentResources: number }
  | { kind: 'aura'; slot: 'immolation' | 'celerity' | 'enfeeblement'; amount: number; roll: PoolRoll }
  | { kind: 'arcaneBomb'; added: number; total: number }
  | {
      kind: 'discharge';
      slot: 'retribution' | 'celerity' | 'immolation';
      spent: number;
      power: number;
      damage: number;
      attack?: PoolRoll;
      defense?: PoolRoll;
    }
  | {
      kind: 'nuke' | 'explosion';
      baseDamage: number;
      defense: PoolRoll;
      damage: number;
      currentResources: number;
    }
  | { kind: 'monsterGuarded'; absorbed: number }
  | { kind: 'monsterRegenerating'; healed: number; remaining: number }
  | { kind: 'monsterFrenzied'; bonus: number }
  | {
      kind: 'acidHarm';
      target: import('./acid').AcidTarget;
      damage: number;
      remaining: number;
      fallen?: number;
    }
  | { kind: 'corrosion'; target: import('./acid').AcidTarget; lost: number; harm: number }
  | { kind: 'openWide' | 'regurgitate' | 'insideVictory' | 'mawExposed' }
  | { kind: 'ironMaw'; roll: PoolRoll; tier: number; resisted: boolean }
  | { kind: 'digest'; amount: number; absorbed: number; deferred: boolean }
  | { kind: 'bossGaze'; roll: PoolRoll; tier: number; added: number; stacks: number }
  | { kind: 'avertEyes'; removed: number; stacks: number }
  | { kind: 'pickpocket'; roll: PoolRoll; tier: number; item?: ConsumableId }
  | { kind: 'banditUse'; item: ConsumableId; amount: number }
  | { kind: 'banditRecovery'; item: ConsumableId }
  | { kind: 'guardsFlee' }
  | { kind: 'bossWindUp' }
  | { kind: 'bossMaul'; bonus: number }
  | { kind: 'bossCharge'; bonus: number }
  | { kind: 'bossGore'; rear: boolean }
  | { kind: 'knightInterpose' }
  | { kind: 'airborne'; target: 'hero' | 'squire' | 'death-knight'; automatic: boolean }
  | { kind: 'landing'; target: 'hero' | 'squire' | 'death-knight'; damage: number; fallen?: number }
  | {
      kind:
        | 'bossMurk'
        | 'bossAcidBreath'
        | 'bossFogCleared'
        | 'bossParry'
        | 'bossCounter'
        | 'bossRecover'
        | 'venomSpray'
        | 'burrow'
        | 'wait'
        | 'emerge'
        | 'bossGazeWarning'
        | 'bossStitchPrep'
        | 'bossStitchInterrupted'
        | 'bossBreakChains';
    }
  | {
      kind: 'bossVenomApplied';
      target: import('./acid').AcidTarget;
      stacks: number;
    }
  | {
      kind: 'impale';
      roll: PoolRoll;
      tier: number;
      consumed: number;
      damage: number;
      absorbed: number;
      deferred: boolean;
    }
  | {
      kind: 'bossVenomTick';
      target: import('./acid').AcidTarget;
      fallen?: number;
      priestProtection?: boolean;
      damage: number;
      absorbed: number;
      remaining: number;
      resourceGain: number;
    }
  | { kind: 'bossStitchHeal'; healed: number }
  | { kind: 'bossPuffUp' | 'bossDeflate' | 'bossSlymokDefenseExpired' }
  | { kind: 'execute' }
  | { kind: 'rally' | 'secondWind'; amount: number }
  | { kind: 'bloodlust'; cost: number; tier: number }
  | { kind: 'rageDebt'; added: number; total: number }
  | { kind: 'rageEnd'; debt: number; deathByVictory: boolean }
  | { kind: 'rageAttack'; command: 'frenzy' | 'recklessBlow' | 'rampage'; gained: boolean }
  | { kind: 'bloodFeast'; amount: number }
  | { kind: 'momentumLost'; stacks: bigint }
  | { kind: 'affixCast'; affix: GearAffix; cost: number; duration: number }
  | { kind: 'affixTick'; affix: TimedAffix; amount: number; remaining: number }
  | { kind: 'bindExpired' }
  | { kind: 'itemUsed'; item: ConsumableId; amount: number }
  | { kind: 'prepare' | 'openingPrepare'; successes: number; currentResources: number }
  | { kind: 'stealth'; cunning: PoolRoll; detection: PoolRoll; detected: boolean }
  | { kind: 'casting'; spell: 'nuke' | 'explosion'; currentResources: number }
  | { kind: 'study'; slot: StudySlot; reservedResources: number; released: number; currentResources: number }
  | { kind: 'presence'; effect: 'Inspiration' | 'Fear'; roll: PoolRoll }
  | { kind: 'paladinStrike'; command: PaladinStrike; currentResources: number; healing: number }
  | {
      kind: 'priest';
      command: import('./combat-actions').PriestAction;
      currentResources: number;
      healing: number;
      power: number;
      damage: number;
      defense?: PoolRoll;
    }
  | { kind: 'sanctuary'; roll: PoolRoll; blocked: number }
  | { kind: 'miracleTriggered'; command: 'deliverance' | 'divineIntervention' }
  | { kind: 'sacrifice'; upkeep: number; offering: number; fatal: boolean }
  | { kind: 'pact'; pact: Pact; rank: number }
  | { kind: 'bloodOffering'; currentResources: number }
  | { kind: 'absolution'; healing: number }
  | { kind: 'hunger'; healing: number }
  | { kind: 'torment'; roll: OpposedRoll; damage: number }
  | { kind: 'balance'; currentResources: number }
  | ({ kind: 'heal' } & ResourceActionRoll)
  | ({ kind: 'smite' } & ResourceActionRoll)
))[];
export type BattleClassAction = { currentResources: number; maxResources: number } & (
  | {
      kind: 'momentum';
      stacks: bigint;
      path?: import('./specialization').WarriorPath;
      squire?: import('./companions').Squire;
      debt?: number;
      blade?: { tier: number; enchantment: 'flame' | 'siphon' | null; unspent: bigint };
    }
  | {
      kind: 'nuke';
      path?: import('./specialization').WizardPath;
      damage: number;
      slots: Preparations;
      concentration: number;
      host?: Host;
      casting?: 'nuke' | 'explosion';
      bombs?: number;
    }
  | {
      kind: 'exploit';
      path?: import('./specialization').RoguePath;
      muggedStacks?: bigint;
      pinned?: boolean;
      wolf?: boolean;
      reconnaissance?: number;
      toxinTier?: number;
      swarm?: { tier: number; blades: number; envenomed: number };
      stacks: bigint;
      openingPrepareAvailable: boolean;
      stealthed: boolean;
      stealthPool: number;
    }
  | {
      kind: 'cleric';
      path?: import('./specialization').ClericPath;
      pacts?: import('./cultist').PactBook;
      ward?: boolean;
      intervention?: boolean;
      pool: number;
      smitePool: number;
      maxHp: number;
    }
);
export type EncounterChild =
  | 'Left Arm'
  | 'Right Arm'
  | 'Thug I'
  | 'Thug II'
  | 'Thug'
  | 'Enforcer'
  | 'Raider'
  | 'Sly'
  | 'Mok'
  | 'Spirit I'
  | 'Spirit II';
export type BattleMonster = MonsterVariant & {
  kind?: 'monster';
  child?: EncounterChild;
  distance?: number;
  stats: MonsterStats;
  affixTier: 1 | 2 | 3;
};
export type BattleBoss = { kind: 'boss'; bossId: BossId; tier?: number; stats: MonsterStats };
export type BattleEnemy = (BattleMonster | BattleBoss) & { row?: import('./formation').Row };
type MonsterBattleEffects = {
  guarded: boolean;
  frenzied: boolean;
  regeneration: 'waiting' | 0 | 1 | 2;
};
export type BattleState = {
  formation?: import('./opponents').EnemyFormation;
  preparations?: Checkpoint['preparations'];
  baseCharacter: CharacterData;
  items: ConsumableState;
  consumed: ConsumableId[];
  stolen?: ConsumableId[];
  heroPending: boolean;
  offense: OffensiveAction;
  meleeWeapon: boolean;
  heroHp: number;
  enemyHp: number;
  enemy: BattleEnemy;
  bossTurns: number;
  bossEffects: ReturnType<typeof freshBossEffects>;
  monsterEffects: MonsterBattleEffects;
  heroPools: { attack: number; defense: number };
  turnOrder: TurnOrder;
  initiative: { hero: InitiativeResult; enemy: InitiativeResult };
  activeBind: number;
  maxHeroHp: number;
  gearActions: GearActionTiers;
  effects: BattleEffects;
  classAction: BattleClassAction;
  lastTurn: TurnRolls | null;
  result: 'active' | 'victory' | 'defeat' | 'escaped';
};
type MapNotice = {
  service?: string;
  discovery?: boolean;
  trap?: string;
  reward?: ChestReward | SecretTreasure;
};
export const GameStateKind = {
  Title: 'title',
  Exploring: 'exploring',
  Shopping: 'shopping',
  Battle: 'battle',
  Victory: 'victory',
  Defeat: 'defeat',
} as const;
export type GameStateKind = (typeof GameStateKind)[keyof typeof GameStateKind];

export type GameState =
  | { kind: typeof GameStateKind.Title }
  | {
      kind: typeof GameStateKind.Exploring;
      checkpoint: Checkpoint;
      mapNotice?: MapNotice;
      settlement?: EncounterSettlement;
      enemySpecies?: MonsterId;
      enemyVariant?: MonsterVariant;
      enemyBossId?: BossId;
      lastTurn?: TurnRolls | null;
    }
  | { kind: typeof GameStateKind.Shopping; checkpoint: Checkpoint; shop: ShopKind }
  | {
      kind: typeof GameStateKind.Battle;
      checkpoint: Checkpoint;
      returnPosition: Position;
      battle: BattleState;
      encounterId: EncounterId;
    }
  | {
      kind: typeof GameStateKind.Victory;
      checkpoint: Checkpoint;
      settlement?: EncounterSettlement;
      enemySpecies?: MonsterId;
      enemyVariant?: MonsterVariant;
      enemyBossId?: BossId;
      lastTurn?: TurnRolls | null;
      levelGained?: boolean;
      xpAwarded: number;
      award?: VictoryAward;
    }
  | {
      kind: typeof GameStateKind.Defeat;
      checkpoint: Checkpoint;
      mapNotice?: MapNotice;
      settlement?: EncounterSettlement;
      enemySpecies?: MonsterId;
      enemyVariant?: MonsterVariant;
      enemyBossId?: BossId;
      lastTurn?: TurnRolls | null;
    };
export type BattleCommand =
  | { type: 'selectTarget'; id: number }
  | {
      type: Exclude<
        CombatCommand,
        Pact | 'study' | 'bind' | 'empower' | 'sacrifice' | 'raiseDead' | 'discharge'
      >;
    }
  | { type: 'empower' | 'sacrifice' | 'raiseDead' | 'discharge'; slot?: StudySlot }
  | { type: 'study'; slot?: StudySlot; amount?: number }
  | { type: Pact | 'bind'; amount?: number }
  | { type: 'useItem'; item: ConsumableId };

export type GameCommand =
  | BattleCommand
  | { type: 'newGame'; world: WorldDefinition; character: CharacterData }
  | { type: 'acknowledgeVictory' | 'restart' | 'returnToRoster' }
  | { type: 'resumeDefeat'; checkpoint: Checkpoint }
  | { type: 'continue'; checkpoint: Checkpoint }
  | { type: 'move'; direction: Direction };

export type ExpeditionUiAction =
  | { type: 'expedition'; command: 'preview'; difficulty: ExpeditionDifficulty }
  | {
      type: 'expedition';
      command:
        'overview' | 'start' | 'scout' | 'bypass' | 'cancelBypass' | 'confirmBypass' | 'advance' | 'retreat';
    }
  | { type: 'expedition'; command: 'enter'; node: number }
  | { type: 'expedition'; command: 'kit'; tier: import('./roster').KitTier };

export type TestCharacterCommand = {
  type: 'createTestCharacter';
  supplies?: import('./playtest-gear').PlaytestSupplies;
  equipment?: GearLoadout;
  id: CharacterId;
  expectedRevision: number;
  wave: number;
  level: number;
};

export type MapPreparation = { type: 'prepareMagic'; slot: StudySlot; amount?: number; raise?: boolean };
export type UiAction =
  | MapPreparation
  | TestCharacterCommand
  | {
      type: 'choosePath';
      id: CharacterId;
      expectedRevision: number;
      path: import('./specialization').ClassPath;
    }
  | ExpeditionUiAction
  | { type: 'exploreSlot'; id: CharacterId }
  | { type: 'saveCharacter'; character: CharacterData }
  | Exclude<GameCommand, { type: 'newGame' }>
  | { type: 'newGame'; character: CharacterData }
  | import('./sanctuary').SanctuaryAction
  | { type: 'openChest' | 'retreatExpedition' }
  | { type: 'respecSkills'; id: CharacterId; expectedRevision: number; skills: SkillRatings }
  | { type: 'resumeSlot'; id: CharacterId }
  | { type: 'restartSlot' | 'deleteSlot'; id: CharacterId; revision: number }
  | { type: 'resetRoster'; raw: string; source?: PreviousRosterVersion }
  | { type: 'discardProgress' | 'retrySave' }
  | { type: 'openShop'; shop: ShopKind }
  | { type: 'closeShop' }
  | ShopTrade
  | { type: 'findMoreMonsters' }
  | { type: 'findInNextBiome' }
  | { type: 'findAndSpawnBoss' }
  | { type: 'spendPoint'; rating: Rating }
  | { type: 'equip'; loadout: GearLoadout };
import type { MapFeatureLayout, MapFeatureProgress } from './map-features';
