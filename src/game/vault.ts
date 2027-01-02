import type { RosterSave, RosterSlot, Vault } from './roster';
import { CURRENT_ROSTER_VERSION } from './save-keys';

export function emptyVault(): Vault {
  return { gold: '0', inventory: {}, consumables: {}, materials: {}, ownedKitTiers: [1] };
}

export function emptyRoster(): RosterSave {
  return { version: CURRENT_ROSTER_VERSION, slots: [], vault: emptyVault() };
}

export function possessions({ gold, inventory, consumables, materials, ownedKitTiers }: Vault): Vault {
  return { gold, inventory, consumables, materials, ownedKitTiers };
}

// Existing game rules work on the active hero's view of the Vault. Only the
// roster owns the stored quantities. Test characters have private supplies.
export function storedRoster({ version, slots, vault }: RosterSave) {
  return {
    version,
    vault,
    slots: slots.map((slot) => {
      if (slot.playtest) return slot;
      const { character, progression, equipment, equippedKitTier } = slot.shared;
      return { ...slot, shared: { character, progression, equipment, equippedKitTier } };
    }),
  };
}

export function poolVault(sources: Vault[]): Vault | null {
  const vault = emptyVault();
  for (const source of sources) {
    vault.gold = String(BigInt(vault.gold) + BigInt(source.gold));
    for (const tier of source.ownedKitTiers)
      if (!vault.ownedKitTiers.includes(tier)) vault.ownedKitTiers.push(tier);
    for (const key of ['inventory', 'consumables', 'materials'] as const) {
      const bag: Record<string, number | undefined> = vault[key];
      for (const [id, count] of Object.entries(source[key])) {
        if (count === undefined) return null;
        const total = (bag[id] ?? 0) + count;
        if (!Number.isSafeInteger(total)) return null;
        bag[id] = total;
      }
    }
  }
  return vault;
}

export function returnEquipment(vault: Vault, slot: RosterSlot) {
  const gear = emptyVault();
  for (const id of Object.values(slot.shared.equipment)) if (id) gear.inventory[id] = 1;
  return poolVault([vault, gear]);
}

// Invalidate other open tabs only when the shared balances actually changed.
export function applyVault(roster: RosterSave, vault: Vault, changedId?: string): RosterSave | null {
  const changed = JSON.stringify(possessions(roster.vault)) !== JSON.stringify(possessions(vault));
  const slots: RosterSlot[] = [];
  for (const slot of roster.slots) {
    if (slot.playtest) {
      slots.push(slot);
      continue;
    }
    const revision = slot.revision + Number(changed && slot.id !== changedId);
    if (!Number.isSafeInteger(revision)) return null;
    slots.push({ ...slot, revision, shared: { ...slot.shared, ...vault } });
  }
  return { ...roster, vault, slots };
}
