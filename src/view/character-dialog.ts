import { withAdventure, type RosterSlot } from '../game/roster';
import { GameStateKind, type GameState } from '../game/types';
import {
  CHARACTER_SECTIONS,
  characterManagement,
  navigateCharacterTabs,
  type CharacterSection,
} from './character-management';

export function mountCharacterDialog(shell: HTMLElement) {
  const dialog = document.createElement('dialog');
  dialog.className = 'character-dialog';
  dialog.setAttribute('aria-label', 'Character');
  shell.append(dialog);
  let trigger: HTMLElement | undefined;

  function close() {
    if (!dialog.open) return;
    dialog.close();
    dialog.replaceChildren();
    dialog.onclick = null;
    trigger?.focus({ preventScroll: true });
    trigger = undefined;
  }

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('keydown', navigateCharacterTabs);

  function open(button: HTMLElement, selected: RosterSlot | null, state: GameState) {
    if (!selected || !('checkpoint' in state)) return;
    const { checkpoint } = state;
    const battle = state.kind === GameStateKind.Battle ? state.battle : undefined;
    trigger = button;
    // The saved Adventure can be suspended while playing an Expedition.
    const live = battle
      ? {
          ...checkpoint,
          ...battle.items,
          hp: battle.heroHp,
          currentResources: battle.classAction.currentResources,
        }
      : checkpoint;
    const slot = withAdventure(selected, live, 'active');
    function show(section: CharacterSection) {
      dialog.innerHTML =
        '<button type="button" data-close-character>Close</button>' + characterManagement(slot, section, '');
      dialog.querySelector('[data-name]')!.textContent = checkpoint.character.name;

      dialog.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
    }
    dialog.onclick = (event) => {
      event.stopPropagation();
      if (!(event.target instanceof Element)) return;
      const control = event.target.closest('button');
      if (control?.hasAttribute('data-close-character')) return close();
      const section = control?.dataset.section as CharacterSection;
      if (Object.hasOwn(CHARACTER_SECTIONS, section)) show(section);
    };
    show('overview');
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
  }
  return {
    open,
    close,
    get isOpen() {
      return dialog.open;
    },
  };
}
