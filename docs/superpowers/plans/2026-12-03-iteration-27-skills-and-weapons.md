# Iteration 27 Skills and Weapon Types Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task by task. Steps use checkbox syntax.

**Goal** — Expand character Skill allocation, make weapon type determine the basic attack, and carry existing adventures forward through a one-time Skill respec.

**Architecture** — Put the Skill catalog, allocation rules, weapon identity, and roll formulas in the game model. Use the same formulas for combat, exploration, and previews. Upgrade the save format through the existing versioned reader and perform the respec under the existing roster lock.

**Tech stack** — TypeScript, Phaser, Vite, Vitest, and Playwright.

**Spec** — [Approved Iteration 27 design](../specs/2026-12-03-iteration-27-skills-and-weapons-design.md)

## Global constraints

- Skills start at 0, creation provides 12 points with a cap of 5 per Skill, and each level gained awards 2 points. Keep the current Attribute rules, XP curve, and post-creation advancement limits.
- Any class may use Melee, Magic, or Ranged weapons. The type determines the basic attack and is independent of bonuses, rarity, tier, and affixes. Armor effects stay as they are. Mark Evasion, Diplomacy, and Willpower as unused in gameplay.
- Preserve the existing dice rules, enemy pools, initiative tiebreakers, Resource rules, and trap thresholds except for the approved formula and action changes.
- Existing characters keep their adventure and get a one-time respec. Existing production and acceptance saves remain isolated, including their historical keys.

## Review focus

- A swap between weapon types can change the basic action even when the two attack pools have the same size.
- An elixir used in combat must recalculate the equipped attack and both Cleric pools while keeping the existing initiative successes.
- A legacy roster can contain both a Wizard and a Warrior with identical old weapon IDs. Each slot needs its own conversion, including saved shop offers.
- A failed respec write or a competing tab must preserve the draft and saved progress while preventing a second grant of points.
- A migrating hero can have claimed chests, discovered traps, spent traps, and partially consumed elixirs. Keep those outcomes and allow the respec to check a still-hidden trap.
- A high-level legacy character may have more advancement points than a safe JavaScript number can represent after doubling. The count and spending decisions must stay exact.

## Task 1 — Add the Skill catalog and allocation rules

**Files** — Add `src/game/skills.ts` and `tests/skills.test.ts`. Update `character.ts`, `creation.ts`, and `progression.ts`.

**Interfaces** — Export a shared `SKILL_GROUPS` catalog, `SkillKey`, `SkillRatings = Record<SkillKey, number>`, `STARTING_SKILL_POINTS = 12`, `SKILL_POINTS_PER_LEVEL = 2`, and `emptySkills(): SkillRatings`. Provide a validator for the exact 12-key starting allocation with a total of 12 and values from 0 through 5. Use the catalog keys for effective ratings, spent points, and validation.

- [ ] Write tests for precisely 12 starting points, the fifth-point cap, missing and unknown Skill keys, and two points per level including a multiple-level XP award. Test three unspent points at Level 3 after a single point is spent. Test exact point accounting above `Number.MAX_SAFE_INTEGER` with a supported flat-curve character. Use BigInt for the derived point budget and keep the saved level and ratings in their existing numeric forms. Keep the current XP and Attribute assertions.
- [ ] Run `npm test -- tests/skills.test.ts tests/progression.test.ts` and confirm the new tests fail against the old model. Implement the catalog and progression changes. Preserve separate readers for the historical three-Skill character and progression shapes for Task 4.
- [ ] Rerun the focused tests and type checking as the converted consumers land. Commit with the affected callers and fixtures when the new model compiles.

## Task 2 — Type weapons, drops, and shop stock

**Files** — Update `src/game/gear.ts`, `legacy-equipment.ts`, `loot.ts`, `shops.ts`, `shop-save.ts`, and `src/view/equipment.ts`. Extend the gear, loot, and shop tests.

**Interfaces** — Define `WeaponType = 'melee' | 'magic' | 'ranged'`. Give weapons canonical IDs of the form `weapon:<type>:<variant>:<tier>` with the existing rarity and affix suffixes. Armor keeps its current ID. Expose the weapon type on the parsed weapon record and provide `starterWeaponType(classId: ClassId): WeaponType` and `attackForLoadout(loadout: GearLoadout): WeaponType`. The latter returns Melee for an empty slot. A version-gated legacy adapter converts old weapon IDs with an explicit class argument. Current purchases, equipment requests, and loot accept canonical IDs.

- [ ] Write tests for all three canonical weapon types, malformed types, the unchanged armor format, typed starters, and a legacy rare or epic weapon that preserves its properties during conversion. Script the three equal weapon-type intervals. Check a monster reward, chest reward, and shop offer, plus unchanged offer counts, pricing, and sold state.
- [ ] Run the focused gear, loot, and shop suites before implementation. Add the type draw after existing per-item rarity, tier, and affix draws so awarding a weapon type does not change that item's other rolled properties. Keep existing chest branch and stock probabilities.
- [ ] Rerun `npm test -- tests/equipment.test.ts tests/loot.test.ts tests/shops.test.ts tests/map-features.test.ts`. Commit the working gear model with the applicable parser and fixtures.

## Task 3 — Route combat and exploration through the new formulas

**Files** — Update `src/game/combat-actions.ts`, `character.ts`, `battle.ts`, `session.ts`, `types.ts`, `map-features.ts`, and `map-feature-save.ts`. Extend the combat, trap, and consumable tests.

**Interfaces** — Extend `OffensiveAction` to include Ranged. Pass the attack from `attackForLoadout` and whether a Melee weapon is equipped into battle creation. Store the selected action in `BattleState.offense`. Expose a shared Defense pool for combat and trap damage and separate Heal and Smite calculations for combat and the sheet.

- [ ] Add deterministic tests for a Warrior with a Magic weapon, a Wizard with a Melee weapon, and a Rogue with a Ranged weapon; assert each rolls the matching Skill. Cover unarmed Melee, Momentum unavailable without a Melee weapon, Warrior damage-taken Resource gain, Execute with a non-Melee weapon, and Rogue stacks from a zero-damage non-Melee attack.
- [ ] Test the nine formulas in the approved design, including Speed in raw initiative, Stealth independent of Detection, unequal Heal and Smite pools, Arcana-based Nuke, and Defense for both traps and monsters. Test a Cunning elixir in real combat, and check that increasing Detection rather than Stealth rerolls a hidden trap.
- [ ] Run the relevant combat and map suites to observe the new failures. Implement the shared pools and class rules. When an elixir recalculates combat stats, use the existing equipped attack and preserve initiative successes and class state. Rename persisted detection pair access to `detection` and keep once-per-pair checking.
- [ ] Rerun the focused suites plus type checking. Commit the roll changes.

## Task 4 — Migrate saves and commit the respec once

**Files** — Update `src/game/save.ts`, `save-keys.ts`, `roster.ts`, `roster-store.ts`, `shop-save.ts`, and the versioned fixtures. Add `tests/skill-respec-save.test.ts`.

**Interfaces** — Use roster v24 and checkpoint v22 with the current world version. Keep reading v23 and earlier supported versions. Add a per-slot `needsSkillRespec` flag and the locked command `{ type: 'respecSkills'; id: string; expectedRevision: number; skills: SkillRatings }`. Represent pending legacy slots using a valid temporary 12-point allocation with zero Skill investments. Treat that allocation as internal and block play until the player saves a choice.

- [ ] Write migration tests for an older active Warrior and defeated Wizard, typed inventories and merchant offers, prior sources copied at most once on successful writes, and preserved Health, effects, position, wave, gold, XP, equipment properties, claimed chest, and revealed or spent trap. Test two-tab respec contention, failed storage followed by retry, and a Level 5 respec with 8 advancement points available exactly once.
- [ ] Run `npm test -- tests/skill-respec-save.test.ts` before implementation. Validate the old record with its old Skill budgets and item format before converting. Carry level, XP, and curve forward, then clear the old Skill investments. Migrate legacy weapon IDs using the slot's class for owned weapons and shop offers.
- [ ] Preserve detection history for already revealed or spent traps by adapting the old pair field. For a hidden trap, start a fresh detection history when the new Skill allocation saves and perform the first check in that same transaction. Refuse respec after the pending flag clears. Carry the flag on unrelated slot writes and prevent Resume or Restart from bypassing it.
- [ ] Rerun the respec, versioned-save, roster transaction, shop save, and map-feature save suites, then type checking. Commit migration and its tests.

## Task 5 — Update the player interface and verify the release

**Files** — Update `src/view/character-creation.ts`, `ui.ts`, `roster.ts`, `class-action.ts`, `equipment.ts`, `src/main.ts`, and relevant styles. Update `README.md` and `scripts/verify-deployment.mjs`. Add `e2e/skill-respec.spec.ts` and update affected fixtures.

- [ ] Write phone-width and keyboard tests for character creation with 12 Skill points, two advancement points per level, the one-time respec, and resuming an active or defeated adventure afterward. Check that cancel, reload, and write failure preserve the roster and require only one completed respec.
- [ ] Add browser coverage for typed shop and chest items, a Ranged weapon making Ranged available as the basic attack, and an equipment preview that reflects a type change even when displayed dice totals match. Run the focused Playwright tests and observe the missing or incorrect behavior.
- [ ] Reuse the existing Skill allocation controls for the respec and group the 12 Skills for the phone layout. Apply the unused-Skill labels, correct Cleric and Nuke descriptions, and use weapon-driven attack labels and pools throughout. Preserve existing focus, roster capacity, and shop interaction behavior.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, and `git diff --check`. Update the verifier to exercise v23 migration, respec, weapon action selection, and isolated saves. Smoke-test Iteration 26 production with Iteration 27 acceptance, then Iteration 27 on both. Commit and obtain the independent whole-branch review before publishing.
