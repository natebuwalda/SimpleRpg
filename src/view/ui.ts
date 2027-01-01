import { setSpeed } from './motion-settings';
import { undeadMenu } from './undead-menu';
import { sanctuaryPanel } from './sanctuary-panel';
import { canOpenSecret, searchMessage } from '../game/secret-room';
import { pactMenu } from './pact-menu';
import { miracleMenu } from './miracle-menu';
import { mountSubmenu } from './submenu';
import { studyMenu, raiseMenu, dischargeMenu } from './study-menu';
import { pathMenu } from './path-menu';
import { battleViewModel } from '../presentation/battle-view-model';
import { capturePanelState, restorePanelFocus } from './panel-focus';
import { Battle } from '../game/battle';
import { buttonCommand } from './button-command';
import { adventureViewModel, characterVitals } from '../presentation/adventure-view-model';
import { uiArtIcon } from './ui-art';
import { saveRecovery } from './save-recovery';
import { renderExpeditionPanel } from './expedition';
import { projectAdventure } from '../game/roster';
import { CURRENT_ROSTER_VERSION } from '../game/save-keys';
import { GameStateKind, type UiAction, type CharacterData, type GameState } from '../game/types';
import { SHOP_LABELS } from '../game/shops';
import type { GameViewModel, ExpeditionPanel, ExpeditionMapDisplay } from '../presentation/game-view-model';
import { consumableDescription, consumableDetail, itemPanel, ownedConsumables } from './items';
import { readConsumable, type ConsumableId } from '../game/consumables';
import { ExplorationItems } from '../game/consumable-effects';
import { mountShop } from './shop';
import { heroPortraitUrl } from './hero-art';
import { CombatCommand, resourceName } from '../game/combat-actions';
import { BESTIARY } from '../game/monsters';
import { Equipment, parseGearLoadout, type GearLoadout } from '../game/gear';
import { bindPreviewText } from './gear-actions';
import { EquipmentComparison, gearDetail } from './equipment';
import { BOSSES } from '../game/bosses';
import {
  combatStatusChits,
  mapStatusChits,
  statusChitMarkup,
  type StatusChit,
  type StatusSide,
} from './status-chits';
import { mountCharacterCreation } from './character-creation';
import { mapMagic, mapHeader } from './map-header';
import { mountRoster } from './roster';
import { mountConfirmation } from './confirmation';
import type { CharacterId, RosterObservation, RosterSlot } from '../game/roster';

import { mountCharacterDialog } from './character-dialog';
import { characterDetails } from './character-sheet';
import { combatHistory, rollDetails, turnResult } from './turn-details';
import { battleEnemyName, waveMonsters } from './enemy-details';
import { mountBattleLayout } from './battle-layout';
import { battleScreen } from './battle-screen';
import { outcomeScreen } from './outcome-screen';
import { createTurnAnnouncer } from './turn-announcer';

export interface Ui {
  render(options: GameViewModel): void;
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

export function mountUi(root: HTMLElement, acceptance = false, testing = acceptance): Ui {
  root.innerHTML = `
    <main class="game-shell" data-mode="title">
      <header><span class="wordmark">SIMPLE RPG</span><span class="map-mode-title"></span><span class="wave-indicator" aria-label="Current wave" hidden></span><span class="edition">ITERATION 42</span></header>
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
  let currentState: GameState = { kind: GameStateKind.Title };
  let currentStatus = '';
  let currentDirty = false;
  let currentCanSave = true;
  let currentExpedition = false;
  let busy = false;
  let active = true;
  let pointerAllowed = false;
  let pendingFocus: string | null = null;
  const announceTurn = createTurnAnnouncer(root.querySelector('#combat-announcement')!);
  const submenu = mountSubmenu(root);
  const characterDialog = mountCharacterDialog(root.querySelector<HTMLElement>('.game-shell')!);
  let selectedSlot: RosterSlot | null = null;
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
    if (!creation || !active || currentState.kind !== GameStateKind.Title) return;
    handler({ type: 'newGame', character });
  }
  function openCreation(respec?: RosterSlot) {
    if (creation || currentState.kind !== GameStateKind.Title) return;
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
            selected: null,
            saveStatus: currentStatus,
            unsavedProgress: false,
            canSave: true,
            canRetrySave: false,
            restartPending: false,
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
      currentState.kind === GameStateKind.Battle
        ? new Battle(currentState.battle).itemUnavailableReason(chosenItem)
        : currentState.kind === GameStateKind.Exploring && currentCanSave && !currentDirty
          ? new ExplorationItems(currentState.checkpoint, currentExpedition).unavailableReason(chosenItem)
          : 'Using an item here requires a current saved adventure.';
    root.querySelector('[data-item-preview]')!.innerHTML =
      `<p>${consumableDetail(chosenItem)}</p><p>${consumableDescription(chosenItem, 'checkpoint' in currentState ? resourceName(currentState.checkpoint.character) : 'Resources', true)}</p>`;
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
  const { arrangeBattleDetails, portraitCombat, revealNewHeroStatus } = mountBattleLayout(
    root,
    () => currentState.kind === GameStateKind.Battle,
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
  function updateBindButton(reason: string | null) {
    const button = root.querySelector<HTMLButtonElement>('[data-action="bind"]')!;
    const details = root.querySelector<HTMLElement>('#bind-reason')!;
    button.toggleAttribute('data-unavailable', !!reason);
    button.disabled = busy || !!reason;
    details.textContent = reason ?? '';
    details.hidden = !reason;
  }
  root.addEventListener('input', (event) => {
    if (!(event.target instanceof HTMLInputElement) || currentState.kind !== GameStateKind.Battle) return;
    const { id, value, valueAsNumber } = event.target;
    if (id !== 'bind-amount') return;
    bindDraft = value;
    const { battle } = currentState;
    const reason = new Battle(battle).unavailableReason('bind', valueAsNumber);
    updateBindButton(reason);
    event.target.setAttribute('aria-invalid', String(!!reason));
    root.querySelector('#bind-preview')!.textContent =
      reason ?? bindPreviewText(battle, valueAsNumber, battleEnemyName(battle));
  });
  root.addEventListener('change', (event) => {
    if (event.target instanceof HTMLSelectElement && event.target.hasAttribute('data-motion-speed')) {
      setSpeed(event.target.value);
      return;
    }
    if (event.target instanceof HTMLSelectElement && event.target.hasAttribute('data-item-choice')) {
      chosenItem = readConsumable(event.target.value)?.id;
      updateItemControls();
      return;
    }
    if (
      !(event.target instanceof HTMLSelectElement) ||
      !event.target.dataset.equipmentSlot ||
      currentState.kind !== GameStateKind.Exploring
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
    const comparison = new EquipmentComparison(checkpoint, equipmentDraft);
    picker.querySelector('[aria-label="Selected equipment"]')!.innerHTML = comparison.selectionHtml();
    picker.querySelector('[aria-label="Equipment preview"]')!.textContent = comparison.preview();
    picker.querySelector('.equipment-stats ul')!.innerHTML = comparison.statsHtml();
    picker.querySelector<HTMLButtonElement>('[data-action="equip"]')!.disabled = !swapped;
  });
  root.addEventListener('click', (event) => {
    if (creation || roster || discard) return;
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!button || button.disabled || !claimClick(event)) return;
    if (button.hasAttribute('data-view-character')) {
      characterDialog.open(button, selectedSlot, currentState);
      return;
    }
    if (button.hasAttribute('data-open-skills')) {
      const sheet = root.querySelector<HTMLDetailsElement>('[data-character-sheet]');
      const skills = sheet?.querySelector<HTMLElement>('.advancement-controls');
      if (sheet && skills) {
        sheet.open = true;
        skills.focus({ preventScroll: true });
        skills.scrollIntoView({ block: 'start' });
      }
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
    dispatchAction(button);
  });
  type AdventureState = Exclude<GameState, { kind: 'title' | 'shopping' }>;

  function openMapMagic(button: HTMLButtonElement) {
    if (busy || currentState.kind !== GameStateKind.Exploring) return;
    const raise = button.dataset.action === 'mapRaise';
    const menu = raise ? raiseMenu : studyMenu;
    submenu.open(
      button,
      menu(currentState.checkpoint, (slot, amount) => {
        if (!busy && active) handler({ type: 'prepareMagic', slot, amount, raise });
      }),
    );
  }
  const dispatchAction = (button: HTMLButtonElement) => {
    const { action } = button.dataset;
    if (button.hasAttribute('data-map-magic')) return openMapMagic(button);
    if (currentState.kind === GameStateKind.Battle) {
      if (busy) return;
      if (action === 'command') {
        submenu.open(
          button,
          undeadMenu(currentState.battle, (order) => {
            if (!busy && active) handler(order);
          }),
        );
        return;
      }
      if (action === 'pacts') {
        submenu.open(
          button,
          pactMenu(currentState.battle, (type, amount) => {
            if (!busy && active) handler({ type, amount });
          }),
        );
        return;
      }
      if (action === 'miracles') {
        submenu.open(
          button,
          miracleMenu(currentState.battle, (type) => {
            if (!busy && active) handler({ type });
          }),
        );
        return;
      }
      if (action === CombatCommand.Discharge || action === CombatCommand.RaiseDead) {
        const menu = action === 'raiseDead' ? raiseMenu : dischargeMenu;
        submenu.open(
          button,
          menu(currentState.battle, (slot) => {
            if (!busy && active) handler({ type: action, slot });
          }),
        );
        return;
      }
      if (action === CombatCommand.Study) {
        submenu.open(
          button,
          studyMenu(currentState.battle, (slot, amount) => {
            if (!busy && active) handler({ type: 'study', slot, amount });
          }),
        );
        return;
      }
    }
    const amount =
      action === CombatCommand.Bind
        ? root.querySelector<HTMLInputElement>('#' + action + '-amount')?.valueAsNumber
        : undefined;
    const command = buttonCommand(button.dataset, {
      amount,
      item: busy ? undefined : chosenItem,
      loadout: !busy && currentState.kind === GameStateKind.Exploring ? equipmentDraft : null,
    });
    if (!command) return;
    if (command.type === 'useItem' && document.activeElement === button) pendingFocus = 'useItem';
    handler(command);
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
      state.kind === GameStateKind.Battle &&
      currentState.kind === GameStateKind.Battle &&
      !!root.querySelector('[data-roll-details][open]');
    const hasEncounter =
      state.kind === GameStateKind.Battle ||
      state.kind === GameStateKind.Victory ||
      state.kind === GameStateKind.Defeat;
    const keepHistoryOpen =
      hasEncounter &&
      currentState.kind !== GameStateKind.Exploring &&
      !!root.querySelector('[data-combat-log][open]');
    const returningFromShop =
      currentState.kind === GameStateKind.Shopping && state.kind === GameStateKind.Exploring
        ? currentState.shop
        : null;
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

  const renderRoster = () => {
    root.querySelector('.game-shell')!.classList.add('roster-visible');
    if (creation) return;
    if (!roster)
      roster = mountRoster(root.querySelector<HTMLElement>('#screen')!, {
        onTestCharacter: testing
          ? (slot, level, wave, equipment, supplies) => {
              if (!busy && active)
                handler({
                  type: 'createTestCharacter',
                  id: slot.id,
                  expectedRevision: slot.revision,
                  level,
                  wave,
                  equipment,
                  supplies,
                });
            }
          : undefined,
        onChoosePath: testing
          ? (button, slot) => {
              submenu.open(
                button,
                pathMenu(slot.shared.character, (path) => {
                  if (!busy && active)
                    handler({ type: 'choosePath', id: slot.id, expectedRevision: slot.revision, path });
                }),
              );
            }
          : undefined,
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
      state.kind === GameStateKind.Battle
        ? combatStatusChits(state.battle)
        : { hero: state.kind === GameStateKind.Exploring ? mapStatusChits(state.checkpoint) : [], enemy: [] };
    for (const side of sides) {
      if (!visibleChits[side].some((chit) => chit.id === selectedChits[side])) delete selectedChits[side];
    }
    const chitsFor = (side: StatusSide) => statusChitMarkup(side, visibleChits[side], selectedChits[side]);
    const chitDetail = (side: StatusSide) =>
      visibleChits[side].length ? `<p id="${side}-effect-detail" class="status-detail" hidden></p>` : '';
    return { previousChits, chitsFor, chitDetail };
  };

  const describeParticipants = (state: AdventureState) => {
    const { maxHp, resourceCapacity } = characterVitals(state.checkpoint);
    const { character } = state.checkpoint;
    const heroPortrait = heroPortraitUrl(character);
    const { currentResources } = state.checkpoint;
    const checkpointResources =
      currentResources === undefined
        ? ''
        : `<p class="battle-pools" aria-label="${resourceName(character)}">${currentResources} / ${resourceCapacity} ${resourceName(character)}</p>`;
    const enemyName =
      state.kind === GameStateKind.Battle
        ? battleEnemyName(state.battle)
        : state.enemyBossId
          ? BOSSES[state.enemyBossId].name
          : state.enemySpecies
            ? BESTIARY[state.enemySpecies].name
            : 'Monster';
    return { maxHp, character, heroPortrait, resourceCapacity, checkpointResources, enemyName };
  };

  function updateDrafts(state: GameState) {
    const enteringBattle = state.kind === GameStateKind.Battle && currentState.kind !== GameStateKind.Battle;
    if (enteringBattle) bindDraft = '1';
    if (state.kind !== GameStateKind.Title && !focusNewAdventure) return;
    equipmentDraft = null;
    chosenItem = undefined;
    for (const side of sides) delete selectedChits[side];
  }

  function updateWaveIndicator(state: GameState, expedition?: ExpeditionMapDisplay) {
    const waveIndicator = root.querySelector<HTMLElement>('.wave-indicator')!;
    waveIndicator.hidden = state.kind === GameStateKind.Title;
    waveIndicator.textContent =
      state.kind === GameStateKind.Title
        ? ''
        : `${expedition ? 'Effective Wave' : 'Wave'} ${state.checkpoint.wave}`;
    return waveIndicator.textContent;
  }

  function updateShell(mode: GameState['kind'], featurePending: boolean) {
    const shell = root.querySelector<HTMLElement>('.game-shell')!;
    shell.dataset.mode = mode;
    shell.toggleAttribute(
      'data-recovering-expedition',
      currentExpedition && (!currentCanSave || featurePending),
    );
    shell.classList.toggle('shop-visible', mode === GameStateKind.Shopping);
    return shell;
  }

  const api: Ui = {
    isConfirming() {
      return !!discard || submenu.isOpen || characterDialog.isOpen;
    },
    renderExpedition(panel) {
      characterDialog.close();
      submenu.close();
      currentState = { kind: GameStateKind.Title };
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
      if (busy) submenu.close();
      shopView?.setBusy(busy);
      root
        .querySelectorAll<HTMLButtonElement>(
          '[data-combat-command],[data-map-magic],[data-find-command],[data-action="useItem"],[data-action="openChest"],[data-action="useSanctuary"]',
        )
        .forEach((button) => {
          if (busy && document.activeElement === button) pendingFocus = button.dataset.action!;
          button.disabled =
            busy ||
            button.hasAttribute('data-unavailable') ||
            !!root.querySelector('.game-shell[data-recovering-expedition]');
        });
      updateItemControls();
      root.querySelectorAll<HTMLInputElement>('#bind-amount').forEach((input) => {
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
            pendingFocus === 'openChest' || pendingFocus === 'useSanctuary'
              ? root.querySelector<HTMLButtonElement>('[data-action="retrySave"]')
              : null;
          const next =
            target && !target.disabled
              ? target
              : (retryFeature ??
                itemFallback ??
                root.querySelector<HTMLButtonElement>('[data-direction="up"]:not(:disabled)') ??
                root.querySelector<HTMLButtonElement>('.four-combat-actions .primary:not(:disabled)') ??
                root.querySelector<HTMLButtonElement>(
                  '.four-combat-actions [aria-pressed="true"]:not(:disabled)',
                ) ??
                root.querySelector<HTMLButtonElement>('#screen button:not(:disabled)'));
          next?.focus({ preventScroll: true });
        }
        pendingFocus = null;
      }
    },
    render({
      state,
      selected,
      saveStatus,
      unsavedProgress,
      canSave,
      canRetrySave,
      restartPending,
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

      if (currentState !== state) {
        submenu.close();
        characterDialog.close();
      }
      selectedSlot = selected;
      updateDrafts(state);
      currentState = state;
      currentStatus = saveStatus;
      currentDirty = unsavedProgress;
      currentCanSave = canSave;
      currentExpedition = !!expedition;
      const waveLabel = updateWaveIndicator(state, expedition);
      const canChange = canSave && !unsavedProgress;

      const panels = capturePanelState(root);
      const { keepMonstersOpen, keepMapDetailsOpen, keepItemsOpen, keepSheetOpen, keepEquipmentStatsOpen } =
        panels;
      const saveMessage = root.querySelector('[role="status"][aria-label="Save status"]')!;
      if (saveMessage.textContent !== saveStatus) saveMessage.textContent = saveStatus;
      if (discard) return;
      const shell = updateShell(state.kind, featurePending);
      if (state.kind === GameStateKind.Shopping) {
        const merchant = state.checkpoint.shops.find((shop) => shop.kind === state.shop)!;
        shopView ??= mountShop(root.querySelector<HTMLElement>('#screen')!, handler, claimClick);
        shopView.update(state.checkpoint, merchant, canChange);
        return;
      }
      shopView?.destroy();
      shopView = null;
      if (state.kind === GameStateKind.Title) {
        renderRoster();
        return;
      }
      roster?.destroy();
      roster = null;
      shell.classList.remove('roster-visible');

      const { previousChits, chitsFor, chitDetail } = updateStatusChits(state);

      const { maxHp, character, heroPortrait, resourceCapacity, checkpointResources, enemyName } =
        describeParticipants(state);

      const adventure = adventureViewModel(state, gatePending);
      const { roomStatus, findLabel, roomNotice, remaining, remainingText } = adventure;
      const bossNotice = roomNotice
        ? `<p class="boss-notice" role="status" aria-label="Boss room status">${roomNotice}</p>`
        : '';

      const buildFindControls = () => {
        const canFind = adventure.canFind && !expedition;
        const findControls = !canFind
          ? ''
          : `<div class="find-controls">
        <button class="roster-wide" data-find-command data-action="findMoreMonsters" ${canChange ? '' : 'disabled data-unavailable'}>${findLabel}</button>
        ${acceptance ? `<button class="roster-wide" data-find-command data-action="findAndSpawnBoss" ${canChange ? '' : 'disabled data-unavailable'}>Find and Spawn Boss</button>` : ''}
        ${acceptance && adventure.canFindInNextBiome ? `<button class="roster-wide" data-find-command data-action="findInNextBiome" ${canChange ? '' : 'disabled data-unavailable'}>Skip to next biome</button>` : ''}
      </div>`;
        return { canFind, findControls };
      };
      const { canFind, findControls } = buildFindControls();
      const mapNotice = 'mapNotice' in state ? state.mapNotice : undefined;
      const mapResult = mapNotice
        ? '<p class="map-result" role="status" aria-label="Map result" tabindex="-1"></p>'
        : '';
      if (state.kind === GameStateKind.Exploring) {
        const renderExploration = () => {
          const movementDisabled = featurePending || (expedition && !canSave) ? 'disabled' : '';
          const biome = state.checkpoint.world.tileset;
          root.querySelector('.map-mode-title')!.textContent = expedition ? 'Exploration' : 'Adventure Mode';
          root.querySelector('.map-scene-caption')!.textContent =
            `${biome[0].toUpperCase() + biome.slice(1)} · ${expedition ? 'Effective Wave' : 'Wave'} ${state.checkpoint.wave}`;
          root.querySelector('#screen')!.innerHTML = `
        ${mapHeader(state.checkpoint, maxHp, resourceCapacity, canChange, chitsFor('hero'), expedition)}<div class="context-region"><p class="description"><span aria-label="Monsters remaining">${remainingText}</span><br>${remaining === 0 ? (roomStatus === 'open' ? 'Ordinary monsters defeated.' : canFind ? 'The clearing is peaceful.' : 'There are no higher waves.') : expedition ? 'Clear the encounter to claim its rewards.' : 'Explore the clearing.'}</p>
        <nav class="dpad" aria-label="Movement"><button data-direction="up" aria-label="Move up" ${movementDisabled}>↑</button><button data-direction="left" aria-label="Move left" ${movementDisabled}>←</button><button data-direction="down" aria-label="Move down" ${movementDisabled}>↓</button><button data-direction="right" aria-label="Move right" ${movementDisabled}>→</button></nav>${mapMagic(state.checkpoint, canChange)}${bossNotice}${chitDetail('hero')}${expedition ? `<button data-action="retreatExpedition" ${canChange ? '' : 'disabled'}>Retreat</button>` : ''}</div>
        <div class="detail-region"><img class="map-rail-portrait" src="${heroPortrait}" width="128" height="128" alt=""><details class="game-details" data-map-details ${keepMapDetailsOpen ? 'open' : ''}><summary>${uiArtIcon('map-details')}Map Details</summary>
        <div class="detail-content"><p aria-label="World size">${state.checkpoint.world.width} × ${state.checkpoint.world.height} tiles</p>
        ${roomNotice ? `<p>${roomNotice}</p>` : ''}</div></details></div>`;
        };
        renderExploration();
      }
      const renderEncounter = () => {
        if (state.kind === GameStateKind.Battle) {
          const model = battleViewModel(state);
          const { maxBind } = model;
          if (maxBind > 0 && Number(bindDraft) > maxBind) bindDraft = String(maxBind);
          root.querySelector('#screen')!.innerHTML = battleScreen(state, {
            enemyName,
            model,
            bindDraft,
            heroPortrait,
            waveLabel,
            heroStatus: chitsFor('hero') + chitDetail('hero'),
            enemyStatus: chitsFor('enemy') + chitDetail('enemy'),
          });
          const bindInput = root.querySelector<HTMLInputElement>('#bind-amount');
          if (bindInput) bindInput.value = bindDraft;
        }
        if (state.kind === GameStateKind.Victory || state.kind === GameStateKind.Defeat) {
          root.querySelector('#screen')!.innerHTML = outcomeScreen(state, {
            enemyName,
            remainingText,
            maxHp,
            checkpointResources,
            canChange,
            unsavedProgress,
            heroPortrait,
            expedition,
            restartPending,
            saveStatus,
          });
        }
      };
      renderEncounter();
      const renderDetails = () => {
        const turn = state.kind === GameStateKind.Battle ? state.battle.lastTurn : state.lastTurn;
        const screen = root.querySelector('#screen')!;
        const context = screen.querySelector('.context-region') ?? screen;
        const details = screen.querySelector('.detail-region') ?? screen;
        const insertChestAndNotice = () => {
          if (state.kind === GameStateKind.Exploring) {
            context.insertAdjacentHTML('beforeend', sanctuaryPanel(state.checkpoint, canChange));
            if (adventure.chestAvailable) {
              const secret = canOpenSecret(state.checkpoint);
              const trap = secret ? undefined : state.checkpoint.world.features?.trap;
              const warning =
                trap?.kind === 'chest' &&
                state.checkpoint.mapFeatures?.trapDetected &&
                !state.checkpoint.mapFeatures.trapSpent;
              context.insertAdjacentHTML(
                'beforeend',
                `<div class="nearby-chest">
              ${mapResult}<button class="roster-wide" type="button" data-action="openChest" ${canChange ? '' : 'disabled data-unavailable'} ${warning ? 'aria-describedby="chest-warning"' : ''}>${secret ? 'Open secret chest' : 'Open chest'}</button>
              ${warning ? `<p id="chest-warning" class="action-reason">Trap (Tier ${trap.tier}) detected.</p>` : ''}
            </div>`,
              );
            } else if (mapResult)
              context.insertAdjacentHTML('beforeend', `<div class="nearby-chest">${mapResult}</div>`);
          } else if (state.kind === GameStateKind.Defeat && mapResult) {
            context.insertAdjacentHTML('afterbegin', mapResult);
          }
        };

        const populateMapResult = () => {
          const result = screen.querySelector<HTMLElement>('.map-result');
          if (result && mapNotice) {
            const { trap, reward: found } = mapNotice;
            result.textContent = mapNotice.discovery
              ? searchMessage(state.checkpoint)
              : (mapNotice.service ?? trap ?? '');
            if (found?.kind === 'secret') {
              result.insertAdjacentHTML(
                'beforeend',
                'Treasure · ' +
                  found.gold +
                  ' gold<br>' +
                  [gearDetail(found.gear), ...found.items.map((item) => consumableDetail(item))].join('<br>'),
              );
            } else if (found)
              result.insertAdjacentHTML(
                'beforeend',
                `${mapNotice.service ? ' ' : trap ? ' Found ' : 'Found '}${found.kind === 'gear' ? gearDetail(found.item) : consumableDetail(found.item)}`,
              );
          }
        };

        const insertContextAndItems = () => {
          if (state.kind === GameStateKind.Victory && roomStatus === 'open')
            context.insertAdjacentHTML('beforeend', bossNotice);
          if (state.kind === GameStateKind.Battle || state.kind === GameStateKind.Exploring) {
            const items = state.kind === GameStateKind.Battle ? state.battle.items : state.checkpoint;
            const list = ownedConsumables(items.consumables);
            if (!chosenItem || !list.includes(chosenItem)) chosenItem = list[0];
            details.insertAdjacentHTML(
              'beforeend',
              itemPanel(items, list, chosenItem, keepItemsOpen, state.kind === GameStateKind.Battle),
            );
            updateItemControls();
          }
          if (state.kind === GameStateKind.Exploring && turn)
            context.insertAdjacentHTML('beforeend', turnResult(turn, enemyName, resourceName(character)));
        };

        const insertExplorationControls = () => {
          if (findControls) {
            const anchor =
              screen.querySelector('.nearby-chest') ??
              screen.querySelector('.boss-notice') ??
              screen.querySelector('.dpad');
            anchor?.insertAdjacentHTML('afterend', findControls);
          }
          if (state.kind === GameStateKind.Exploring) {
            const nearby = adventure.nearbyShops;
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
            rollDetails(turn, enemyName, resourceName(character)) +
              characterDetails(state.checkpoint, {
                canSpend: state.kind === GameStateKind.Exploring && canChange,
                open: keepSheetOpen,
                equipmentDraft:
                  state.kind === GameStateKind.Exploring
                    ? (equipmentDraft ?? state.checkpoint.equipment)
                    : null,
                battle: state.kind === GameStateKind.Battle ? state.battle : undefined,
              }),
          );
          if (keepEquipmentStatsOpen)
            screen.querySelector('[data-equipment-picker] .equipment-stats')?.setAttribute('open', '');
          if (hasEncounter && (state.kind === GameStateKind.Battle || history.length))
            details.insertAdjacentHTML(
              'beforeend',
              combatHistory(history, enemyName, keepHistoryOpen, resourceName(character)),
            );
          if (keepRollsOpen) screen.querySelector('[data-roll-details]')?.setAttribute('open', '');
          arrangeBattleDetails();
        };

        const insertRecoveryAndAnnounce = () => {
          const canLeave =
            state.kind !== GameStateKind.Battle || (!!expedition && (!canSave || featurePending));
          if (unsavedProgress)
            context.insertAdjacentHTML(
              'afterbegin',
              saveRecovery(saveStatus, canRetrySave, canLeave, state.kind === GameStateKind.Battle),
            );
          else if (canLeave && state.kind !== GameStateKind.Defeat)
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
      const restoreTransitionFocus = () => {
        if (returningFromShop) {
          root
            .querySelector<HTMLElement>(`[data-action="openShop"][data-shop="${returningFromShop}"]`)
            ?.focus();
        } else if (
          (state.kind === GameStateKind.Victory || state.kind === GameStateKind.Defeat) &&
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
        } else if (
          state.kind === GameStateKind.Exploring &&
          (previousKind === GameStateKind.Victory || recoveredSave)
        ) {
          const target = gatePending ? root.querySelector<HTMLElement>('[data-action="retrySave"]') : null;
          (target ?? root.querySelector<HTMLElement>('[data-direction="up"]:not(:disabled)'))?.focus();
        } else if (focusNewAdventure && state.kind === GameStateKind.Exploring) {
          window.scrollTo(0, 0);
          root.querySelector<HTMLButtonElement>('[data-direction="up"]')?.focus({ preventScroll: true });
          focusNewAdventure = false;
        } else
          restorePanelFocus(root, {
            panels,
            exploring: state.kind === GameStateKind.Exploring,
            previousChits,
            visibleChits,
            featurePending,
            pendingFocus,
          });
      };
      restoreTransitionFocus();
      revealNewHeroStatus(previousChits.hero);
      if (newMapNotice) {
        const result = root.querySelector<HTMLElement>('.map-result');
        result?.focus({ preventScroll: true });
        result?.scrollIntoView({ block: 'nearest' });
      }
    },
  };
  return api;
}
