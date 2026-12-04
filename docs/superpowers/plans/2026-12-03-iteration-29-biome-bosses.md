# Iteration 29 Biome Bosses Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task by task. Steps use checkbox syntax.

**Goal** — Give the third map in each biome a boss room that opens after the ordinary roster is defeated, then reward the boss win separately.

**Architecture** — Generate the room with the map and save its entrance and boss identity. Derive gate and boss status from the existing defeated-encounter record. Use the normal battle loop and locked award transaction for boss fights, with explicit boss actions and effects layered on top.

**Tech stack** — TypeScript, Phaser, Vite, Vitest, and Playwright.

**Spec** — [Approved Iteration 29 biome bosses design](../specs/2026-12-03-iteration-29-biome-bosses-design.md).

## Global constraints

- Wave 1 stays the Forest tutorial with three Common Slimes. During Phase 2, new tutorial maps also get an optional Slymok room. Preserve the ordinary monster roster and its rewards on all three maps of each biome block, including four Hard Epics per map from Wave 13 onward.
- Use the active rotation's third map as the boss map. Boss rooms arrive at Waves 4, 7, 10, 13, and every third wave under normal rotation. Start with the Dire Boar for the acceptance pilot and validate it before adding the other seven bosses.
- Derive the gate unlock from ordinary encounter progress. Find requires the boss win when a room is present. Permit preparation, equipment changes, consumables, and reachable shops between the ordinary clear and the boss fight.
- Award the boss an additional full wave budget in XP, random gold from 1 through boss threat × wave, and one guaranteed Epic item with ordinary tier and upgrade rolls. Preserve existing XP thresholds, classes, shop stock, trap rules, and ordinary rewards.
- Use the approved boss stat table, fixed mechanics, and wave scaling. Run all normal combat and save checks on both release configurations.
- Offer **Find and Spawn Boss** only on Acceptance, next to an available Find when the current biome has a playable boss. Keep the regular third-map unlock in the production and Acceptance test suites.

## Review focus

- A room with a second route can be entered early, and a blocked entrance can accidentally disconnect an ordinary encounter or shop. Treat sealed and open connectivity as separate checks.
- A stale tab may try to enter the room after the last ordinary win, or award the boss before the ordinary wins are durable. A failed last victory must be retryable with its reward and room unlock in one write.
- On reload, preserve both room progress and the existing safe checkpoint rules. Older capstone maps must finish as generated, including when only some characters have completed the earlier Skill respec.
- An enemy-first round followed by a canceled or unavailable action must never repeat a charge, counter, regeneration tick, or Venom tick.
- Rarity, boss status, and the announced action must remain legible on a phone. The room entrance and combat announcements need meaningful text alongside art.
- A shortcut used at the capstone boundary or repeatedly can lose the current position in the biome rotation. Test the next regular Find after both cases and after reloading the shortcut map.

## Phase 1 — Dire Boar pilot

### Task 1 — Boss catalog, map placement, and gated movement

**Files** — Add `src/game/bosses.ts`, `src/game/boss-room.ts`, and `tests/boss-room.test.ts`. Update `src/game/forest.ts`, `world.ts`, `biome-rotation.ts`, and `types.ts`.

**Interfaces** — Define `BossId`, the boss definition and biome lookup, and `bossStats(id: BossId, wave: number): MonsterStats`. Use the approved eight biome and boss names for the catalog. Enable the Dire Boar during the pilot. Keep `WorldDefinition.encounters` for ordinary monsters and add `bossRoom?: { entrance: Position; footprint: Position[]; bossId: BossId; bossPosition: Position }`. Use a distinct `'boss'` encounter ID in the existing `EncounterId` type. Expose `getBossRoomState(checkpoint): 'none' | 'sealed' | 'open' | 'defeated'`, `canEnterBossRoom(checkpoint, position): boolean`, and `canFindInNextBiome(checkpoint): boolean`.

- [ ] Write the tests that characterize a boss block. Verify the third map comes from the saved rotation, including after an acceptance-only early switch. Verify Wave 1 never gets a room, the early switch cannot skip a block's third map, the pilot creates rooms for the enabled biome, and capped waves still get their ordinary roster. Assert Dire Boar's Wave 4 stats are 16/7/5/5, with +3 each at Wave 13 and +6 each at Wave 16.
- [ ] Write seeded placement tests for every biome and varied dimensions, including 20×20 and deterministic fallback. Assert a single gated route from the main trail, all ordinary encounters, shops, and map features reachable with the entrance sealed, the boss room unreachable while sealed, and all of it reachable after opening. Verify placement reserves the gate and room from ordinary monsters, chest, floor trap, and shops.
- [ ] Run `npm test -- tests/boss-room.test.ts tests/map-feature-placement.test.ts tests/world.test.ts` to see the new expectations fail.
- [ ] Extend the existing bounded terrain generation to reserve an exclusive branch and room with one entrance. Keep the base walkable tiles for geometry and rendering. Overlay the seal in checkpoint-aware movement and reachability checks. Validate the closed map by excluding the entrance and room from ordinary traversal and checking the room has no alternate connection. Keep the placement deterministic under test RNG and provide a validated fallback.
- [ ] Implement room state and Find availability using ordinary defeated IDs plus the boss ID. Gate the early-biome command in the model as well as the UI. Test a return from the unlocked room toward a shop, a walk past the sealed gate, and successful advancement after the boss.
- [ ] Rerun the focused suites and type checking. Commit the catalog, room generation, and tests together.

### Task 2 — Detached boss rewards and durable progress

**Files** — Add `tests/boss-save.test.ts`. Update `src/game/save-keys.ts`, `save-validation.ts`, `save.ts`, `roster-store.ts`, `roster.ts`, `world.ts`, `session.ts`, `loot.ts`, `types.ts`, and `src/main.ts`.

**Interfaces** — Write roster v26, checkpoint v24, and world v6. Read v25/world v5 and earlier using their actual formats. Preserve the Iteration 27 Skill and gear boundary at roster v24 and the monster rarity boundary at v25. Use `rollBossVictoryLoot(wave, threat, rng)` and `isValidBossVictoryLoot(value, wave, threat)` with guaranteed Epic item rarity and the existing tier logic. Store the boss ID at the end of `completedEncounterIds` after all ordinary IDs. Preserve normal victory and encounter settlement shapes.

- [ ] Write migration tests for a real v25 third-map checkpoint and a v25 pending respec slot. Confirm the existing map gets no retroactive room or reward, original bytes are retained, and Find generates future eligible rooms. Keep valid migration fixtures for v16–v24, including property-level version boundaries.
- [ ] Write save validation tests that reject an unknown boss, a boss mismatched to the biome or wave, a missing or overlapping entrance, invalid footprint, sealed-room position, unknown completion IDs, and a boss completion before the ordinary roster is cleared. Test Restart from each room status and the reusable original tutorial world. Save validation reads the boss identity from the saved map, so a pilot save can still finish an existing Dire Boar encounter after the full rollout.
- [ ] Write locked update tests for the final ordinary victory, including a failed write, reload with the gate still sealed, a retry, and a competing tab. Check that a boss victory has its own award, requires the ordinary clear, pays exactly once, and rejects a lower-rarity item, out-of-range gold or tier, and incorrect XP. Check Wave 4 pays an additional 7 XP and Wave 13 pays an additional 20 XP.
- [ ] Run `npm test -- tests/boss-save.test.ts tests/monster-rarity-save.test.ts tests/loot.test.ts` for the failing cases.
- [ ] Save the room layout and save its defeat through the existing transaction. Derive the entrance from durable ordinary victory progress. Show the existing Retry save affordance after a failed final victory and keep boss admission gated until that save succeeds. Permit other ordinary map actions under the current save rules. Validate rewards against the previous persisted encounter and keep the retry payload stable.
- [ ] Extend the shared loot roll to accept guaranteed Epic item rarity while leaving ordinary Rare/Epic monsters, chests, and shops on their existing paths.
- [ ] Rerun save, loot, roster concurrency, and type checks. Commit the save and reward changes.

### Task 3 — Dire Boar combat and turn cues

**Files** — Add `src/game/boss-combat.ts` and `tests/boss-combat.test.ts`. Update `src/game/battle.ts`, `session.ts`, `types.ts`, and `src/view/ui.ts`.

**Interfaces** — Represent a boss in `BattleEnemy` as a distinct enemy kind with `bossId` and stats, reusing the usual hero and enemy combatants. Keep temporary action pattern and effects in the battle state. Expose `nextBossAction(battle)` as a read-only projection. Use structured boss action and damage entries in the existing turn log. Pass the boss identity to the combat and defeat views.

- [ ] Write deterministic tests for normal attack, wind-up, Charge, and repeat. Assert no attack dice on the wind-up, +4 on Charge, and usual defense, Initiative, consumable use, Resource gain, and Shield behavior. The initial and next-action projection should tell the truth for either initiative order.
- [ ] Verify a successful Stealth check skips a queued boss action without advancing the pattern. Check defeat before the boss turn, Run and reentry, and an enemy-first round whose player action becomes unavailable after the boss has acted. Retrying the player action must keep the log and avoid repeating the enemy turn.
- [ ] Run `npm test -- tests/boss-combat.test.ts tests/rogue-stealth.test.ts tests/consumable-battle.test.ts` to observe missing or incorrect behavior.
- [ ] Route boss actions through normal attack resolution and initiative order. Integrate the boss's turn state with the existing retry path for a pending hero action. Show a persistent next-action cue before the player acts and log the wind-up and Charge.
- [ ] Rerun the focused suites and type checking. Commit the pilot combat changes.

### Task 4 — Pilot art, phone flow, and acceptance verification

**Files** — Add `public/sprites/bosses/dire-boar-map.png`, `public/sprites/bosses/dire-boar-battle.png`, and `e2e/boss-room.spec.ts`. Update `src/view/GameScene.ts`, `ui.ts`, `roster.ts`, `src/style.css`, `README.md`, and `scripts/verify-deployment.mjs`.

- [ ] Create original Dire Boar pixel art suitable for the existing 16×16 map markers and 40×40 left-facing battle sprites. Add a distinct room door and boss marker. Keep the room information and battle action cue readable in text.
- [ ] Write a 320×568 browser fixture in a genuine capstone. Check a failed and retried final ordinary win, the unlock notice and coordinates near movement, retained map position, gear and item access before entry, disabled Find until the boss is defeated, and a single Epic reward after reload. Verify the locked gate blocks movement and the room becomes walkable after unlocking. Include a successful test that walking away from an open room leaves the boss available.
- [ ] Check the boss name, entrance status, marker, battle sprite, and next-action cue. Check that ordinary rarity glows and counts remain readable, and that the boss marker disappears on a saved victory. Verify focus and scroll on a phone-sized screen.
- [ ] Run `npm run test:e2e -- e2e/boss-room.spec.ts e2e/monster-rarity.spec.ts` and complete the presentation in the existing Phaser and HTML views.
- [ ] Run type checking, unit tests, full browser tests, build, and `git diff --check`. Keep the Iteration 28 branch in the release verifier and add the pilot path, including door unlock, Wind-up, and a durable Epic reward. Smoke-test Iteration 28 production with the Iteration 29 pilot on acceptance and verify isolated saves. Commit the pilot, then publish to acceptance when authorized and observe the Dire Boar pilot before Phase 2.

## Phase 2 — Complete the eight-biome roster

### Task 5 — Add the remaining boss mechanics and assets

**Files** — Extend `src/game/bosses.ts`, `boss-combat.ts`, `battle.ts`, `types.ts`, `src/view/GameScene.ts`, `ui.ts`, `public/sprites/bosses/`, `tests/boss-combat.test.ts`, and `e2e/boss-room.spec.ts`.

- [x] Add deterministic tests for the approved patterns and numbers. Cover Dragon fog lowering the next basic attack by 2 and expiring after one actual action. Cover Bandit Parry countering once if the boss survives a basic attack, expiring on a class action or item, and preserving normal Shield and Resource handling. Cover Cave Bear's +3 Maul and attack-free recovery.
- [x] Test Scorpion Venom over two hero turns, Aid before Venom, Shield preventing damage, Warrior Resources gained only on positive Health loss, and lethal Venom stopping action and leaving the selected item in the bag. Verify an unavailable action retry cannot apply it twice. Extend the shared start-of-turn preview to show the resulting Health, including Shield.
- [x] Test Basilisk Gaze affecting the next round by −2 successes, working alongside Bind, using the usual raw tie rule, and expiring without changing stored successes. Test Flesh Golem healing once, capped at 5 and maximum Health, interrupting at 3 actual Health loss including Harm, and using a normal attack on the interrupted turn. Test Ogre Hulk activating exactly at half Health, +3 attack and −2 defense persisting through healing, and no second trigger.
- [x] Run `npm test -- tests/boss-combat.test.ts` before implementation. Add boss mechanics through the existing battle actor ordering, incoming and outgoing damage handling, and one-time effect bookkeeping. Add original map and battle art for each boss in the existing art style.
- [x] Enable the remaining biomes. Verify that every biome generates its boss on its third map and that boss-specific cues and sprites match. Run the focused unit, browser, and type checks, then commit.

### Task 6 — Add Slymok to the tutorial

**Files** — Extend `src/game/bosses.ts`, `boss-room.ts`, `boss-combat.ts`, `world.ts`, `save.ts`, `session.ts`, `loot.ts`, `roster-store.ts`, and the boss views. Add Slymok map and battle sprites under `public/sprites/bosses/`. Extend `tests/boss-room.test.ts`, `tests/boss-save.test.ts`, `tests/boss-combat.test.ts`, and `e2e/boss-room.spec.ts`.

- [x] Test that clearing the three Common Slimes opens the Slymok room and enables Find in the same durable write. Verify leaving for Wave 2, choosing to fight, reload, and Restart with or without a Slymok room in the original tutorial. Reject Slymok on a later wave and confirm Find still requires the boss on a biome capstone.
- [x] Test Attack, Puff Up, and Deflate from an opening 8 HP, 4 Attack, 3 Defense, and 3 Initiative. Assert +2 then −2 Defense for the player's next action. Check skipped and retried turns and the displayed preview. Verify one award of exactly 1 XP, 1–3 gold, and a Tier 1 Rare item.
- [x] Run the focused suites before implementation. Reuse the boss room and saved award flows and give Slymok its fixed reward and optional gate rules. Use the original tutorial world to restore the boss on Restart when present. Add the twig-crowned Slime art and phone cues.
- [x] Rerun the focused suites and type checking, then commit.

### Task 7 — Add Find and Spawn Boss on Acceptance

**Files** — Update `src/game/world.ts`, `biome-rotation.ts`, `types.ts`, `save.ts`, `save-validation.ts`, `roster-store.ts`, `src/main.ts`, and `src/view/ui.ts`. Extend `tests/boss-room.test.ts`, `tests/boss-save.test.ts`, `tests/roster-store.test.ts`, and `e2e/boss-room.spec.ts`.

**Interfaces** — Add `canFindAndSpawnBoss(checkpoint: Checkpoint): boolean` and `findAndSpawnBoss(checkpoint: Checkpoint, random?: () => number): Checkpoint` in `world.ts`. Add `findAndSpawnBoss` to the existing UI actions and revision-checked roster commands. Store `bossShortcutFromWave?: number` on `Checkpoint` as the last regular map's wave while the shortcut is active. Reuse the Acceptance build flag and save namespace.

- [x] Add failing generation and rotation tests. A cleared Wave 2 map can spawn a Wave 3 boss in the same biome. Start at the usual spawn with zero ordinary encounters, an open and reachable boss room, unchanged character state and rewards, and the correct Wave 3 boss stats. Verify no shortcut while Find is unavailable, at the wave cap, or without an enabled biome boss. Verify Find after a shortcut from the first, second, and third regular maps, including two consecutive shortcuts and the transition from the tutorial to the first shuffled biome.
- [x] Add failing save and store tests. Reload the same room, position and rotation before and after the boss. Reject a shortcut checkpoint with a missing or mismatched boss, an ordinary roster, or an invalid source wave. Verify the command is rejected on production and on a stale revision. Simulate a failed boss victory save, then assert Retry settles exactly one normal boss reward for the shortcut wave. Verify Restart clears the marker and restores the original tutorial.
- [x] Run `npm test -- tests/boss-room.test.ts tests/boss-save.test.ts tests/roster-store.test.ts` and confirm the new cases fail for the missing shortcut. Generate a fresh map using the existing room placement, omitting the ordinary roster and map features. Use room state and the current biome's enabled boss lookup for eligibility. Give the boss its ordinary scaling and reward based on the actual wave. Keep the saved rotation anchored to the source wave across repeated shortcuts. For regular Find, compute the next biome and block slot from that source and shift the block start by the skipped wave count before saving the next regular map. Clear the shortcut marker on regular Find and Restart. Validate the shortcut's boss-only map with its persisted source wave and continue to validate ordinary maps with their existing rules.
- [x] Add the button alongside Find on Acceptance and wire it through the roster command and normal viewport and focus reset. While on a shortcut map, use regular Find or another boss shortcut when eligible. Hide the early-biome testing button there so regular Find handles resuming the saved rotation. In the browser, verify the button is absent on production, use it to reach an open boss room on Acceptance, reload before the fight, win, reload again, and advance using regular Find. Keep the normal sealed-room playthrough in the same browser suite.
- [x] Rerun the focused unit suites, `npm run typecheck`, and `npm run test:e2e -- e2e/boss-room.spec.ts`, then commit.

### Task 8 — Verify the full release

**Files** — Update `README.md`, `scripts/verify-deployment.mjs`, and the final acceptance fixtures.

- [ ] Verify every boss can appear with Wave 4 strength in a controlled fixture and every biome can host a later scaled encounter. Confirm the same gate, progress, and reward rules under varied boss actions and monster counts.
- [ ] Confirm the normal-rotation full-clear XP benchmark of 222 XP entering Wave 15, including the four additional biome boss awards. With the optional Slymok, confirm the benchmark is 223 XP. Check the same XP thresholds and reward retry behavior across older and newer saves.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, and `git diff --check`. Smoke-test Iteration 28 production with the full Iteration 29 acceptance build, then Iteration 29 on both paths. Check save isolation and absence of runtime and asset failures. Obtain an independent whole-branch review before publishing.
- [ ] For the acceptance playtest, record first defeats, time from ordinary clear to entering the room, choices triggered by boss tells, total XP, and whether the guaranteed Epics change the build. Leave broader balance tuning to later work.
