import { Battle } from '../game/battle';
import { World } from '../game/world';
import { Character } from '../game/character';
import { uiArtIcon } from './ui-art';
import { saveRecovery } from './save-recovery';
import {
  expeditionButton,
  renderExpeditionPanel,
  type ExpeditionPanel,
  type ExpeditionMapDisplay,
} from './expedition';
import { projectAdventure } from '../game/roster';
import { CURRENT_ROSTER_VERSION } from '../game/save-keys';
import type { UiAction, CharacterData, Direction, GameState } from '../game/types';
import { SHOP_LABELS, type ShopKind } from '../game/shops';
import { canReachShop } from '../game/shop-placement';
import { canOpenChest } from '../game/map-features';
import { iconMarkup } from './icons';
import type { EncounterLogEntry } from './encounter-log';
import { consumableDescription, consumableDetail, itemPanel, ownedConsumables } from './items';
import { readConsumable, type ConsumableId } from '../game/consumables';
import { adventureCharacter, explorationItemReason } from '../game/consumable-effects';
import { mountShop } from './shop';
import { CLASS_DEFINITIONS } from '../game/combat-actions';
import { BESTIARY } from '../game/monsters';
import { Equipment, parseGearLoadout, type GearLoadout } from '../game/gear';
import { bindPreviewText } from './gear-actions';
import {
  compareLoadouts,
  equipmentPreview,
  equipmentStats,
  gearDetail,
  selectedEquipment,
} from './equipment';
import { BOSSES, TUTORIAL_BOSS_ID } from '../game/bosses';
import { getBossRoomState } from '../game/boss-room';
import {
  combatStatusChits,
  mapStatusChits,
  statusChitMarkup,
  type StatusChit,
  type StatusSide,
} from './status-chits';
import { mountCharacterCreation } from './character-creation';
import { resourceText } from './class-action';
import { mountRoster } from './roster';
import { mountConfirmation } from './confirmation';
import { SKILL_KEYS } from '../game/skills';
import type { CharacterId, RosterObservation, RosterSlot } from '../game/roster';
import { characterDetails } from './character-sheet';
import { combatHistory, rollDetails, turnResult } from './turn-details';
import { battleEnemyName, waveMonsters } from './enemy-details';
import { mountBattleLayout } from './battle-layout';
import { battleScreen } from './battle-screen';
import { outcomeScreen } from './outcome-screen';
import { createTurnAnnouncer } from './turn-announcer';

interface RenderOptions {
  readonly state: GameState;
  readonly saveStatus: string;
  readonly unsavedProgress: boolean;
  readonly canSave: boolean;
  readonly canRetrySave: boolean;
  readonly featurePending: boolean;
  readonly gatePending: boolean;
  readonly history: readonly EncounterLogEntry[];
  readonly expedition?: ExpeditionMapDisplay;
}

export interface Ui {
  render(options: RenderOptions): void;
  renderExpedition(panel: ExpeditionPanel): void;
  selectCharacter(id: CharacterId): void;
  focusMap(): void;
  isConfirming(): boolean;
  onAction(handler: (action: UiAction) => void): void;
  setBusy(busy: boolean): void;
  setRoster(observation: RosterObservation, canMutate: boolean): void;
  setCreationPending(pending: boolean): void;
  showCreationMessage(message: string): void;
  showRosterMessage(message: string): void;
  confirmDiscard(): void;
  completeCreation(focusMap?: boolean): void;
}

export function mountUi(root: HTMLElement, allowEarlyBiome = false): Ui {
  root.innerHTML = `
    <main class="game-shell" data-mode="title">
      <header><span class="wordmark">SIMPLE RPG</span><span class="map-mode-title"></span><span class="wave-indicator" aria-label="Current wave" hidden></span><span class="edition">ITERATION 32</span></header>
      <p id="combat-announcement" class="sr-only" role="status" aria-label="Combat result" aria-atomic="true"></p>
      <section class="play-area">
        <div class="world-frame scene-region"><p class="map-scene-caption" aria-hidden="true"></p><div id="canvas" role="img" aria-label="Forest overworld"></div></div>
        <section class="panel" aria-label="Game controls">
          <div id="screen">
          <div class="eyebrow">A LITTLE ADVENTURE</div>
          <h1>Simple RPG</h1>
          <p class="description">A quiet clearing. Three little slimes.<br>A journey begins with one step.</p>
          <div class="actions"><button data-action="newGame" class="primary">New Game <span aria-hidden="true">↗</span></button><button disabled>Continue</button></div>
          </div>
          <p class="save-status" role="status" aria-label="Save status">No saved adventure yet.</p>
        </section>
      </section>
      <footer><span>A WORLD IN YOUR POCKET</span><span>TOUCH · KEYBOARD</span></footer>
    </main>`;
  let handler: (action: UiAction) => void = () => {};
  let observation: RosterObservation = {
      status: 'empty',
      raw: null,
      roster: { version: CURRENT_ROSTER_VERSION, slots: [] },
    },
    canMutate = false;
  let roster: ReturnType<typeof mountRoster> | null = null;
  let discard: ReturnType<typeof mountConfirmation> | null = null;
  let shopView: ReturnType<typeof mountShop> | null = null;
  let creation: ReturnType<typeof mountCharacterCreation> | null = null;
  let focusNewAdventure = false;
  let currentState: GameState = { kind: 'title' };
  let currentStatus = '';
  let currentDirty = false;
  let currentCanSave = true;
  let currentExpedition = false;
  let busy = false;
  let active = true;
  let pointerAllowed = false;
  let pendingFocus: string | null = null;
  const announceTurn = createTurnAnnouncer(root.querySelector('#combat-announcement')!);
  let studyDraft = '1';
  let bindDraft = '1';
  let equipmentDraft: GearLoadout | null = null;
  let pendingEquipmentFocus = false;
  let visibleChits: Record<StatusSide, StatusChit[]> = { hero: [], enemy: [] };
  const selectedChits: Partial<Record<StatusSide, string>> = {};
  const sides = ['hero', 'enemy'] as const;
  function refreshChitDisclosure(side: StatusSide) {
    const selected = visibleChits[side].find((chit) => chit.id === selectedChits[side]);
    root.querySelectorAll<HTMLButtonElement>(`[data-status-side="${side}"]`).forEach((button) => {
      button.setAttribute('aria-expanded', String(button.dataset.statusId === selected?.id));
    });
    const detail = root.querySelector<HTMLElement>(`#${side}-effect-detail`);
    if (detail) {
      detail.hidden = !selected;
      detail.textContent = selected ? `${selected.label}. ${selected.detail}` : '';
    }
  }
  const blockedKeys = new Set<string>();
  function closeCreation() {
    creation?.destroy();
    creation = null;
    root.querySelector('.game-shell')!.classList.remove('creating');
  }
  function commitCharacter(character: CharacterData) {
    if (!creation || !active || currentState.kind !== 'title') return;
    handler({ type: 'newGame', character });
  }
  function openCreation(respec?: RosterSlot) {
    if (creation || currentState.kind !== 'title') return;
    roster?.destroy();
    roster = null;
    root.querySelector('.game-shell')!.classList.add('creating');
    creation = mountCharacterCreation(
      root.querySelector<HTMLElement>('#screen')!,
      {
        onBegin(character) {
          if (!active) return;
          if (respec)
            handler({
              type: 'respecSkills',
              id: respec.id,
              expectedRevision: respec.revision,
              skills: character.skills,
            });
          else commitCharacter(character);
        },
        onSave(character) {
          if (active) handler({ type: 'saveCharacter', character });
        },
        onCancel() {
          closeCreation();
          api.render({
            state: currentState,
            saveStatus: currentStatus,
            unsavedProgress: false,
            canSave: true,
            canRetrySave: false,
            featurePending: false,
            gatePending: false,
            history: [],
          });
          root.querySelector<HTMLButtonElement>('[data-roster="create"]')?.focus();
        },
      },
      respec ? (projectAdventure(respec) ?? undefined) : undefined,
    );
  }
  window.addEventListener('blur', () => {
    active = false;
    pointerAllowed = false;
    pendingFocus = null;
    pendingEquipmentFocus = false;
  });
  window.addEventListener('focus', () => {
    active = true;
  });
  document.addEventListener('visibilitychange', () => {
    active = !document.hidden;
    if (!active) {
      pointerAllowed = false;
      pendingFocus = null;
      pendingEquipmentFocus = false;
    }
  });
  function claimClick(event: MouseEvent): boolean {
    if (!active || (event.detail > 0 && !pointerAllowed)) return false;
    pointerAllowed = false;
    return true;
  }
  let chosenItem: ConsumableId | undefined;

  function updateItemControls() {
    const select = root.querySelector<HTMLSelectElement>('[data-item-choice]');
    const use = root.querySelector<HTMLButtonElement>('[data-action="useItem"]');
    const reasonText = root.querySelector<HTMLElement>('#item-reason');
    if (!select || !use || !reasonText || !chosenItem) return;
    const reason =
      currentState.kind === 'battle'
        ? new Battle(currentState.battle).itemUnavailableReason(chosenItem)
        : currentState.kind === 'exploring' && currentCanSave && !currentDirty
          ? explorationItemReason(currentState.checkpoint, chosenItem, currentExpedition)
          : 'Using an item here requires a current saved adventure.';
    root.querySelector('[data-item-preview]')!.innerHTML =
      `<p>${consumableDetail(chosenItem)}</p><p>${consumableDescription(chosenItem, true)}</p>`;
    reasonText.textContent = reason ?? '';
    reasonText.hidden = !reason;
    select.disabled = busy;
    use.disabled = busy || !!reason || (currentExpedition && (!currentCanSave || currentDirty));
    use.toggleAttribute('data-unavailable', !!reason);
  }

  const isBattleCommand = (target: EventTarget | null) =>
    target instanceof Element && !!target.closest('[data-combat-command]');
  function closeMapDetails(details: HTMLDetailsElement): void {
    details.open = false;
    const summary = details.querySelector('summary');
    summary?.focus({ preventScroll: true });
    summary?.scrollIntoView({ block: 'nearest' });
  }
  root.addEventListener(
    'pointerdown',
    (event) => {
      pointerAllowed = active && (!busy || !isBattleCommand(event.target));
    },
    true,
  );
  root.addEventListener(
    'pointercancel',
    () => {
      pointerAllowed = false;
    },
    true,
  );
  const { arrangeBattleDetails, portraitCombat } = mountBattleLayout(
    root,
    () => currentState.kind === 'battle',
  );
  root.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && event.target instanceof Element) {
        const mapDetails = event.target.closest<HTMLDetailsElement>('[data-map-details][open]');
        if (mapDetails) {
          event.preventDefault();
          closeMapDetails(mapDetails);
          return;
        }
        const inspection = event.target.closest<HTMLDetailsElement>('.combat-inspection[open]');
        if (inspection) {
          event.preventDefault();
          inspection.open = false;
          inspection.querySelector('summary')?.focus({ preventScroll: true });
          inspection.scrollIntoView({ block: 'nearest' });
          return;
        }
      }
      if (
        event.target instanceof Element &&
        event.target.closest('input,textarea,select,[contenteditable="true"]')
      )
        return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if ((busy && isBattleCommand(event.target)) || !active || event.repeat || blockedKeys.has(event.key)) {
        blockedKeys.add(event.key);
        event.preventDefault();
      }
    },
    true,
  );
  window.addEventListener(
    'keyup',
    (event) => {
      if (blockedKeys.has(event.key)) {
        event.preventDefault();
        blockedKeys.delete(event.key);
      }
    },
    true,
  );
  root.addEventListener('input', (event) => {
    if (!(event.target instanceof HTMLInputElement) || currentState.kind !== 'battle') return;
    const { id, value, valueAsNumber } = event.target;
    if (id !== 'study-amount' && id !== 'bind-amount') return;
    const action = id === 'study-amount' ? 'study' : 'bind';
    if (action === 'study') studyDraft = value;
    else bindDraft = value;
    const { battle } = currentState;
    const reason = new Battle(battle).unavailableReason(action, valueAsNumber);
    const button = root.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!;
    const details = root.querySelector<HTMLElement>(`#${action}-reason`)!;
    button.toggleAttribute('data-unavailable', !!reason);
    button.disabled = busy || !!reason;
    if (action === 'bind') {
      event.target.setAttribute('aria-invalid', String(!!reason));
      root.querySelector('#bind-preview')!.textContent =
        reason ?? bindPreviewText(battle, valueAsNumber, battleEnemyName(battle));
    } else if (reason) button.setAttribute('aria-describedby', details.id);
    else button.removeAttribute('aria-describedby');
    details.textContent = reason ?? '';
    details.hidden = !reason;
  });
  root.addEventListener('change', (event) => {
    if (event.target instanceof HTMLSelectElement && event.target.hasAttribute('data-item-choice')) {
      chosenItem = readConsumable(event.target.value)?.id;
      updateItemControls();
      return;
    }
    if (
      !(event.target instanceof HTMLSelectElement) ||
      !event.target.dataset.equipmentSlot ||
      currentState.kind !== 'exploring'
    )
      return;
    const picker = event.target.closest<HTMLFieldSetElement>('[data-equipment-picker]');
    if (!picker || picker.disabled) return;
    const { checkpoint } = currentState;
    const proposed = parseGearLoadout({
      weapon: picker.querySelector<HTMLSelectElement>('[data-equipment-slot="weapon"]')!.value || null,
      armor: picker.querySelector<HTMLSelectElement>('[data-equipment-slot="armor"]')!.value || null,
    });
    if (!proposed) {
      picker.querySelector<HTMLButtonElement>('[data-action="equip"]')!.disabled = true;
      return;
    }
    const swapped = new Equipment(checkpoint.equipment).swap(checkpoint.inventory, proposed);
    equipmentDraft = swapped?.equipment ?? checkpoint.equipment;
    picker.querySelector('[aria-label="Selected equipment"]')!.innerHTML = selectedEquipment(
      checkpoint,
      equipmentDraft,
    );
    const comparison = compareLoadouts(checkpoint, equipmentDraft);
    picker.querySelector('[aria-label="Equipment preview"]')!.textContent = equipmentPreview(comparison);
    picker.querySelector('.equipment-stats ul')!.innerHTML = equipmentStats(comparison);
    picker.querySelector<HTMLButtonElement>('[data-action="equip"]')!.disabled = !swapped;
  });
  root.addEventListener('click', (event) => {
    if (creation || roster || discard) return;
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!button || button.disabled || !claimClick(event)) return;
    const mapDetails = button.closest<HTMLDetailsElement>('[data-map-details]');
    if (mapDetails && button.hasAttribute('data-close-map-details')) {
      closeMapDetails(mapDetails);
      return;
    }
    if (button.hasAttribute('data-open-phone-log')) {
      const dialog = root.querySelector<HTMLDialogElement>('#phone-combat-log')!;
      const body = dialog.querySelector('.phone-log-content')!;
      body.replaceChildren();
      for (const selector of ['[data-roll-details] .detail-content', '[data-combat-log] .detail-content']) {
        const content = root.querySelector(selector);
        if (content) body.append(content.cloneNode(true));
      }
      dialog.addEventListener(
        'close',
        () => {
          const fallback = root.querySelector<HTMLElement>('[data-combat-log] summary');
          (portraitCombat.matches ? button : fallback)?.focus({ preventScroll: true });
        },
        { once: true },
      );
      dialog.showModal();
      return;
    }
    const side = button.dataset.statusSide;
    const id = button.dataset.statusId;
    if ((side === 'hero' || side === 'enemy') && id) {
      if (selectedChits[side] === id) delete selectedChits[side];
      else selectedChits[side] = id;
      refreshChitDisclosure(side);
      return;
    }
    const routeCommand = expeditionButton(button);
    if (routeCommand) {
      handler(routeCommand);
      return;
    }

    dispatchAction(button);
  });
  type AdventureState = Exclude<GameState, { kind: 'title' | 'shopping' }>;

  const dispatchAction = (button: HTMLButtonElement) => {
    const key = SKILL_KEYS.find((key) => key === button.dataset.rating);
    if (key) handler({ type: 'spendPoint', rating: { group: 'skills', key } });
    else if (button.dataset.direction)
      handler({ type: 'move', direction: button.dataset.direction as Direction });
    else if (
      button.dataset.action === 'openShop' &&
      button.dataset.shop &&
      Object.hasOwn(SHOP_LABELS, button.dataset.shop)
    ) {
      handler({ type: 'openShop', shop: button.dataset.shop as ShopKind });
    } else if (button.dataset.action === 'useItem') {
      if (chosenItem && !busy) {
        if (document.activeElement === button) pendingFocus = 'useItem';
        handler({ type: 'useItem', item: chosenItem });
      }
    } else if (button.dataset.action === 'equip') {
      if (equipmentDraft && !busy && currentState.kind === 'exploring')
        handler({ type: 'equip', loadout: equipmentDraft });
    } else if (button.dataset.action === 'study' || button.dataset.action === 'bind') {
      const type = button.dataset.action;
      handler({ type, amount: root.querySelector<HTMLInputElement>(`#${type}-amount`)?.valueAsNumber });
    } else if (button.dataset.action) handler({ type: button.dataset.action } as UiAction);
  };

  const updateEquipmentAvailability = () => {
    const equipment = root.querySelector<HTMLFieldSetElement>('[data-equipment-picker]');
    const equip = equipment?.querySelector<HTMLButtonElement>('[data-action="equip"]');
    if (busy && equip && document.activeElement === equip) pendingEquipmentFocus = true;
    if (equipment) equipment.disabled = busy || equipment.hasAttribute('data-unavailable');
    if (!busy && pendingEquipmentFocus) {
      if (active && document.activeElement === document.body) {
        const target =
          equip && !equip.matches(':disabled')
            ? equip
            : equipment && !equipment.disabled
              ? equipment.querySelector('select')
              : root.querySelector<HTMLElement>('[data-character-sheet] summary');
        target?.focus({ preventScroll: true });
      }
      pendingEquipmentFocus = false;
    }
  };

  const captureTransition = (state: GameState, unsavedProgress: boolean) => {
    const previousKind = currentState.kind;
    const recoveredSave =
      currentDirty &&
      !unsavedProgress &&
      document.activeElement instanceof HTMLElement &&
      document.activeElement.dataset.action === 'retrySave';
    const newMapNotice = state !== currentState && 'mapNotice' in state && !!state.mapNotice;
    const keepRollsOpen =
      state.kind === 'battle' &&
      currentState.kind === 'battle' &&
      !!root.querySelector('[data-roll-details][open]');
    const hasEncounter = state.kind === 'battle' || state.kind === 'victory' || state.kind === 'defeat';
    const keepHistoryOpen =
      hasEncounter && currentState.kind !== 'exploring' && !!root.querySelector('[data-combat-log][open]');
    const returningFromShop =
      currentState.kind === 'shopping' && state.kind === 'exploring' ? currentState.shop : null;
    return {
      previousKind,
      recoveredSave,
      newMapNotice,
      keepRollsOpen,
      hasEncounter,
      keepHistoryOpen,
      returningFromShop,
    };
  };

  const remainingMonsters = (state: GameState) => {
    const remaining = state.kind === 'title' ? 3 : new World(state.checkpoint).remainingMonsterCount;
    const remainingText = `${remaining} ${remaining === 1 ? 'monster remains' : 'monsters remain'}.`;
    return { remaining, remainingText };
  };

  const capturePanelState = () => {
    const keepMonstersOpen = !!root.querySelector('[data-wave-monsters][open]');
    const keepMapDetailsOpen = !!root.querySelector('[data-map-details][open]');
    const focusedMapDetail =
      document.activeElement instanceof Element && document.activeElement.closest('[data-map-details]')
        ? document.activeElement.matches('summary')
          ? 'summary'
          : '[data-close-map-details]'
        : null;
    const keepItemsOpen = !!root.querySelector('[data-items-panel][open]');
    const focusedItem = document.activeElement === root.querySelector('[data-item-choice]');
    const keepSheetOpen = !!root.querySelector('[data-character-sheet][open]');
    const keepEquipmentStatsOpen = !!root.querySelector('[data-equipment-picker] .equipment-stats[open]');
    const focused =
      document.activeElement instanceof HTMLButtonElement && root.contains(document.activeElement)
        ? {
            action: document.activeElement.dataset.action,
            direction: document.activeElement.dataset.direction,
            rating: document.activeElement.dataset.rating,
            side: document.activeElement.dataset.statusSide,
            chit: document.activeElement.dataset.statusId,
          }
        : null;
    const focusedEquipment =
      document.activeElement instanceof HTMLSelectElement && root.contains(document.activeElement)
        ? document.activeElement.dataset.equipmentSlot
        : undefined;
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
  };

  const renderRoster = () => {
    root.querySelector('.game-shell')!.classList.add('roster-visible');
    if (creation) return;
    if (!roster)
      roster = mountRoster(root.querySelector<HTMLElement>('#screen')!, {
        onCreate: openCreation,
        onRespec: openCreation,
        onExplore(id) {
          handler({ type: 'exploreSlot', id });
        },
        onResume(id) {
          focusNewAdventure = true;
          handler({ type: 'resumeSlot', id });
        },
        onRestart(id, revision) {
          focusNewAdventure = true;
          handler({ type: 'restartSlot', id, revision });
        },
        onDelete(id, revision) {
          handler({ type: 'deleteSlot', id, revision });
        },
        onReset(raw, source) {
          handler({ type: 'resetRoster', raw, source });
        },
      });
    roster.update(observation, canMutate);
  };

  const updateStatusChits = (state: AdventureState) => {
    const previousChits = visibleChits;
    visibleChits =
      state.kind === 'battle'
        ? combatStatusChits(state.battle)
        : { hero: state.kind === 'exploring' ? mapStatusChits(state.checkpoint) : [], enemy: [] };
    for (const side of sides) {
      if (!visibleChits[side].some((chit) => chit.id === selectedChits[side])) delete selectedChits[side];
    }
    const chitsFor = (side: StatusSide) => statusChitMarkup(side, visibleChits[side], selectedChits[side]);
    const chitDetail = (side: StatusSide) =>
      visibleChits[side].length ? `<p id="${side}-effect-detail" class="status-detail" hidden></p>` : '';
    return { previousChits, chitsFor, chitDetail };
  };

  const describeParticipants = (state: AdventureState) => {
    const { maxHp, resourceCapacity } = new Character(adventureCharacter(state.checkpoint)).stats;
    const { character, progression } = state.checkpoint;
    const heroPortrait = `${import.meta.env.BASE_URL}sprites/classes/${character.classId}-portrait.png`;
    const heroIdentity = `<p class="desktop-hero"><strong data-hero-name></strong><span>${CLASS_DEFINITIONS[character.classId].label} · Level ${progression.level}</span></p>`;
    const { currentResources } = state.checkpoint;
    const checkpointResources =
      currentResources === undefined
        ? ''
        : `<p class="battle-pools" aria-label="Resources">${resourceText(currentResources, resourceCapacity)}</p>`;
    const enemyName =
      state.kind === 'battle'
        ? battleEnemyName(state.battle)
        : state.enemyBossId
          ? BOSSES[state.enemyBossId].name
          : state.enemySpecies
            ? BESTIARY[state.enemySpecies].name
            : 'Monster';
    return { maxHp, character, heroPortrait, heroIdentity, checkpointResources, enemyName };
  };

  const describeBossRoom = (state: AdventureState, gatePending: boolean) => {
    const roomStatus = getBossRoomState(state.checkpoint);
    const room = state.checkpoint.world.bossRoom;
    const optionalBoss = room?.bossId === TUTORIAL_BOSS_ID;
    const findLabel = new World(state.checkpoint).willFindChangeBiome
      ? 'Find in next biome'
      : 'Find more monsters';
    const entranceLocation = room ? `Entrance at ${room.entrance.x}, ${room.entrance.y}.` : '';
    const roomNotice = !room
      ? ''
      : gatePending
        ? `Retry save to unlock the boss room. ${entranceLocation}`
        : roomStatus === 'sealed'
          ? `Boss room sealed. ${entranceLocation}`
          : roomStatus === 'open'
            ? `Boss room unlocked. ${entranceLocation}${optionalBoss ? ` Fight Slymok or choose ${findLabel} to move on.` : ''}`
            : `${BOSSES[room.bossId].name} defeated.`;
    const bossNotice = roomNotice
      ? `<p class="boss-notice" role="status" aria-label="Boss room status">${roomNotice}</p>`
      : '';
    return { roomStatus, findLabel, roomNotice, bossNotice };
  };
  function updateDrafts(state: GameState) {
    const enteringBattle = state.kind === 'battle' && currentState.kind !== 'battle';
    if (enteringBattle) bindDraft = '1';
    if (
      enteringBattle ||
      (state.kind === 'battle' &&
        state.battle.classAction.kind === 'nuke' &&
        state.battle.classAction.reservedResources > 0)
    )
      studyDraft = '1';
    if (state.kind !== 'title' && !focusNewAdventure) return;
    equipmentDraft = null;
    chosenItem = undefined;
    for (const side of sides) delete selectedChits[side];
  }

  function updateWaveIndicator(state: GameState, expedition?: ExpeditionMapDisplay) {
    const waveIndicator = root.querySelector<HTMLElement>('.wave-indicator')!;
    waveIndicator.hidden = state.kind === 'title';
    waveIndicator.textContent =
      state.kind === 'title' ? '' : `${expedition ? 'Effective Wave' : 'Wave'} ${state.checkpoint.wave}`;
    return waveIndicator.textContent;
  }

  function updateShell(mode: GameState['kind'], featurePending: boolean) {
    const shell = root.querySelector<HTMLElement>('.game-shell')!;
    shell.dataset.mode = mode;
    shell.toggleAttribute(
      'data-recovering-expedition',
      currentExpedition && (!currentCanSave || featurePending),
    );
    shell.classList.toggle('shop-visible', mode === 'shopping');
    return shell;
  }

  const api: Ui = {
    isConfirming() {
      return !!discard;
    },
    renderExpedition(panel) {
      currentState = { kind: 'title' };
      currentDirty = false;
      equipmentDraft = null;
      roster?.destroy();
      roster = null;
      const shell = root.querySelector<HTMLElement>('.game-shell')!;
      shell.dataset.mode = 'expedition';
      shell.removeAttribute('data-recovering-expedition');
      shell.classList.remove('roster-visible');
      root.querySelector<HTMLElement>('.wave-indicator')!.hidden = true;
      announceTurn(currentState, null, '');
      root.querySelector('[aria-label="Save status"]')!.textContent = panel.saveStatus;
      renderExpeditionPanel(root.querySelector<HTMLElement>('#screen')!, panel);
    },
    selectCharacter(id) {
      roster?.select(id);
    },
    focusMap() {
      focusNewAdventure = true;
    },
    setRoster(next, allow) {
      observation = next;
      canMutate = allow;
      roster?.update(next, allow);
    },
    onAction(next) {
      handler = next;
    },
    setCreationPending(value) {
      creation?.setPending(value);
      roster?.setPending(value);
    },
    showCreationMessage(message) {
      creation?.showMessage(message);
    },
    showRosterMessage(message) {
      roster?.showMessage(message);
    },
    completeCreation(focusMap = true) {
      closeCreation();
      focusNewAdventure = focusMap;
    },
    confirmDiscard() {
      if (discard) return;
      const screen = root.querySelector<HTMLElement>('#screen')!;
      const content = Array.from(screen.childNodes);
      const scroll = window.scrollY;
      discard = mountConfirmation(screen, {
        title: 'Leave unsaved progress?',
        message:
          'Returning to characters discards progress since the last save. Keep playing to stay here and retry the save.',
        cancel: 'Keep playing',
        confirm: 'Discard unsaved progress',
        onCancel() {
          discard?.destroy();
          discard = null;
          screen.replaceChildren(...content);
          window.scrollTo(0, scroll);
          const target =
            screen.querySelector<HTMLElement>('[data-direction="up"]:not(:disabled)') ??
            screen.querySelector<HTMLElement>('[data-action="returnToRoster"]');
          target?.focus({ preventScroll: true });
          target?.scrollIntoView({ block: 'nearest' });
        },
        onConfirm() {
          discard?.destroy();
          discard = null;
          handler({ type: 'discardProgress' });
        },
      });
    },
    setBusy(nextBusy) {
      busy = nextBusy;
      shopView?.setBusy(busy);
      root
        .querySelectorAll<HTMLButtonElement>(
          '[data-combat-command],[data-find-command],[data-action="useItem"],[data-action="openChest"]',
        )
        .forEach((button) => {
          if (busy && document.activeElement === button) pendingFocus = button.dataset.action!;
          button.disabled =
            busy ||
            button.hasAttribute('data-unavailable') ||
            !!root.querySelector('.game-shell[data-recovering-expedition]');
        });
      updateItemControls();
      root.querySelectorAll<HTMLInputElement>('#study-amount, #bind-amount').forEach((input) => {
        input.disabled = busy;
      });

      updateEquipmentAvailability();
      root.querySelector('#screen')!.setAttribute('aria-busy', String(busy));
      if (!busy && pendingFocus) {
        if (active && document.activeElement === document.body) {
          const target = root.querySelector<HTMLButtonElement>(`[data-action="${pendingFocus}"]`);
          const itemFallback =
            pendingFocus === 'useItem'
              ? root.querySelector<HTMLElement>(
                  '[data-items-panel] select:not(:disabled), [data-items-panel]:not(:has(select)) summary',
                )
              : null;
          const retryFeature =
            pendingFocus === 'openChest'
              ? root.querySelector<HTMLButtonElement>('[data-action="retrySave"]')
              : null;
          const next =
            target && !target.disabled
              ? target
              : (retryFeature ??
                itemFallback ??
                root.querySelector<HTMLButtonElement>('[data-direction="up"]:not(:disabled)') ??
                root.querySelector<HTMLButtonElement>('.four-combat-actions .primary:not(:disabled)') ??
                root.querySelector<HTMLButtonElement>('#screen button:not(:disabled)'));
          next?.focus({ preventScroll: true });
        }
        pendingFocus = null;
      }
    },
    render({
      state,
      saveStatus,
      unsavedProgress,
      canSave,
      canRetrySave,
      featurePending,
      gatePending,
      history,
      expedition,
    }) {
      const {
        previousKind,
        recoveredSave,
        newMapNotice,
        keepRollsOpen,
        hasEncounter,
        keepHistoryOpen,
        returningFromShop,
      } = captureTransition(state, unsavedProgress);

      const { remaining, remainingText } = remainingMonsters(state);
      updateDrafts(state);
      currentState = state;
      currentStatus = saveStatus;
      currentDirty = unsavedProgress;
      currentCanSave = canSave;
      currentExpedition = !!expedition;
      const waveLabel = updateWaveIndicator(state, expedition);
      const canChange = canSave && !unsavedProgress;

      const {
        keepMonstersOpen,
        keepMapDetailsOpen,
        focusedMapDetail,
        keepItemsOpen,
        focusedItem,
        keepSheetOpen,
        keepEquipmentStatsOpen,
        focused,
        focusedEquipment,
      } = capturePanelState();
      const saveMessage = root.querySelector('[role="status"][aria-label="Save status"]')!;
      if (saveMessage.textContent !== saveStatus) saveMessage.textContent = saveStatus;
      if (discard) return;
      const shell = updateShell(state.kind, featurePending);
      if (state.kind === 'shopping') {
        const merchant = state.checkpoint.shops.find((shop) => shop.kind === state.shop)!;
        shopView ??= mountShop(root.querySelector<HTMLElement>('#screen')!, handler, claimClick);
        shopView.update(state.checkpoint, merchant, canChange);
        return;
      }
      shopView?.destroy();
      shopView = null;
      if (state.kind === 'title') {
        renderRoster();
        return;
      }
      roster?.destroy();
      roster = null;
      shell.classList.remove('roster-visible');

      const { previousChits, chitsFor, chitDetail } = updateStatusChits(state);

      const { maxHp, character, heroPortrait, heroIdentity, checkpointResources, enemyName } =
        describeParticipants(state);

      const { roomStatus, findLabel, roomNotice, bossNotice } = describeBossRoom(state, gatePending);
      const buildFindControls = () => {
        const canFind =
          state.kind === 'exploring' &&
          !expedition &&
          !gatePending &&
          new World(state.checkpoint).canFindMoreMonsters;
        const findControls = !canFind
          ? ''
          : `<div class="find-controls">
        <button class="roster-wide" data-find-command data-action="findMoreMonsters" ${canChange ? '' : 'disabled data-unavailable'}>${findLabel}</button>
        ${allowEarlyBiome ? `<button class="roster-wide" data-find-command data-action="findAndSpawnBoss" ${canChange ? '' : 'disabled data-unavailable'}>Find and Spawn Boss</button>` : ''}
        ${allowEarlyBiome && new World(state.checkpoint).canFindInNextBiome ? `<button class="roster-wide" data-find-command data-action="findInNextBiome" ${canChange ? '' : 'disabled data-unavailable'}>Skip to next biome</button>` : ''}
      </div>`;
        return { canFind, findControls };
      };
      const { canFind, findControls } = buildFindControls();
      const mapNotice = 'mapNotice' in state ? state.mapNotice : undefined;
      const mapResult = mapNotice
        ? '<p class="map-result" role="status" aria-label="Map result" tabindex="-1"></p>'
        : '';
      if (state.kind === 'exploring') {
        const renderExploration = () => {
          const movementDisabled = featurePending || (expedition && !canSave) ? 'disabled' : '';
          const biome = state.checkpoint.world.tileset;
          root.querySelector('.map-mode-title')!.textContent = expedition ? 'Exploration' : 'Adventure Mode';
          root.querySelector('.map-scene-caption')!.textContent =
            `${biome[0].toUpperCase() + biome.slice(1)} · ${expedition ? 'Effective Wave' : 'Wave'} ${state.checkpoint.wave}`;
          root.querySelector('#screen')!.innerHTML = `
        <div class="hero-region"><div class="eyebrow">${expedition?.routeName ?? state.checkpoint.world.tileset}</div><h1>${expedition?.node ?? 'Find your way.'}</h1>${heroIdentity}
        <div class="stats"><div>${uiArtIcon('health')}HERO <strong aria-label="Hero health">${state.checkpoint.hp} / ${maxHp} Health</strong>${chitsFor('hero')}</div><span>POSITION <strong aria-label="Position">${state.checkpoint.position.x}, ${state.checkpoint.position.y}</strong></span></div>
        ${checkpointResources}${expedition ? `<p aria-label="Fortitude">${uiArtIcon('fortitude')}${expedition.fortitude} / ${expedition.maximumFortitude} Fortitude</p>` : ''}</div><div class="context-region"><p class="description"><span aria-label="Monsters remaining">${remainingText}</span><br>${remaining === 0 ? (roomStatus === 'open' ? 'Ordinary monsters defeated.' : canFind ? 'The clearing is peaceful.' : 'There are no higher waves.') : expedition ? 'Clear the encounter to claim its rewards.' : 'Explore the clearing.'}</p>
        <nav class="dpad" aria-label="Movement"><button data-direction="up" aria-label="Move up" ${movementDisabled}>↑</button><button data-direction="left" aria-label="Move left" ${movementDisabled}>←</button><button data-direction="down" aria-label="Move down" ${movementDisabled}>↓</button><button data-direction="right" aria-label="Move right" ${movementDisabled}>→</button></nav>${bossNotice}${chitDetail('hero')}${expedition ? `<button data-action="retreatExpedition" ${canChange ? '' : 'disabled'}>Retreat</button>` : ''}</div>
        <div class="detail-region"><img class="map-rail-portrait" src="${import.meta.env.BASE_URL}sprites/classes/${character.classId}-portrait.png" width="128" height="128" alt=""><details class="game-details map-details" data-map-details ${keepMapDetailsOpen ? 'open' : ''}><summary>${uiArtIcon('map-details')}<span>Map details</span>${iconMarkup('chevron')}</summary>
        <div class="detail-content"><p aria-label="World size">${state.checkpoint.world.width} × ${state.checkpoint.world.height} tiles</p>
        ${roomNotice ? `<p>${roomNotice}</p>` : ''}<button type="button" data-close-map-details>Close map details</button></div></details></div>`;
        };
        renderExploration();
      }
      const renderEncounter = () => {
        if (state.kind === 'battle') {
          const { battle } = state;
          const projectedResources = new Battle(battle).heroStart.currentResources;
          const maxBind = Math.min(projectedResources, battle.gearActions.bind ?? 0);
          if (maxBind > 0 && Number(bindDraft) > maxBind) bindDraft = String(maxBind);
          root.querySelector('#screen')!.innerHTML = battleScreen(state, {
            enemyName,
            studyDraft,
            bindDraft,
            heroPortrait,
            waveLabel,
            heroStatus: chitsFor('hero') + chitDetail('hero'),
            enemyStatus: chitsFor('enemy') + chitDetail('enemy'),
          });
          const studyInput = root.querySelector<HTMLInputElement>('#study-amount');
          if (studyInput) studyInput.value = studyDraft;
          const bindInput = root.querySelector<HTMLInputElement>('#bind-amount');
          if (bindInput) bindInput.value = bindDraft;
        }
        if (state.kind === 'victory' || state.kind === 'defeat') {
          root.querySelector('#screen')!.innerHTML = outcomeScreen(state, {
            enemyName,
            remainingText,
            maxHp,
            checkpointResources,
            canChange,
            unsavedProgress,
            heroPortrait,
            expedition,
            saveStatus,
          });
        }
      };
      renderEncounter();
      const renderDetails = () => {
        const turn = state.kind === 'battle' ? state.battle.lastTurn : state.lastTurn;
        const screen = root.querySelector('#screen')!;
        const context = screen.querySelector('.context-region') ?? screen;
        const details = screen.querySelector('.detail-region') ?? screen;
        const insertChestAndNotice = () => {
          if (state.kind === 'exploring') {
            if (canOpenChest(state.checkpoint)) {
              const trap = state.checkpoint.world.features?.trap;
              const warning =
                trap?.kind === 'chest' &&
                state.checkpoint.mapFeatures?.trapDetected &&
                !state.checkpoint.mapFeatures.trapSpent;
              context.insertAdjacentHTML(
                'beforeend',
                `<div class="nearby-chest">
              ${mapResult}<button class="roster-wide" type="button" data-action="openChest" ${canChange ? '' : 'disabled data-unavailable'} ${warning ? 'aria-describedby="chest-warning"' : ''}>Open chest</button>
              ${warning ? `<p id="chest-warning" class="action-reason">Trap (Tier ${trap.tier}) detected.</p>` : ''}
            </div>`,
              );
            } else if (mapResult)
              context.insertAdjacentHTML('beforeend', `<div class="nearby-chest">${mapResult}</div>`);
          } else if (state.kind === 'defeat' && mapResult) {
            context.insertAdjacentHTML('afterbegin', mapResult);
          }
        };

        const populateMapResult = () => {
          const result = screen.querySelector<HTMLElement>('.map-result');
          if (result && mapNotice) {
            const { trap, reward: found } = mapNotice;
            result.textContent = trap ?? '';
            if (found)
              result.insertAdjacentHTML(
                'beforeend',
                `${trap ? ' ' : ''}Found ${found.kind === 'gear' ? gearDetail(found.item) : consumableDetail(found.item)}`,
              );
          }
        };

        const insertContextAndItems = () => {
          if (state.kind === 'victory' && roomStatus === 'open')
            context.insertAdjacentHTML('beforeend', bossNotice);
          if (state.kind === 'battle' || state.kind === 'exploring') {
            const items = state.kind === 'battle' ? state.battle.items : state.checkpoint;
            const list = ownedConsumables(items.consumables);
            if (!chosenItem || !list.includes(chosenItem)) chosenItem = list[0];
            details.insertAdjacentHTML(
              'beforeend',
              itemPanel(items, list, chosenItem, keepItemsOpen, state.kind === 'battle'),
            );
            updateItemControls();
          }
          if (state.kind === 'exploring' && turn)
            context.insertAdjacentHTML('beforeend', turnResult(turn, enemyName));
        };

        const insertExplorationControls = () => {
          if (findControls) {
            const anchor =
              screen.querySelector('.nearby-chest') ??
              screen.querySelector('.boss-notice') ??
              screen.querySelector('.dpad');
            anchor?.insertAdjacentHTML('afterend', findControls);
          }
          if (state.kind === 'exploring') {
            const nearby = state.checkpoint.shops.filter((shop) =>
              canReachShop(state.checkpoint.position, shop),
            );
            if (nearby.length)
              context.insertAdjacentHTML(
                'beforeend',
                `<div class="nearby-shops" aria-label="Nearby shops">${nearby
                  .map(
                    (shop) =>
                      `<button type="button" data-action="openShop" data-shop="${shop.kind}" ${featurePending || (expedition && !canSave) ? 'disabled' : ''}>Visit ${SHOP_LABELS[shop.kind]}</button>`,
                  )
                  .join('')}</div>`,
              );
            details.insertAdjacentHTML('beforeend', waveMonsters(state.checkpoint, keepMonstersOpen));
          }
        };

        const insertCharacterAndHistory = () => {
          details.insertAdjacentHTML(
            'beforeend',
            rollDetails(turn, enemyName) +
              characterDetails(state.checkpoint, {
                canSpend: state.kind === 'exploring' && canChange,
                open: keepSheetOpen,
                equipmentDraft:
                  state.kind === 'exploring' ? (equipmentDraft ?? state.checkpoint.equipment) : null,
                battle: state.kind === 'battle' ? state.battle : undefined,
              }),
          );
          if (keepEquipmentStatsOpen)
            screen.querySelector('[data-equipment-picker] .equipment-stats')?.setAttribute('open', '');
          if (hasEncounter && (state.kind === 'battle' || history.length))
            details.insertAdjacentHTML('beforeend', combatHistory(history, enemyName, keepHistoryOpen));
          if (keepRollsOpen) screen.querySelector('[data-roll-details]')?.setAttribute('open', '');
          arrangeBattleDetails();
        };

        const insertRecoveryAndAnnounce = () => {
          const canLeave = state.kind !== 'battle' || (!!expedition && (!canSave || featurePending));
          if (unsavedProgress)
            context.insertAdjacentHTML(
              'afterbegin',
              saveRecovery(saveStatus, canRetrySave, canLeave, state.kind === 'battle'),
            );
          else if (canLeave && state.kind !== 'defeat')
            details.insertAdjacentHTML(
              'beforeend',
              '<button class="roster-wide return-roster" data-action="returnToRoster">Return to characters</button>',
            );
          screen.querySelector('[aria-label="Character name"]')!.textContent =
            state.checkpoint.character.name;
          for (const name of screen.querySelectorAll('[data-hero-name]')) name.textContent = character.name;
          announceTurn(state, turn, enemyName);
        };
        insertChestAndNotice();
        populateMapResult();
        insertContextAndItems();
        insertExplorationControls();
        insertCharacterAndHistory();
        insertRecoveryAndAnnounce();
      };
      renderDetails();
      for (const side of sides) refreshChitDisclosure(side);
      type FocusedButton = NonNullable<typeof focused>;
      const restoreTransitionFocus = () => {
        if (returningFromShop) {
          root
            .querySelector<HTMLElement>(`[data-action="openShop"][data-shop="${returningFromShop}"]`)
            ?.focus();
        } else if (
          (state.kind === 'victory' || state.kind === 'defeat') &&
          (previousKind !== state.kind || recoveredSave)
        ) {
          (
            root.querySelector<HTMLElement>('.outcome-actions [data-action="retrySave"]') ??
            root.querySelector<HTMLElement>(
              '.outcome-actions .primary:not(:disabled), .outcome-actions [data-action="returnToRoster"]',
            )
          )?.focus();
          if (document.activeElement === document.body)
            root.querySelector<HTMLElement>('.outcome-status h1')?.focus();
        } else if (state.kind === 'exploring' && (previousKind === 'victory' || recoveredSave)) {
          const target = gatePending ? root.querySelector<HTMLElement>('[data-action="retrySave"]') : null;
          (target ?? root.querySelector<HTMLElement>('[data-direction="up"]:not(:disabled)'))?.focus();
        } else if (focusNewAdventure && state.kind === 'exploring') {
          window.scrollTo(0, 0);
          root.querySelector<HTMLButtonElement>('[data-direction="up"]')?.focus({ preventScroll: true });
          focusNewAdventure = false;
        } else restorePanelFocus();
      };
      const restorePanelFocus = () => {
        if (focusedItem) {
          root
            .querySelector<HTMLElement>('[data-item-choice]:not(:disabled)')
            ?.focus({ preventScroll: true });
        } else if (focusedMapDetail && state.kind === 'exploring') {
          root
            .querySelector<HTMLElement>(`[data-map-details] ${focusedMapDetail}`)
            ?.focus({ preventScroll: true });
        } else if (focusedEquipment) {
          const target = root.querySelector<HTMLSelectElement>(`[data-equipment-slot="${focusedEquipment}"]`);
          const fallback = root.querySelector<HTMLElement>('[data-character-sheet] summary');
          (target && !target.matches(':disabled') ? target : fallback)?.focus({ preventScroll: true });
        } else restoreButtonFocus();
      };
      const restoreButtonFocus = () => {
        if (focused?.chit && (focused.side === 'hero' || focused.side === 'enemy')) {
          const side = focused.side;
          const group = `[data-status-side="${side}"]`;
          const former = previousChits[side];
          const formerIndex = former.findIndex((chit) => chit.id === focused.chit);
          const nextId = former
            .slice(formerIndex + 1)
            .find((chit) => visibleChits[side].some((current) => current.id === chit.id))?.id;
          const target =
            root.querySelector<HTMLElement>(`${group}[data-status-id="${focused.chit}"]`) ??
            (nextId ? root.querySelector<HTMLElement>(`${group}[data-status-id="${nextId}"]`) : null) ??
            root.querySelector<HTMLElement>(group) ??
            root.querySelector<HTMLElement>(
              '.four-combat-actions .primary, [data-direction="up"], #screen .primary',
            );
          target?.focus({ preventScroll: true });
        } else if (focused && !(focused.action === 'useItem' && pendingFocus === 'useItem')) {
          restoreActionFocus(focused);
        }
      };
      const restoreActionFocus = (focused: FocusedButton) => {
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
      };
      restoreTransitionFocus();
      if (newMapNotice) {
        const result = root.querySelector<HTMLElement>('.map-result');
        result?.focus({ preventScroll: true });
        result?.scrollIntoView({ block: 'nearest' });
      }
    },
  };
  return api;
}
