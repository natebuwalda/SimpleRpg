import { Character } from './character';
import { adventureCharacter } from './consumable-effects';
import { consumableBuyPrice, POTION_KINDS, type ConsumableId } from './consumables';
import { featureRandom } from './dice';
import { baseGearTier, readGear } from './gear';
import { LootRoller, type ChestReward } from './loot';
import { recordSanctuary, revealedSanctuary } from './secret-room';
import type { Checkpoint } from './types';

export type SanctuaryAction = {
  type: 'useSanctuary';
  service: 'hone' | 'knowledge' | 'blessing' | (typeof POTION_KINDS)[number];
};
type Offer = { service: SanctuaryAction['service']; label: string; disabled?: boolean };

function honedWeapon(cp: Checkpoint) {
  const weapon = readGear(cp.equipment.weapon);
  if (!weapon || weapon.slot !== 'weapon') return null;
  const parts = weapon.id.split(':');
  parts[3] = String(weapon.tier + 1);
  return readGear(parts.join(':'));
}

function blessing(cp: Checkpoint) {
  const { maxHp } = new Character(adventureCharacter(cp)).stats;
  const amount = Math.ceil(maxHp / 2);
  const hp = cp.hp + amount;
  const excess = hp - maxHp;
  return { amount, hp, excess };
}

function potionOffer(cp: Checkpoint, kind: (typeof POTION_KINDS)[number]) {
  const tier = baseGearTier(cp.wave) + 1;
  const item: ConsumableId = `${kind}:rare:${tier}`;
  return { item, price: consumableBuyPrice(item), tier };
}

export function sanctuaryOffers(cp: Checkpoint): Offer[] {
  const room = revealedSanctuary(cp);
  if (
    !room ||
    cp.sanctuarySearch?.opened ||
    Math.abs(room.center.x - cp.position.x) + Math.abs(room.center.y - cp.position.y) > 1
  )
    return [];
  switch (cp.character.classId) {
    case 'warrior': {
      const weapon = honedWeapon(cp);
      return [
        {
          service: 'hone',
          label: weapon
            ? 'Hone weapon to Tier ' + weapon.tier
            : cp.equipment.weapon
              ? 'Weapon already at maximum tier'
              : 'Equip a weapon to Hone',
          disabled: !weapon,
        },
      ];
    }
    case 'wizard':
      return [
        { service: 'knowledge', label: 'Forbidden Knowledge · Tier ' + baseGearTier(cp.wave) + ' Epic gear' },
      ];
    case 'cleric': {
      const { amount, hp } = blessing(cp);
      return [
        {
          service: 'blessing',
          label: 'Blessing · +' + amount + ' Health (can exceed maximum)',
          disabled: !Number.isSafeInteger(hp),
        },
      ];
    }
    case 'rogue':
      return POTION_KINDS.map((service) => {
        const { item, tier, price } = potionOffer(cp, service);
        return {
          service,
          label:
            'Tier ' +
            tier +
            ' Rare ' +
            (service === 'health-potion' ? 'Health' : 'Resource') +
            ' Potion · ' +
            price +
            ' gold',
          disabled: BigInt(cp.gold) < BigInt(price) || !Number.isSafeInteger((cp.consumables[item] ?? 0) + 1),
        };
      });
  }
}

type ServiceResult = { checkpoint: Checkpoint; service: string; reward: ChestReward | null };
export function useSanctuary(cp: Checkpoint, { service }: SanctuaryAction): ServiceResult | null {
  if (!sanctuaryOffers(cp).some((offer) => offer.service === service && !offer.disabled)) return null;
  const used = recordSanctuary(cp, { ...cp.sanctuarySearch!, opened: true });
  switch (service) {
    case 'hone': {
      const weapon = honedWeapon(cp)!;
      return {
        checkpoint: { ...used, equipment: { ...cp.equipment, weapon: weapon.id } },
        service: 'Weapon honed to Tier ' + weapon.tier + '.',
        reward: null,
      };
    }
    case 'knowledge': {
      const loot = new LootRoller(cp.wave, featureRandom(cp.world.sanctuary!.seed ^ 0x517cc1b7));
      const item = loot.forbiddenKnowledge();
      const count = (cp.inventory[item] ?? 0) + 1;
      if (!Number.isSafeInteger(count)) return null;
      return {
        checkpoint: { ...used, inventory: { ...cp.inventory, [item]: count } },
        service: 'Forbidden Knowledge',
        reward: { kind: 'gear', item },
      };
    }
    case 'blessing': {
      const { amount, hp, excess } = blessing(cp);
      return {
        checkpoint: { ...used, hp, ...(excess > 0 && { blessing: excess }) },
        service:
          'Blessing restored ' + amount + ' Health.' + (excess > 0 ? ' ' + excess + ' above maximum.' : ''),
        reward: null,
      };
    }
    case 'health-potion':
    case 'resource-potion': {
      const { item, price } = potionOffer(cp, service);
      const gold = (BigInt(cp.gold) - BigInt(price)).toString();
      return {
        checkpoint: {
          ...used,
          gold,
          consumables: { ...cp.consumables, [item]: (cp.consumables[item] ?? 0) + 1 },
        },
        service: 'Alchemist · Paid ' + price + ' gold.',
        reward: { kind: 'consumable', item },
      };
    }
  }
}
