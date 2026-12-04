# Combat Turn Results Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the latest combat turn readable on a phone with ordered rows and colored Health outcomes.

**Architecture:** Render the visible result from the existing `TurnRolls` entries. Keep the current full-text formatter for Roll details and the live announcement.

**Tech Stack:** TypeScript, HTML, CSS, Vitest, Playwright.

**Spec:** [Combat turn results](../specs/2026-12-04-combat-turn-results-design.md)

## Global Constraints

- Use orange for player damage, green for player healing, red for monster damage, and blue for monster healing.
- Color the Health outcome only. Keep source and outcome readable in text, and keep zero results and absorption neutral.
- Preserve resolution order, existing combat rules, save behavior, the first-turn attack preview, and the single screen-reader announcement.
- Wrap rows at 320 CSS pixels. Keep dice and success counts in Roll details.

## Review Focus

- A monster acting first must get the first row. The final hit still appears on victory or defeat.
- Shield absorption and zero healing must stay neutral. Execute states the outcome without showing a damage number.
- Damage and healing caused by timed effects use the side that caused them. Resource changes stay neutral, including when attached to a colored result.
- A partially resolved turn keeps the events already processed and shows them once when the player chooses a replacement action.

## Task 1 — Render and verify the latest turn

**Files:** `src/view/ui.ts`, `src/style.css`, `e2e/initiative.spec.ts`, `e2e/status-chits.spec.ts`, `e2e/boss-room.spec.ts`, `e2e/class-resources.spec.ts`, and `e2e/cleric.spec.ts`.

- [x] Extend the initiative and phone tests to assert individual result rows, enemy-first ordering, the final row on defeat, and the absence of horizontal overflow at 320 pixels. Cover all four accents and neutral results with controlled combat fixtures. Reuse existing assertions for Roll details, focus, and mid-turn action replacement.
- [x] Run the targeted tests and confirm the row or accent assertions fail against the current presentation.
- [x] Replace `compactTurnResult` with `turnResult(turn: TurnRolls, enemyName: string): string` in `src/view/ui.ts`. Render one list item per event and use the typed event fields to select the accent and reported amount. Cover basic attacks, Exploit, Nuke, Smite, and Harm for outgoing damage, Heal, Aid, and Health Potions for hero recovery, attacks and Venom for incoming damage, and Regenerating and Stitch Flesh for enemy recovery. Keep the initial attack preview and reuse the same renderer on battle and outcome screens.
- [x] Style the rows and semantic accents in `src/style.css`. Verify readable text contrast against the game panel and natural wrapping, including when a row carries a longer enemy or item name.
- [x] Run the targeted browser tests, `npm run typecheck`, `npm test`, `npm run test:e2e`, and `git diff --check`. Confirm passing results before committing the change on the polish branch.
