import { isSearchApproach } from '../game/secret-room';
import { SaveRecovery, type PendingAction, type PendingFeature } from './save-recovery';
import { ExpeditionCommands } from './expedition-commands';
import { AdventureCommands, type RosterAction } from './adventure-commands';
import { SaveResultKind, type RosterResult } from './roster-repository';
import { World } from '../game/world';
import type { EncounterSettlement } from '../game/consumable-effects';
import { advanceEncounterLog, type EncounterLogEntry } from './encounter-log';
import {
  GameStateKind,
  type UiAction,
  type GameCommand,
  type GameState,
  type ExpeditionUiAction,
} from '../game/types';
import { createSession, isBattleCommand, transition } from '../game/session';
import { slotRevision, type RosterCommand, type RosterService } from './roster-service';
import { projectAdventure, type CharacterId, type RosterSlot } from '../game/roster';
import type { VictoryAward } from '../game/loot';
import { isUnspentFloorTrapAt, type MapFeatureAction } from '../game/map-features';
import { projectExpeditionMap, transitionExpeditionMap } from '../game/expedition-session';
import { resumeExpeditionFight, type ExpeditionStoreAction } from '../game/expedition-transactions';
import { type ExpeditionDifficulty } from '../game/expedition-routes';
import type { GameSnapshot, ExpeditionScreen, SaveNotice } from './game-snapshot';
import { BossRoomAccess } from '../game/boss-room';
import type { RandomSource } from '../game/dice';

import type { GameService, GameEvent, GameResponse } from './game-service';

export interface LocalGameOptions {
  readonly store: Pick<RosterService, 'read' | 'transact'>;
  readonly canMutate: boolean;
  readonly allowEarlyBiome: boolean;
  readonly lootRandom: RandomSource;
  readonly random: RandomSource;
  readonly newRunId: () => string;
}

const unsaved: SaveNotice = { kind: 'failure', reason: SaveResultKind.Unavailable, retryable: true };

type ActiveExpedition = Extract<NonNullable<RosterSlot['expedition']>, { kind: 'run' }>;

export class LocalGameService implements GameService {
  private events: GameEvent[] = [];
  private pendingSettlements: EncounterSettlement[] = [];
  private pendingAwards: VictoryAward[] = [];
  private recovery = new SaveRecovery(null);
  private history: readonly EncounterLogEntry[] = [];
  private state = createSession();
  private get selected() {
    return this.recovery.slot;
  }
  private canMutate: boolean;
  private queue = Promise.resolve();
  private saveNotice: SaveNotice = { kind: 'none' };
  private expeditionScreen: ExpeditionScreen | null = null;
  private previewDifficulty: ExpeditionDifficulty = 'easy';

  private readonly expeditions: ExpeditionCommands;
  private readonly commands: AdventureCommands;
  private commandContext() {
    return {
      state: this.state,
      writableSlot: this.canMutate && !this.recovery.dirty && !this.recovery.stale ? this.selected : null,
    };
  }
  constructor(private readonly options: LocalGameOptions) {
    this.expeditions = new ExpeditionCommands(options.random, options.newRunId);
    this.commands = new AdventureCommands(
      { transact: (command) => this.transact(command) },
      options.allowEarlyBiome,
      (change) => {
        this.state = change.state;
        if (change.slot) {
          this.select(change.slot);
          this.saveNotice = change.notice;
          if (change.mapChanged) this.events.push({ type: 'mapChanged' });
        }
      },
      (failure) => this.failed(failure),
    );
    this.canMutate = options.canMutate;
  }

  execute(command: UiAction): Promise<GameResponse> {
    const response = this.queue.then(async () => {
      this.events = [];
      await this.process(command);
      return { snapshot: this.snapshot(), events: this.events };
    });
    this.queue = response.then(
      () => undefined,
      () => undefined,
    );
    return response;
  }

  private async transact(command: RosterCommand): Promise<RosterResult> {
    try {
      return await this.options.store.transact(command);
    } catch {
      // A rejected write may already have committed. Keep the original revision for a safe retry.
      return {
        kind: SaveResultKind.WriteFailed,
        observation: { status: 'unavailable', raw: null, roster: null },
      };
    }
  }

  private observation(events = this.events) {
    const roster = this.options.store.read();
    events.push({
      type: 'rosterObserved',
      roster,
      canMutate: this.canMutate && roster.status !== 'unavailable',
    });
    return roster;
  }

  private bossUnlockPending(): boolean {
    if (this.expeditionScreen) return false;
    const savedAdventure = this.selected && projectAdventure(this.selected);
    return (
      !!savedAdventure &&
      this.state.kind !== GameStateKind.Title &&
      new BossRoomAccess(savedAdventure).status === 'sealed' &&
      new BossRoomAccess(this.state.checkpoint).status === 'open'
    );
  }

  snapshot(): GameSnapshot {
    return {
      state: this.state,
      selected: this.selected,
      history: this.history,
      saveNotice: this.saveNotice,
      canSave: this.canMutate && !this.recovery.stale,
      dirty: this.recovery.dirty,
      gatePending: this.bossUnlockPending(),
      pendingFeature: !!this.recovery.pendingFeature,
      pendingExpedition: !!this.recovery.pendingExpedition,
      expeditionScreen: this.expeditionScreen,
      previewDifficulty: this.previewDifficulty,
    };
  }

  refresh(): GameResponse | null {
    const events: GameEvent[] = [];
    if (!this.refreshRoster(events)) return null;
    return { snapshot: this.snapshot(), events };
  }

  private refreshRoster(events = this.events) {
    if (this.state.kind !== GameStateKind.Title || this.expeditionScreen) return;
    const roster = this.observation(events);
    this.saveNotice =
      roster.status === 'invalid'
        ? { kind: 'rosterUnreadable' }
        : roster.status === 'unavailable' || !this.canMutate
          ? unsaved
          : { kind: 'none' };
    return true;
  }

  private failed(
    result: Exclude<RosterResult, { kind: typeof SaveResultKind.Saved }>,
    pending?: PendingAction,
  ) {
    // A failed read can recover in this session; failed lock acquisition cannot.
    if (result.kind === SaveResultKind.Unavailable && result.observation.status !== 'unavailable')
      this.canMutate = false;
    this.saveNotice = {
      kind: 'failure',
      reason: result.kind,
      retryable: SaveRecovery.isRetryable(result.kind),
    };
    this.events.push({ type: 'saveFailed', notice: this.saveNotice });
    this.recovery.fail(result.kind, this.canMutate, pending);
  }

  private enter(slot: RosterSlot) {
    const checkpoint = projectAdventure(slot);
    if (slot.needsSkillRespec || !checkpoint) return;
    this.history = [];
    this.select(slot);
    this.state = createSession();
    this.state = transition(this.state, {
      type: slot.adventure?.status === 'defeated' ? 'resumeDefeat' : 'continue',
      checkpoint: structuredClone(checkpoint),
    });
    this.events.push({ type: 'adventureEntered' });
    this.saveNotice = this.canMutate ? { kind: 'ready' } : unsaved;
  }

  private select(slot: RosterSlot | null) {
    this.recovery = new SaveRecovery(slot);
    this.pendingAwards = [];
    this.pendingSettlements = [];
  }

  private returnToRoster() {
    this.expeditionScreen = null;
    this.history = [];
    this.state = createSession();
    this.select(null);
    this.refreshRoster();
  }

  private async persist() {
    if (
      !this.selected ||
      this.state.kind === GameStateKind.Title ||
      this.state.kind === GameStateKind.Battle ||
      this.state.kind === GameStateKind.Shopping
    )
      return;
    this.recovery.markProgress();
    if (this.recovery.stale) return;
    const result = await this.transact({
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
      this.select(result.slot);
      this.saveNotice = { kind: discovered ? 'trapDetected' : 'adventureSaved' };
    } else if (result.kind !== SaveResultKind.Saved) {
      this.failed(result);
    }
  }

  private async useMapFeature(command: PendingFeature) {
    if (this.state.kind !== GameStateKind.Exploring) return;
    const result = await this.transact(command);
    if (result.kind === SaveResultKind.Saved && result.slot && result.featureOutcome) {
      this.select(result.slot);
      const { trapRoll, reward } = result.featureOutcome;
      const checkpoint = projectAdventure(result.slot)!;
      const trap = trapRoll
        ? `Trap (Tier ${checkpoint.world.features!.trap!.tier}) dealt ${trapRoll.damage} damage.`
        : undefined;
      this.state = {
        kind: result.slot.adventure?.status === 'defeated' ? 'defeat' : 'exploring',
        checkpoint,
        mapNotice: {
          service: result.featureOutcome.service,
          discovery: command.type === 'searchPassage',
          trap,
          reward: reward ?? undefined,
        },
      };
      this.saveNotice = { kind: 'adventureSaved' };
    } else if (result.kind !== SaveResultKind.Saved) {
      this.failed(result, { kind: 'feature', command });
      if (this.recovery.pendingFeature)
        this.saveNotice = {
          kind: 'featurePending',
          retryable: true,
        };
    }
  }

  private showSavedExpedition() {
    const save = this.selected?.expedition;
    this.state = createSession();
    this.history = [];
    if (!save || (save.run.route.phase === 'ended' && Object.keys(this.selected.expeditionOffers).length)) {
      this.expeditionScreen = 'overview';
      return;
    }
    const { route } = save.run;
    this.expeditionScreen = route.phase === 'ended' ? 'summary' : 'route';
    if (route.phase !== 'map') return;
    const checkpoint = projectExpeditionMap(save.run, this.selected.shared);
    if (!checkpoint) return;
    this.state = resumeExpeditionFight(save, this.selected.shared) ?? {
      kind: GameStateKind.Exploring,
      checkpoint,
    };
    this.expeditionScreen = 'map';
  }

  private async saveExpedition(
    action: ExpeditionStoreAction,
    play?: GameState,
    log?: readonly EncounterLogEntry[],
  ) {
    if (!this.selected || !this.canMutate || this.recovery.stale) return;
    const previousScreen = this.expeditionScreen;
    const result = await this.transact({
      type: 'updateExpedition',
      ...slotRevision(this.selected),
      action,
    });
    if (result.kind === SaveResultKind.Saved && result.slot) {
      this.select(result.slot);
      this.saveNotice = { kind: 'expeditionSaved' };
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
        this.events.push({ type: 'mapChanged' });
        this.events.push({ type: 'expeditionMapEntered' });
      }
    } else if (result.kind !== SaveResultKind.Saved) {
      this.failed(result, { kind: 'expedition', action, play, log });
      if (this.recovery.stale)
        this.saveNotice = {
          kind: 'expeditionChanged',
        };
      if (this.recovery.pendingExpedition) {
        this.saveNotice = {
          kind: 'expeditionPending',
          retryable: true,
        };
      }
    }
  }

  private async processExpeditionCommand(action: ExpeditionUiAction, slot: RosterSlot) {
    const command = this.expeditions.route(action, slot, this.expeditionScreen, this.previewDifficulty);
    if (!command) return;
    if (command.type === 'showOverview') this.expeditionScreen = 'overview';
    else if (command.type === 'showPreview') {
      this.previewDifficulty = command.difficulty;
      this.expeditionScreen = 'preview';
    } else await this.saveExpedition(command);
  }
  private async processExpeditionMap(action: UiAction, save: ActiveExpedition, shared: RosterSlot['shared']) {
    const { runId } = save.run.route;
    if (this.state.kind === GameStateKind.Exploring) {
      const command = this.expeditions.map(action, this.state.checkpoint, runId);
      if (command) await this.saveExpedition(command);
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
    if (this.recovery.pendingExpedition) {
      if (action.type === 'retrySave')
        await this.saveExpedition(
          this.recovery.pendingExpedition.action,
          this.recovery.pendingExpedition.play,
          this.recovery.pendingExpedition.log,
        );
      return;
    }
    if (!this.selected || this.recovery.stale) return;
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
      this.state.kind !== GameStateKind.Battle ||
      !!this.recovery.pendingExpedition ||
      this.recovery.stale ||
      !this.canMutate
    );
  }

  private exploreSlot(id: CharacterId) {
    const slot = this.observation().roster?.slots.find((slot) => slot.id === id);
    if (this.state.kind !== GameStateKind.Title || !slot || slot.needsSkillRespec || !this.canMutate) return;
    this.select(slot);
    this.saveNotice = { kind: 'none' };
    this.events.push({ type: 'mapChanged' });
    this.showSavedExpedition();
    if (this.expeditionScreen === 'map' && slot.expedition?.kind === 'run' && !slot.expedition.pendingFight)
      this.events.push({ type: 'expeditionMapEntered' });
  }

  private async saveCharacter(action: Extract<UiAction, { type: 'saveCharacter' }>) {
    const result = await this.transact({
      type: 'createCharacter',
      character: action.character,
    });
    if (result.kind === SaveResultKind.Saved && result.slot) {
      this.refreshRoster();
      this.events.push({ type: 'characterCreated', id: result.slot.id });
    } else if (result.kind !== SaveResultKind.Saved) {
      this.observation();
      this.failed(result);
    }
  }

  private mapInteraction(action: UiAction): MapFeatureAction | 'blocked' | undefined {
    if (this.state.kind !== GameStateKind.Exploring) return;
    const world = new World(this.state.checkpoint);
    const destination = action.type === 'move' ? world.move(action.direction) : null;
    if (destination && world.bossRoom.contains(destination) && this.bossUnlockPending()) return 'blocked';
    if (action.type === 'move' && destination && isSearchApproach(this.state.checkpoint, destination))
      return { type: 'searchPassage', direction: action.direction };
    if (action.type === 'useSanctuary') return action;
    const floor = destination && isUnspentFloorTrapAt(this.state.checkpoint, destination);
    if (floor || action.type === 'openChest') {
      return action.type === 'move'
        ? { type: 'stepOnTrap', direction: action.direction }
        : { type: 'openChest' };
    }
    return undefined;
  }

  private async processMapFeature(feature: MapFeatureAction) {
    if (!this.selected || this.recovery.stale || !this.canMutate) {
      this.saveNotice = {
        kind: 'requiresSave',
      };
      return;
    }
    if (this.recovery.dirty) {
      this.saveNotice = {
        kind: 'progressPending',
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
      const result = await this.transact(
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
      const result = await this.transact({
        type: 'newAdventure',
        ...slotRevision(slot),
      });
      if (result.kind === SaveResultKind.Saved && result.slot) this.enter(result.slot);
      else if (result.kind !== SaveResultKind.Saved) this.failed(result);
    } else {
      this.saveNotice = { kind: 'characterUnavailable' };
      this.events.push({ type: 'rosterMessage', notice: this.saveNotice });
    }
  }

  private async manageRoster(action: RosterAction) {
    const command = this.commands.rosterCommand(action, this.commandContext());
    if (!command) return;
    const result = await this.transact(command);
    if (result.kind === SaveResultKind.Saved) {
      if (result.slot) this.enter(result.slot);
      else {
        this.saveNotice = {
          kind: 'rosterChanged',
          action: action.type === 'deleteSlot' ? 'deleteSlot' : 'resetRoster',
          count: result.roster.slots.length,
        };
        this.observation();
        this.events.push({ type: 'rosterMessage', notice: this.saveNotice });
      }
    } else {
      if (this.state.kind === GameStateKind.Title) this.observation();
      this.failed(result);
      if (
        (action.type === 'restart' || action.type === 'restartSlot') &&
        SaveRecovery.isRetryable(result.kind)
      ) {
        this.saveNotice = {
          kind: 'restartPending',
        };
        this.events.push({ type: 'rosterMessage', notice: this.saveNotice });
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
        return this.commands.update(action, this.commandContext());
      case 'prepareMagic':
      case 'findMoreMonsters':
      case 'findInNextBiome':
      case 'findAndSpawnBoss':
      case 'spendPoint':
      case 'equip':
        return this.commands.update(action, this.commandContext());
      case 'restart':
        return this.manageRoster({ type: 'restart' });
      case 'restartSlot':
      case 'resetRoster':
      case 'deleteSlot':
        return this.manageRoster(action);
      case 'returnToRoster':
        if (this.state.kind === GameStateKind.Battle || this.state.kind === GameStateKind.Title) return;
        if (this.recovery.dirty) this.events.push({ type: 'discardRequested' });
        else this.returnToRoster();
        return;
      case 'discardProgress':
        return this.returnToRoster();
      case 'retrySave':
        return this.recovery.dirty ? this.persist() : undefined;
      case 'move':
      case 'acknowledgeVictory':
      case 'continue':
      case 'resumeDefeat':
        return this.playTurn(action);
      default:
        if (isBattleCommand(action)) return this.playTurn(action);
    }
  }

  private async testCharacter(action: Extract<UiAction, { type: 'choosePath' | 'createTestCharacter' }>) {
    if (!this.canMutate || this.state.kind !== GameStateKind.Title) return;
    const result = await this.transact(action);
    this.refreshRoster();
    if (result.kind !== SaveResultKind.Saved) this.failed(result);
    else if (action.type === 'createTestCharacter' && result.slot)
      this.events.push({ type: 'characterCreated', id: result.slot.id });
  }

  private process(action: UiAction) {
    if (this.expeditionScreen) return this.processExpedition(action);
    if (action.type === 'choosePath' || action.type === 'createTestCharacter')
      return this.testCharacter(action);
    if (action.type === 'exploreSlot') return this.exploreSlot(action.id);
    if (action.type === 'saveCharacter' && this.state.kind === GameStateKind.Title)
      return this.saveCharacter(action);
    if (this.recovery.pendingFeature) {
      if (action.type === 'retrySave') return this.useMapFeature(this.recovery.pendingFeature);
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
        return this.commands.shop(action, this.commandContext());
      default:
        if (this.state.kind !== GameStateKind.Shopping) return this.processAdventure(action);
    }
  }
}
