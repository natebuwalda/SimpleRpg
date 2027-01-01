import { readConsumable, type ConsumableId, type ConsumableInventory } from './consumables';
import { rollPool, type RandomSource } from './dice';
import type { Opponent } from './opponents';
import type { CharacterData, TurnRolls } from './types';

function randomItem(bag: ConsumableInventory, rng: RandomSource) {
  const entries = Object.entries(bag);
  const total = entries.reduce((sum, [, count]) => sum + (count ?? 0), 0);
  if (!total) return;
  let pick = rng() * total;
  for (const [id, count] of entries) {
    pick -= count ?? 0;
    if (pick < 0) return readConsumable(id)?.id;
  }
  return undefined;
}

export function pickpocket(hero: CharacterData, tier: number, bag: ConsumableInventory, rng: RandomSource) {
  const roll = rollPool(hero.attributes.cunning + hero.skills.detection, rng);
  const item = roll.successes < tier ? randomItem(bag, rng) : undefined;
  return { kind: 'pickpocket' as const, roll, tier, item };
}

export function usePlunder(lord: Opponent, id: ConsumableId, rolls: TurnRolls[number][]) {
  const item = readConsumable(id)!;
  lord.bossEffects.loot = undefined;
  let amount = item.amount;
  if (item.kind === 'health-potion') {
    amount = Math.min(amount, lord.enemy.stats.maxHp - lord.hp);
    lord.hp += amount;
  } else if (item.kind === 'elixir') {
    if (item.attribute === 'prowess') lord.bossEffects.banditAttack += amount;
    if (item.attribute === 'resistance') lord.bossEffects.banditDefense += amount;
    if (item.attribute === 'cunning')
      lord.initiative = { ...lord.initiative, successes: lord.initiative.successes + amount };
  }
  rolls.push({ kind: 'banditUse', item: id, amount });
  return item.kind === 'resource-potion';
}
