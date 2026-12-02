# Iteration 26 chests and traps

## Goal

Give players a reason to explore side paths and give every class a reason to invest in Cunning and Subterfuge. Chests reward exploration. Main-trail traps reward detection before the player commits to a route.

## Wave layout and threat

- Wave 1 keeps its three Slimes and has one guaranteed untrapped chest at the end of a side path.
- Every newly generated map from Wave 2 onward has one chest and one trap. The chest remains at the end of a side path. On 25% of maps the trap is on the chest. On the other 75% it occupies a main-trail tile.
- A trap’s threat equals its tier. Use Tier 1 on Waves 2–3, Tier 2 on Waves 4–6, and Tier 3 from Wave 7 onward.
- Give the wave a trap allowance equal to that threat, in addition to its current monster budget. The three-monster composition, enemy stat scaling, and monster XP use their existing rules. Combining the budgets for monster selection would couple detection balance to monster strength.
- Reserve distinct tiles for the spawn, monsters, merchants, chest, and floor trap. A trapped chest shares its tile with its own trap. Generate enough side-path ends to place both the chest and Black Market when the wave has one. The trap may sit along an important route. When the layout offers a way around it, players can take that route.

## Chest loot

Each chest yields one item. It has an 80% chance to contain a consumable of the wave’s base gear tier, rounded up from wave divided by four. For the first pass, Health Potion, Resource Potion, and Attribute Elixir are equally likely within this roll. An elixir picks one of the three Attributes uniformly. Use the existing wave rarity odds.

The other 20% gives one weapon or armor. Reuse the monster gear roll for slot, Attribute combination, tier upgrades, rarity, and affixes. The chest’s 20% chance already determines whether gear drops. Chests award no gold or XP.

## Detection and damage

- On arrival at a new map, roll effective Cunning + Subterfuge for its trap. The trap is detected when successes strictly exceed the trap’s tier. Use the same d10 rules and pool cap as other checks.
- Whenever effective Cunning or Subterfuge changes on the current map, check again for a trap that is still hidden. Equipment and elixir changes, elixir expiry, and raising Subterfuge can all trigger a check. Proposed default for repeated swaps: each distinct pair of effective Cunning and Subterfuge gets one roll per map. Returning to a previously checked pair reuses the earlier result. Once revealed, a trap stays marked until spent. Resume and ordinary movement leave detection results as saved.
- A detected floor trap has a map marker. It fires when stepped on either way. Use **Trap (Tier N)** for the name shown to the player.
- A detected trapped chest has a warning marker and a warning next to its Open action. Opening is deliberate. When opened, resolve the trap before awarding the item. A surviving player receives the contents even if the trap dealt damage. A lethal trap records defeat and awards no chest loot.
- A trap makes one opposed attack against the player’s current Defense, including gear and active elixir bonuses. The positive success margin is damage. As a starting balance value, use 7, 12, and 16 attack dice for Tiers 1, 2, and 3, plus the existing late-wave monster stat bonus, capped at the normal dice-pool limit. Those base pools are two dice above the strongest monster attack at each threat tier.
- Traps are single-use. They cause damage directly on the map and do not create combat rounds, award XP, generate class Resources, or tick victory-based consumable timers. This iteration leaves disarming for later.

## Saved progress

Persist trap placement and tier, checked detection pairs, whether a trap has been detected or has fired, and whether the chest has opened. Save the updated items, Health, trap outcome, and chest state together so a retry can preserve the same result.

Proposed default for Restart: the tutorial chest remains on the restored tutorial map and keeps its claim state. The player keeps its reward in inventory. A new adventure gets a fresh chest. Older saves keep their existing maps and gain chests and traps as they generate new maps.

## Acceptance checks

Verify the tutorial chest and the 80/20 reward branches, including a successful monster-style gear roll. Across generated maps and biome blocks, check that the chest occupies a side-path end, floor traps occupy the main trail, merchants retain their positions, and traps preserve the three-monster composition and scaling. Check strict detection thresholds, Cunning and Subterfuge rerolls, repeated stat pairs, remembered discovery, normal and lethal trap damage, chest reward ordering, and save retry, reload, and Restart behavior.
