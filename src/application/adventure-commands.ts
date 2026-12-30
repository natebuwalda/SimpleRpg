import { Progression } from '../game/progression';
import { GameStateKind, type UiAction, type GameState, type Checkpoint } from '../game/types';
import { canReachShop } from '../game/shop-placement';
import { projectAdventure, type RosterSlot } from '../game/roster';
import { slotRevision, type RosterService, type RosterCommand } from './roster-service';
import { SaveResultKind, type RosterResult } from './roster-repository';
import type { SaveNotice } from './game-snapshot';

type ShopAction = Extract<
  UiAction,
  { type: 'openShop' | 'closeShop' | 'buyGear' | 'sellGear' | 'buyConsumable' | 'sellConsumable' }
>;

type AdventureUpdate = Extract<
  UiAction,
  {
    type:
      | 'findMoreMonsters'
      | 'findInNextBiome'
      | 'findAndSpawnBoss'
      | 'spendPoint'
      | 'equip'
      | 'prepareMagic'
      | 'useItem';
  }
>;

function adventureNotice(action: AdventureUpdate, checkpoint: Checkpoint): SaveNotice {
  switch (action.type) {
    case 'equip':
      return { kind: 'equipped' };
    case 'prepareMagic':
      return { kind: 'magicPrepared' };
    case 'useItem':
      return { kind: 'itemUsed' };
    case 'findAndSpawnBoss':
      return { kind: 'bossUnlocked' };
    case 'spendPoint': {
      const { group, key } = action.rating;
      const progression = new Progression(checkpoint.progression);
      const hero = progression.applyTo(checkpoint.character);
      const rating = group === 'attributes' ? hero.attributes[key] : hero.skills[key];
      return { kind: 'ratingRaised', key, rating, availablePoints: progression.availablePoints.toString() };
    }
    default:
      return { kind: 'monstersFound' };
  }
}

function changesMap({ type }: AdventureUpdate) {
  return type === 'findMoreMonsters' || type === 'findInNextBiome' || type === 'findAndSpawnBoss';
}

export type RosterAction =
  Extract<UiAction, { type: 'deleteSlot' | 'resetRoster' | 'restartSlot' }> | { type: 'restart' };

interface CommandContext {
  readonly state: GameState;
  readonly writableSlot: RosterSlot | null;
}
type Change =
  | { state: GameState; slot?: never }
  | { state: GameState; slot: RosterSlot; notice: SaveNotice; mapChanged?: boolean };

export class AdventureCommands {
  constructor(
    private readonly store: Pick<RosterService, 'transact'>,
    private readonly allowEarlyBiome: boolean,
    private readonly apply: (change: Change) => void,
    private readonly failed: (failure: Exclude<RosterResult, { kind: typeof SaveResultKind.Saved }>) => void,
  ) {}

  async shop(action: ShopAction, { state, writableSlot }: CommandContext) {
    if (action.type === 'openShop') {
      if (state.kind !== GameStateKind.Exploring) return;
      const shop = state.checkpoint.shops.find((shop) => shop.kind === action.shop);
      if (shop && canReachShop(state.checkpoint.position, shop))
        this.apply({
          state: { kind: GameStateKind.Shopping, checkpoint: state.checkpoint, shop: shop.kind },
        });
      return;
    }
    if (action.type === 'closeShop') {
      if (state.kind === GameStateKind.Shopping)
        this.apply({ state: { kind: GameStateKind.Exploring, checkpoint: state.checkpoint } });
      return;
    }
    if (state.kind !== GameStateKind.Shopping || action.shop !== state.shop || !writableSlot) return;
    const result = await this.store.transact({
      ...action,
      ...slotRevision(writableSlot),
    });
    if (result.kind === SaveResultKind.Saved && result.slot) {
      this.apply({
        slot: result.slot,
        state: { ...state, checkpoint: projectAdventure(result.slot)! },
        notice: { kind: action.type.startsWith('buy') ? 'purchased' : 'sold' },
      });
    } else if (result.kind !== SaveResultKind.Saved) this.failed(result);
  }

  async update(action: AdventureUpdate, { state, writableSlot }: CommandContext) {
    if ((action.type === 'findInNextBiome' || action.type === 'findAndSpawnBoss') && !this.allowEarlyBiome)
      return;
    if (!writableSlot || state.kind !== GameStateKind.Exploring) return;
    const revision = slotRevision(writableSlot);
    const result = await this.store.transact(
      action.type === 'findMoreMonsters' || action.type === 'findInNextBiome'
        ? { type: 'findMoreMonsters', ...revision, early: action.type === 'findInNextBiome' }
        : { ...action, ...revision },
    );
    if (result.kind === SaveResultKind.Saved && result.slot) {
      const checkpoint = projectAdventure(result.slot)!;
      const discovered = !state.checkpoint.mapFeatures?.trapDetected && checkpoint.mapFeatures?.trapDetected;
      this.apply({
        slot: result.slot,
        state: { kind: GameStateKind.Exploring, checkpoint },
        mapChanged: changesMap(action),
        notice: { ...adventureNotice(action, checkpoint), trapDetected: !!discovered },
      });
    } else if (result.kind !== SaveResultKind.Saved) this.failed(result);
  }

  rosterCommand(action: RosterAction, { state, writableSlot }: CommandContext): RosterCommand | null {
    if (action.type === 'restart') {
      if (!writableSlot || state.kind !== GameStateKind.Defeat) return null;
      return { type: 'restart', ...slotRevision(writableSlot) };
    }
    if (state.kind !== GameStateKind.Title) return null;
    switch (action.type) {
      case 'resetRoster':
        return { type: 'reset', expectedRaw: action.raw, source: action.source };
      case 'deleteSlot':
        return { type: 'delete', ...slotRevision(action) };
      case 'restartSlot':
        return { type: 'restart', ...slotRevision(action) };
    }
  }
}
