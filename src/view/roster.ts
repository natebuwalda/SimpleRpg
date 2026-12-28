import { skillPointIndicator } from './advancement';
import { openTestConsole, type CreateTestCopy } from './test-console';
import { aboutDialog, playStudioLogo } from './about';
import { modeCardArt, uiArtIcon, uiArtPath } from './ui-art';
import { CHARACTER_SECTIONS, characterManagement, type CharacterSection } from './character-management';
import { CURRENT_ROSTER_VERSION } from '../game/save-keys';
import { MAX_CHARACTERS, type RosterObservation } from '../game/roster';
import type { CharacterId, RosterSlot } from '../game/roster';
import { mountConfirmation } from './confirmation';
import { restartNote } from './save-recovery';
import { heroPortraitUrl } from './hero-art';
import type { CharacterData } from '../game/character';
import { classLabel, CLASS_DEFINITIONS } from '../game/combat-actions';
import { rosterSlotViewModel } from '../presentation/roster-view-model';
import { canChoosePath, pathsFor } from '../game/specialization';
type Callbacks = {
  onTestCharacter?: CreateTestCopy;
  onChoosePath?: (button: HTMLButtonElement, slot: RosterSlot) => void;
  onCreate(): void;
  onExplore(id: CharacterId): void;
  onRespec(slot: RosterSlot): void;
  onResume(id: CharacterId): void;
  onRestart(id: CharacterId, revision: number): void;
  onDelete(id: CharacterId, revision: number): void;
  onReset(raw: string, source?: RosterObservation['source']): void;
};
const classSprite = (character: CharacterData) =>
  `<img class="class-sprite class-${character.classId}" src="${heroPortraitUrl(character)}" width="48" height="48" alt="">`;
export function mountRoster(root: HTMLElement, callbacks: Callbacks) {
  let observation: RosterObservation = {
      status: 'empty',
      raw: null,
      roster: { version: CURRENT_ROSTER_VERSION, slots: [] },
    },
    canMutate = false,
    pending = false;
  let rendered = false;
  let selected: string | null = null,
    mode: 'list' | 'detail' | 'choose' | 'delete' | 'reset' = 'list',
    source: string | null = null,
    message = '';
  let resetSource: RosterObservation['source'];
  let detailsOpen = false;
  let characterSection: CharacterSection = 'overview';
  let confirmation: ReturnType<typeof mountConfirmation> | null = null;
  const controller = new AbortController();
  const find = () => observation.roster?.slots.find((s) => s.id === selected);
  function renderCharacter(slot: RosterSlot) {
    const { character: c } = slot.shared;
    const { status, playLabel } = rosterSlotViewModel(slot);
    const choosing = mode === 'choose';
    const modeButtons = () => {
      const play = `<button class="primary${choosing && !slot.needsSkillRespec ? ' mode-choice' : ''}" data-roster="play" data-focus="detail-play">${choosing && !slot.needsSkillRespec ? `${modeCardArt('adventure')}<span>${playLabel}</span>` : playLabel}</button>`;
      const explore = slot.needsSkillRespec
        ? ''
        : `<button class="${choosing ? 'mode-choice' : ''}" data-roster="explore" data-focus="detail-explore">${choosing ? `${modeCardArt('exploration')}<span>Explore</span>` : 'Explore'}</button>`;
      const back = '<button data-roster="back" data-focus="detail-back">Back</button>';
      return { play, explore, back };
    };
    const { play, explore, back } = modeButtons();
    const eligible =
      callbacks.onChoosePath &&
      !slot.needsSkillRespec &&
      canChoosePath(c.classId, slot.shared.progression.level) &&
      pathsFor(c.classId).some((path) => path !== c.specialization);
    const testButton =
      callbacks.onTestCharacter && !slot.needsSkillRespec
        ? `<button data-roster="test" data-focus="test" class="roster-wide" aria-haspopup="dialog" ${canMutate ? '' : 'disabled'}>Playtest console</button>`
        : '';
    const pathButton = eligible
      ? `<button data-roster="path" data-focus="path" class="roster-wide" aria-haspopup="dialog" ${canMutate ? '' : 'disabled'}>${c.specialization ? 'Switch' : 'Choose'} ${CLASS_DEFINITIONS[c.classId].label} path</button>`
      : '';
    root.innerHTML = choosing
      ? `<div class="roster-identity">${classSprite(c)}<div><h1 tabindex="-1" data-name></h1><p class="roster-class">${classLabel(c)}</p></div></div>
     <p class="description">${status}</p><div class="actions roster-mode-actions"><div class="mode-choices">${play}${explore}</div>${back}</div><p class="roster-message" role="status"></p>`
      : `${characterManagement(slot, characterSection, `<div class="character-footer"><p class="description">${status}</p>${slot.adventure?.status === 'defeated' ? `<p class="defeat-next">${restartNote}</p>` : ''}<div class="actions">${play}${explore}${back}</div></div>`)}
       ${pathButton}${testButton}<details class="game-details roster-details" ${detailsOpen ? 'open' : ''}><summary data-focus="detail-summary">${uiArtIcon('character')}Manage character</summary><div class="detail-content">
       <button class="danger" data-roster="delete" data-focus="detail-delete">Delete character</button></div></details><p class="roster-message" role="status"></p>`;
    root.querySelector('[data-name]')!.textContent = c.name;
    root.querySelector<HTMLButtonElement>('[data-roster="play"]')!.disabled =
      (!slot.adventure || slot.needsSkillRespec || slot.adventure.status === 'defeated') && !canMutate;
    const exploreButton = root.querySelector<HTMLButtonElement>('[data-roster="explore"]');
    if (exploreButton) exploreButton.disabled = !canMutate;
    const remove = root.querySelector<HTMLButtonElement>('[data-roster="delete"]');
    if (remove) remove.disabled = !canMutate;
  }

  function renderList() {
    const slots = observation.roster?.slots ?? [];
    const welcome = root.hasAttribute('data-roster-welcome');
    const branding = welcome
      ? `<div class="welcome-brand"><img src="${uiArtPath('branding/wordmark.png')}" alt="Simple RPG"><p>A World in Your Pocket</p></div>`
      : '';
    root.innerHTML = `${branding}<div class="roster-list"><h1 tabindex="-1">Your adventures</h1><div class="roster-count"><strong>Characters</strong><span aria-label="Roster capacity">${slots.length} / ${MAX_CHARACTERS} slots</span></div><button data-roster="create" data-focus="create" class="primary roster-wide" ${!canMutate || !observation.roster || slots.length >= MAX_CHARACTERS ? 'disabled' : ''}>New Character</button>${slots.length >= MAX_CHARACTERS ? `<p class="creation-notice">All ${MAX_CHARACTERS} slots are in use. Delete a character to make room for a new one.</p>` : ''}${observation.status === 'invalid' ? '<p class="creation-notice">Your roster could not be read.</p><button data-roster="reset" ' + (!canMutate ? 'disabled' : '') + '>Reset roster</button>' : ''}<div data-slots></div><p class="roster-message" role="status"></p><p class="save-status">Each character has their own Adventure and Exploration progress. Saves are stored in this browser.</p><button data-roster="about" data-focus="about" aria-haspopup="dialog" class="roster-wide">About Simple RPG</button></div>${aboutDialog}`;
    const container = root.querySelector('[data-slots]')!;
    const appendSlots = () => {
      for (const s of slots) {
        const article = document.createElement('article');
        article.className = 'roster-slot';
        article.setAttribute('aria-label', s.shared.character.name);
        const { character, progression } = s.shared;
        const { checkpoint, location, maxHp, progress, shortLabel, defeated } = rosterSlotViewModel(s);
        article.innerHTML = `<div class="roster-identity">${classSprite(character)}<div><h2></h2><p class="roster-class">${classLabel(character)} · Level ${progression.level}</p>${s.needsSkillRespec ? '' : skillPointIndicator(progression)}</div></div>
     <p>${checkpoint ? `${defeated ? '<strong class="roster-defeated">Defeated</strong>' : `${location} · ${checkpoint.hp} / ${maxHp} Health`} · ${progress}` : 'Adventure ready to start'}</p>
     ${defeated ? '<p class="defeat-next">Restart from Wave 1 with your character and gear.</p>' : ''}
     <div class="actions"><button class="primary" data-roster="slot-play">${shortLabel}</button><button data-roster="view">View</button></div>`;
        article.querySelector('h2')!.textContent = s.shared.character.name;
        for (const b of article.querySelectorAll<HTMLButtonElement>('button')) {
          b.dataset.id = s.id;
          b.dataset.focus = `${b.dataset.roster}-${s.id}`;
        }
        article.querySelector<HTMLButtonElement>('[data-roster="slot-play"]')!.disabled =
          (!s.adventure || s.needsSkillRespec || s.adventure.status === 'defeated') && !canMutate;
        container.append(article);
      }
    };
    appendSlots();
    if (!slots.length && observation.status === 'empty')
      container.innerHTML =
        '<p class="description">Your first story starts here. Create a character to begin an adventure.</p>';
  }

  function render(focus = true) {
    const prepareRoster = () => {
      rendered = true;
      const focused =
        document.activeElement instanceof HTMLElement && root.contains(document.activeElement)
          ? document.activeElement.tagName === 'H1'
            ? 'heading'
            : document.activeElement.dataset.focus
          : null;
      const disclosure = root.querySelector<HTMLDetailsElement>('.roster-details');
      if (disclosure) detailsOpen = disclosure.open;
      confirmation?.destroy();
      confirmation = null;
      const slot = find();
      if (selected && !slot) {
        mode = 'list';
        selected = null;
        message = 'This character is no longer available.';
        focus = true;
      }
      root.toggleAttribute(
        'data-roster-welcome',
        mode === 'list' && observation.status === 'empty' && !observation.roster?.slots.length,
      );
      return { focused, slot };
    };
    const { focused, slot } = prepareRoster();
    if (mode === 'delete' && slot) {
      source = String(slot.revision);
      confirmation = mountConfirmation(root, {
        title: 'End this story?',
        message: `Delete ${slot.shared.character.name} and their saved progress? This cannot be undone.`,
        cancel: 'Keep character',
        confirm: 'Delete permanently',
        onCancel() {
          mode = 'detail';
          render(false);
          root.querySelector<HTMLElement>('[data-roster="delete"]')?.focus();
        },
        onConfirm() {
          callbacks.onDelete(slot.id, slot.revision);
        },
      });
    } else if (mode === 'reset') {
      source = observation.raw;
      resetSource = observation.source;
      confirmation = mountConfirmation(root, {
        title: 'Reset unreadable roster?',
        message:
          resetSource !== undefined
            ? 'Start an empty roster for this version. The older roster will stay in browser storage.'
            : 'This permanently removes the unreadable roster and all adventures in it. This cannot be undone.',
        cancel: 'Keep data',
        confirm: 'Reset roster',
        onCancel() {
          mode = 'list';
          render();
        },
        onConfirm() {
          if (source !== null) callbacks.onReset(source, resetSource);
        },
      });
    } else if ((mode === 'detail' || mode === 'choose') && slot) {
      renderCharacter(slot);
    } else {
      renderList();
    }
    const restoreRosterControls = () => {
      if (confirmation) {
        confirmation.showMessage(message);
        confirmation.setPending(pending);
      } else {
        root.querySelector('.roster-message')!.textContent = message;
        if (pending)
          root.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
            b.disabled = true;
          });
      }
      if (focus && !confirmation) root.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
      else if (focused === 'heading' && !confirmation)
        root.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
      else if (focused && !confirmation)
        Array.from(root.querySelectorAll<HTMLElement>('[data-focus]'))
          .find((element) => element.dataset.focus === focused)
          ?.focus({ preventScroll: true });
    };
    restoreRosterControls();
  }
  root.addEventListener(
    'click',
    (event) => {
      if (confirmation || pending) return;
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-roster]');
      if (!button || button.disabled) return;
      if (button.dataset.id) selected = button.dataset.id;
      switch (button.dataset.roster) {
        case 'test': {
          const slot = find();
          if (slot && callbacks.onTestCharacter) openTestConsole(root, slot, callbacks.onTestCharacter);
          break;
        }
        case 'path': {
          const slot = find();
          if (slot) callbacks.onChoosePath?.(button, slot);
          break;
        }
        case undefined:
          break;
        case 'explore': {
          const slot = find();
          if (slot) callbacks.onExplore(slot.id);
          break;
        }
        case 'studio':
          playStudioLogo();
          break;
        case 'about':
          root.querySelector<HTMLDialogElement>('dialog.about')!.showModal();
          root.querySelector<HTMLElement>('.about-story')!.scrollTop = 0;
          break;
        case 'create':
          callbacks.onCreate();
          break;
        case 'view':
          mode = 'detail';
          message = '';
          detailsOpen = false;
          characterSection = 'overview';
          render();
          break;
        case 'character-section': {
          const section = button.dataset.section as CharacterSection;
          if (mode === 'detail' && Object.hasOwn(CHARACTER_SECTIONS, section)) {
            characterSection = section;
            render(false);
            root
              .querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
              ?.focus({ preventScroll: true });
          }
          break;
        }
        case 'slot-play':
        case 'play': {
          const slot = find();
          if (slot) {
            if (slot.needsSkillRespec) callbacks.onRespec(slot);
            else if (slot.adventure?.status === 'defeated') callbacks.onRestart(slot.id, slot.revision);
            else callbacks.onResume(slot.id);
          }
          break;
        }
        case 'back': {
          const previous = selected;
          mode = 'list';
          selected = null;
          message = '';
          render(false);
          detailsOpen = false;
          root.querySelector<HTMLElement>(`[data-roster="view"][data-id="${previous}"]`)?.focus();
          break;
        }
        case 'delete':
          mode = 'delete';
          message = '';
          render();
          break;
        case 'reset':
          mode = 'reset';
          message = '';
          render();
          break;
      }
    },
    { signal: controller.signal },
  );
  root.addEventListener(
    'keydown',
    (event) => {
      if (
        !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) ||
        !(event.target instanceof HTMLButtonElement) ||
        event.target.getAttribute('role') !== 'tab'
      )
        return;
      const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
      const current = tabs.indexOf(event.target);
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? tabs.length - 1
            : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      event.preventDefault();
      tabs[next]?.click();
    },
    { signal: controller.signal },
  );
  return {
    select(id: CharacterId) {
      selected = id;
      mode = find()?.adventure ? 'detail' : 'choose';
      characterSection = 'overview';
      detailsOpen = false;
      message = '';
      render();
    },
    update(next: RosterObservation, allow: boolean) {
      const before = observation,
        oldPermission = canMutate;
      observation = next;
      canMutate = allow;
      if (
        confirmation &&
        ((mode === 'delete' && source === String(find()?.revision)) ||
          (mode === 'reset' && source === next.raw && resetSource === next.source))
      )
        return;
      if (confirmation) message = 'Saved data changed. Review and confirm again.';
      if (mode === 'reset' && next.status !== 'invalid') mode = 'list';
      if (!rendered || JSON.stringify(before) !== JSON.stringify(next) || oldPermission !== allow)
        render(!rendered);
    },
    setPending(value: boolean) {
      pending = value;
      if (confirmation) confirmation.setPending(value);
      else render(false);
    },
    showMessage(value: string) {
      message = value;
      if (confirmation) confirmation.showMessage(value);
      else root.querySelector('.roster-message')!.textContent = value;
    },
    destroy() {
      confirmation?.destroy();
      controller.abort();
      root.removeAttribute('data-roster-welcome');
      root.replaceChildren();
    },
  };
}
