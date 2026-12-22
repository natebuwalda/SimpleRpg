import { Character } from '../game/character';
import { AFFIX_LABELS } from '../game/affixes';
import { OFFENSIVE_ACTIONS } from '../game/combat-actions';
import { adventureCharacter, clampConsumableCaps } from '../game/consumable-effects';
import { Equipment, gearBonuses, readGear, type GearId, type GearLoadout, type GearSlot } from '../game/gear';
import type { Checkpoint } from '../game/types';
import { rarityFrameClass, rarityTextMarkup } from './rarity';
import { itemArtIcon } from './ui-art';

type EquippedStats = ReturnType<Character['combatStats']>;
const title = (word: string) => word[0].toUpperCase() + word.slice(1);

export function initiativeText({ initiativeDice, rawInitiative }: EquippedStats): string {
  return rawInitiative === initiativeDice
    ? String(rawInitiative)
    : `${initiativeDice}d10 (raw ${rawInitiative})`;
}

export function gearLabel(id: GearId): string {
  const item = readGear(id)!;
  const bonuses = gearBonuses(item)
    .map(({ key, amount }) => `+${amount} ${title(key)}`)
    .join(', ');
  const actions = item.affixes.map((affix) => AFFIX_LABELS[affix]);
  return `Tier ${item.tier} ${title(item.slot)}${item.weaponType ? ` · ${title(item.weaponType)}` : ''} · ${bonuses} · ${title(item.rarity)}${actions.length ? ` · ${actions.join(' · ')}` : ''}`;
}

export function gearDetail(id: GearId): string {
  const { slot, rarity } = readGear(id)!;
  return `<span class="${rarityFrameClass(rarity)}">${itemArtIcon(slot)}${rarityTextMarkup(gearLabel(id), rarity)}</span>`;
}

export function equipmentSummary(equipment: GearLoadout, gold: string): string {
  return `<div class="equipment-summary"><p>Weapon <strong aria-label="Equipped weapon">${equipment.weapon ? gearDetail(equipment.weapon) : 'None'}</strong></p>
    <p>Armor <strong aria-label="Equipped armor">${equipment.armor ? gearDetail(equipment.armor) : 'None'}</strong></p>
    <p aria-label="Gold balance">Gold ${gold}</p></div>`;
}

const signed = (change: number) => `${change > 0 ? '+' : '−'}${Math.abs(change)}`;

type StatChange = {
  label: string;
  before: string;
  after: string;
  changed: boolean;
  delta?: string;
  nextLabel?: string;
};
export class EquipmentComparison {
  readonly stats: readonly StatChange[];
  readonly actions: readonly { label: string; before: number | null; after: number | null }[];
  constructor(
    private readonly checkpoint: Checkpoint,
    private readonly draft: GearLoadout,
  ) {
    const proposed = clampConsumableCaps({ ...checkpoint, equipment: draft });
    const currentHero = adventureCharacter(checkpoint);
    const nextHero = adventureCharacter(proposed);
    const currentCharacter = new Character(currentHero);
    const current = currentCharacter.stats;
    const nextCharacter = new Character(nextHero);
    const next = nextCharacter.stats;
    const equipped = new Equipment(checkpoint.equipment);
    const candidate = new Equipment(draft);
    const offense = equipped.offense;
    const nextOffense = candidate.offense;
    const currentPools = currentCharacter.combatStats(offense);
    const nextPools = nextCharacter.combatStats(nextOffense);
    const stats: StatChange[] = [];
    const compare = (label: string, before: number, after: number, unit = '', nextLabel = label) => {
      stats.push({
        label,
        before: `${before}${unit}`,
        after: `${after}${unit}`,
        changed: before !== after || label !== nextLabel,
        delta: before === after ? undefined : `${signed(after - before)}${unit ? ' dice' : ''}`,
        nextLabel,
      });
    };
    for (const key of ['prowess', 'cunning', 'resistance'] as const) {
      compare(title(key), currentHero.attributes[key], nextHero.attributes[key]);
    }
    compare(
      OFFENSIVE_ACTIONS[offense].label,
      currentPools.attack,
      nextPools.attack,
      'd10',
      OFFENSIVE_ACTIONS[nextOffense].label,
    );
    compare('Defense', currentPools.defense, nextPools.defense, 'd10');
    compare('Initiative', currentPools.initiativeDice, nextPools.initiativeDice, 'd10');
    if (
      currentPools.rawInitiative !== currentPools.initiativeDice ||
      nextPools.rawInitiative !== nextPools.initiativeDice
    ) {
      compare('Raw Initiative', currentPools.rawInitiative, nextPools.rawInitiative);
    }
    const hpChanges = [];
    if (checkpoint.hp !== proposed.hp)
      hpChanges.push(`${signed(proposed.hp - checkpoint.hp)} current Health`);
    if (current.maxHp !== next.maxHp) hpChanges.push(`${signed(next.maxHp - current.maxHp)} max Health`);
    stats.push({
      label: 'Health',
      before: `${checkpoint.hp}/${current.maxHp}`,
      after: `${proposed.hp}/${next.maxHp}`,
      changed: !!hpChanges.length,
      delta: hpChanges.join(', '),
    });
    compare('Resource capacity', current.resourceCapacity, next.resourceCapacity);
    if (checkpoint.currentResources !== undefined && proposed.currentResources !== undefined) {
      compare('Current Resources', checkpoint.currentResources, proposed.currentResources);
    }
    if (checkpoint.warriorCharge || proposed.warriorCharge) {
      compare('Banked Resources', checkpoint.warriorCharge, proposed.warriorCharge);
    }

    const oldActions = equipped.actionTiers;
    const nextActions = candidate.actionTiers;
    const actions = Object.entries(AFFIX_LABELS).flatMap(([affix, label]) => {
      const key = affix as keyof typeof AFFIX_LABELS;
      const before = oldActions[key] ?? null,
        after = nextActions[key] ?? null;
      return before === after ? [] : [{ label, before, after }];
    });
    this.stats = stats;
    this.actions = actions;
  }

  preview(): string {
    const { stats, actions } = this;
    const rows = actions.map(({ label, before, after }) =>
      before === null
        ? `${label} T${after} gained`
        : after === null
          ? `${label} T${before} lost`
          : `${label} T${before} → T${after} (${signed(after - before)} tiers)`,
    );
    const changedStats = stats.filter((stat) => stat.changed);
    const reducesCap = ({ label, delta }: StatChange) =>
      ['Health', 'Resource capacity', 'Current Resources', 'Banked Resources'].includes(label) &&
      !!delta?.startsWith('−');
    changedStats.sort((a, b) => Number(reducesCap(b)) - Number(reducesCap(a)));
    for (const { label, before, after, delta, nextLabel } of changedStats) {
      rows.push(
        `${label} ${before} → ${nextLabel && label !== nextLabel ? `${nextLabel} ` : ''}${after}${delta ? ` (${delta})` : ''}`,
      );
    }
    return rows.length ? rows.join('\n') : 'No stat or action changes.';
  }

  statsHtml(): string {
    return this.stats
      .map(
        ({ label, before, after, nextLabel, changed }) =>
          `<li>${label} ${before}${changed ? ` → ${nextLabel && label !== nextLabel ? `${nextLabel} ` : ''}${after}` : ''}</li>`,
      )
      .join('');
  }

  selectionHtml(): string {
    const { checkpoint, draft } = this;
    return (['weapon', 'armor'] as const)
      .flatMap((slot) => {
        if (draft[slot] === checkpoint.equipment[slot]) return [];
        const item = draft[slot];
        return [`<p>${item ? gearDetail(item) : `${title(slot)} · None`}</p>`];
      })
      .join('');
  }

  pickerHtml(canChange: boolean): string {
    const { checkpoint, draft } = this;
    const { equipment, inventory } = checkpoint;
    const select = (slot: GearSlot) => {
      const equipped = equipment[slot];
      const options = Object.keys(inventory)
        .map(readGear)
        .filter((item) => item?.slot === slot && item.id !== equipped);
      const option = (id: GearId, label: string) =>
        `<option value="${id}" ${draft[slot] === id ? 'selected' : ''}>${label}</option>`;
      return `<label>${slot === 'weapon' ? 'Weapon setup' : 'Armor'}<select data-equipment-slot="${slot}">
      <option value="" ${draft[slot] === null ? 'selected' : ''}>None</option>
      ${equipped ? option(equipped, `${gearLabel(equipped)} · Equipped`) : ''}
      ${options.map((item) => option(item!.id, `${gearLabel(item!.id)} · ×${inventory[item!.id]}`)).join('')}</select></label>`;
    };
    const items = Object.keys(inventory)
      .map(readGear)
      .filter((item) => item !== null);

    return `<fieldset class="equipment-picker" data-equipment-picker ${canChange ? '' : 'disabled data-unavailable'}>
    <legend>Equipment</legend>${select('weapon')}${select('armor')}
    <div class="selected-equipment" aria-label="Selected equipment" aria-live="polite">${this.selectionHtml()}</div>
    <p class="equipment-preview" role="status" aria-label="Equipment preview">${this.preview()}</p>
    <details class="equipment-stats"><summary>Effective stats</summary><ul>${this.statsHtml()}</ul></details>
    <button type="button" data-action="equip" ${new Equipment(equipment).swap(inventory, draft) ? '' : 'disabled'}>Apply equipment</button>
    <div aria-label="Inventory"><p>Inventory</p>${items.length ? `<ul>${items.map(({ id }) => `<li>${gearDetail(id)} ×${inventory[id]}</li>`).join('')}</ul>` : '<p>Empty</p>'}</div>
  </fieldset>`;
  }
}
