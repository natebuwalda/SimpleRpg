import type { Character } from '../game/character';
import { OFFENSIVE_ACTIONS, offenseFor } from '../game/combat-actions';
import { EQUIPMENT_CATALOG, EQUIPMENT_UNLOCK_WAVE, getEquippedCombatStats, type EquipmentSlot, type EquipmentState, type Loadout } from '../game/equipment';

type EquippedStats = ReturnType<typeof getEquippedCombatStats>;
const slots = { weapon: 'Weapon setup', armor: 'Armor' } as const;
const statLabels = { attack: 'Attack', defense: 'Defense', initiative: 'Initiative' } as const;

export function initiativeText({ initiativeDice, rawInitiative }: EquippedStats): string {
  return rawInitiative === initiativeDice ? String(rawInitiative) : `${initiativeDice}d10 (raw ${rawInitiative})`;
}

export function equipmentSummary(equipment: EquipmentState): string {
  return `<div class="equipment-summary"><p>Weapon <strong aria-label="Equipped weapon">${equipment.weapon ? EQUIPMENT_CATALOG[equipment.weapon].label : 'None'}</strong></p>
    <p>Armor <strong aria-label="Equipped armor">${equipment.armor ? EQUIPMENT_CATALOG[equipment.armor].label : 'None'}</strong></p>
    <p aria-label="Unlocked equipment tier">Tier ${equipment.unlockedTier} unlocked</p></div>`;
}

export function equipmentPreview(character: Character, loadout: Loadout): string {
  const stats = getEquippedCombatStats(character, loadout);
  const initiative = stats.rawInitiative === stats.initiativeDice ? `${stats.initiativeDice}d10` : initiativeText(stats);
  return `${OFFENSIVE_ACTIONS[offenseFor(character.classId)].label} ${stats.attack}d10 · Defense ${stats.defense}d10 · Initiative ${initiative}`;
}

export function loadoutChanged(saved: Loadout, draft: Loadout): boolean {
  return saved.weapon !== draft.weapon || saved.armor !== draft.armor;
}

export function equipmentPicker(character: Character, equipment: EquipmentState, draft: Loadout, canChange: boolean): string {
  const select = (slot: EquipmentSlot) => `<label>${slots[slot]}<select data-equipment-slot="${slot}">
    <option value="" ${draft[slot] === null ? 'selected' : ''}>None</option>
    ${Object.entries(EQUIPMENT_CATALOG).filter(([, item]) => item.slot === slot).map(([id, item]) => {
      const locked = item.tier > equipment.unlockedTier;
      const bonuses = Object.entries(item.bonuses).map(([key, amount]) => `+${amount} ${statLabels[key as keyof typeof statLabels]}`).join(', ');
      return `<option value="${id}" ${locked ? 'disabled' : ''} ${draft[slot] === id ? 'selected' : ''}>
        ${item.label} · ${bonuses}${locked ? ` · Wave ${EQUIPMENT_UNLOCK_WAVE[item.tier]}` : ''}</option>`;
    }).join('')}</select></label>`;
  return `<fieldset class="equipment-picker" data-equipment-picker ${canChange ? '' : 'disabled data-unavailable'}>
    <legend>Equipment</legend>${select('weapon')}${select('armor')}
    <p role="status" aria-label="Equipment preview">${equipmentPreview(character, draft)}</p>
    <button type="button" data-action="equip" ${loadoutChanged(equipment, draft) ? '' : 'disabled'}>Apply equipment</button>
  </fieldset>`;
}
