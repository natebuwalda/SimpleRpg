# Iteration 23 item rarity and affix actions

Gear grants combat actions. A piece with a useful action can stay equipped after a higher-tier piece drops. Tier determines base Attribute bonuses and the strength or duration of each action. Rarity determines how many actions a piece grants.

## Item drops

Keep the 50% gear drop chance and the current tier formula, including the nested tier upgrades. Roll rarity independently after gear drops. Starting gear and existing pieces are Common.

| Wave | Common · 0 affixes | Rare · 1 affix | Epic · 2 affixes |
| --- | ---: | ---: | ---: |
| 1–3 | 70% | 25% | 5% |
| 4–7 | 60% | 32% | 8% |
| 8 and later | 50% | 38% | 12% |

Either slot can roll any of the four affixes. Select with equal weight and without replacement within an item. Both equipped pieces grant their actions. If they grant the same action, show it once and use the higher tier. Pieces with the same slot, variant, tier, rarity, and affix set stack.

## Combat actions

| Action | Cost | Effect |
| --- | --- | --- |
| Aid | Resources equal to item tier | Restore tier Health at the start of each of the wearer's next two turns, up to maximum Health. |
| Harm | Resources equal to item tier | Deal tier direct damage at the start of each of the target's next two turns. A lethal tick stops the target's action and resolves a normal victory. |
| Growth | One action | Gain 1 Resource at the start of each of the wearer's next tier turns, up to available Resource capacity. |
| Bind | Choose a whole number of Resources from 1 up to item tier and available Resources | Subtract the spend from the target's rolled initiative successes next round, to a minimum of zero. |

Gear actions use the normal player turn. Effects tick on the affected combatant's scheduled turn before its action or a Stealth check. Aid and Growth start ticking on later player turns. Harm can tick in the casting round if the target is still due to act. Reapplying an active effect refreshes it. All effects expire on victory, defeat, or Run.

Bind applies for one round. Rank the next round using effective successes and the existing raw Initiative and player tiebreakers. Stealth detection still rolls against the target's raw Initiative. Prepare adds to the Rogue's underlying initiative successes for the encounter. Opening Prepare remains available before round one according to its existing rules.

Resolve Aid and Growth before the chosen action. The action panel uses projected start-of-turn Resources so a scheduled gain can fund a spend. Wizard Shield reservations reduce the available Resource ceiling. Rogue Opportunity and Cleric Devotion use their normal carryover rules.

## Gear and saves

Show rarity and granted actions alongside Attribute bonuses in the equipment picker, inventory, and victory rewards. Show costs, active effects, and remaining ticks in combat. Preview the next round's order for a proposed Bind spend.

Migrate existing equipment and inventory as Common while preserving ownership, quantities, tier, Attribute bonuses, and gold. Retain the current migration rules for older rosters and separate acceptance and production saves. Save XP, gold, and the exact rolled item in the same transaction. Retry the original reward after a failed write.

Monster rarity and affixes are for a later iteration.
