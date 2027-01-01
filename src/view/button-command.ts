import type { StudySlot } from '../game/preparation';
import { isPact } from '../game/cultist';
import { CombatCommand, isCombatCommand } from '../game/combat-actions';
import type { ConsumableId } from '../game/consumables';
import { isExpeditionDifficulty } from '../game/expedition-routes';
import type { GearLoadout } from '../game/gear';
import { isKitTier } from '../game/roster';
import { isShopKind } from '../game/shops';
import { ACTIVE_SKILLS } from '../game/skills';
import { isDirection } from '../game/terrain';
import type { ExpeditionUiAction, UiAction } from '../game/types';

interface Selection {
  readonly slot?: StudySlot;
  readonly amount?: number;
  readonly item?: ConsumableId;
  readonly loadout?: GearLoadout | null;
}

function expeditionCommand(command: string, value?: string): ExpeditionUiAction | null {
  switch (command) {
    case 'preview':
      return isExpeditionDifficulty(value) ? { type: 'expedition', command, difficulty: value } : null;
    case 'kit': {
      const tier = Number(value);
      return isKitTier(tier) ? { type: 'expedition', command, tier } : null;
    }
    case 'enter': {
      const node = Number(value);
      return value?.trim() && Number.isSafeInteger(node) && node >= 0
        ? { type: 'expedition', command, node }
        : null;
    }
    case 'overview':
    case 'start':
    case 'scout':
    case 'bypass':
    case 'cancelBypass':
    case 'confirmBypass':
    case 'advance':
    case 'retreat':
      return { type: 'expedition', command };
    default:
      return null;
  }
}

function combatSelection(type: CombatCommand, selection: Selection) {
  if (type === 'empower' || type === 'sacrifice' || type === 'raiseDead' || type === CombatCommand.Discharge)
    return selection.slot ? { type, slot: selection.slot } : null;
  if (type === CombatCommand.Study) return { type, amount: selection.amount, slot: selection.slot };
  if (type === CombatCommand.Bind || isPact(type)) return { type, amount: selection.amount };
  return { type };
}
export function buttonCommand(data: Readonly<DOMStringMap>, selection: Selection = {}): UiAction | null {
  if (data.expedition) return expeditionCommand(data.expedition, data.value);
  const key = ACTIVE_SKILLS.find((key) => key === data.rating);
  if (key) return { type: 'spendPoint', rating: { group: 'skills', key } };
  if (isDirection(data.direction)) return { type: 'move', direction: data.direction };
  const type = data.action;
  if (isCombatCommand(type)) return combatSelection(type, selection);
  switch (type) {
    case 'selectTarget':
      return data.target && /^\d+$/.test(data.target) ? { type, id: Number(data.target) } : null;
    case 'openShop':
      return isShopKind(data.shop) ? { type, shop: data.shop } : null;
    case 'useItem':
      return selection.item ? { type, item: selection.item } : null;
    case 'equip':
      return selection.loadout ? { type, loadout: selection.loadout } : null;
    case 'useSanctuary': {
      const service = data.service;
      return service === 'hone' ||
        service === 'knowledge' ||
        service === 'blessing' ||
        service === 'health-potion' ||
        service === 'resource-potion'
        ? { type, service }
        : null;
    }
    case 'openChest':
    case 'retreatExpedition':
    case 'findMoreMonsters':
    case 'findInNextBiome':
    case 'findAndSpawnBoss':
    case 'acknowledgeVictory':
    case 'restart':
    case 'returnToRoster':
    case 'retrySave':
      return { type };
    default:
      return null;
  }
}
