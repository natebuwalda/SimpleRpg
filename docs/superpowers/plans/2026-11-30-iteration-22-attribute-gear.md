# Iteration 22 Attribute Gear and Encounter Rewards Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for native implementation. Track progress with the checkboxes.

**Goal** — Make Skill points the only level-up spend, add Attribute gear that drops from encounters, and track gold.

**Architecture** — Use one equipped-character calculation wherever the game reads effective Attributes. Roll each victory reward in the session and carry it into the locked save as a per-encounter award. Keep equipment changes as an owned-item swap transaction.

**Tech stack** — TypeScript, Phaser, Vite, Vitest, and Playwright.

**Spec** — [Approved Iteration 22 design](../specs/2026-11-30-iteration-22-attribute-gear-design.md)

## Global constraints

- Keep base character creation, cumulative XP, and one point per new level. Spend points on Combat, Subterfuge, or Lore. Refund prior Attribute investments.
- One weapon and one armor slot. Each supports three single-Attribute variants at +2 × tier and three hybrids at +tier to each Attribute.
- Equip two Tier 1 starter pieces. Warrior and Wizard get Prowess/Resistance, Rogue gets Prowess/Cunning, and Cleric gets Cunning/Resistance. Remove wave unlocks.
- A victory guarantees integer gold from 1 through monster threat × wave and has a 50% chance of one gear drop. Base tier is `ceil(wave / 4)`, followed by a 25% +1 roll and, only on success, a 5% roll for another +1.
- Keep XP, loot, and encounter completion atomic. Keep the combat dice caps and use the unequipped build to check whether a Skill increase is legal.
- Use roster v19, checkpoint v17, and world v4. Read v19, v18, v17, then v16 by first present key on the same site. Preserve the older source bytes.
- Gold has no spending action. Chests, shops, crafting, consumables, and boss content are outside this iteration.

## Review focus

- Dropped gear can affect every use of an Attribute, including Rogue Stealth, Wizard Nuke, Cleric Heal and Smite, raw Initiative, Health, and resource capacity. Apply bonuses exactly once.
- Gear swaps preserve current Health and carried Resources below the new caps, conserve quantities, and reject unowned or wrong-slot items.
- The nested +2 draw occurs only after a successful upgrade. Wave 13 can drop a Tier 4 base item, and a tutorial victory can produce a Tier 3 item.
- Two failed-save victories retain both rolled rewards. A retry or a stale tab cannot grant a second reward for the same encounter.
- Refund points and convert gear once when a v16–v18 roster is read, even if the initial migration write fails. Retain progress and the exact saved maps.

## Task 1 — Define gear, inventory, and Skill advancement

**Files** — Add `src/game/gear.ts`. Update `src/game/progression.ts` and its tests. Replace `tests/equipment.test.ts` with tests of Attribute gear. Keep the old catalog available for migration until Task 3.

**Interfaces** — In `gear.ts`, define `GearSlot = 'weapon' | 'armor'` and `GearVariant` as `prowess`, `cunning`, `resistance`, `prowess-cunning`, `prowess-resistance`, or `cunning-resistance`. Define canonical `GearId` strings as `slot:variant:tier`. Define `GearLoadout = Record<GearSlot, GearId | null>` and `GearInventory = Partial<Record<GearId, number>>` for unequipped pieces only. Export `starterGear(classId: ClassId): GearLoadout`, `readGear(id: unknown): { id: GearId; slot: GearSlot; variant: GearVariant; tier: number } | null`, `withGear(character: Character, loadout: GearLoadout): Character`, and `swapGear(current: GearLoadout, inventory: GearInventory, next: GearLoadout): { equipment: GearLoadout; inventory: GearInventory } | null`.

- [ ] Add gear tests for all class starters, all six variants in either slot at T1 and T3, and additive bonuses from two pieces. Check malformed IDs, wrong slots, and a valid Tier 4 item. Use the maximum obtainable base tier at `MAX_WAVE` plus two as the upper bound for item IDs.
- [ ] Add tests for swapping both slots together, equipping one of two identical copies, returning the old piece, unequipping a slot, and rejecting an unowned piece or unchanged loadout. Test that the original snapshots are immutable on failure.
- [ ] Change progression tests to reject an Attribute spend and preserve valid Skill spending. Test refund by zeroing old Attribute investments after validating their original budget. Assert level, XP, Skill ranks, and the exact increase in available points. Keep Attribute investments at zero in normalized current progression and preserve the existing unequipped Skill cap.
- [ ] Run `npx vitest run tests/equipment.test.ts tests/progression.test.ts`. Confirm the new rules fail before implementation.
- [ ] Implement gear ID parsing, bonus application, stacking and swapping. Implement Skill-only spending and `refundAttributePoints(progression: Progression): Progression`. Keep base character creation separate from equipped stats.
- [ ] Re-run the focused tests and `npm run typecheck`. Commit the gear and advancement rules.

## Task 2 — Apply gear in game and roll victory loot

**Files** — Add `src/game/loot.ts` and `tests/loot.test.ts`. Update `src/game/types.ts`, `world.ts`, `session.ts`, `battle.ts`, and the focused class, session, and gear tests.

**Interfaces** — Current checkpoints hold `equipment: GearLoadout`, `inventory: GearInventory`, and `gold: string` as a canonical nonnegative decimal balance. Export `equippedCharacter(checkpoint: Pick<Checkpoint, 'character' | 'progression' | 'equipment'>): Character`. Battle receives the effective equipped character and caps dice when forming pools. Export `rollVictoryLoot(wave: number, threat: number, rng: RandomSource): { gold: number; gear: GearId | null }` and `VictoryAward = { encounterId: EncounterId; loot: ReturnType<typeof rollVictoryLoot> }`. Share `applyVictoryLoot(checkpoint: Checkpoint, loot: VictoryAward['loot']): Checkpoint` between session and transaction code. Add an optional fourth RNG argument to `transition` for loot, defaulting to `Math.random`, so scripted combat rolls need no extra dice. Victory state carries its award and an in-memory checkpoint that includes that reward.

- [ ] Add deterministic loot tests. Draw gold, gear chance, tier upgrades, slot, then variant. Assert no rarity draws when gear does not drop and no second upgrade draw unless the first succeeds. Test boundaries at 0.5, 0.25, and 0.05, both gold endpoints, and base tiers at Waves 1, 4, 5, 8, 9, and 13.
- [ ] Add session tests for new and restarted class stats, victory restoration, one gear award plus gold and XP, and zero rewards for Run and defeat. Test duplicate gear stacking and exact decimal gold accumulation. Cover all four classes’ Attribute-based actions and cap equipped rolls at 1,024 dice.
- [ ] Run the focused loot and session tests and confirm the new behavior fails before implementation.
- [ ] Use the equipped build for New Game, Restart, battle entry, HP restoration, and Attribute-linked actions. Remove double application of gear and the old Find unlock. Keep the equipped item set when restarting and derive carried Resource initialization from it.
- [ ] Roll rewards once when a living encounter becomes defeated. Use the species’ base threat for gold and ordinary rules for XP. Preserve the in-memory totals when leaving the victory screen.
- [ ] Re-run focused tests and typecheck. Commit the combat and victory rules.

## Task 3 — Persist and migrate owned gear and rewards

**Files** — Update `src/game/save.ts`, `save-keys.ts`, `roster.ts`, `roster-store.ts`, `save-validation.ts`, `types.ts`, and `src/main.ts`. Move old gear validation/conversion to `src/game/legacy-equipment.ts`. Add `tests/loot-save.test.ts` and update current store/save fixtures.

**Interfaces** — The store’s `equip` command takes a proposed `GearLoadout`. Its `update` command takes `awards: VictoryAward[]` alongside its checkpoint. Keep an ordered per-session pending award list in `main.ts`. Store validates its expected revision under the existing site lock. Current normal autosave validates gold and inventory against those awards and the durable prior checkpoint.

- [ ] Add tests for a grouped retry with two victories, a stale tab, a duplicate or missing encounter award, wrong reward ranges, and unauthorized inventory or gold changes. Check an equip swap conserves items and clamps HP and carried Resources without refilling either. Verify Find and Restart retain the bag, equipped gear and gold.
- [ ] Add migration fixtures for v18, v17, and v16. Validate their original rules before converting. Verify tier-preserving legacy hybrid conversions, Tier 1 fallback for an empty slot, zero gold, empty inventory, Skill-only points, preserved world, partial defeats, and new HP/Resource caps. Test first-present-key corruption and retries with the legacy source unchanged.
- [ ] Run the save tests and confirm the new failures before updating the transaction and parser.
- [ ] Validate current checkpoints using the equipped maxima and keep personal Skill cap validation based on the unequipped build. Accept v19 only on the current key, copy forward a valid older roster on its first successful write, and retain the exact fallback generation for reset confirmations.
- [ ] For each store update, require one award per newly defeated encounter. Validate its gold against the wave and threat and its gear tier against that wave’s allowed range. Apply rewards in encounter completion order and compare with the submitted bag, gold and XP. Bank awards in the main session before saving and clear them only after a successful write or explicit discard. Keep pending awards across victory acknowledgement and save retry.
- [ ] Apply gear changes and clamp HP/Resources in one locked write. Verify invalid swaps and failed writes leave durable gear and balances untouched.
- [ ] Run `npm run typecheck` and `npm test`. Commit the migration and locked save behavior.

## Task 4 — Show owned gear, gold, and skill-only spending

**Files** — Update `src/view/equipment.ts`, `ui.ts`, `roster.ts`, and `character-creation.ts` where final starter stats are shown. Update `README.md` and `scripts/verify-deployment.mjs`. Add `e2e/loot.spec.ts` and update existing equipment, combat, roster, and progression fixtures where starter stats or save keys change.

- [ ] Add a phone browser test that earns gold and gear, sees both rewards, and compares and equips the drop. Verify the old item returns to inventory, duplicate quantities render, a save failure retries the same award, and reload retains the result.
- [ ] Add coverage for the four previews, no level-up Attribute controls, unchanged creation budgets, and accessibility of inventory and apply controls in portrait and landscape. Explicitly verify wrong-slot or unowned gear cannot be applied through the UI’s command path.
- [ ] Render slot, tier, Attribute bonuses, and duplicate quantities. Use the character sheet’s existing controls to preview an owned loadout and save swaps during exploration. Show current gold and actual equipped stats. Show gear and gold alongside XP on victory. Keep controls and focus usable while saving and on retry.
- [ ] Label the release Iteration 22. Update the verifier to retain its Iteration 21 production checks and exercise v18 migration, both starter pieces, a normal victory, gold persistence, and isolated saves on Iteration 22.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, and `git diff --check`. Verify Iteration 21 production with Iteration 22 acceptance, then Iteration 22 on both local paths. Commit the UI and verification. Request one independent whole-branch review before acceptance deployment.
