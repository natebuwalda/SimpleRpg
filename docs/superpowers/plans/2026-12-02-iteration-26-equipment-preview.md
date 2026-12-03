# Iteration 26 Equipment Preview Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans or superpowers:subagent-driven-development to implement the plan. Steps use checkbox syntax for tracking.

**Goal** — Make an equipment swap's stat and Health changes easy to read before applying it.

**Architecture** — Compare the equipped and proposed loadouts from the same checkpoint. Use the existing effective-character, capped combat-stat, affix, and Health-clamp functions. Render the comparison in the picker and update it through the existing selection handler and accessible status region.

**Tech stack** — TypeScript, Vite, and Playwright.

**Spec** — [Equipment preview design](../specs/2026-12-02-iteration-26-equipment-preview-design.md)

## Task — Show equipment changes and verify Apply

**Files** — `src/view/equipment.ts` for the comparison and picker. `src/view/ui.ts` for wiring the initial render and selection changes. `src/style.css` for wrapping if needed. `e2e/equipment.spec.ts` for coverage.

**Interfaces** — Change `equipmentPreview` to take `(checkpoint: Checkpoint, draft: GearLoadout): string` and `equipmentPicker` to take `(checkpoint: Checkpoint, draft: GearLoadout, canChange: boolean): string`. Compare against `checkpoint.equipment`. Compute proposed Health with `clampConsumableCaps({ ...checkpoint, equipment: draft })` and derive both stat views with `adventureCharacter`.

- [ ] Update the existing keyboard and phone viewport tests for the new comparison. Add a round-trip swap using a build with 13 maximum Health before equipping a Tier 4 Prowess/Resistance weapon. Assert the Cunning swap previews **21/21 → 13/13** while the live Health and save remain at **21/21**. Apply it, then preview and apply the reverse swap. Assert both the reverse preview and the resulting Health show **13/21**, including after reload.
- [ ] Check that unchanged scores are omitted and a same-stat swap still displays an affix action gained, lost, or changed in tier. Exercise an active Attribute Elixir in the preview so its bonus contributes once to both sides.
- [ ] Run `npm run build` and `npx playwright test e2e/equipment.spec.ts`. Confirm the new preview assertions fail against the existing all-stat display.
- [ ] Implement the comparison and wire both render paths to it. Keep the existing draft validation, Apply rules, and focus behavior. Add signed deltas to the changed rows and compact wrapping for narrow screens.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, and `git diff --check`. Verify the equipment changes at the existing portrait and landscape viewport sizes, then commit on `codex/iteration-26` for acceptance testing.
