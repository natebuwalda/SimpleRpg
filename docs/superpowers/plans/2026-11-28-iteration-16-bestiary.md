# Iteration 16 Bestiary Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for native execution. Track progress with the checkboxes below.

**Goal** — Generate three-monster waves from the approved 18-species bestiary and apply each monster’s stats and XP reward in combat.

**Architecture** — Keep the catalog, wave selection, and encounter stat calculation in the game layer. Save species beside the existing encounter IDs and positions. Consume the same resolved encounter stats in combat, autosave reward validation, and the combat display.

**Tech stack** — TypeScript, Phaser, Vitest, Playwright Chromium, and GitHub Pages.

**Spec** — [Approved bestiary and wave-budget design](../specs/2026-11-28-iteration-16-bestiary-design.md).

## Global constraints

- Wave 1 always has three Slimes. Later bestiary waves have three distinct species. Easy, Medium, and Hard cost 1, 2, and 3 and become eligible across the catalog at waves 2, 4, and 7 respectively.
- Budgets for waves 1–12 are `3, 3, 3, 4, 4, 5, 5, 6, 6, 7, 8, 9`. Later budgets are `wave − 3`. Each point above 9 adds one to each combat stat of all three Hard monsters. Keep wave 1022 as the last wave and 1,024 dice as the roll limit.
- An encounter awards its species’ base threat in XP. A full bestiary wave awards `min(budget, 9)` XP. A migrated, unfinished legacy wave retains its original Slime stats and XP until Find or Restart.
- Keep existing combat actions, advancement, gear unlocks, and production/acceptance save isolation. The new roster is v15 and checkpoint v14.

## Review focus

- Equivalent tier mixes get equal selection probability before sampling species. Eligibility and exact cost use the catalog entries, and the initial three Slimes are the sole exception to distinct species.
- Combat and presentation agree on each enemy’s stats and identity, including Stealth detection, enemy dice, and terminal feedback.
- A grouped autosave or retry credits the sum of the actual newly defeated species. Wave, species, placements, and prior defeats cannot be replaced by an ordinary update.
- Upgrading a partially cleared wave preserves its active and defeated encounters, old XP, gear, and original Restart tiles. Invalid current saves enter the existing recovery flow.
- A failed or stale Find preserves the prior roster. The successful write includes the next roster, placements, and any equipment unlock.

## Task 1 — Define the bestiary and select waves

**Files** — `src/game/monsters.ts`, `src/game/waves.ts`, `tests/monsters.test.ts`, `tests/waves.test.ts`.

**Interfaces** — Export `BESTIARY` keyed by stable lowercase species IDs, `MonsterId = keyof typeof BESTIARY`, `MonsterTier = 'easy' | 'medium' | 'hard'`, `MonsterStats = { maxHp: number; attack: number; defense: number; initiative: number; xp: number }`, and `WaveRules = 'bestiary' | 'legacy-slime'`. Each catalog entry carries `name`, `family`, `tier`, `threat`, and its four approved base stats. Export `FIRST_WAVE`, `MAX_WAVE`, `isWave(value: unknown): value is number`, `waveBudget(wave: number): number`, `selectWaveMonsters(wave: number, rng?: RandomSource): readonly [MonsterId, MonsterId, MonsterId]`, `isValidWaveRoster(species: readonly MonsterId[], wave: number, rules: WaveRules): boolean`, and `monsterStats(id: MonsterId, wave: number, rules: WaveRules): MonsterStats`.

- [x] Test all 18 exact catalog rows. Assert `waveBudget` at 1–15 and 1022. Test that wave 1 always returns `['slime','slime','slime']` and waves 2 and 3 exclude Medium and Hard. Use first/last eligible mix selections to cover both mixes on waves 7, 8, and 10. Check distinct species and exact costs through wave 15, plus all Hard at wave 1022.
- [x] Test `monsterStats('mantis', 12, 'bestiary')` as `{ maxHp: 7, attack: 12, defense: 5, initiative: 8, xp: 3 }` and waves 13 and 14 with +1 and +2 on the four stats and XP 3. Assert old wave 8 Slimes give four 10s and 8 XP. Sum full clears of waves 1–14 for 81 XP and verify a fresh character reaches level 6.
- [x] Run the new unit files and observe the missing catalog and wave rules fail.
- [x] Implement eligibility from tier and wave, with the special start handled upfront. Enumerate valid three-species sets, bucket by the sorted tier mix, sample a bucket uniformly and then choose an eligible trio uniformly. Shuffle the chosen trio before placement. Reuse eligibility, distinctness, and cost rules during validation. Keep one shared stat calculation for base stats, legacy Slimes, the overflow bonus, and rewards.
- [x] Run the focused catalog, wave, and progression tests.

## Task 2 — Persist encounters and resolve their battles

**Files** — `src/game/types.ts`, `world.ts`, `battle.ts`, `session.ts`, `save-validation.ts`, `save.ts`, `save-keys.ts`, `roster.ts`, `roster-store.ts`, `main.ts`, `tests/fixtures.ts`, `tests/bestiary-save.test.ts`, and affected battle and save tests.

**Interfaces** — Store `EncounterPlacement = { id: EncounterId; position: Position; species: MonsterId }`, `world: { version: 3; encounters: EncounterPlacement[]; ...geometry }`, `initialEncounters: EncounterPlacement[]`, `wave: number`, and `waveRules: WaveRules` in checkpoint v14. Keep the existing `slime-1` through `slime-3` encounter IDs stable and treat them as slot IDs. Rename world and UI actions to `findMoreMonsters`, with `canFindMoreMonsters` and `getRemainingMonsterCount`. Add `BattleEnemy = { species: MonsterId; stats: MonsterStats }`. Make `createBattle` take a resolved `BattleEnemy` in place of its slime level argument. Use `enemy` as the non-player combatant tag. Carry the enemy species with victory, defeat, and any displayed escape log.

- [x] Add combat regressions using a wave 8 Mantis (12 Attack), Cerberus (12 Initiative), and Ghast (11 Defense). Check Melee and Magic roll against the encountered monster’s Defense, Nuke uses that Defense, and Rogue Stealth rolls against that monster’s Initiative. Check threat awards of 1, 2, and 3, including a Run and return that leave species and XP intact. Use a shared legacy-Slime test fixture for earlier deterministic combat scripts.
- [x] Add save regressions for a v14 roster with a partially cleared wave 8. Preserve all placements and completed IDs, then win against a legacy Slime for 8 XP. Find wave 9 and verify three distinct species totaling 6 threat, preserving gear. Verify Restart restores the original wave 1 placements and keeps earned advancement and unlocks. Cover invalid species, duplicate later species, illegal tier/mix, wrong budget, invalid tiles, and malformed legacy state.
- [x] Test a grouped save at wave 7 with two Easy enemies and one Hard. Completing the Hard and one Easy grants exactly 4 XP; trying to credit 2 or change the species fails. Test retry after a failed write, stale revisions, and concurrent Find at waves 3 and 7, including the matching equipment unlock and unchanged prior checkpoint on failure.
- [x] Run the focused combat and save regressions and observe them fail on the missing behavior.
- [x] Replace hard-coded Slime stat use with the encounter’s resolved enemy. Store immutable identity and stats on battle entry. Award XP from the encountered enemy. In `validUpdate`, compare wave, rules, encounter roster, and original placements, and compute reward from only newly completed IDs using `monsterStats`.
- [x] Upgrade v6–v14 rosters to v15 on absence of a current key. Read world v2 `slimes`, `initialSlimes`, and `slimeLevel` for older checkpoints. Preserve v5’s original placement fallback. Convert older current and initial placements to Slime species and mark the saved active wave `legacy-slime`. Require world v3, budget-valid current species, and three original Slimes on current saves. Keep prior save bytes and the version-independent Web Lock. Use `bestiary` for new adventures, successful Find, and Restart.
- [x] Update current fixtures and leave representative historical saves on their original keys and shapes. Run `npm run typecheck` and `npm test`.

## Task 3 — Show the wave and current monster

**Files** — `src/view/ui.ts`, `src/view/GameScene.ts`, `src/view/roster.ts`, `e2e/helpers.ts`, `e2e/slime-levels.spec.ts`, and affected browser fixtures.

- [x] Add browser regressions for the original three-Slime start, **Find more monsters** after clearing, and a deterministic mixed wave. Assert the exploration list shows each monster’s name, difficulty, tile, and defeated state. Enter a non-Slime encounter and verify the name in the heading, Turn Order, and attack or Stealth feedback. Verify Run leaves the same roster, reload keeps the list, and Restart restores the Slimes. Run the browser regressions against the integrated UI and confirm the new roster and combat labels.
- [x] Render a collapsible **Monsters** list from saved encounters, including defeated markers and coordinates in the same format as Position. Reuse existing map markers for encounter tiles. Render the current monster name and its Health and Defense from battle state. Use its name in logs and previews across Opening Prepare, Stealth detection, Nuke, and ordinary attacks. Preserve the separate opening announcement and existing focus guards.
- [x] Update the current browser save key and fixtures, retaining historical inputs where migration is under test. Verify the roster and combat labels at 320×568, 390×844, and 844×390. Run the full Playwright suite.

## Task 4 — Verify release and record the balance target

**Files** — `README.md`, `scripts/verify-deployment.mjs`, `src/view/ui.ts`.

- [x] Set `ITERATION 16`. Update README with budget, scaling, threat XP, and migration. Extend the verifier for Iteration 15 on main and Iteration 16 on acceptance, then both paths at Iteration 16. Preserve the old `Find more slimes` and wave-based rewards in pre-16 smoke branches. On Iteration 16, verify a first wave-two Easy win credits 1 XP, then a second brings the fresh character to `Level 2 · 5 / 15 total XP`. Verify saved species and a named non-Slime encounter while retaining equipment, Stealth, and save-isolation checks.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, and `git diff --check`. Smoke-test local Iteration 15/16 and 16/16 layouts and stop the test servers. Run one independent branch review, address material findings, and verify CI on the draft PR’s final revision before acceptance handoff.
- [ ] For the acceptance playtest, record first defeat by class, build, wave, and monster. Include gear, total XP, and whether the player acted. Compare several runs against the wave 15 target, using 81 XP and level 6 on entering wave 15 after fourteen full clears as a check on the test setup.
