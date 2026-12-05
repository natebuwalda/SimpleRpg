import { AFFIX_LABELS } from '../game/affixes';
import { deriveStats } from '../game/character';
import { getCappedCombatStats, OFFENSIVE_ACTIONS } from '../game/combat-actions';
import { adventureCharacter, clampConsumableCaps } from '../game/consumable-effects';
import { attackForLoadout, gearBonuses, getGearActionTiers, readGear, swapGear, type GearId, type GearLoadout, type GearSlot } from '../game/gear';
import type { Checkpoint } from '../game/types';
import { rarityTextMarkup } from './rarity';

type EquippedStats = ReturnType<typeof getCappedCombatStats>;
const title = (word: string) => word[0].toUpperCase() + word.slice(1);

export function initiativeText({ initiativeDice, rawInitiative }: EquippedStats): string {
  return rawInitiative === initiativeDice ? String(rawInitiative) : `${initiativeDice}d10 (raw ${rawInitiative})`;
}

export function gearLabel(id: GearId): string {
  const item = readGear(id)!;
  const bonuses = gearBonuses(item).map(({ key, amount }) => `+${amount} ${title(key)}`).join(', ');
  const actions = item.affixes.map(affix => AFFIX_LABELS[affix]);
  return `Tier ${item.tier} ${title(item.slot)}${item.weaponType ? ` · ${title(item.weaponType)}` : ''} · ${bonuses} · ${title(item.rarity)}${actions.length ? ` · ${actions.join(' · ')}` : ''}`;
}

export function gearDetail(id: GearId): string {
  return rarityTextMarkup(gearLabel(id), readGear(id)!.rarity);
}

export function equipmentSummary(equipment: GearLoadout, gold: string): string {
  return `<div class="equipment-summary"><p>Weapon <strong aria-label="Equipped weapon">${equipment.weapon ? gearDetail(equipment.weapon) : 'None'}</strong></p>
    <p>Armor <strong aria-label="Equipped armor">${equipment.armor ? gearDetail(equipment.armor) : 'None'}</strong></p>
    <p aria-label="Gold balance">Gold ${gold}</p></div>`;
}

const signed = (change: number) => `${change > 0 ? '+' : '−'}${Math.abs(change)}`;

export function equipmentPreview(checkpoint: Checkpoint, draft: GearLoadout): string {
  const proposed = clampConsumableCaps({ ...checkpoint, equipment: draft });
  const currentHero = adventureCharacter(checkpoint);
  const nextHero = adventureCharacter(proposed);
  const current = deriveStats(currentHero);
  const next = deriveStats(nextHero);
  const offense = attackForLoadout(checkpoint.equipment);
  const nextOffense = attackForLoadout(draft);
  const currentPools = getCappedCombatStats(currentHero, offense, current.initiative);
  const nextPools = getCappedCombatStats(nextHero, nextOffense, next.initiative);
  const rows: string[] = [];
  const compare = (label: string, before: number, after: number, dice = false) => {
    if (before === after) return;
    const unit = dice ? 'd10' : '';
    rows.push(`${label} ${before}${unit} → ${after}${unit} (${signed(after - before)}${dice ? ' dice' : ''})`);
  };
  for (const key of ['prowess', 'cunning', 'resistance'] as const) {
    compare(title(key), currentHero.attributes[key], nextHero.attributes[key]);
  }
  if (offense === nextOffense) compare(OFFENSIVE_ACTIONS[offense].label, currentPools.attack, nextPools.attack, true);
  else rows.push(`${OFFENSIVE_ACTIONS[offense].label} ${currentPools.attack}d10 → ${OFFENSIVE_ACTIONS[nextOffense].label} ${nextPools.attack}d10${currentPools.attack === nextPools.attack ? '' : ` (${signed(nextPools.attack - currentPools.attack)} dice)`}`);
  compare('Defense', currentPools.defense, nextPools.defense, true);
  compare('Initiative', currentPools.initiativeDice, nextPools.initiativeDice, true);
  if (currentPools.rawInitiative !== currentPools.initiativeDice || nextPools.rawInitiative !== nextPools.initiativeDice) {
    compare('Raw Initiative', currentPools.rawInitiative, nextPools.rawInitiative);
  }
  const hpChanges = [];
  if (checkpoint.hp !== proposed.hp) hpChanges.push(`${signed(proposed.hp - checkpoint.hp)} current HP`);
  if (current.maxHp !== next.maxHp) hpChanges.push(`${signed(next.maxHp - current.maxHp)} max HP`);
  if (hpChanges.length) rows.push(`Health ${checkpoint.hp}/${current.maxHp} → ${proposed.hp}/${next.maxHp} (${hpChanges.join(', ')})`);
  compare('Resource capacity', current.resourceCapacity, next.resourceCapacity);

  const oldActions = getGearActionTiers(checkpoint.equipment);
  const actions = getGearActionTiers(draft);
  for (const [affix, label] of Object.entries(AFFIX_LABELS)) {
    const key = affix as keyof typeof AFFIX_LABELS;
    const before = oldActions[key], after = actions[key];
    if (before === after) continue;
    rows.push(before === undefined ? `${label} T${after} gained`
      : after === undefined ? `${label} T${before} lost`
        : `${label} T${before} → T${after} (${signed(after - before)} tiers)`);
  }
  return rows.length ? rows.join('\n') : 'No stat or action changes.';
}

export function selectedEquipment(checkpoint: Checkpoint, draft: GearLoadout): string {
  return (['weapon', 'armor'] as const).flatMap(slot => {
    if (draft[slot] === checkpoint.equipment[slot]) return [];
    const item = draft[slot];
    return [`<p>${item ? gearDetail(item) : `${title(slot)} · None`}</p>`];
  }).join('');
}

export function equipmentPicker(checkpoint: Checkpoint, draft: GearLoadout, canChange: boolean): string {
  const { equipment, inventory } = checkpoint;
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
    <div class="selected-equipment" aria-label="Selected equipment" aria-live="polite">${selectedEquipment(checkpoint, draft)}</div>
    <p class="equipment-preview" role="status" aria-label="Equipment preview">${equipmentPreview(checkpoint, draft)}</p>
    <button type="button" data-action="equip" ${swapGear(equipment, inventory, draft) ? '' : 'disabled'}>Apply equipment</button>
    <div aria-label="Inventory"><p>Inventory</p>${items.length ? `<ul>${items.map(({ id }) => `<li>${gearDetail(id)} ×${inventory[id]}</li>`).join('')}</ul>` : '<p>Empty</p>'}</div>
  </fieldset>`;
}
