import { FIRST_WAVE, MAX_WAVE } from '../game/waves';
import { maxLevel } from '../game/progression';
import type { RosterSlot } from '../game/roster';

export function openTestConsole(
  root: HTMLElement,
  slot: RosterSlot,
  create: (slot: RosterSlot, level: number, wave: number) => void,
) {
  const dialog = document.createElement('dialog');
  dialog.className = 'submenu test-console';
  dialog.setAttribute('aria-labelledby', 'test-console-title');
  dialog.innerHTML = `
    <div class="submenu-top"><h2 id="test-console-title">Playtest console</h2></div>
    <form id="test-settings" class="submenu-body">
      <p class="description">Make a copy of <strong></strong> with a fresh Adventure at full Health. The original and its runs stay unchanged.</p>
      <div class="test-settings">
        <label>Character level<input name="level" type="number" inputmode="numeric" min="1" max="${maxLevel(slot.shared.progression.curve)}" required value="10"></label>
        <label>Adventure wave<input name="wave" type="number" inputmode="numeric" min="${FIRST_WAVE}" max="${MAX_WAVE}" required value="16"></label>
      </div>
      <p class="description">Keep gear and supplies. Choose a path again and spend the level-up points yourself. The copy uses one roster slot.</p>
    </form>
    <div class="submenu-bottom">
      <button type="button">Cancel</button>
      <button class="primary" type="submit" form="test-settings">Create test copy</button>
    </div>`;
  dialog.querySelector('strong')!.textContent = slot.shared.character.name;
  dialog.querySelector('button')!.onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  const form = dialog.querySelector('form')!;
  form.onsubmit = (event) => {
    event.preventDefault();
    const data = new FormData(form);
    dialog.close();
    create(slot, Number(data.get('level')), Number(data.get('wave')));
  };
  root.append(dialog);
  dialog.showModal();
}
