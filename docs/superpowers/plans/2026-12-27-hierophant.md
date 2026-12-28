# Hierophant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Add a playable level 10 Hierophant and a shared Cleric Devotion display.

**Architecture:** Use saved specialization and existing Resources. Apply bonuses when rolling and present them from the same calculation. Keep the Cleric art until the new set arrives.

**Tech Stack:** TypeScript, Vitest, Playwright, Phaser.

**Spec:** [Class roadmap](../../design/Class-roadmap-0.3.md), Iteration 38. Graduated Equilibrium peaks at 25% at either middle value and falls to zero at the extremes. Balance costs one turn and selects the upper middle.

- [x] In tests/hierophant.test.ts exercise odd and even capacity, cap, turn order, action gates and unchanged base Cleric. Run the focused tests before editing game code.
- [x] Extend specialization, combat actions, battle setup and turn logs. Derive Equilibrium in src/game/devotion.ts and use it for Heal, Smite and Defense. Preserve caps and persistence.
- [x] Add a phone and desktop path test for selection, reload, dice, Balance and escape. Add the shared bar and path details to the existing combat and roster views.
- [x] Verify the project checks, unit tests and targeted browser tests. Leave changes local for playtesting.
