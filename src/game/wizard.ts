import { Character, type CharacterData } from './character';
import { adventureCharacter } from './consumable-effects';
import { getNukeDamage } from './combat-actions';
import { isWizardPath } from './specialization';
import { study, studyReason } from './class-combat';
import { emptyPreparations, savedSlots, studySlots } from './preparation';
import {
  armyCost,
  isNecromancer,
  isUndead,
  muster,
  raiseGroup,
  raiseReason,
  resizeGroup,
  saveArmy,
  UNDEAD,
} from './undead';
import type { BattleClassAction, Checkpoint, MapPreparation } from './types';
import type { RandomSource } from './dice';

type Wizard = Extract<BattleClassAction, { kind: 'nuke' }>;
// Checkpoints store total unspent Mana. Only combat and menu projections subtract reservations.
export function wizardLoadout(
  hero: CharacterData,
  maxResources: number,
  { currentResources, army, preparations }: Pick<Checkpoint, 'currentResources' | 'army' | 'preparations'>,
  rng: RandomSource,
): Wizard {
  const path = isWizardPath(hero.specialization) ? hero.specialization : undefined;
  const damage = getNukeDamage(hero);
  const slots = emptyPreparations();
  let free = Math.min(currentResources ?? maxResources, maxResources);
  let budget = Math.min(free, damage);
  const host = path === 'necromancer' ? muster(army ?? [], hero, budget, rng) : undefined;
  if (host) {
    for (const group of host.groups) slots[group.kind] = group.units.length * UNDEAD[group.kind].cost;
    free -= armyCost(host);
    budget -= armyCost(host);
  }
  for (const key of studySlots(path)) {
    if (isUndead(key)) continue;
    slots[key] = Math.min(budget, preparations?.[key] ?? 0);
    budget -= slots[key];
    free -= slots[key];
  }
  return {
    kind: 'nuke',
    path,
    damage,
    concentration: 1,
    slots,
    currentResources: free,
    maxResources,
    ...(host && { host }),
  };
}

// Initiative is rolled when entering combat. The map only needs servant Health.
const mapRoll = () => 0;
export function mapWizard(checkpoint: Checkpoint) {
  const hero = adventureCharacter(checkpoint);
  const stats = new Character(hero).stats;
  const action = wizardLoadout(hero, stats.resourceCapacity, checkpoint, mapRoll);
  return { hero, action, initiative: stats.initiative };
}
export function prepareMagic(
  checkpoint: Checkpoint,
  { slot, amount, raise }: MapPreparation,
): Checkpoint | null {
  if (checkpoint.character.classId !== 'wizard') return null;
  const { hero, action } = mapWizard(checkpoint);
  let slots = action.slots;
  if (raise) {
    if (!isNecromancer(action) || !isUndead(slot) || raiseReason(action, slot)) return null;
    raiseGroup(action, slot, hero, mapRoll);
  } else {
    if (studyReason(action, slot, action.currentResources, amount)) return null;
    slots = study(action, slot, amount).action.slots;
    if (isNecromancer(action) && isUndead(slot)) resizeGroup(action.host, slot, slots[slot]);
  }
  return {
    ...checkpoint,
    preparations: savedSlots(slots),
    ...(action.host && { army: saveArmy(action.host) }),
  };
}
