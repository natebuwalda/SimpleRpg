# Simple RPG 0.3 class design review

Reviewed 0.2.0 at `ae02f17`. This is a pre-implementation proposal. The requirements below come from the brief. All trial rules, numbers and inheritance choices need confirmation.

## Iteration 35 decision

The Wizard rules below supersede the original ceiling proposal. The audit describes 0.2.0. Future Wizard paths inherit Concentration as an effectiveness ratio. Decide separately how auras and summons sample that ratio when those paths are designed.

## Release contract

- Four creation classes each offer four advancement choices. Staying in the class is an explicit choice with exclusive benefits. No milestone benefit at creation. Concentration starts with every Wizard.
- Keep Momentum, Opportunity and Exploits, Preparation and Devotion. Each path must solve fights alone, including bosses. Equipment and crafting should support multiple builds per path. No party formation, rows, permanent companion death, companion inventory or separate companion leveling.
- Keep open-ended leveling and the 1,024-dice pool limit. No new level, investment or stack ceilings. Retain old characters where practical.
- Preserve the base Warrior's +1/+1 and Execute, Rogue's existing loop, Wizard's Nuke and Cleric's Heal and Smite. Balance returns Devotion to midpoint. Signature spells scale with Concentration. Basic Magic does not.

## What the game actually does

Paths in this section are relative to `src/game/`.

| Area | Current behavior and consequence |
| --- | --- |
| Class identity | `character.ts` and `combat-actions.ts` define four permanent IDs. Creation, art and action lists use those same IDs. Keep them and store the advancement separately. `progression.ts` rebuilds CharacterData explicitly, so attaching an extra field there alone would lose it. |
| Resources | Capacity is Cunning + Resistance. `class-combat.ts` uses currentResources in all four strategies. Opportunity, Preparation and Devotion are proposed names for that balance. Rogue Prepare is an action. Wizard Study reserves points for a repeating per-hit Shield. Neither establishes a separate Preparation stat. |
| Warrior | `battle.ts` and `battle-rules.ts` grant one Resource per melee basic attack even on a miss and per damaging hit, within capacity. The separate Momentum action requires a melee weapon, costs the current stack count and adds one bigint stack. First stack is free. Execute kills when HP is strictly below Resources. Stacks reset even in Expedition. |
| Rogue | Each basic attack adds one stack even on a miss. Exploit needs first place and stacks, converts all to Resources up to capacity and deals the resulting balance as direct damage. Prepare buys Stealth and initiative, including an opening option. A strict Stealth win skips the enemy action. Combat starts with at least one Resource. |
| Wizard | Nuke costs one point. Potential is Cunning + Arcana, independent of available points. Enemy defense successes reduce it before guarded absorption. There is no Rest or Concentration. High Arcana can grow independently of HP and capacity. The claim that Nuke is too reliable needs measured comparisons. |
| Cleric | Heal rolls Resistance + Medicine and is limited by missing HP and current balance. Smite rolls Resistance + Arcana and is limited by unused capacity. They move the balance by −1 and +1 respectively, even on zero successes. Reuse startingResources, which rounds half up. |
| Modes | `battle-setup.ts`, `battle.ts`, `session.ts` and `expedition-session.ts` split setup, cleanup and carryover. Adventure carries Rogue and Cleric balances, resets Wizard to full and normally starts Warrior empty except charge. Expedition carries balances. Check Study on exit because cleanup clears reservations before settlement tries to add them back. Characterize this separately before changing it. |
| Dice and growth | `dice.ts` rolls an extra non-chaining die per original ten. Callers cap starting pools, rollPool itself does not cap total faces. `progression.ts` uses safe numeric limits and bigint XP arithmetic. Investment and save validation already constrain some raw pools. Preserve those safeguards and audit high-level saves separately from roll limits. |
| Equipment and world | `gear.ts` selects offense by weapon, with melee fallback. An empty hand is distinct from an equipped melee weapon. `affixes.ts` and battle code supply Aid, Harm, Growth and Bind. `map-features.ts` supports traps and chests. Materials exist in `materials.ts`, Craft is unused in `skills.ts`. There is no general recipe or ambush system to assume. |

## Decisions to approve before coding

1. **Path count and choice.** Treat Champion as the base Warrior advancement. Making it a fourth subclass produces 17 paths. Trial level 10 using character level, including skipped levels and old saves. Allow deferral outside combat. Recommend a confirmed permanent choice retained on Restart, independent of skill respec. Compare levels 8, 10 and 12 against time to reach them in both modes.
2. **Inheritance.** Trial keeping Execute for all Warriors, Prepare and Exploit for all Rogues, Study and Nuke for all Wizards, Heal and Smite for all Clerics except Paladin. Replace manual Momentum for the three subclasses to avoid double generation. Only explicit base choices get Champion, Mug, Focus or Balance. Decide whether Execute and Nuke should instead be exclusive after specialization.
3. **Champion and the cap.** Replace the usual one bonus with two on hero attack and defense only. Trial a queue including bonus tens. For an unrestricted small pool, expected successes per original die are 0.33 normally, 0.36 with two nonrecursive bonuses and 0.375 recursively (0.30 divided by 0.80). Recursive gains average about 13.6% over normal before truncation. Recommend 1,024 original dice and a separate 1,024 bonus budget per pool, preserving ordinary behavior. A strict 1,024 total would change existing rolls and erase Champion at full pool. Approve the cap interpretation explicitly.
4. **Preparation and Concentration (resolved for the base Wizard).** Use the four independent slots described below.
5. **Carryover and allies.** Approve Spellsword stack persistence by mode, Squire recovery and targeting below. Decide whether escape should preserve newly earned stacks given repeated escape farming.
6. **Content and economy.** Approve the trial kits below, including Mug rewards and the scope of crafting. Recommend one material exchange for existing gear variants before adding special affixes. Confirm material sources for Adventure-only players and access to a suitable weapon when choosing a path.

## Wizard rules for iteration 35

Start each encounter at 100% Concentration regardless of starting HP. Subtract the fraction of maximum HP lost after Shield. Healing does not recover Concentration. Keep the ratio between 0% and 100%.

Study reserves a chosen number of Resources in one slot or releases that slot for the turn. Multiple slots can stay active. Each point in Shield blocks one damage per hit. If basic Magic rolls at least one success, each point in Missile adds one attack die within the 1,024-dice pool limit. Combine successes before subtracting Defense. Each point in Rest restores ten percentage points at the start of subsequent turns after venom. Return all reserved points on encounter exit.

Nuke costs one available Resource. Multiply Cunning + Arcana by 0.5 unprepared or 1 with any positive Nuke reservation, then by current Concentration. Round down before enemy Defense and absorption. With 80 potential and 60% Concentration, a prepared cast starts at 48 and an unprepared cast at 24.

## Sixteen solo paths

The middle column specifies the intended identity. The last column gives playtest choices, including what each path gives up. Each row is a separate balance decision.

| Choice | Identity | Trial loop and trade-off |
| --- | --- | --- |
| Warrior | Balanced Momentum and Execute | Champion as above. Invest turns in stacks or save Resources for Execute. No passive stack generation. |
| Berserker | Aggression, +2 attack and zero defense per stack | Melee attempts add one stack. Other completed turns halve stacks rounding down. Second Wind spends a Resource to heal a third of max HP rounded up. Compare healing now with losing attack dice. No Exhaustion. |
| Guardian | Protection and retaliation with Squire | +2 defense only per stack. Gain one when targeted by an enemy attack or intercepting, including a block, once per attack. Interpose redirects the next attack on the Squire for one round. Reprisal spends all stacks for extra melee dice. Stand Firm spends two to heal both. Giving up defense opens a risk window. |
| Spellsword | Persistent melee enchantment fuel | No passive dice. Unenchanted melee adds one stack. Choose Off, Flame or Siphon with the attack. Spend one per enchanted attempt even on misses, earn none. On damage, Flame applies a short Harm effect or Siphon heals one. No drops required. Carry stacks through victory and escape within the run, clear on defeat or Restart, reset selection on entry. |
| Rogue | Flexible Stealth and Exploit | Mug makes a basic damaging attack without adding a stack, breaks Stealth and consumes existing stacks for that much gold on a damaging hit. Require stacks. Pay once on victory only, discard on escape. Compare with immediate Exploit damage. |
| Archer | Ranged precision and control | Prepare sets up the shot. Spend Opportunity on a ranged Pinning Shot to lower next-round initiative like Bind, or two for Piercing Shot to reduce defense. Both break Stealth. No free skips. Basic attacks and Exploit remain fallback options. |
| Scout | Discovery and strong openings | Extra detection dice for existing traps plus one free opening Prepare in every encounter, replacing the paid opener. Less sustained output than precision shots. Test on trap-free maps too. |
| Assassin | Attacking compromised targets | A damaging basic hit against a slowed or Harmed target grants one extra Opportunity. Provide a one-point Expose strike to enable this without gear for two turns. Cash in stacks with Exploit. Do not count multiple conditions twice. |
| Wizard | Reliable high magic | Focus restores half Concentration while using Study to reserve points, once per encounter. Releasing cannot loop it. Compare with passive Rest and Shield timing. |
| Abjurer | Sustained auras | Reserve two Preparation for either mitigation or damaging pulses at enemy turn start. Switching costs a turn. Share reservation accounting with Shield so the same points cannot fund both. |
| Evoker | Higher burst under pressure | Trial a three-point capstone at twice normal power scaled by Concentration. Forgoes Focus and leaves fewer points for Shield. Compare damage per turn and per Preparation at full and low HP. |
| Necromancer | Undead diversion | Spend two Preparation to raise a fragile attacker, one to empower its next turn. Recasting replaces the current servant. No action on summoning turn. Setup competes with immediate Nuke. |
| Cleric | Midpoint control | Balance spends a turn to set Devotion to ceil(capacity/2). No damage or healing. Check odd capacities and both extremes. |
| Paladin | Melee at either extreme | Replace Heal and Smite with two melee strikes shifting Devotion by +1 or −1 within bounds. High grants attack dice and a ward that spends Devotion. Low grants armor piercing and a defensive drain that raises Devotion. Both defenses move inward. Choose direction each turn, including hybrid play. |
| Priest | High Devotion miracles | Scale a solo damaging miracle and self-healing bonus with the filled fraction. Miracle spends one point so full Devotion has an outlet when Smite is blocked. Heal competes with damage. |
| Cultist | Low Devotion power | Scale a forbidden attack with the empty fraction. Pay HP at minimum, disallow lethal payment. A recovery prayer raises Devotion and reduces the next attack's power. Retain safe ordinary attacks. |

Use existing gear for two build trials per path, comparing offense against sustain. Examples include Prowess versus Resistance for martial paths, initiative investment with Bind versus Harm for Rogues, Cunning versus Resistance for Wizards and Arcana versus Medicine with different gear for Clerics. Test Paladin with Growth for high Devotion and paid affix actions for low. Trial exchanging same-tier weapon materials for a chosen existing weapon type or armor materials for defensive gear. Avoid exclusive recipes for core actions. Defer custom enchantment modifiers, enemy-family rewards and multi-target attacks until their dependencies exist.

## Companion contract

Reuse the four combat fields of MonsterStats excluding xp. Keep actor identity, allegiance and AI distinct from monster species, boss rules and loot. A friendly actor is never a victory objective or reward source. Start with one enemy and the companion granted by the chosen kit. No party management.

Trial a Squire with half effective hero max HP, attack and defense pools rounded up, and hero raw initiative. Compare against level-matched enemies as skill allocations diverge. Roll its initiative independently. Prefer a small heal when the hero is below half and wounded, otherwise attack. Limit healing to once per encounter. Enemies choose uniformly among living opposing targets for ordinary attacks. Keep scripted boss mechanics on the hero initially. Log target, interception, action and incapacitation. Hero death ends combat immediately. A fallen Squire returns next encounter at full HP. Servants expire at encounter end.

Preserve existing hero-first exact ties, then enemy then companion. Compare Rogue initiative against the target directly. Skip fallen actors and stop immediately on victory or escape. Resume interrupted rounds at the correct actor without replaying ticks. Check whether companion damage plus diverted attacks outweighs the loss of Champion or Focus.
