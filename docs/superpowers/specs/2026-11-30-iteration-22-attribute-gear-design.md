# Iteration 22 attribute gear and encounter rewards

Give gear a distinct role in character growth. Character creation establishes base Attributes, level-up points improve Skills, and the gear a player finds determines which Attributes they can raise during a run.

## Advancement and gear

Keep creation budgets and the cumulative XP curve. Every new level still grants one point. Players can spend it on Combat, Subterfuge, or Lore. Refund any points previously spent on Attributes as unspent Skill points. Keep the character’s base Attributes, invested Skills, level, and XP.

Each character has one weapon slot and one armor slot. Either slot can carry a single-Attribute item or one of the three hybrids.

| Item variant | Attribute bonuses at tier T |
|---|---|
| Prowess | +2 × T Prowess |
| Cunning | +2 × T Cunning |
| Resistance | +2 × T Resistance |
| Prowess / Cunning | +T to each |
| Prowess / Resistance | +T to each |
| Cunning / Resistance | +T to each |

Start each slot at Tier 1. Warriors and Wizards equip Prowess / Resistance, Rogues equip Prowess / Cunning, and Clerics equip Cunning / Resistance. Gear bonuses add to the character’s Attributes for all derived statistics and class actions. Remove the wave-based unlocks and the old catalog’s direct bonuses.

## Victory rewards

Each defeated monster awards the usual XP and a random whole amount of gold from 1 through **monster threat × wave**, inclusive. Gold starts at zero and is displayed as a balance.

Roll independently for gear on each victory. A successful 50% drop roll awards one item. Pick the slot with equal odds and pick one of the six Attribute variants with equal odds. The base tier is the current wave divided by four, rounded up. For a dropped item, roll a 25% chance to raise it by one tier. Only after that succeeds, roll a 5% chance to raise it by one more. A Wave 1 victory can therefore yield Tier 3 at a rate of 0.625% per victory. The formula continues beyond Tier 3 when waves warrant it.

Show the gold gained and any gear earned on the victory screen. Save the reward, XP, and defeated encounter together. A failed save retains the already rolled result for retry. If several victories are waiting to be saved, save each reward once with its encounter. Reload after a successful save preserves the rewards. Running away and defeat award no loot.

## Using found gear

Store drops in the character’s inventory. The character sheet shows owned items with their slot, tier, and Attribute bonuses. Group identical pieces so duplicate drops remain visible without repeating rows. Players can swap gear during exploration. A newly equipped item comes from the inventory, and the previous item returns to it. Drops remain in the inventory until the player chooses to equip them.

Update derived statistics immediately when equipment changes. Keep current Health and carried Resources at their current amounts unless the new maximum is lower. Use base Attributes and invested Skills when checking whether a Skill increase is legal. Apply the existing dice caps to the equipped roll, so equipping gear cannot make an otherwise legal Skill investment invalid. Victory and Restart restore Health using the equipped build, and Restart follows each class’s existing Resource rules.

## Existing adventures

Use separate v19 production and acceptance roster keys and carry forward readable v18, v17, and v16 rosters. Preserve the same first-present-key rule and save lock. Keep the source bytes after migration.

Convert each equipped legacy piece to its class’s starter hybrid in the same slot and at that piece’s tier. Fill an empty legacy slot with a Tier 1 starter item. Existing roster slots start with zero gold and an empty unequipped inventory. The previous catalog unlock did not represent ownership of unequipped gear. Refund previously invested Attribute points, keep maps and encounter progress, and clamp existing Health and any carried Resources to their new maxima. Restart retains equipped items, inventory, gold, Skill investments, and XP.

## Scope and approaches

Award gear through normal encounters first. This exercises loot persistence, item comparison, and the power curve using the combat loop already in the game. A chest-only reward system would test exploration first and leave encounter progression and gear acquisition as separate work. Shops, chests, consumables, crafting, and spending gold remain later features.

## Acceptance

- Create one character of each class and verify both Tier 1 pieces and their effects. Level up and verify that only Skills can be raised.
- Force the no-drop, base tier, +1, and +2 paths. Check base tiers at Waves 1, 4, 5, 8, 9, and 13 and check both endpoints of the gold range.
- Equip and swap found gear, including duplicates and items above the former tier cap. Verify the gear changes actual rolls, derived stats, and class effects. Swapping gear cannot refill Health or carried Resources.
- Verify rewards survive reload and Restart. Simulate save failure and concurrent writes to confirm no duplicate or rerolled reward. Check that Run and defeat award neither gear nor gold.
- Migrate older adventures with Attribute investments, differing legacy gear tiers, and partial wave progress. Verify the points refund, converted gear, saved maps, and separation of the two sites.
