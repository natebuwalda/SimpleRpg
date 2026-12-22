import type { StatusSide, StatusChit } from './status-chits';

export function capturePanelState(root: HTMLElement) {
  const active = document.activeElement;
  const keepMonstersOpen = !!root.querySelector('[data-wave-monsters][open]');
  const keepMapDetailsOpen = !!root.querySelector('[data-map-details][open]');
  const focusedMapDetail =
    active instanceof Element && active.closest('[data-map-details]')
      ? active.matches('summary')
        ? 'summary'
        : '[data-close-map-details]'
      : null;
  const keepItemsOpen = !!root.querySelector('[data-items-panel][open]');
  const focusedItem = active === root.querySelector('[data-item-choice]');
  const keepSheetOpen = !!root.querySelector('[data-character-sheet][open]');
  const keepEquipmentStatsOpen = !!root.querySelector('[data-equipment-picker] .equipment-stats[open]');
  const focused =
    active instanceof HTMLButtonElement && root.contains(active)
      ? {
          action: active.dataset.action,
          direction: active.dataset.direction,
          rating: active.dataset.rating,
          side: active.dataset.statusSide,
          chit: active.dataset.statusId,
        }
      : null;
  const focusedEquipment =
    active instanceof HTMLSelectElement && root.contains(active) ? active.dataset.equipmentSlot : undefined;
  return {
    keepMonstersOpen,
    keepMapDetailsOpen,
    focusedMapDetail,
    keepItemsOpen,
    focusedItem,
    keepSheetOpen,
    keepEquipmentStatsOpen,
    focused,
    focusedEquipment,
  };
}

type PanelState = ReturnType<typeof capturePanelState>;
type FocusedButton = NonNullable<PanelState['focused']>;
type Chits = Readonly<Record<StatusSide, readonly StatusChit[]>>;
interface FocusContext {
  readonly panels: PanelState;
  readonly exploring: boolean;
  readonly previousChits: Chits;
  readonly visibleChits: Chits;
  readonly featurePending: boolean;
  readonly pendingFocus: string | null;
}

export function restorePanelFocus(root: HTMLElement, context: FocusContext) {
  const { panels, exploring, featurePending, pendingFocus } = context;
  const { focusedItem, focusedMapDetail, focusedEquipment, focused } = panels;
  if (focusedItem) {
    root.querySelector<HTMLElement>('[data-item-choice]:not(:disabled)')?.focus({ preventScroll: true });
  } else if (focusedMapDetail && exploring) {
    root.querySelector<HTMLElement>(`[data-map-details] ${focusedMapDetail}`)?.focus({ preventScroll: true });
  } else if (focusedEquipment) {
    const target = root.querySelector<HTMLSelectElement>(`[data-equipment-slot="${focusedEquipment}"]`);
    const fallback = root.querySelector<HTMLElement>('[data-character-sheet] summary');
    (target && !target.matches(':disabled') ? target : fallback)?.focus({ preventScroll: true });
  } else if (focused?.chit && (focused.side === 'hero' || focused.side === 'enemy')) {
    restoreChitFocus(root, { side: focused.side, id: focused.chit }, context);
  } else if (focused && !(focused.action === 'useItem' && pendingFocus === 'useItem')) {
    restoreActionFocus(root, focused, featurePending);
  }
}

function restoreChitFocus(
  root: HTMLElement,
  { side, id }: { side: StatusSide; id: string },
  { previousChits, visibleChits }: FocusContext,
) {
  const group = `[data-status-side="${side}"]`;
  const former = previousChits[side];
  const formerIndex = former.findIndex((chit) => chit.id === id);
  const nextId = former
    .slice(formerIndex + 1)
    .find((chit) => visibleChits[side].some((current) => current.id === chit.id))?.id;
  const target =
    root.querySelector<HTMLElement>(`${group}[data-status-id="${id}"]`) ??
    (nextId ? root.querySelector<HTMLElement>(`${group}[data-status-id="${nextId}"]`) : null) ??
    root.querySelector<HTMLElement>(group) ??
    root.querySelector<HTMLElement>('.four-combat-actions .primary, [data-direction="up"], #screen .primary');
  target?.focus({ preventScroll: true });
}

function restoreActionFocus(root: HTMLElement, focused: FocusedButton, featurePending: boolean) {
  const selector = focused.rating
    ? `[data-rating="${focused.rating}"]`
    : focused.direction
      ? `[data-direction="${focused.direction}"]`
      : `[data-action="${focused.action}"]`;
  const target = root.querySelector<HTMLButtonElement>(selector);
  if (target && !target.matches(':disabled')) target.focus({ preventScroll: true });
  else if (focused.action === 'equip') {
    const select = root.querySelector<HTMLSelectElement>('[data-equipment-slot="weapon"]');
    (select && !select.matches(':disabled')
      ? select
      : root.querySelector<HTMLElement>('[data-character-sheet] summary')
    )?.focus({ preventScroll: true });
  } else if (focused.action === 'openChest' && featurePending)
    root.querySelector<HTMLButtonElement>('[data-action="retrySave"]')?.focus();
  else if (focused.rating) root.querySelector<HTMLElement>('[data-character-sheet] summary')?.focus();
  else if (
    focused.action === 'findMoreMonsters' ||
    focused.action === 'findInNextBiome' ||
    focused.action === 'findAndSpawnBoss'
  )
    root.querySelector<HTMLButtonElement>('[data-direction="up"]')?.focus();
  else
    (
      root.querySelector<HTMLButtonElement>('.four-combat-actions .primary') ??
      root.querySelector<HTMLButtonElement>('#screen button')
    )?.focus({ preventScroll: true });
}
