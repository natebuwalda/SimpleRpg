# Iteration 17 Class Sprites Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for native implementation. Track completion using the checkboxes.

**Goal** — Show class-specific overworld movement and a right-facing battle sprite.

**Architecture** — Load the approved art through Phaser using Vite’s base URL. Keep pose, facing, and the previous rendered tile in the scene. The session and checkpoint already provide world position and class.

**Tech stack** — TypeScript, Phaser, Vite, Vitest, and Playwright.

**Spec** — [Iteration 17 class sprite design](../specs/2026-11-29-iteration-17-class-sprites-design.md)

## Global constraints

- The map uses 16×16 frames. The battle stage uses separate transparent 32×32 right-facing sprites.
- Use saved class IDs directly for the four supported classes. Any change to facing or pose is presentation state.
- Load assets relative to `import.meta.env.BASE_URL`. Both deployments use subpaths.

## Review focus

- The map animation advances on actual movement, including when the viewport scrolls. Repeated renders and blocked moves leave the frame unchanged.
- A Run or victory return preserves the last map pose. Loading or restarting any slot resets it. No art belonging to the previous slot follows the player into the next adventure.
- Stage changes keep the hero visible at the correct scale. A failed image load leaves a visible fallback hero.

## Task 1 — Prepare the battle artwork

**Files** — Add `public/sprites/classes/{warrior,wizard,rogue,cleric}-battle.png`. Update `docs/art/README.md`.

- [x] Use the third column and first row of each enlarged walk sheet. Normalize each export to a transparent 32×32 PNG with the feet aligned and padding on all sides. Preserve the right-facing profile and carried item.
- [x] Inspect all four exports both at native size and enlarged over the stage color. Verify dimensions, alpha, padding, and that the production and acceptance bundles package each file.
- [x] Record the battle filenames and alignment alongside the existing overworld frame map.

## Task 2 — Render the selected class in both scenes

**Files** — Modify `src/view/GameScene.ts`, `src/view/ui.ts`, and `scripts/verify-deployment.mjs`. Add rendered frame coverage in `e2e/class-sprites.spec.ts`.

- [x] Add regression coverage for down pose A at entry, the two poses in all four directions, blocked movement, repeated renders, viewport scroll, and combat return. Verify all four classes load and render their own overworld and battle artwork. Exercise the generic hero fallback with a missing asset.
- [x] Preload each class sheet under a class-specific texture key using the 16×16 frame size. Preload each battle PNG as an image. Set up one reusable hero display object above the background graphics. On the map place it at the visible tile’s top-left. On the stage place its center at x=44 and its frame bottom at y=112. Use the Warrior for the title preview.
- [x] Resolve movement from the difference between the previous and current explored world positions. Keep the previous overworld position and pose while the stage is visible. For a one-tile move, map directions down, left, right, and up to base indices 0–3 and add 4 for pose B. Reset the position and pose alongside the viewport when entering an adventure.
- [x] Render the chosen class’s static battle texture on the battle, victory, and defeat stages. Draw the existing fallback hero when the selected texture is unavailable.
- [x] Publish the Iteration 17 edition label and extend local deployment smoke coverage to verify the dimensions of all eight served assets on each Iteration 17 base path.
- [x] Run typecheck, unit tests, and the full Playwright suite. Check portrait and landscape at 320×568, 390×844, and 844×390, including both base paths and the absence of asset errors. Get one independent review before acceptance handoff.
