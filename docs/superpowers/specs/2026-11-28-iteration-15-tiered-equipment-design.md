# Iteration 15 Tiered Equipment

Give each class several ways to adjust its build between fights. Use a deterministic catalog so playtests can compare the effects of gear against the same XP curve and slime encounters.

## Catalog

Each character has one weapon setup slot and one armor slot. Either slot can be empty. Every class can equip every item. Each tier unlocks its entire catalog for that character for free, and earlier tiers stay available. The items use tier-and-slot names and grant only positive stat bonuses.

| Tier | Unlock | Slot | Item | Effect |
|---|---|---|---|---|
| 1 | Start | Weapon | Tier 1 Weapon 1 | +1 Attack |
| 1 | Start | Weapon | Tier 1 Weapon 2 | +1 Defense |
| 1 | Start | Armor | Tier 1 Armor 1 | +1 Initiative |
| 1 | Start | Armor | Tier 1 Armor 2 | +1 Defense |
| 2 | Reach wave 4 | Weapon | Tier 2 Weapon 1 | +2 Initiative |
| 2 | Reach wave 4 | Weapon | Tier 2 Weapon 2 | +1 Attack, +1 Initiative |
| 2 | Reach wave 4 | Armor | Tier 2 Armor 1 | +2 max HP |
| 2 | Reach wave 4 | Armor | Tier 2 Armor 2 | +1 Defense, +1 Initiative |
| 3 | Reach wave 8 | Weapon | Tier 3 Weapon 1 | +2 Attack |
| 3 | Reach wave 8 | Weapon | Tier 3 Weapon 2 | +2 Defense |
| 3 | Reach wave 8 | Armor | Tier 3 Armor 1 | +2 Initiative, +1 max HP |
| 3 | Reach wave 8 | Armor | Tier 3 Armor 2 | +2 Defense, +1 max HP |

## Combat and exploration

- Add both items’ bonuses to derived combat stats after character advancement. Attack affects the class’s standard Melee or Magic roll. Defense affects the hero’s defense rolls. Initiative modifies both the opening roll and the raw Initiative tiebreaker. Max HP affects the Health cap and normal recovery. Keep existing Momentum, Shield, Nuke, Heal, Smite, Exploit, Execute, and Resource formulas. Existing combat modifiers then use the gear-adjusted pools where relevant.
- Keep the existing dice ceiling for actual rolls. The adjusted raw Initiative score still breaks ties even when the dice ceiling limits the roll.
- Start with empty slots and offer Tier 1 from the Character sheet as soon as the adventure begins. Offer Equip and Unequip during exploration, including while slimes remain. Show each item’s bonuses beside its name. Show the equipped items, tier availability, unlock waves, and the resulting Attack, Defense, Initiative, and max HP before committing a swap. Roster details show the saved equipment. A swap never heals the character. If removing a max HP bonus brings the cap below current HP, reduce current HP to the new maximum.
- When Find successfully starts wave 4 or 8, unlock the tier alongside the new wave and placements. Each character keeps their highest unlocked tier and equipped gear through reload, Resume, and Restart. Restart goes back to wave 1 at full gear-adjusted Health.

## Saved adventures

- Store the highest unlocked tier and stable equipped item IDs in the character’s adventure checkpoint. Save swaps through the existing locked roster transaction with its revision check. Apply a swap only after a successful write. Validate slot, item, tier, and gear-adjusted Health on load. Normal movement and victory saves preserve the saved loadout and tier.
- Use roster v14 and checkpoint v13. Upgrade supported earlier rosters with empty slots and unlock tiers based on their saved wave. Keep their XP curve, character investments, Resources, and adventure progress. A save that Restarted before this release can establish eligibility from its current saved wave. Keep production and acceptance storage isolated.

## Approaches considered

Offer a fixed, shared catalog with positive bonuses. Each slot gives players a choice about which part of their build to improve. Some higher-tier items will supersede earlier items with similar bonuses. Positive bonuses keep the first catalog and its stat calculations simple. Random drops, prices, and Resource-altering items would introduce separate variables into the combat experiment.

## Acceptance

- Equip, preview, swap, and unequip both slots on a phone. Check that the names and displayed bonuses match the catalog and that combined bonuses match the character sheet and battle behavior. Test the HP cap when removing bonus gear, swapping without healing, the Initiative tiebreaker, and a Warrior equipping Tier 3 Armor 1.
- Verify all four items unlock together at waves 4 and 8, equipment is available to every class, earlier tiers stay selectable, and a different roster slot keeps its own unlocks. Test reload and Restart with unlocked high-tier gear.
- Verify v13 migration, save isolation, invalid gear and tier recovery, failed-write retry, and stale-tab protection. Confirm that XP, wave rewards, and class actions still follow their existing rules.
