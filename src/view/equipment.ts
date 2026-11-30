import { AFFIX_LABELS } from '../game/affixes';
import { deriveStats, type Character } from '../game/character';
import { getCappedCombatStats, OFFENSIVE_ACTIONS, offenseFor } from '../game/combat-actions';
import { gearBonuses, getGearActionTiers, readGear, swapGear, withGear, type GearId, type GearInventory, type GearLoadout, type GearSlot } from '../game/gear';

type EquippedStats = ReturnType<typeof getCappedCombatStats>;
const title = (word: string) => word[0].toUpperCase() + word.slice(1);

export function initiativeText({ initiativeDice, rawInitiative }: EquippedStats): string {
  return rawInitiative === initiativeDice ? String(rawInitiative) : `${initiativeDice}d10 (raw ${rawInitiative})`;
}

export function gearLabel(id: GearId): string {
  const item = readGear(id)!;
  const bonuses = gearBonuses(item).map(({ key, amount }) => `+${amount} ${title(key)}`).join(', ');
  const actions = item.affixes.map(affix => AFFIX_LABELS[affix]);
  return `Tier ${item.tier} ${title(item.slot)} · ${bonuses} · ${title(item.rarity)}${actions.length ? ` · ${actions.join(' · ')}` : ''}`;
}

export function equipmentSummary(equipment: GearLoadout, gold: string): string {
  return `<div class="equipment-summary"><p>Weapon <strong aria-label="Equipped weapon">${equipment.weapon ? gearLabel(equipment.weapon) : 'None'}</strong></p>
    <p>Armor <strong aria-label="Equipped armor">${equipment.armor ? gearLabel(equipment.armor) : 'None'}</strong></p>
    <p aria-label="Gold balance">Gold ${gold}</p></div>`;
}

export function equipmentPreview(character: Character, loadout: GearLoadout): string {
  const hero = withGear(character, loadout);
  const derived = deriveStats(hero);
  const offense = offenseFor(hero.classId);
  const stats = getCappedCombatStats(hero, offense, derived.initiative);
  const initiative = stats.rawInitiative === stats.initiativeDice ? `${stats.initiativeDice}d10` : initiativeText(stats);
  const { prowess, cunning, resistance } = hero.attributes;
  const actions = Object.entries(getGearActionTiers(loadout)).map(([affix, tier]) => `${title(affix)} T${tier}`);
  return `Prowess ${prowess} · Cunning ${cunning} · Resistance ${resistance} · ${OFFENSIVE_ACTIONS[offense].label} ${stats.attack}d10 · Defense ${stats.defense}d10 · Initiative ${initiative} · Max Health ${derived.maxHp} · Resource capacity ${derived.resourceCapacity}${actions.length ? ` · ${actions.join(', ')}` : ''}`;
}

export function equipmentPicker(character: Character, equipment: GearLoadout, inventory: GearInventory, draft: GearLoadout, canChange: boolean): string {
  const select = (slot: GearSlot) => {
    const equipped = equipment[slot];
    const options = Object.keys(inventory).map(readGear).filter(item => item?.slot === slot && item.id !== equipped);
    const option = (id: GearId, label: string) => `<option value="${id}" ${draft[slot] === id ? 'selected' : ''}>${label}</option>`;
    return `<label>${slot === 'weapon' ? 'Weapon setup' : 'Armor'}<select data-equipment-slot="${slot}">
      <option value="" ${draft[slot] === null ? 'selected' : ''}>None</option>
      ${equipped ? option(equipped, `${gearLabel(equipped)} · Equipped`) : ''}
      ${options.map(item => option(item!.id, `${gearLabel(item!.id)} · ×${inventory[item!.id]}`)).join('')}</select></label>`;
  };
  const items = Object.keys(inventory).map(readGear).filter(item => item !== null);
  return `<fieldset class="equipment-picker" data-equipment-picker ${canChange ? '' : 'disabled data-unavailable'}>
    <legend>Equipment</legend>${select('weapon')}${select('armor')}
    <p role="status" aria-label="Equipment preview">${equipmentPreview(character, draft)}</p>
    <button type="button" data-action="equip" ${swapGear(equipment, inventory, draft) ? '' : 'disabled'}>Apply equipment</button>
    <div aria-label="Inventory"><p>Inventory</p>${items.length ? `<ul>${items.map(({ id }) => `<li>${gearLabel(id)} ×${inventory[id]}</li>`).join('')}</ul>` : '<p>Empty</p>'}</div>
  </fieldset>`;
}
