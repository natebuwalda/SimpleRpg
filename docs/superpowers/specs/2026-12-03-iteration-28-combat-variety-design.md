# Iteration 28 Combat variety

Vary the number and behavior of encounters on each map. Rarer monsters take more of the wave's monster threat budget and pay out more when defeated. Keep the Wave 1 tutorial and the existing XP thresholds.

## Approaches

We considered spending threat on rarity and rolling rarity independently after assembling the wave. An independent roll could put multiple rare encounters on an already crowded map. Spend threat on rarity so a wave can offer either several smaller fights or a few stronger ones within the same budget.

## Wave composition

Easy, Medium, and Hard keep their base threat costs of 1, 2, and 3 and their current stats. Medium unlocks at Wave 4 and Hard at Wave 7. Common adds zero threat and has no affixes. Rare adds one threat and has one affix. Epic adds two threat and has two distinct affixes. These costs and the table are tunable independently of item tiers or XP thresholds.

| Wave | Monster threat budget |
| --- | ---: |
| 1 | 3 |
| 2 | 4 |
| 3 | 5 |
| 4 | 7 |
| 5 | 8 |
| 6 | 10 |
| 7 | 11 |
| 8 | 13 |
| 9 | 14 |
| 10 | 16 |
| 11 | 18 |
| 12 | 19 |
| 13 onward | 20 |

Wave 1 is the Forest with three Common Slimes. For Waves 2–12, the proposed default is two to six monsters, with distinct species as on the previous bestiary maps. Rare is eligible from Wave 2 and Epic from Wave 4. Pick uniformly among counts that can spend the exact budget, then among viable multisets of difficulty tier and rarity for that count. Draw distinct species for the chosen mix, then randomize their positions. Counts with no valid roster for a wave are simply unavailable.

From Wave 13 onward place four distinct Hard Epic monsters. Wave 13 uses base species stats plus affix effects. Each subsequent wave adds one more point to all four monsters' Health, Attack, Defense, and Initiative. Select species and affixes on each generated map. Traps continue to use their own threat budget and prior wave scaling. Preserve biome rotation, shops, and chest and trap placement rules. Encounters remain traversable and reachable, including spurs and rooms. Keep them off reserved feature and spawn tiles.

## Affixes

Roll without replacement from Swift, Guarded, Regenerating, and Frenzied. Use the base item tier for the wave, rounded up as usual, capped at Tier 3. Keep the effects readable in the Monsters list and in battle before the player commits to an action. Show triggered effects and changes in the existing combat log.

| Affix | Tier 1 | Tier 2 | Tier 3 |
| --- | ---: | ---: | ---: |
| Swift, additional opening initiative dice | 2 | 3 | 4 |
| Guarded, first damage reduction | 2 | 3 | 4 |
| Regenerating, Health restored on each of its two eligible turns | 1 | 2 | 3 |
| Frenzied, additional attack dice once active | 2 | 3 | 4 |

- Swift increases the opening roll's dice, subject to the usual cap. Use the unmodified Initiative score in raw ties. Keep existing initiative-success changes and tiebreakers.
- Guarded reduces the first positive amount of incoming damage after the usual defense and other calculations, including direct and ongoing damage. Consume Guarded even if the reduction absorbs the entire hit. Execute still defeats instantly when eligible.
- Regenerating activates on the first positive Health loss the monster survives. Heal at the start of its next two turns, capped at max Health. If wounded before taking its turn, it can heal in that round. Resolve regeneration before Harm ticks on the monster's turn. Damage from a Harm tick can arm Regenerating for its following turn. Fully absorbed hits do not arm it.
- Frenzied activates once when the monster reaches half Health or lower after damage. It keeps the dice bonus through healing above half for the rest of the encounter. Returning below half grants no extra dice.
- Reentering an escaped encounter preserves its assigned affixes but starts a fresh fight, consistent with current monster Health and encounter effects.

## Rewards

Award full threat as XP, including rarity cost. Keep the current XP curve and points per level. Gold uses the existing inclusive random range of 1 to adjusted threat multiplied by wave. Scaling monster stats after Wave 13 adds no reward threat.

| Monster | Gear drop | Item rarity |
| --- | --- | --- |
| Common | 50% chance | Existing wave rarity distribution |
| Rare | One guaranteed piece | Existing wave rarity distribution |
| Epic | One guaranteed piece | Existing wave rarity distribution, with Common upgraded to Rare |

All drops keep the existing base gear tier and higher-tier upgrade rolls. Keep chest and shop gear odds independent. Count rewards once per defeated encounter, including retrying a failed save. Resolve and validate rewards using the saved encounter's rarity and threat so an old or stale update cannot duplicate them.

## Rarity indicators

Common monsters have no glow. Rare monsters have a blue glow and Epic monsters have a purple glow, visible around the sprite on the overworld and in the battle panel. Preserve the existing green, blue, and red sprite palettes for Easy, Medium, and Hard monsters. Keep the glow outside the sprite silhouette so a Common Medium monster and a blue-glowing Rare monster read differently. Include the written rarity in the Monsters list and battle panel so recognition does not rely on color alone. Defeated monsters leave the map as usual.

## Saves and playtest

Older adventures can finish their current saved wave with the old monster stats, reward rules, locations, and defeat progress. Their existing encounters are Common. Starting a new map with Find uses the new rules. Restart keeps the tutorial's original map and placements. Preserve the roster, characters, gear, XP, town and map features, and pending Skill respec status. Save the rarity and affixes per encounter so reload does not reroll them. Display actual wave counts in the roster and exploration screen.

Reuse monster sprites. Bosses, new monster actions, class balance, and XP curve tuning are outside this iteration. In playtesting, record wave clear times, first defeat, Level and total XP at that point, and which affixes changed a combat decision. Compare to the existing approximate Wave 15 target. A fresh character who clears every encounter in Waves 1–14 enters Wave 15 with 168 total XP at Level 8, compared with 81 XP at Level 6 under the previous budgets.
