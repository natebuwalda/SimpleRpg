import type { ExpeditionUiAction, UiAction, Checkpoint } from '../game/types';
import type { ExpeditionDifficulty } from '../game/expedition-routes';
import type { ExpeditionStoreAction } from '../game/expedition-transactions';
import type { RosterSlot } from '../game/roster';
import type { RandomSource } from '../game/dice';
import { World } from '../game/world';
import type { ExpeditionScreen } from './game-snapshot';

type Navigation = { type: 'showOverview' } | { type: 'showPreview'; difficulty: ExpeditionDifficulty };

export class ExpeditionCommands {
  constructor(
    private readonly random: RandomSource,
    private readonly newRunId: () => string,
  ) {}
  private expeditionSeed() {
    return Math.floor(this.random() * 0x100000000);
  }

  route(
    action: ExpeditionUiAction,
    slot: RosterSlot,
    screen: ExpeditionScreen | null,
    previewDifficulty: ExpeditionDifficulty,
  ): Navigation | ExpeditionStoreAction | undefined {
    const runId = slot.expedition?.run.route.runId;
    const { command } = action;
    if (command === 'overview') return { type: 'showOverview' };
    if (command === 'preview' && screen === 'overview') {
      const { difficulty } = action;
      if (slot.expeditionOffers[difficulty]) return { type: 'showPreview', difficulty };
      return {
        type: 'offer',
        runId: this.newRunId(),
        seed: this.expeditionSeed(),
        difficulty,
      };
    }
    if (command === 'kit') {
      return { type: command, tier: action.tier, runId };
    }
    if (command === 'start') {
      const preview = slot.expeditionOffers[previewDifficulty];
      if (screen === 'preview' && preview) return { type: 'start', runId: preview.runId };
      return;
    }
    if (!runId || command === 'preview') return;
    if (command === 'scout') return { type: command, runId, seed: this.expeditionSeed() };
    if (command === 'enter') return { type: command, runId, node: action.node, seed: this.expeditionSeed() };
    return { type: command, runId };
  }

  map(action: UiAction, checkpoint: Checkpoint, runId: string): ExpeditionStoreAction | undefined {
    if (action.type === 'move' && new World(checkpoint).move(action.direction) !== checkpoint.position)
      return {
        type: 'move',
        runId,
        direction: action.direction,
        seed: this.expeditionSeed(),
      };
    if (action.type === 'prepareMagic') return { ...action, runId };
    if (action.type === 'equip') return { type: 'gear', runId, loadout: action.loadout };
    if (action.type === 'useItem') return { type: 'useItem', runId, item: action.item };
    if (action.type === 'retreatExpedition') return { type: 'retreat', runId };
    return undefined;
  }
}
