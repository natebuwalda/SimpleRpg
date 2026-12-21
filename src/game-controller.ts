import { SaveResultKind, type SaveFailureKind, type RosterResult } from './application/roster-repository';
import { World } from './game/world';
import { Progression } from './game/progression';
import type { EncounterSettlement } from './game/consumable-effects';
import { isCombatCommand } from './game/combat-actions';
import { advanceEncounterLog, type EncounterLogEntry } from './view/encounter-log';
import {
  GameStateKind,
  type UiAction,
  type GameCommand,
  type GameState,
  type Checkpoint,
  type ExpeditionUiAction,
} from './game/types';
import { createSession, isBattleCommand, transition } from './game/session';
import {
  slotRevision,
  type SlotRevision,
  type RosterCommand,
  type RosterService,
} from './application/roster-service';
import { MAX_CHARACTERS, projectAdventure, type CharacterId, type RosterSlot } from './game/roster';
import { canReachShop } from './game/shop-placement';
import type { VictoryAward } from './game/loot';
import { isUnspentFloorTrapAt, type MapFeatureAction } from './game/map-features';
import { projectExpeditionMap, transitionExpeditionMap } from './game/expedition-session';
import { resumeExpeditionFight, type ExpeditionStoreAction } from './game/expedition-transactions';
import { EXPEDITION_ROUTES, type ExpeditionDifficulty } from './game/expedition-routes';
import type { ExpeditionPanel } from './view/expedition';
import { getBossRoomState, isBossRoomTile } from './game/boss-room';
import type { Ui } from './view/ui';
import type { RandomSource } from './game/dice';

interface ControllerOptions {
  readonly ui: Ui;
  readonly scene: { renderState(state: GameState, gatePending: boolean): void; resetViewport(): void };
  readonly store: Pick<RosterService, 'read' | 'transact'>;
  readonly canMutate: boolean;
  readonly allowEarlyBiome: boolean;
  readonly lootRandom: RandomSource;
  readonly random: RandomSource;
  readonly newRunId: () => string;
}
type PendingFeature = MapFeatureAction & SlotRevision;

interface SaveNotice {
  readonly message: string;
  readonly retryable?: boolean;
}

const unsaved: SaveNotice = {
  message: 'Progress cannot be saved in this browser. You can still play.',
  retryable: true,
};

const failureNotices: Record<SaveFailureKind, SaveNotice> = {
  [SaveResultKind.Full]: {
    message: `All ${MAX_CHARACTERS} slots are in use. Return to characters and delete one to make room.`,
  },
  [SaveResultKind.Stale]: {
    message: 'This adventure changed in another tab. Return to characters to load the latest save.',
  },
  [SaveResultKind.Missing]: { message: 'This character was deleted in another tab. Return to characters.' },
  [SaveResultKind.Invalid]: { message: 'Saved data could not be read or this change is invalid.' },
  [SaveResultKind.Unavailable]: unsaved,
  [SaveResultKind.WriteFailed]: unsaved,
};

type ActiveExpedition = Extract<NonNullable<RosterSlot['expedition']>, { kind: 'run' }>;

type ShopAction = Extract<
  UiAction,
  { type: 'openShop' | 'closeShop' | 'buyGear' | 'sellGear' | 'buyConsumable' | 'sellConsumable' }
>;

type AdventureUpdate = Extract<
  UiAction,
  { type: 'findMoreMonsters' | 'findInNextBiome' | 'findAndSpawnBoss' | 'spendPoint' | 'equip' | 'useItem' }
>;

function adventureUpdateMessage(action: AdventureUpdate, checkpoint: Checkpoint): string {
  switch (action.type) {
    case 'equip':
      return 'Equipment saved.';
    case 'useItem':
      return 'Potion or elixir used.';
    case 'findAndSpawnBoss':
      return 'Boss room unlocked.';
    case 'spendPoint': {
      const { group, key } = action.rating;
      const progression = new Progression(checkpoint.progression);
      const hero = progression.applyTo(checkpoint.character);
      const rating = group === 'attributes' ? hero.attributes[key] : hero.skills[key];
      const label = key[0].toUpperCase() + key.slice(1);
      return `${label} raised to ${rating}. ${progression.availablePoints} points available.`;
    }
    default:
      return 'More monsters appeared.';
  }
}

function changesMap({ type }: AdventureUpdate) {
  return type === 'findMoreMonsters' || type === 'findInNextBiome' || type === 'findAndSpawnBoss';
}

type RosterAction =
  Extract<UiAction, { type: 'deleteSlot' | 'resetRoster' | 'restartSlot' }> | { type: 'restart' };

export class GameController {
  private pendingSettlements: EncounterSettlement[] = [];
  private pendingAwards: VictoryAward[] = [];
  private pendingFeature: PendingFeature | null = null;
  private history: readonly EncounterLogEntry[] = [];
  private state = createSession();
  private selected: RosterSlot | null = null;
  private canMutate: boolean;
  private dirty = false;
  private stale = false;
  private active = true;
  private busy = false;
  private pending = 0;
  private queue = Promise.resolve();
  private saveNotice: SaveNotice = { message: '' };
  private expeditionScreen: ExpeditionPanel['screen'] | 'map' | null = null;
  private previewDifficulty: ExpeditionDifficulty = 'easy';
  private pendingExpedition: {
    action: ExpeditionStoreAction;
    play?: GameState;
    log?: readonly EncounterLogEntry[];
  } | null = null;

  constructor(private readonly options: ControllerOptions) {
    this.canMutate = options.canMutate;
  }

  get isExploring() {
    return this.state.kind === GameStateKind.Exploring;
  }

  setActive(active: boolean) {
    this.active = active;
    if (active) this.refresh();
  }

  private expeditionSeed() {
    return Math.floor(this.options.random() * 0x100000000);
  }

  private observation() {
    const roster = this.options.store.read();
    this.options.ui.setRoster(roster, this.canMutate && roster.status !== 'unavailable');
    return roster;
  }

  private bossUnlockPending(): boolean {
    if (this.expeditionScreen) return false;
    const savedAdventure = this.selected && projectAdventure(this.selected);
    return (
      !!savedAdventure &&
      this.state.kind !== GameStateKind.Title &&
      getBossRoomState(savedAdventure) === 'sealed' &&
      getBossRoomState(this.state.checkpoint) === 'open'
    );
  }

  private render() {
    const gatePending = this.bossUnlockPending();
    const canSave = this.canMutate && !this.stale;
    if (this.expeditionScreen && this.expeditionScreen !== 'map' && this.selected) {
      this.options.ui.renderExpedition({
        slot: this.selected,
        screen: this.expeditionScreen,
        previewDifficulty: this.previewDifficulty,
        saveStatus: this.saveNotice.message,
        canChange: canSave && !this.pendingExpedition,
        retry: !!this.pendingExpedition,
      });
    } else {
      const featurePending = !!this.pendingFeature || !!this.pendingExpedition;
      const unsavedProgress = this.dirty || featurePending;
      const expedition = this.expeditionScreen === 'map' ? this.expeditionMapDisplay() : undefined;
      const canRetrySave =
        unsavedProgress &&
        canSave &&
        !!this.saveNotice.retryable &&
        (this.state.kind !== GameStateKind.Battle || !!expedition);
      this.options.ui.render({
        state: this.state,
        saveStatus: this.saveNotice.message,
        unsavedProgress,
        canRetrySave,
        canSave,
        featurePending,
        gatePending,
        history: this.history,
        expedition,
      });
    }
    this.options.scene.renderState(this.state, gatePending);
    this.options.ui.setBusy(this.busy || this.pending > 0);
  }

  refresh() {
    if (this.state.kind !== GameStateKind.Title || this.expeditionScreen) return;
    const roster = this.observation();
    this.saveNotice =
      roster.status === 'invalid'
        ? { message: 'Your roster could not be read.' }
        : roster.status === 'unavailable' || !this.canMutate
          ? unsaved
          : { message: '' };
    this.render();
  }

  private showSaveFailure() {
    this.options.ui.showCreationMessage(this.saveNotice.message);
    this.options.ui.showRosterMessage(this.saveNotice.message);
  }

  private failed(result: Exclude<RosterResult, { kind: typeof SaveResultKind.Saved }>) {
    // A failed read can recover in this session; failed lock acquisition cannot.
    if (result.kind === SaveResultKind.Unavailable && result.observation.status !== 'unavailable')
      this.canMutate = false;
    this.saveNotice = failureNotices[result.kind];
    this.showSaveFailure();
    if (result.kind === SaveResultKind.Missing || result.kind === SaveResultKind.Stale) this.stale = true;
  }

  private enter(slot: RosterSlot) {
    const checkpoint = projectAdventure(slot);
    if (slot.needsSkillRespec || !checkpoint) return;
    this.clearPendingOutcomes();
    this.history = [];
    this.selected = slot;
    this.dirty = false;
    this.stale = false;
    this.state = createSession();
    this.state = transition(this.state, {
      type: slot.adventure?.status === 'defeated' ? 'resumeDefeat' : 'continue',
      checkpoint: structuredClone(checkpoint),
    });
    this.options.scene.resetViewport();
    this.options.ui.completeCreation();
    this.saveNotice = this.canMutate ? { message: 'Adventure ready.' } : unsaved;
  }

  private clearPendingOutcomes() {
    this.pendingAwards = [];
    this.pendingSettlements = [];
    this.pendingFeature = null;
  }

  private returnToRoster() {
    this.expeditionScreen = null;
    this.pendingExpedition = null;
    this.clearPendingOutcomes();
    this.history = [];
    this.state = createSession();
    this.selected = null;
    this.dirty = false;
    this.stale = false;
    this.refresh();
  }

  private async persist() {
    if (
      !this.selected ||
      this.state.kind === GameStateKind.Title ||
      this.state.kind === GameStateKind.Battle ||
      this.state.kind === GameStateKind.Shopping
    )
      return;
    if (this.stale) {
      this.dirty = true;
      return;
    }
    const result = await this.options.store.transact({
      type: 'update',
      ...slotRevision(this.selected),
      checkpoint: this.state.checkpoint,
      awards: this.pendingAwards,
      settlements: this.pendingSettlements.length ? this.pendingSettlements : undefined,
      status: this.state.kind === GameStateKind.Defeat ? 'defeated' : 'active',
    });
    if (result.kind === SaveResultKind.Saved && result.slot) {
      const checkpoint = projectAdventure(result.slot)!;
      const discovered =
        !this.state.checkpoint.mapFeatures?.trapDetected && checkpoint.mapFeatures?.trapDetected;
      this.state = { ...this.state, checkpoint };
      this.clearPendingOutcomes();
      this.selected = result.slot;
      this.dirty = false;
      this.saveNotice = { message: discovered ? 'Trap detected.' : 'Adventure saved on this device.' };
    } else if (result.kind !== SaveResultKind.Saved) {
      this.dirty = true;
      this.failed(result);
    }
  }

  private async useMapFeature(command: PendingFeature) {
    if (this.state.kind !== GameStateKind.Exploring) return;
    const result = await this.options.store.transact(command);
    if (result.kind === SaveResultKind.Saved && result.slot && result.featureOutcome) {
      this.pendingFeature = null;
      this.selected = result.slot;
      const { trapRoll, reward } = result.featureOutcome;
      const checkpoint = projectAdventure(result.slot)!;
      const trap = trapRoll
        ? `Trap (Tier ${checkpoint.world.features!.trap!.tier}) dealt ${trapRoll.damage} damage.`
        : undefined;
      this.state = {
        kind: result.slot.adventure?.status === 'defeated' ? 'defeat' : 'exploring',
        checkpoint,
        mapNotice: { trap, reward: reward ?? undefined },
      };
      this.saveNotice = { message: 'Adventure saved on this device.' };
    } else if (result.kind !== SaveResultKind.Saved) {
      this.failed(result);
      this.pendingFeature =
        this.canMutate &&
        (result.kind === SaveResultKind.WriteFailed || result.kind === SaveResultKind.Unavailable)
          ? command
          : null;
      if (this.pendingFeature)
        this.saveNotice = {
          message: 'This action cannot be saved yet. Retry save or return to characters.',
          retryable: true,
        };
    }
  }

  private showSavedExpedition() {
    const save = this.selected?.expedition;
    this.state = createSession();
    this.history = [];
    if (!save || (save.run.route.phase === 'ended' && Object.keys(this.selected!.expeditionOffers).length)) {
      this.expeditionScreen = 'overview';
      return;
    }
    const { route } = save.run;
    this.expeditionScreen = route.phase === 'ended' ? 'summary' : 'route';
    if (route.phase !== 'map') return;
    const checkpoint = projectExpeditionMap(save.run, this.selected!.shared);
    if (!checkpoint) return;
    this.state = resumeExpeditionFight(save, this.selected!.shared) ?? {
      kind: GameStateKind.Exploring,
      checkpoint,
    };
    this.expeditionScreen = 'map';
  }

  private expeditionMapDisplay() {
    const save = this.selected?.expedition;
    if (save?.kind !== 'run') return;
    const { route } = save.run;
    const afterBattle =
      this.state.kind === GameStateKind.Defeat ||
      (this.state.kind === GameStateKind.Victory && route.phase === 'ended')
        ? 'View expedition summary'
        : this.state.kind === GameStateKind.Victory && route.phase === 'route'
          ? 'Return to route'
          : undefined;
    return {
      node: route.nodes[route.mapNode ?? route.cursor].name,
      routeName: EXPEDITION_ROUTES[route.offer.difficulty].name,
      fortitude: route.fortitude,
      maximumFortitude: route.maximumFortitude,
      afterBattle,
    };
  }

  private async saveExpedition(
    action: ExpeditionStoreAction,
    play?: GameState,
    log?: readonly EncounterLogEntry[],
  ) {
    if (!this.selected || !this.canMutate || this.stale) return;
    const previousScreen = this.expeditionScreen;
    const result = await this.options.store.transact({
      type: 'updateExpedition',
      ...slotRevision(this.selected),
      action,
    });
    if (result.kind === SaveResultKind.Saved && result.slot) {
      this.selected = result.slot;
      this.pendingExpedition = null;
      this.saveNotice = { message: 'Expedition saved on this device.' };
      if (play) {
        this.state = play;
        this.history = log ?? [];
        return;
      }
      this.showSavedExpedition();
      if (action.type === 'offer') {
        this.previewDifficulty = action.difficulty ?? 'easy';
        this.expeditionScreen = 'preview';
      }
      if (action.type === 'kit') this.expeditionScreen = previousScreen;
      if (action.type === 'enter') {
        this.options.scene.resetViewport();
        this.options.ui.focusMap();
      }
    } else if (result.kind !== SaveResultKind.Saved) {
      this.failed(result);
      if (result.kind === SaveResultKind.Stale || result.kind === SaveResultKind.Missing)
        this.saveNotice = {
          message: 'The saved character changed in another tab. Return to characters to reload it.',
        };
      if (
        this.canMutate &&
        (result.kind === SaveResultKind.WriteFailed || result.kind === SaveResultKind.Unavailable)
      ) {
        this.pendingExpedition = { action, play, log };
        this.saveNotice = {
          message: 'This expedition action cannot be saved yet. Retry save or return to characters.',
          retryable: true,
        };
      }
    }
  }

  private async processExpeditionCommand(action: ExpeditionUiAction, slot: RosterSlot) {
    const runId = slot.expedition?.run.route.runId;
    const { command } = action;
    if (command === 'overview') {
      this.expeditionScreen = 'overview';
      return;
    }
    if (command === 'preview' && this.expeditionScreen === 'overview') {
      const { difficulty } = action;
      if (slot.expeditionOffers[difficulty]) {
        this.previewDifficulty = difficulty;
        this.expeditionScreen = 'preview';
      } else
        await this.saveExpedition({
          type: 'offer',
          runId: this.options.newRunId(),
          seed: this.expeditionSeed(),
          difficulty,
        });
      return;
    }
    if (command === 'kit') {
      await this.saveExpedition({ type: command, tier: action.tier, runId });
      return;
    }
    if (command === 'start') {
      const preview = slot.expeditionOffers[this.previewDifficulty];
      if (this.expeditionScreen === 'preview' && preview)
        await this.saveExpedition({ type: 'start', runId: preview.runId });
      return;
    }
    if (!runId || command === 'preview') return;
    if (command === 'scout') await this.saveExpedition({ type: command, runId, seed: this.expeditionSeed() });
    else if (command === 'enter')
      await this.saveExpedition({ type: command, runId, node: action.node, seed: this.expeditionSeed() });
    else await this.saveExpedition({ type: command, runId });
  }

  private async processExpeditionMap(action: UiAction, save: ActiveExpedition, shared: RosterSlot['shared']) {
    const { runId } = save.run.route;
    if (this.state.kind === GameStateKind.Exploring) {
      if (
        action.type === 'move' &&
        new World(this.state.checkpoint).move(action.direction) !== this.state.checkpoint.position
      )
        await this.saveExpedition({
          type: 'move',
          runId,
          direction: action.direction,
          seed: this.expeditionSeed(),
        });
      else if (action.type === 'equip')
        await this.saveExpedition({ type: 'gear', runId, loadout: action.loadout });
      else if (action.type === 'useItem')
        await this.saveExpedition({ type: 'useItem', runId, item: action.item });
      else if (action.type === 'retreatExpedition') await this.saveExpedition({ type: 'retreat', runId });
      return;
    }
    if (this.state.kind !== GameStateKind.Battle || !this.canMutate || !isBattleCommand(action)) return;
    const resolved = transitionExpeditionMap(
      save.run,
      shared,
      this.state,
      action,
      this.options.random,
      this.options.lootRandom,
    );
    if (!resolved) return;
    const nextHistory = advanceEncounterLog(this.history, this.state, resolved.play, action);
    if (!resolved.settlement) {
      this.state = resolved.play;
      this.history = nextHistory;
      return;
    }
    const { hp, currentResources } = resolved.run.vitals;
    await this.saveExpedition(
      {
        type: 'settle',
        runId,
        outcome: resolved.settlement.outcome,
        hp,
        currentResources,
        loot: resolved.settlement.award?.loot,
      },
      resolved.play,
      nextHistory,
    );
  }

  private acknowledgeExpeditionBattle(save: ActiveExpedition) {
    if (save.run.route.phase === 'map' && this.state.kind === GameStateKind.Victory) {
      this.state = { kind: GameStateKind.Exploring, checkpoint: this.state.checkpoint };
    } else this.showSavedExpedition();
  }

  private async processExpedition(action: UiAction) {
    if (action.type === 'returnToRoster' || action.type === 'discardProgress') {
      if (this.canLeaveExpedition()) this.returnToRoster();
      return;
    }
    if (this.pendingExpedition) {
      if (action.type === 'retrySave')
        await this.saveExpedition(
          this.pendingExpedition.action,
          this.pendingExpedition.play,
          this.pendingExpedition.log,
        );
      return;
    }
    if (!this.selected || this.stale) return;
    const { expedition: save, shared } = this.selected;
    if (action.type === 'expedition') return this.processExpeditionCommand(action, this.selected);
    if (save?.kind !== 'run' || !save.run.route.runId) return;
    const { runId } = save.run.route;
    if (
      action.type === 'acknowledgeVictory' &&
      (this.state.kind === GameStateKind.Victory || this.state.kind === GameStateKind.Defeat)
    ) {
      return this.acknowledgeExpeditionBattle(save);
    }
    if (
      action.type === 'spendPoint' &&
      (this.state.kind === GameStateKind.Exploring || this.expeditionScreen === 'route')
    ) {
      await this.saveExpedition({ type: 'spend', runId, rating: action.rating });
      return;
    }
    return this.processExpeditionMap(action, save, shared);
  }

  private canLeaveExpedition() {
    return (
      this.state.kind !== GameStateKind.Battle || !!this.pendingExpedition || this.stale || !this.canMutate
    );
  }

  private exploreSlot(id: CharacterId) {
    const slot = this.observation().roster?.slots.find((slot) => slot.id === id);
    if (this.state.kind !== GameStateKind.Title || !slot || slot.needsSkillRespec || !this.canMutate) return;
    this.selected = slot;
    this.saveNotice = { message: '' };
    this.options.scene.resetViewport();
    this.showSavedExpedition();
    if (this.expeditionScreen === 'map' && slot.expedition?.kind === 'run' && !slot.expedition.pendingFight)
      this.options.ui.focusMap();
  }

  private async saveCharacter(action: Extract<UiAction, { type: 'saveCharacter' }>) {
    const result = await this.options.store.transact({
      type: 'createCharacter',
      character: action.character,
    });
    if (result.kind === SaveResultKind.Saved && result.slot) {
      this.options.ui.completeCreation(false);
      this.refresh();
      this.options.ui.selectCharacter(result.slot.id);
    } else if (result.kind !== SaveResultKind.Saved) {
      this.observation();
      this.failed(result);
    }
  }

  private async processShop(action: ShopAction) {
    if (action.type === 'openShop') {
      if (this.state.kind !== GameStateKind.Exploring) return;
      const shop = this.state.checkpoint.shops.find((shop) => shop.kind === action.shop);
      if (shop && canReachShop(this.state.checkpoint.position, shop))
        this.state = { kind: GameStateKind.Shopping, checkpoint: this.state.checkpoint, shop: shop.kind };
      return;
    }
    if (action.type === 'closeShop') {
      if (this.state.kind === GameStateKind.Shopping)
        this.state = { kind: GameStateKind.Exploring, checkpoint: this.state.checkpoint };
      return;
    }
    if (
      this.state.kind !== GameStateKind.Shopping ||
      action.shop !== this.state.shop ||
      !this.selected ||
      this.dirty ||
      this.stale ||
      !this.canMutate
    )
      return;
    const result = await this.options.store.transact({
      ...action,
      ...slotRevision(this.selected),
    });
    if (result.kind === SaveResultKind.Saved && result.slot) {
      this.selected = result.slot;
      this.state = { ...this.state, checkpoint: projectAdventure(result.slot)! };
      this.saveNotice = { message: action.type.startsWith('buy') ? 'Item purchased.' : 'Item sold.' };
    } else if (result.kind !== SaveResultKind.Saved) this.failed(result);
  }

  private mapInteraction(action: UiAction): MapFeatureAction | 'blocked' | undefined {
    if (this.state.kind !== GameStateKind.Exploring) return;
    const destination =
      action.type === 'move' ? new World(this.state.checkpoint).move(action.direction) : null;
    const room = this.state.checkpoint.world.bossRoom;
    if (destination && room && this.bossUnlockPending() && isBossRoomTile(room, destination))
      return 'blocked';
    const floor = destination && isUnspentFloorTrapAt(this.state.checkpoint, destination);
    if (floor || action.type === 'openChest') {
      return action.type === 'move'
        ? { type: 'stepOnTrap', direction: action.direction }
        : { type: 'openChest' };
    }
  }

  private async processMapFeature(feature: MapFeatureAction) {
    if (!this.selected || this.stale || !this.canMutate) {
      this.saveNotice = {
        message: 'This action requires a writable save. Return to characters to reload the adventure.',
      };
      return;
    }
    if (this.dirty) {
      this.saveNotice = {
        message: 'Progress cannot be saved yet. Retry save before continuing.',
        retryable: true,
      };
      return;
    }
    await this.useMapFeature({ ...feature, ...slotRevision(this.selected) });
  }

  private async startAdventure(
    action: Extract<UiAction, { type: 'newGame' | 'respecSkills' | 'resumeSlot' }>,
  ) {
    if (this.state.kind !== GameStateKind.Title) return;
    if (action.type !== 'resumeSlot') {
      const result = await this.options.store.transact(
        action.type === 'newGame' ? { type: 'create', character: action.character } : action,
      );
      if (result.kind === SaveResultKind.Saved && result.slot) this.enter(result.slot);
      else if (result.kind !== SaveResultKind.Saved) {
        this.observation();
        this.failed(result);
      }
      return;
    }
    const slot = this.observation().roster?.slots.find((candidate) => candidate.id === action.id);
    if (slot?.adventure) {
      this.enter(slot);
    } else if (slot) {
      const result = await this.options.store.transact({
        type: 'newAdventure',
        ...slotRevision(slot),
      });
      if (result.kind === SaveResultKind.Saved && result.slot) this.enter(result.slot);
      else if (result.kind !== SaveResultKind.Saved) this.failed(result);
    } else {
      this.saveNotice = { message: 'This character is no longer available.' };
      this.options.ui.showRosterMessage(this.saveNotice.message);
    }
  }

  private async updateAdventure(action: AdventureUpdate) {
    if (
      (action.type === 'findInNextBiome' || action.type === 'findAndSpawnBoss') &&
      !this.options.allowEarlyBiome
    )
      return;
    if (
      !this.selected ||
      this.state.kind !== GameStateKind.Exploring ||
      this.dirty ||
      this.stale ||
      !this.canMutate
    )
      return;
    const revision = slotRevision(this.selected);
    const result = await this.options.store.transact(
      action.type === 'findMoreMonsters' || action.type === 'findInNextBiome'
        ? { type: 'findMoreMonsters', ...revision, early: action.type === 'findInNextBiome' }
        : { ...action, ...revision },
    );
    if (result.kind === SaveResultKind.Saved && result.slot) {
      const checkpoint = projectAdventure(result.slot)!;
      const discovered =
        !this.state.checkpoint.mapFeatures?.trapDetected && checkpoint.mapFeatures?.trapDetected;
      this.selected = result.slot;
      this.state = { kind: GameStateKind.Exploring, checkpoint };
      if (changesMap(action)) this.options.scene.resetViewport();
      const message = adventureUpdateMessage(action, checkpoint);
      this.saveNotice = { message: discovered ? `${message} Trap detected.` : message };
    } else if (result.kind !== SaveResultKind.Saved) this.failed(result);
  }

  private rosterCommand(action: RosterAction): RosterCommand | null {
    if (action.type === 'restart') {
      if (
        !this.selected ||
        this.state.kind !== GameStateKind.Defeat ||
        this.dirty ||
        this.stale ||
        !this.canMutate
      )
        return null;
      return { type: 'restart', ...slotRevision(this.selected) };
    }
    if (this.state.kind !== GameStateKind.Title) return null;
    switch (action.type) {
      case 'resetRoster':
        return { type: 'reset', expectedRaw: action.raw, source: action.source };
      case 'deleteSlot':
        return { type: 'delete', ...slotRevision(action) };
      case 'restartSlot':
        return { type: 'restart', ...slotRevision(action) };
    }
  }

  private async manageRoster(action: RosterAction) {
    const command = this.rosterCommand(action);
    if (!command) return;
    const result = await this.options.store.transact(command);
    if (result.kind === SaveResultKind.Saved) {
      if (result.slot) this.enter(result.slot);
      else {
        this.saveNotice = {
          message: `${action.type === 'deleteSlot' ? 'Character and adventure deleted.' : 'Roster reset.'} ${result.roster.slots.length} / ${MAX_CHARACTERS} slots.`,
        };
        this.observation();
        this.options.ui.showRosterMessage(this.saveNotice.message);
      }
    } else {
      if (this.state.kind === GameStateKind.Title) this.observation();
      this.failed(result);
      if (
        (action.type === 'restart' || action.type === 'restartSlot') &&
        (result.kind === SaveResultKind.WriteFailed || result.kind === SaveResultKind.Unavailable)
      ) {
        this.saveNotice = {
          message: 'Restart could not be saved. Try Restart again when saving is available.',
        };
        this.options.ui.showRosterMessage(this.saveNotice.message);
      }
    }
  }

  private async playTurn(action: GameCommand) {
    const previous = this.state;
    this.state = transition(this.state, action, this.options.random, this.options.lootRandom);
    this.history = advanceEncounterLog(this.history, previous, this.state, action);
    if (this.state !== previous && 'settlement' in this.state && this.state.settlement)
      this.pendingSettlements.push(this.state.settlement);
    if (this.state !== previous && this.state.kind === GameStateKind.Victory && this.state.award)
      this.pendingAwards.push(this.state.award);
    if (
      this.state !== previous &&
      this.state.kind !== GameStateKind.Title &&
      this.state.kind !== GameStateKind.Battle &&
      action.type !== 'acknowledgeVictory'
    )
      await this.persist();
  }

  private processAdventure(action: UiAction) {
    const interaction = this.mapInteraction(action);
    if (interaction === 'blocked') return;
    if (interaction) return this.processMapFeature(interaction);
    switch (action.type) {
      case 'newGame':
      case 'respecSkills':
      case 'resumeSlot':
        return this.startAdventure(action);
      case 'useItem':
        if (this.state.kind !== GameStateKind.Exploring) return this.playTurn(action);
        return this.updateAdventure(action);
      case 'findMoreMonsters':
      case 'findInNextBiome':
      case 'findAndSpawnBoss':
      case 'spendPoint':
      case 'equip':
        return this.updateAdventure(action);
      case 'restart':
        return this.manageRoster({ type: 'restart' });
      case 'restartSlot':
      case 'resetRoster':
      case 'deleteSlot':
        return this.manageRoster(action);
      case 'returnToRoster':
        if (this.state.kind === GameStateKind.Battle || this.state.kind === GameStateKind.Title) return;
        if (this.dirty) this.options.ui.confirmDiscard();
        else this.returnToRoster();
        return;
      case 'discardProgress':
        return this.returnToRoster();
      case 'retrySave':
        return this.dirty ? this.persist() : undefined;
      case 'move':
      case 'acknowledgeVictory':
      case 'continue':
      case 'resumeDefeat':
        return this.playTurn(action);
      default:
        if (isBattleCommand(action)) return this.playTurn(action);
    }
  }

  private process(action: UiAction) {
    if (this.expeditionScreen) return this.processExpedition(action);
    if (action.type === 'exploreSlot') return this.exploreSlot(action.id);
    if (action.type === 'saveCharacter' && this.state.kind === GameStateKind.Title)
      return this.saveCharacter(action);
    if (this.pendingFeature) {
      if (action.type === 'retrySave') return this.useMapFeature(this.pendingFeature);
      if (action.type === 'returnToRoster' || action.type === 'discardProgress') this.returnToRoster();
      return;
    }
    switch (action.type) {
      case 'openShop':
      case 'closeShop':
      case 'buyGear':
      case 'sellGear':
      case 'buyConsumable':
      case 'sellConsumable':
        return this.processShop(action);
      default:
        if (this.state.kind !== GameStateKind.Shopping) return this.processAdventure(action);
    }
  }

  dispatch(action: UiAction) {
    const combatInput =
      isCombatCommand(action.type) || (this.state.kind === GameStateKind.Battle && action.type === 'useItem');
    if (
      !this.active ||
      this.pending > 0 ||
      (this.options.ui.isConfirming() && action.type !== 'discardProgress') ||
      (this.busy && combatInput)
    )
      return;
    const resolving = this.state.kind === GameStateKind.Battle && combatInput;
    let done = false,
      delayDone = !resolving;
    const unlock = () => {
      if (resolving && done && delayDone) this.busy = false;
      this.options.ui.setBusy(this.busy || this.pending > 0);
    };
    if (resolving) {
      this.busy = true;
      globalThis.setTimeout(() => {
        delayDone = true;
        unlock();
      }, 300);
    }
    this.pending++;
    this.options.ui.setCreationPending(true);
    this.options.ui.setBusy(true);
    this.queue = this.queue
      .then(() => this.process(action))
      .catch(() => {
        this.saveNotice = unsaved;
        this.showSaveFailure();
      })
      .finally(() => {
        this.pending--;
        done = true;
        this.options.ui.setCreationPending(false);
        this.render();
        unlock();
      });
  }
}
