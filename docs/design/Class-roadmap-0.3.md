# Simple RPG 0.3 — Class advancement roadmap

Planning baseline: Iteration 35 at `e362ba7`. Iterations 36–45 are proposed delivery boundaries. Split an iteration if its changes cannot be verified independently. See the [class rules and trial abilities](Classes-0.3.md) and [implementation checklist](../superpowers/plans/2026-12-23-class-progression.md).

## Player experience

Start as one of four familiar classes. Learn its current abilities, then choose one of four ways to advance. The advanced base path keeps the familiar abilities and gains exclusive benefits. The three subclasses exchange signature actions for a different way to play. Each of the sixteen paths must support solo play in Adventure and Explore, including bosses.

| Family | Shared across paths | Advanced base path | Three subclasses |
| --- | --- | --- | --- |
| Warrior | Stamina gain on Strike and taking damage, manual Momentum | Champion retains Execute and balanced stacks, gains exceptional tens and Rally | Berserker, Spellsword, Guardian replace Execute and change the value of stacks |
| Rogue | Basic attacks build stacks, stacks convert into Opportunity up to capacity | Master Thief keeps Prepare and Exploit and gains Mug | Archer, Assassin, Scout replace Prepare and the Exploit damage combo with individual Stealth actions that convert stacks and individual Opportunity spenders |
| Wizard | Study, simultaneous reservations, Rest and Concentration | Archmage keeps the current spellbook and gains Meditation to restore Mana. Rest restores Concentration. | Evoker, Abjurer, Necromancer replace Nuke with signature magic that depends on Concentration |
| Cleric | Devotion moves in both directions | Hierophant keeps Smite and Heal and gains Balance | Paladin, Priest, Cultist replace both actions with their own ways to gain and spend Devotion |

Progression stays open-ended. Preserve the 1,024-dice pool limit. Solo rows precede party formation. Companions have no independent progression. Equipment should change tactics without making a random drop the price of entry.

## Delivery sequence

Iteration 39 brings Scout forward from Iteration 40. Iteration 40 delivered Spellsword, Necromancer and Guardian. All 16 planned paths are playable. Acceptance found distinct uses for Flame and Siphon, so the next pass keeps both and focuses on bosses. See the [Rogue playtest notes](Rogue-playtest-39.md) for local results and pending Acceptance checks.

Use small, independently tested changes within each iteration. During development, exercise partial choices on disposable Acceptance characters. Keep incomplete menus out of normal play, especially if a decision becomes permanent.

| Iteration | Playable goal | Evidence needed before moving on |
| --- | --- | --- |
| 35 · Baseline | Retain the current Wizard rework, Study menu and weapon labels. Record a reference run for each current class. | Compare opening Nuke kills, Shield use and survival with 0.2. Record seed, gear, level, mode and tactics so later comparisons can be repeated. |
| 36 · First decision | Choose Champion or Berserker on a test Warrior, defer, reload, switch modes and fight. Build the shared selection and save flow here. | A deferred Warrior plays exactly as today. Champion can Rally or Execute. Berserker can build Momentum, sustain it and choose a worthwhile interruption. No choice can be forged through an unavailable command. |
| 37 · Wizard | Add Archmage and Meditation, then Evoker burst spells and Abjurer auras separately. Show the active spell list, reserved points and effective power in Study. | After a damaging hit, verify the preview, actual effect and recovery with Rest for every implemented path. Check Meditation with Shield and all points reserved. Look for infinite recovery loops. |
| 38 · Cleric | Add Balance, then Paladin, Priest and Cultist. Play high, low and hybrid Paladins through ability and gear choices alone. | At empty, midpoint and full Devotion, demonstrate a useful solo turn and a route back toward the other extreme. Test odd capacities, healing and the cost of remaining at minimum. |
| 39 · Rogue and Adventure | Add Master Thief, Archer, Assassin and Scout, including Wolf Form. Give Navigation a role in Adventure through secret rooms and class sanctuaries. | Check Mug settlement, ranged control, Ambush and Blade Swarm, free form changes and discovery persistence. Compare Scout on trap-heavy maps and in boss fights. |
| 40 · Spellsword | Carry Momentum between fights and spend it on toggled melee enchantments. Start with accessible offensive and recovery options. | Verify manual buildup, switching off, misses, last-stack use, reload, victory, escape, defeat and Restart in both modes. Demonstrate distinct enchantment choices with starter gear. |
| 40 · Necromancer | Study and Raise Dead, six types and four simultaneous groups. | Verify independent turns, weighted attacks, Concentration, replacement, overflow and separate saves. |
| 40 · Guardian (moved from 42) | First preserve existing duels with ordered actor turns. Then add an AI Squire and Guardian interception, defensive stacks and retaliation. | Test independent initiative, enemy targeting, redirection, incapacitation, return next encounter, interrupted item use and boss scripts. No friendly loot or extra turns after victory or hero defeat. |
| 41 · [Combat formations](Boss-playtest-41.md) | Derive solo rows from weapons, then add multiple enemies, target selection, Slymok’s split and Cave Bear’s Ancestral Slumber. | Check reach, independent conditions and Initiative, companion targets, solo fallback and one reward per encounter. |
| 42 · Boss evolution | Add area attacks for bosses and heroes. Revisit the other seven bosses, including Acid Breath, Goring Tusks and Iron Maw. | Compare warning responses and outcomes with the pre-change simulations. |
| 43 · Vault and party combat | Start with the shared Vault, then party saves, multi-hero battles, monster actions and friendly targeting. | Verify solo play remains viable and companions do not occupy hero slots. |
| 44 · Equipment and crafting | Close build gaps found during earlier iterations. Add targeted material exchanges or recipes where current gear cannot support a second approach. | Demonstrate two meaningfully different builds for each path at comparable investment. Test material access, atomic crafting, save recovery and weapon availability in both modes. |
| 45 · Release review | Run the complete choice flow and solo balance matrix. Update player documentation and assess readiness for 0.3. | Migrate representative old rosters, verify all sixteen paths on mobile and desktop, run `npm run verify` and review playtester feedback. Make a separate release decision. |

## First implementation sequence for Iteration 36

1. **Pin current behavior.** A Strike earns a Resource even on a miss. Incoming damage earns one when positive. Momentum requires an equipped melee weapon, costs the current stack count and adds one stack. Test these rules and unchanged Execute before introducing a path.
2. **Represent the choice.** Keep the four creation IDs. Store an explicit undecided, advanced base or valid subclass choice in shared roster progress. Derive eligibility from level, including skipped thresholds and legacy XP curves. Preserve the choice through stat reconstruction and both mode projections.
3. **Prove migration and failure recovery.** Plan a version 29 to 30 migration using existing readers for older saves. Default old characters to undecided, including those already eligible. Round-trip XP, skills, pending respecs, gear, materials, balances and both runs. Reject invalid pairs and stale writes. A failed save must leave the previous roster usable.
4. **Resolve actions in one place.** Use the same domain rule for command validation, previews, character details and battle buttons. Reject unavailable actions before rolling dice or spending a turn. Keep creation previews unchanged. Add a comparison screen showing retained, lost and gained actions with confirmation and a way back.
5. **Build the two alternatives separately.** First test Champion tens on hero attack and defense only, including all-tens termination, then Rally. Next change Berserker stack bonuses and test decay against a defensive or healing interruption. Keep Resource gain separate from stack gain. Verify a Momentum turn can actually build stacks.
6. **Play the same encounter three ways.** Compare the unadvanced Warrior, Champion and Berserker using identical starting gear and enemy sets. Review whether saving for Execute, sacrificing stacks for Rally or sustaining pressure changes decisions. Revisit tuning before extending the pattern to another class.

## Iteration 43 sequence

- **43a · Vault.** Share gold, spare equipment, consumables, materials and unlocked kits across the local roster. Each character keeps their equipped gear and selected kit across solo runs and parties. Test migration, stale writes, failed rewards and playtest isolation.
- **43b · Party roster.** Choose one to four heroes, up to two in each row. Each party owns separate Adventure and Exploration saves. Show the chosen leader and one marker per enemy encounter on the map.
- **43c · Party combat.** Let the player control every hero on their own turn. Keep companions outside the four hero slots. Budget roughly four times the solo wave threat even for undersized parties. Fill encounters with up to four monsters near the intended rating and test the distribution at early and late waves.
- **43d · Monster pass.** Give monsters Melee, Magic and Ranged attacks and a choice of actions based on their row. Test targeting, front-row collapse, exposed back rows, and fallback actions when no normal target is reachable.
- **43e · Support and progression.** Add friendly targeting, revival, player area attacks and party class interactions. Award gold and gear directly to the Vault and XP per character. Test low-level heroes with inherited gear, undersized parties and solo balance before settling XP distribution and revival costs.

## Questions to settle when they matter

| When | Decision and recommended first trial |
| --- | --- |
| Before 36 selection | Trial level 10 (225 cumulative XP on the current curve), compare 8 and 12, allow indefinite deferral outside combat. Decide permanence, respec and when a choice can affect an active expedition. No automatic selection on migration. |
| Before 36 combat | Confirm missed Strike behavior, how recursive bonuses count toward 1,024 and Rally's exchange rate. Trial one HP per stack for a turn and all stacks. Test rapid Berserker decay on nonattacking turns while exempting Momentum itself. |
| Before 37 and 43 | Trial a one-turn Meditation restoring 25% of maximum Resources rounded up within unreserved capacity. Test Evoker burst scaling per reserved point and Abjurer aura timing. Trial current Concentration on each pulse. Decide servant scaling separately for Iteration 43. |
| After 39 | Review Priest burst, Paladin incentives to change direction, Assassin dependence on Growth and Scout performance outside exploration. |
| Before 41–44 | Decide Spellsword carryover boundaries, Squire targeting and recovery, summon timing and recipe costs. Keep balance values adjustable until playtests establish a reason to fix them. |

## Recurring checks

Run focused behavioral tests with controlled dice, then exercise the actual UI with touch and keyboard. Include invalid actions, interrupted turns, log accuracy and save failures. Run lint and formatting checks before each commit.

Use matched seeds and equal gear budgets at unlock, later levels and near dice saturation. Include fast enemies, high Defense, rares, bosses and successive encounters. Track win rate, turns, remaining Health, consumables, ability use, rewards and turns with no useful choice. Flag strategies that dominate every matchup, endless stalls and mandatory drops. Ask testers which decision changed their turn and what they gave up. Different strengths and weaknesses are desirable.
