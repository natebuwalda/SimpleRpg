import { FIRST_WAVE, MAX_WAVE, isWave } from '../game/waves';
import { maxLevel } from '../game/progression';
import type { RosterSlot } from '../game/roster';

import { baseGearTier, GEAR_SLOTS, readGear, type GearId, type GearLoadout } from '../game/gear';
import { readConsumable } from '../game/consumables';
import {
  playtestGearOptions,
  PLAYTEST_SUPPLIES,
  PLAYTEST_COUNTS,
  playtestItems,
  type PlaytestSupplies,
} from '../game/playtest-gear';
import { gearLabel } from './equipment';

export type CreateTestCopy = (
  slot: RosterSlot,
  level: number,
  wave: number,
  equipment: GearLoadout,
  supplies: PlaytestSupplies,
) => void;

function commonLabel(id: GearId) {
  const item = readGear(id)!;
  const title = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
  const bonuses = item.variant.split('-').map(title).join(' + ');
  return item.weaponType ? title(item.weaponType) + ' · ' + bonuses : bonuses;
}

export function openTestConsole(root: HTMLElement, slot: RosterSlot, create: CreateTestCopy) {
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
      <fieldset class="test-gear">
        <legend>Gear and supplies <span></span></legend>
        <label>Weapon<select name="weapon" aria-describedby="test-weapon"></select></label><p id="test-weapon"></p>
        <label>Armor<select name="armor" aria-describedby="test-armor"></select></label><p id="test-armor"></p>
        <p class="description">Match wave keeps bonuses, affixes and higher tiers. Replaced gear goes into the copy’s bag.</p>
        <label>Supplies<select name="supplies" aria-describedby="test-supplies">
           ${PLAYTEST_SUPPLIES.map((value) => `<option value="${value}">${value === 'keep' ? 'Keep current only' : 'Add ' + value + ' supplies'}</option>`).join('')}
        </select></label>
        <p id="test-supplies" aria-live="polite"></p>
      </fieldset>
      <p class="description">Uses one roster slot. Choose your path and spend refunded points on the copy.</p>
    </form>
    <div class="submenu-bottom">
      <button type="button">Cancel</button>
      <button class="primary" type="submit" form="test-settings">Create test copy</button>
    </div>`;
  dialog.querySelector('strong')!.textContent = slot.shared.character.name;
  dialog.querySelector('button')!.onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  const form = dialog.querySelector('form')!;
  const waveInput = form.querySelector<HTMLInputElement>('[name="wave"]')!;
  const equipment = { ...slot.shared.equipment };
  const supplies = form.querySelector<HTMLSelectElement>('[name="supplies"]')!;
  const supplyChoice = () => PLAYTEST_SUPPLIES[supplies.selectedIndex] ?? 'keep';
  function refreshSupplies() {
    const wave = waveInput.valueAsNumber;
    const choice = supplyChoice();
    const description = form.querySelector('#test-supplies')!;
    if (choice === 'keep' || !isWave(wave)) {
      description.textContent = choice === 'keep' ? 'No items added.' : 'Enter a valid wave.';
      return;
    }
    const { health, resource, elixirs } = playtestItems(wave, choice);
    const potion = readConsumable(health)!;
    const elixir = readConsumable(elixirs[0])!;
    if (elixir.kind !== 'elixir') return;
    description.textContent = `Tier ${potion.tier} · ${PLAYTEST_COUNTS.health} Health Potions (+${potion.amount} HP each), ${PLAYTEST_COUNTS.resource} Resource Potions (+${readConsumable(resource)!.amount} each) and ${PLAYTEST_COUNTS.elixir} of each elixir (+${elixir.amount} for ${elixir.victories} victories).`;
  }
  supplies.onchange = refreshSupplies;
  function refreshGear() {
    refreshSupplies();
    const wave = waveInput.valueAsNumber;
    const valid = isWave(wave);
    form.querySelector('legend span')!.textContent = valid ? '· Tier ' + baseGearTier(wave) : '';
    for (const key of GEAR_SLOTS) {
      const select = form.querySelector<HTMLSelectElement>('select[name="' + key + '"]')!;
      select.disabled = !valid;
      if (!valid) continue;
      const { scaled, current, common } = playtestGearOptions(slot.shared, key, wave);
      const items = [scaled, current, ...common];
      const index = Math.max(0, select.selectedIndex);
      select.replaceChildren(
        new Option('Match wave'),
        new Option('Keep current'),
        ...common.map((id) => new Option(commonLabel(id))),
      );
      select.selectedIndex = index;
      const update = () => {
        const id = items[select.selectedIndex] ?? null;
        equipment[key] = id;
        form.querySelector('#test-' + key)!.textContent = id ? gearLabel(id) : 'Empty';
      };
      select.onchange = update;
      update();
    }
  }
  waveInput.oninput = refreshGear;
  refreshGear();
  form.onsubmit = (event) => {
    event.preventDefault();
    refreshGear();
    const data = new FormData(form);
    dialog.close();
    create(slot, Number(data.get('level')), Number(data.get('wave')), equipment, supplyChoice());
  };
  root.append(dialog);
  dialog.showModal();
}
