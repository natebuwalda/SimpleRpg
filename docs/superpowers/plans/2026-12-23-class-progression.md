# Class progression implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver sixteen solo paths in independently testable increments after design approval.

**Architecture:** Keep the four class strategies and derive available commands from an explicit saved choice. Extend the current battle loop for allies only when implementing the Squire.

**Tech Stack:** TypeScript, Phaser, Vitest, Playwright, npm.

**Scope and sequence** — [0.3 iteration roadmap](../../design/Class-roadmap-0.3.md) and [design decisions](../../design/Classes-0.3.md). This checklist groups related code changes. Use the roadmap for delivery order.

## Global Constraints

- Resolve the relevant numbered decisions in the spec before implementing each slice. Trial values are provisional.
- Keep 1,024 starting dice, open-ended progression, current save recovery and both game modes. No party formation.
- Paths below are relative to `src/game/` unless prefixed with `src/` or `tests/`.
- Each checklist item is a separate change. Start with the named failing behavioral test, run it with `npm test -- tests/<file>.test.ts`, implement only that behavior and rerun. For characterization, first pin observed behavior without changing it.
- For each action update `combat-actions.ts`, `class-combat.ts`, `battle-rules.ts`, `battle.ts`, `types.ts`, `src/view/class-action.ts` and `src/application/encounter-log.ts` as needed. Test eligibility, actual outcome, costs, log and preview together. Reject unavailable commands before RNG. Never let a missing action handler silently become a basic attack.
- Before each commit run `npm run lint` and `npm run format:check`. Use `npm run format` for formatting failures, review the diff and repeat both checks after edits. Commit only passing changes.

## Review Focus

1. A legacy character beyond the threshold still gets a choice.
2. A hero starting the turn under venom sees the correct Concentration-adjusted power.
3. An all-tens roll terminates without changing enemy dice.
4. Escape and re-entry cannot mint Mug rewards.
5. An interrupted item turn cannot duplicate or omit an ally action.

---

## A. Base Wizard rework

- [x] Verify Study settlement in Expedition. Return reserved points at encounter end before clearing slots.
- [x] Apply the approved encounter-local ratio to Nuke before Defense. Show Concentration and projected power in battle.
- [x] Allow independent Shield, Nuke, Missile and Rest reservations. Cover loss after Shield, venom, recovery, weapon choice, slot release and mobile controls.
- [ ] Compare first-turn kills, turns to victory and survival with the 0.2 baseline in acceptance testing. Carry the percentage rule forward when designing new signature spells.

## B. Save the choice and prove base advancement

- [ ] Create `specialization.ts` and `tests/specialization.test.ts`. Define `PathChoice` as null, 'base' or one of the twelve subclass IDs. Implement `canChoose(classId: ClassId, level: number, current: PathChoice, next: PathChoice): boolean`. Table-test all legal pairs, wrong parents, repeat submissions, deferral, threshold minus one, exact threshold and multi-level jumps. Keep null distinct from 'base'.
- [ ] In `save-keys.ts`, `save.ts`, `roster.ts` and `types.ts`, advance roster 29 to 30, retaining 29 and earlier readers. Store the choice in shared fields. Update adventureFields and withAdventure in both directions, expedition projections and new slot creation. Pass source version to parseShared. Migrate 16–29 to null even above threshold. Validate new values against parent and level, reject corrupt data through normal recovery. Preserve pending skill respec, gear, materials, gold and both runs. Test old and new fixtures in `tests/class-save.test.ts`, `tests/save-keys.test.ts` and `tests/expedition-save.test.ts`. Do not overwrite legacy keys on failed writes.
- [ ] Add `actionsFor(classId: ClassId, choice: PathChoice): readonly ClassAction[]` in `combat-actions.ts` and pass choice explicitly through `session.ts` and `battle-setup.ts`. Test base-only actions unavailable at creation, when deferred and on subclasses in `tests/classes.test.ts`. Use the same list for validation and rendering.
- [ ] Implement Balance using startingResources in `tests/cleric.test.ts` and Meditation in `tests/concentration.test.ts`. Verify odd capacity, both limits, Rest timing, reservation headroom, Shield upkeep and release after recovery.
- [ ] Implement Champion in `dice.ts` and `tests/dice.test.ts`. Preserve original faces before bonus faces. Use an iterative queue with the approved budget. Test constant tens, full pools, unchanged ordinary rolls and hero defense versus enemy attack. Exclude initiative and unrelated checks. Test Rally healing, stack loss, preserved Resources and defense on the next incoming attack.
- [ ] Extract stack conversion from Exploit and test overflow, initiative and the existing damage result. Implement Mug in `tests/rogue.test.ts` and `tests/session.test.ts` after reward approval. Check a killing Mug, miss, repeated use, escape, defeat and re-entry in both modes.
- [ ] Add the selection transaction through `src/application/roster-service.ts` and `src/application/local-game-service.ts`. Use `src/view/character-sheet.ts` and `src/view/ui.ts` for comparison, confirmation and deferral. Test stale revision, write failure, Restart and mode switch in `tests/roster-store.test.ts`. Keep incomplete choices out of public builds until all siblings work. Never ask players to commit permanently to an incomplete menu.

## C. Deliver paths that fit the current duel

- [ ] Berserker in `tests/class-resources.test.ts`. Separate attack and defense bonuses in getBattlePools, clamping bigint before conversion. Test missed attacks, healing, items and invalid commands. Ensure decay cannot cancel manual Momentum buildup.
- [ ] Spellsword in `tests/session.test.ts` and `tests/expedition-save.test.ts`. Persist stacks in Adventure checkpoint and Expedition vitals separately via `save.ts`, `expedition-save.ts` and `expedition-session.ts`. Encode bigint as validated nonnegative decimal text, default absent old values to zero. Write before stack cleanup. Check Off, zero fuel, misses, one debit per attack, capped healing, Harm overlap, victory, escape, reload and Restart.
- [ ] For all three Rogue subclasses test stack conversion, distinct spenders and Stealth actions, including removal of Opening Prepare. Archer in `tests/rogue.test.ts` covers ranged eligibility, Pinning timing with Bind, Piercing against zero defense and melee fallback.
- [ ] Scout in `tests/map-features.test.ts` and `tests/rogue-stealth.test.ts`. Modify detection in `map-features.ts` and opening cost in battle preview and execution. Verify one opener even without traps.
- [ ] Assassin in `tests/rogue.test.ts`. Test condition setup without affixes, expiration, simultaneous Harm and Bind and blocked attacks.
- [ ] Paladin in `tests/cleric.test.ts`. Verify no Smite or Heal, weapon checks, both extremes and a hybrid sequence crossing midpoint without changing choice.
- [ ] Priest then Cultist as separate changes in `tests/cleric.test.ts`. Table-test both curves at empty, midpoint and full, solo healing, unavailable lethal payments and ordinary fallback.
- [ ] Evoker then Abjurer separately in `tests/concentration.test.ts`. Verify subclass Study lists, Rest, scaling after damage, aura timing and no double refunds on interrupted turns or encounter exit.

## D. Introduce friendly actors with Guardian

- [ ] In `types.ts`, `battle-setup.ts`, `battle-rules.ts` and `battle.ts`, replace the two-entry order with ordered actor IDs and a resume position. Preserve duel RNG order, exact ties, Bind, Gaze, opening actions and heroPending semantics. Run `tests/battle.test.ts`, `tests/boss-combat.test.ts` and `tests/consumable-battle.test.ts` unchanged before adding the third actor.
- [ ] Create `companions.ts` and `tests/companions.test.ts`. Use `Pick<MonsterStats, 'maxHp' | 'attack' | 'defense' | 'initiative'>` for simplified stats. Track current HP and side separately. Test independent initiative, target selection with injected RNG, Squire healing priority, interrupted item turns, incapacity before acting, end on hero death, no friendly drops and next-fight recovery. Show actor, side, HP, target and order in the battle view and log.
- [ ] Add Guardian interception and spending in `tests/companions.test.ts`. Check blocked attacks, one redirection, normal Resource gain, manual Momentum, retaliation against Guarded, incapacitation and scripted boss actions. Compare against Champion at matched equipment.
- [ ] Add Necromancer in the same suite. Verify Preparation cost, replacement, first eligible turn, empowerment expiration, damage diversion protecting Concentration and cleanup on every outcome.

## E. Equipment and release checks

- [ ] After recipe approval add `crafting.ts`, `tests/crafting.test.ts` and an exchange in `src/view/equipment.ts`. Reuse `materials.ts`, `inventory.ts` and `gear.ts`. Test atomic debit and grant, invalid tiers, insufficient stock, reload and availability to solo characters. Verify path selection never strands a player without an effective attack.
- [ ] Add `tests/path-balance.test.ts` for deterministic legal action sequences, separate from exploratory simulations. Compare each path with its siblings at equal level and gear budget in both modes, with two builds, ordinary and rare enemies, bosses and successive encounters. Include early, milestone and high-level play near dice saturation. Record win rate, turns, HP lost, consumables, idle turns and rewards. Investigate dominance across all scenarios, infinite recovery, control locks and gear dependence. Have players assess whether choices are understandable and enjoyable before setting numeric targets.
- [ ] Exercise creation, choice, save reload, both modes and companion turns in Playwright. Update `README.md` with approved rules. Run `npm run verify`. Release the complete menu only after migration checks and solo comparisons pass.
