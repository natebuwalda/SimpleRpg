# Simple RPG 0.3 class design review

The [0.3 roadmap](Class-roadmap-0.3.md) tracks scope, sequence and acceptance checks. The original code audit below describes 0.2.0 at `ae02f17`. The inheritance rules and Iteration 35 Wizard section take precedence over that baseline.

## Iteration 35 decision

The Wizard rules below supersede the original ceiling proposal. The audit describes 0.2.0. Future Wizard paths inherit Concentration as an effectiveness ratio. Decide separately how auras and summons sample that ratio when those paths are designed.

## Release contract

- Four creation classes each offer four advancement choices. Staying in the class is an explicit choice with exclusive benefits. No milestone benefit at creation. Concentration starts with every Wizard.
- Keep Momentum, Opportunity and Exploits, Preparation and Devotion. Each path must solve fights alone, including bosses. Equipment and crafting should support multiple builds per path. Solo rows follow the equipped weapon. Party formation comes later. No permanent companion death, companion inventory or separate companion leveling.
- Keep open-ended leveling and the 1,024-dice pool limit. No new level, investment or stack ceilings. Retain old characters where practical.
- Preserve the base Warrior's +1/+1 and Execute, Rogue's existing loop, Wizard's Nuke and Cleric's Heal and Smite. Balance returns Devotion to midpoint. Signature spells scale with Concentration. Basic Magic does not.

## Historical baseline before Iteration 35

Paths in this section are relative to `src/game/`.

| Area | Current behavior and consequence |
| --- | --- |
| Class identity | `character.ts` and `combat-actions.ts` define four permanent IDs. Creation, art and action lists use those same IDs. Keep them and store the advancement separately. `progression.ts` rebuilds CharacterData explicitly, so attaching an extra field there alone would lose it. |
| Resources | Capacity is Cunning + Resistance. `class-combat.ts` uses currentResources in all four strategies. The UI calls that balance Stamina for Warriors, Opportunity for Rogues, Mana for Wizards and Devotion for Clerics. Rogue Prepare is an action. Wizard Study reserves Mana across slots up to the shared Preparation limit. |
| Warrior | `battle.ts` and `battle-rules.ts` grant one Resource per melee basic attack even on a miss and per damaging hit, within capacity. The separate Momentum action requires a melee weapon, costs the current stack count and attacks with one fewer die than Strike. It grants a stack even on a miss and earns no Resource from the attack. First stack is free. Execute kills when HP is strictly below Resources. Stacks reset even in Expedition. |
| Rogue | Each basic attack adds one stack even on a miss. Exploit needs first place and stacks, converts all to Opportunity up to capacity and deals the resulting balance as direct damage. Prepare buys Stealth and initiative, including an opening option. A strict Stealth win skips the enemy action. Combat starts with at least one Opportunity. |
| Wizard | Nuke costs one point. Potential is Cunning + Arcana, independent of available points. Enemy defense successes reduce it before guarded absorption. There is no Rest or Concentration. High Arcana can grow independently of HP and capacity. The claim that Nuke is too reliable needs measured comparisons. |
| Cleric | Heal rolls Resistance + Medicine and is limited by missing HP and current balance. Smite rolls Resistance + Arcana and is limited by unused capacity. They move the balance by −1 and +1 respectively, even on zero successes. Reuse startingResources, which rounds half up. |
| Modes | `battle-setup.ts`, `battle.ts`, `session.ts` and `expedition-session.ts` split setup, cleanup and carryover. Adventure carries Rogue and Cleric balances, resets Wizard to full and normally starts Warrior empty except charge. Expedition carries balances. Checkpoints hold total unspent Mana. Combat subtracts prepared Mana once at encounter entry. |
| Dice and growth | `dice.ts` rolls an extra non-chaining die per original ten. Callers cap starting pools, rollPool itself does not cap total faces. `progression.ts` uses safe numeric limits and bigint XP arithmetic. Investment and save validation already constrain some raw pools. Preserve those safeguards and audit high-level saves separately from roll limits. |
| Equipment and world | `gear.ts` selects offense by weapon, with melee fallback. An empty hand is distinct from an equipped melee weapon. `affixes.ts` and battle code supply Aid, Harm, Growth and Bind. `map-features.ts` supports traps and chests. Materials exist in `materials.ts`, Craft is unused in `skills.ts`. There is no general recipe or ambush system to assume. |

## Advancement rules and remaining decisions

1. **Path count and choice.** Champion is the advanced Warrior. All four families have one advanced base path and three subclasses. Trial level 10, including skipped levels and old saves. Deferral, permanence and respecialization policy remain open. Compare levels 8, 10 and 12 for time to unlock in both modes.
2. **Inheritance.** Until a choice is made, keep all current actions. Advanced paths retain those actions and add their exclusive benefits. All Warriors build stacks with Momentum. Only Champion keeps Execute after advancement. Rogue subclasses keep stack generation and conversion, replacing Prepare (including the opener) and the Exploit damage combo with their own spenders and Stealth actions. Take Cover, Shadowstep and Prowl each convert stacks into Opportunity when entering Stealth. There is no separate conversion turn. Wizard subclasses keep Study, Rest and Concentration, replacing Nuke and using their own spell lists. Cleric subclasses move Devotion both ways through replacements for Smite and Heal.
3. **Champion and the cap.** Replace the normal single bonus with two on hero attack and defense only. Trial recursive tens. Before truncation, expected successes per original die are 0.33 normally, 0.36 with two nonrecursive bonuses and 0.375 recursively. Preserve the 1,024-dice pool cap. Current bonus faces are generated separately. Decide how to count them before enabling recursion, and test ordinary rolls at saturation.
4. **Preparation and Concentration (resolved for the base Wizard).** Use the four independent slots described below.
5. **Carryover and allies.** Spellsword banks Momentum independently per mode and spends starting stacks first. The undead host uses weighted targeting. Review Squire recovery and targeting separately.
6. **Content and economy.** Approve the trial kits below, including Mug rewards and the scope of crafting. Recommend one material exchange for existing gear variants before adding special affixes. Confirm material sources for Adventure-only players and access to a suitable weapon when choosing a path.

## Wizard rules for iteration 35

Start each encounter at 100% Concentration regardless of starting HP. Subtract the fraction of maximum HP lost after Shield. Healing does not recover Concentration. Keep the ratio between 0% and 100%.

Study reserves a chosen number of Resources in one slot or releases that slot for the turn. Multiple slots can stay active. From Iteration 37, their reservations share a Preparation limit of Cunning + Arcana, including Rest, from level 1. Study also requires enough free Resources. Each point in Shield blocks one damage per hit. If basic Magic rolls at least one success, each point in Missile adds one attack die within the 1,024-dice pool limit. Combine successes before subtracting Defense. Each point in Rest restores ten percentage points at the start of subsequent turns after venom. Keep reservations on victory and escape. Wizards can Study or Raise Dead freely on the map without an Initiative penalty. Nuke and Explosion spend one Mana immediately, then resolve after Rest at the start of the next Wizard turn using current Concentration. A surviving enemy can still be targeted with a normal action on that turn.

Nuke costs one available Resource. Multiply Cunning + Arcana by 0.5 unprepared or 1 with any positive Nuke reservation, then by current Concentration. Round down before enemy Defense and absorption. With 80 potential and 60% Concentration, a prepared cast starts at 48 and an unprepared cast at 24.

## Sixteen solo paths

The middle column specifies the intended identity. The last column gives playtest choices, including what each path gives up. Each row is a separate balance decision.

| Choice | Identity | Trial loop and trade-off |
| --- | --- | --- |
| Champion | Balanced Momentum and Execute | Add exceptional tens and Rally. Trial spending a turn and all stacks for 5% of maximum Health per stack, rounding the total up, without spending Resources. |
| Berserker | Aggression, +2 Strike and zero defense per stack | Attacks sustain stacks. With Momentum, Bloodlust spends all Resources (minimum one) for a full Strike. Any attack success applies two turns of Harm at the starting stack count and grants one stack. Second Wind spends a turn and all stacks for 10% of maximum Health per stack, rounding the total up. Other interruptions except Momentum halve stacks. Free Melee Rage defers damage as Debt. Frenzy and Reckless Blow build Momentum on Health damage. Blood Feast converts Harm into recovery. Rampage settles immediately. Otherwise a kill grants one recovery turn before settlement. See README for costs. |
| Guardian | Protection and retaliation with Squire | Trial +2 defense only per stack. Interpose redirects an attack on the Squire. Spend manually built stacks on Reprisal or Stand Firm. Test how much defense to sacrifice. |
| Spellsword | Persistent melee enchantment fuel | Strike builds Stamina. Manual Momentum costs one Stamina per existing stack. The first stack is free. Flame and Siphon toggle freely and spend one stack per Strike, including misses. Release at zero before attacking again. No passive dice. Victory banks remaining stacks per mode. Escape keeps only unspent starting stacks. Defeat and Restart reset the balance. |
| Master Thief | Flexible Stealth and Exploit | Keep Prepare and Exploit. Act first to Mug. Convert all stacks even on a miss, then attack with your weapon. Damage earns stacks × wave tier in gold plus a consumable at three or more stacks. Settle rewards once on victory to prevent escape farming. |
| Archer | Ranged precision and control | Requires a ranged weapon. Take Cover converts stacks to Opportunity and grants Stealth. Both shots cost two Opportunity. Pinning skips the next enemy action on Health damage. Piercing bypasses Defense dice but still faces Guarded. |
| Scout | Discovery and strong openings | Wild Senses improves discovery and reconnaissance. Prowl converts stacks and grants Stealth. Switch freely with a Melee weapon. Each Wolf attack spends one stack first, then one Opportunity if no stacks remain. |
| Assassin | Attacking compromised targets | Ambush grants free Stealth when acting first at encounter start. Shadowstep banks stacks and grants Stealth. Hidden Strike and Envenom build a Blade Swarm. Envenomed blades stack level-scaled Poison. Assassinate consumes the swarm. Assassinate keeps Stealth against Poisoned, Harmed or Bound targets. |
| Archmage | Reliable high magic | Keep Nuke and all four preparations. Meditation restores Resources only. Rest restores Concentration. Trial a full turn to recover 25% of maximum Resources rounded up, limited to unreserved capacity. Keep preparations active. Trial without cooldown. |
| Abjurer | Sustained auras | Keep Rest and basic Magic. Study Enfeeblement, Retribution, Immolation and Celerity in place of Shield, Missile and Nuke. Discharge Retribution, Immolation or Celerity to spend its reservation for a burst. |
| Evoker | Higher burst under pressure | Keep Rest as the only original preparation. Replace Nuke with a single-target explosion. Spend one free Resource per cast and keep reservations. Add one damage per Explosion point to half of (Cunning + Arcana), then scale by Concentration and round down before Defense. Defer area damage. |
| Necromancer | Persistent undead host | Study reserves up to four types. Raise Dead restores one group's missing units on a separate turn. Each new unit joins next round. Concentration determines starting Health and current combat pools. Rest remains available. |
| Cleric | Midpoint control | Balance spends a turn to set Devotion to ceil(capacity/2). No damage or healing. Check odd capacities and both extremes. |
| Paladin | Melee at either extreme | Replace Heal and Smite with two melee strikes shifting Devotion by +1 or −1 within bounds. High grants attack dice and a ward that spends Devotion. Low grants armor piercing and a defensive drain that raises Devotion. Both defenses move inward. Choose direction each turn, including hybrid play. |
| Priest | High Devotion miracles | Trial an attack that raises Devotion and a restorative miracle that spends it. Scale benefits with proximity to maximum. |
| Cultist | Low Devotion power | Diplomacy strengthens five Pacts. Willpower adds capacity. Pay Health per rank after Aid. Upkeep and Blood Offering can kill the Cultist. Absolution cancels upkeep by ending all Pacts and restoring Devotion. |

Use existing gear for two build trials per path, comparing offense against sustain. Examples include Prowess versus Resistance for martial paths, initiative investment with Bind versus Harm for Rogues, Cunning versus Resistance for Wizards and Arcana versus Medicine with different gear for Clerics. Test Paladin with Growth for high Devotion and paid affix actions for low. Trial exchanging same-tier weapon materials for a chosen existing weapon type or armor materials for defensive gear. Avoid exclusive recipes for core actions. Defer custom enchantment modifiers, enemy-family rewards and multi-target attacks until their dependencies exist.

## Companion contract

Reuse the four combat fields of MonsterStats excluding xp. Keep actor identity, allegiance and AI distinct from monster species, boss rules and loot. A friendly actor is never a victory objective or reward source. Start with one enemy and the companion granted by the chosen kit. No party management.

Trial a Squire with half effective hero max HP, attack and defense pools rounded up, and hero raw initiative. Compare against level-matched enemies as skill allocations diverge. Roll its initiative independently. Prefer a small heal when the hero is below half and wounded, otherwise attack. Limit healing to once per encounter. Enemies choose uniformly among living opposing targets for ordinary attacks. Keep scripted boss mechanics on the hero initially. Log target, interception, action and incapacitation. Hero death ends combat immediately. A fallen Squire returns next encounter at full HP. The Necromancer keeps survivors and vacancies independently per mode on victory and escape. Enemies weight the caster at 4, Skeletons, Archers and Wraiths at 1 each, Zombies at 3, Death Knights at 5 and Liches at 2. One Defense roll precedes overflow through the targeted group. Corpse Explosion can spend each casualty once during the encounter.

Trial hero-first exact ties, then enemy then companion. Compare Rogue initiative against the target directly. Skip fallen actors and stop immediately on victory or escape. Resume interrupted rounds at the correct actor without replaying ticks. Compare Guardian with Champion and Necromancer with Archmage at matched investment.
