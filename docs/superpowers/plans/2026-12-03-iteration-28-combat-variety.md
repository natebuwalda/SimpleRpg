# Iteration 28 Combat Variety Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task by task. Steps use checkbox syntax.

**Goal** — Generate varied wave sizes and make individual monsters more distinctive and rewarding through rarity and affixes.

**Architecture** — Store the species, rarity, and assigned affixes with each encounter on the map. Derive stats and rewards from that record and keep triggered affix state in the encounter. Keep the original wave rules available for migrated maps until Find creates a new wave.

**Tech stack** — TypeScript, Phaser, Vite, Vitest, and Playwright.

**Spec** — [Approved Iteration 28 combat variety design](../specs/2026-12-03-iteration-28-combat-variety-design.md).

## Global constraints

- Wave 1 remains Forest with three Common Slimes. Rare adds one threat and one affix. Epic adds two threat and two distinct affixes. Rare unlocks at Wave 2 and Epic at Wave 4. Medium and Hard species unlock at Waves 4 and 7.
- Monster budgets by wave are 3, 4, 5, 7, 8, 10, 11, 13, 14, 16, 18, 19, then 20 from Wave 13 onward. The cap produces four Hard Epics with +1 to all four base combat stats per subsequent wave.
- Affix tier is the base wave gear tier capped at 3. Keep the current XP curve, class rules, trap budget and scaling, terrain, shops, and chest rules.
- A Rare drops one gear piece at the ordinary item rarity roll. An Epic drops one Rare-or-Epic piece and retains the wave's existing Epic chance. Common keeps the ordinary 50% drop chance.
- Rare has a blue glow. Epic has a purple glow. Common has no glow. Use both map and battle sprites and preserve their existing difficulty palettes. Show written rarity and affix information.
- Migrate saves without altering existing wave composition, rewards, XP, inventory, features, or pending respecs. Keep production and acceptance storage isolated.

## Review focus

- An old Wave 15 has different monster stats from a newly generated Wave 15 at the same level. Both must survive a reload with their own stats and rewards.
- A hit completely absorbed by Guarded consumes it without starting Regenerating. A later wound can trigger both Regenerating and Frenzied. Heal above half without losing or doubling Frenzied.
- A hidden, defeated, or offscreen monster must not leave glow on a reused sprite. Six live monsters and a battle transition must fit the existing display.
- A failed or stale victory write must never award an Epic drop twice. Validate loot against the saved encounter rather than the submitted reward metadata.
- A prior v24 roster may contain a mix of pending and completed Skill respecs. A format upgrade must preserve each slot's status.

## Task 1 — Model rarity and generate variable waves

**Files** — Add `src/game/monster-rarity.ts`. Update `src/game/types.ts`, `waves.ts`, and `world.ts`. Extend `tests/waves.test.ts`, `tests/world.test.ts`, and their shared fixtures.

**Interfaces** — Define `MonsterRarity`, `MonsterAffix`, and `MonsterVariant = { species: MonsterId; rarity: MonsterRarity; affixes: MonsterAffix[] }`. An `EncounterPlacement` adds its ID and tile to `MonsterVariant`. Expose `monsterThreat(monster: MonsterVariant): number`, `monsterAffixTier(wave: number): 1 | 2 | 3`, `selectWaveMonsters(wave: number, rng?: RandomSource): MonsterVariant[]`, and `isValidRarityRoster(monsters: readonly MonsterVariant[], wave: number): boolean`. Keep the existing `bestiary` rules for old waves. Add the persistent `rarity` wave rule for new maps. Model monster scaling for both modes and retain the old scaling function for traps.

- [ ] Write generation tests for the exact budget at each wave through 13 and for the maximum supported wave. Verify Wave 2 can generate 2, 3, or 4 monsters and Waves 10–12 can generate 4, 5, or 6. At Wave 13 assert four distinct Hard Epics, two unique affixes each, total threat 20, no base scaling bonus yet, and +1 to each base stat on Wave 14. Check boundaries at Waves 4, 5, 8, and 9 for affix tier and at Wave 13 for the cap.
- [ ] Write placement tests spanning all biomes and multiple seeds. Assert that six placements can be unique, reachable, and off the spawn, shops, chest, and floor trap. Verify Find stays locked until all placed IDs are defeated and a full clear advances only one wave.
- [ ] Run `npm test -- tests/waves.test.ts tests/world.test.ts` for the failing behaviors.
- [ ] Implement bounded composition selection. Enumerate valid tier and rarity multisets up to six monsters, select a feasible count uniformly, then select a feasible mix uniformly within it. Sample species without replacement within each tier and affixes without replacement per monster. Keep the old three Slime IDs for the tutorial and migrated maps. Use `monster-1` through `monster-6` as needed on newly generated Wave 2+ maps. Derive placement count from the requested roster. Keep legacy generation and fixture compatibility until Task 2 wires the new model into saves.
- [ ] Run the focused suites and `npm run typecheck`. Commit the model, generator, and placement tests.

## Task 2 — Persist encounter variations and validate rewards

**Files** — Update `src/game/save-keys.ts`, `save.ts`, `save-validation.ts`, `roster.ts`, `roster-store.ts`, `world.ts`, `session.ts`, and `loot.ts`. Add `tests/monster-rarity-save.test.ts`. Extend `tests/loot.test.ts`, `tests/bestiary-save.test.ts`, and the historical fixture tests.

**Interfaces** — Use roster v25, checkpoint v23, and world v5 for normalized saves. Read worlds v4 from v24 and earlier through the historical parser and normalize their encounters as Common with empty affixes. Keep `bestiary` on their current wave and switch to `rarity` on the next Find or Restart. New games use `rarity`. Add encounter-aware stat and reward lookups that are shared by `session` and the locked roster update. Add `rarity: MonsterRarity = 'common'` as the final argument to `rollVictoryLoot(wave, threat, rng, rarity)` and `isValidVictoryLoot(value, wave, threat, rarity)`.

- [ ] Write migration fixtures with a genuine v24 Wave 15 roster, containing an active slot with completed encounters and a defeated slot pending Skill respec. Verify preserved coordinates, feature outcomes, shop stock, weapon types, progression, pending flags, and old scaling. Reload after the first successful write, then Find and verify the next map follows the new mode. Verify Restart keeps the original tutorial positions and Common Slimes. Keep the source bytes untouched. Keep v16–v23 readers and their existing Skill respec behavior.
- [ ] Write current-format rejection tests for an unknown or duplicate affix, invalid rarity, wrong affix count, disallowed unlock, incorrect count or total threat, duplicate IDs or tiles, a completion ID missing from the map, and encounters overlapping reserved features. Validate each world against its own mode. Validate the initial world as the tutorial regardless of the current wave. Keep the first-present-version rule for malformed data.
- [ ] Script Common drops just below and at 50%. Verify Rare always drops and can roll Common. Verify Epic always drops and promotes Common to Rare while retaining actual Epic affixes and the existing tier upgrade logic. Assert Wave 13 Hard Epic awards 5 XP and gold in 1–65, and a later Hard Epic still awards 5 XP. On a locked update, reject missing guaranteed gear, Common gear from an Epic, excess gold, wrong XP, forged encounter rarity, unknown IDs, and duplicate or stale rewards. Simulate a failed write followed by a successful retry with the same awards.
- [ ] Run `npm test -- tests/monster-rarity-save.test.ts tests/loot.test.ts tests/bestiary-save.test.ts` for the expected failures.
- [ ] Implement migration and exact composition validation. Separate the existing Skill-data format boundary at v24 from the current roster version. Read v24 pending flags as saved. Keep v23-and-earlier legacy decisions. Derive valid completion IDs from the parsed world. Implement reward validation against the previous saved placements. Leave chest and shop item generation unchanged. Wire generated adventures and Find to the new rule.
- [ ] Run the affected save and reward suites, plus `npm run typecheck`. Commit versioned saves, generation, and rewards together with their fixture changes.

## Task 3 — Resolve monster affixes in combat

**Files** — Update `src/game/battle.ts`, `types.ts`, `session.ts`, and `monster-rarity.ts`. Add `tests/monster-affix-battle.test.ts`. Extend dice, initiative, class-resource, and gear-affix tests where the move paths intersect.

**Interfaces** — Pass the saved monster variant and the derived affix tier to battle creation. Track whether Guarded has been used, whether Frenzied is active, and whether Regenerating is waiting, active with ticks remaining, or exhausted. Store this state in `BattleState`, never the world. Emit structured turn entries for blocks, healing, and frenzy activation. Pass the same variant to the battle and defeat stage when resolving the battle result.

- [ ] Write deterministic Swift tests that compare rolled dice and raw Initiative on a tie, plus a capped high-wave roll. Test Guarded on a blocked basic attack and successful hits, on Nuke or Smite and Exploit, and on Harm with lethal pre-mitigation damage. Confirm Execute still instantly defeats when eligible. Verify roll summaries report actual damage and distinguish normal defense from Guarded absorption.
- [ ] Write Regenerating and Frenzied tests for player-first and enemy-first order. Confirm full absorption never arms either effect. Test a surviving wound to exactly half Health, same-round healing for a player-first hit, two healing turns, persistent Frenzy above half, and no extra dice on a second crossing. Verify a Harm tick can arm regeneration for a following turn, regeneration precedes Harm, and lethal damage skips healing. Verify escape and reentry preserve the variant and reset encounter effects.
- [ ] Run `npm test -- tests/monster-affix-battle.test.ts` and confirm failures reproduce the missing effects.
- [ ] Route enemy Health loss from basic attacks, Nuke, Exploit, Smite, and Harm through one damage path. Apply Guarded to positive damage before subtracting from Health, including overkill. Arm Regenerating only after surviving Health loss. Activate Frenzied at half Health or lower and clamp its attack dice at the existing cap. Tick Regenerating at the start of the enemy turn before Harm and the existing Stealth check. Preserve existing resource costs, initiative successes, and the Execute shortcut.
- [ ] Rerun the focused and related combat suites with type checking. Commit the battle changes and tests.

## Task 4 — Show rarity on maps and in combat

**Files** — Update `src/view/GameScene.ts`, `src/view/ui.ts`, `src/view/roster.ts`, and `src/style.css`. Add `e2e/monster-rarity.spec.ts` and extend `e2e/monster-sprites.spec.ts` and `e2e/sprite-pixels.ts`.

**Interfaces** — Reuse the model's rarity and affix data for both Phaser and text. Resolve blue and purple styling in the view. Keep the monster sprite pixels and dimensions. Draw a thin glow outside opaque sprite pixels using the existing textures and a fallback for missing images.

- [ ] Seed a six-monster map on a 320-pixel-wide phone viewport. Assert accurate counts in the roster and exploration, text labels and scaled affix descriptions in the Monsters list and before the first battle action, and no horizontal overflow.
- [ ] Verify the pixels around a Common Medium sprite, a blue-glowing Rare, and a purple-glowing Epic on the map and battle stage. Move or reuse sprite slots, defeat a monster, and check that no stale glow remains. Preserve the surviving monster's glow on the defeat stage. Confirm affix triggers appear in the combat log and are announced.
- [ ] Run `npm run test:e2e -- e2e/monster-rarity.spec.ts e2e/monster-sprites.spec.ts` and observe missing presentation.
- [ ] Size the reusable monster sprite pool from the maximum encounter count. Clear or hide both images and any glow layers on each redraw before reusing them. Render written rarity and fixed strengths alongside the existing enemy details. Update all fixed denominators and the release badge to Iteration 28.
- [ ] Rerun the focused phone and sprite suites. Commit the presentation.

## Task 5 — Verify release and update game reference

**Files** — Update `README.md` and `scripts/verify-deployment.mjs`. Update the versioned browser fixtures and release smoke checks.

- [ ] Update the player reference for variable counts, rarity, affix triggers, XP and gear rewards. Preserve the earlier release behavior in the deployment verifier by retaining the v23/v24 inputs for the Iteration 27 smoke.
- [ ] Add a release smoke for a v24 adventure that resumes with old wave rules and advances to a varied saved wave. Verify a guaranteed Rare or Epic drop in the appropriate seeded encounter, written rarity, and reload persistence. Smoke-test Iteration 27 production with Iteration 28 acceptance, then Iteration 28 on both. Verify separate saves and no asset or runtime errors.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, and `git diff --check`. Check each completes successfully after the final changes. Commit the release documentation and verifier, then obtain an independent whole-branch review.
- [ ] Put the build through acceptance when requested. Capture wave clear times, first defeat, level, total XP, and affixes that affected decisions. Use 168 XP and Level 8 as the Wave 15 entry benchmark for a full clear. Leave balance tuning to a later iteration.
