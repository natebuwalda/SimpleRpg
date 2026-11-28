# Iteration 15 Rogue Stealth Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for native execution. Track the work with the checkboxes below.

**Goal** — Give Rogues a chance to avoid an enemy action while investing in Prepare to recover from an initiative loss.

**Architecture** — Keep the one-time opening window and the Stealth buff in Rogue battle state. Resolve detection and ordered effects in the existing round loop. Show the opening decision once Turn Order is visible and hand the result back through the existing combat input and announcement paths.

**Tech stack** — TypeScript, Vitest, Playwright Chromium, and GitHub Pages.

**Spec** — [Approved Rogue Prepare and Stealth design](../specs/2026-11-28-rogue-prepare-stealth-design.md).

## Global constraints

- Both forms of Prepare spend 1 Resource and add 1 initiative success. Opening Prepare applies to round one. Standard Prepare applies the new order from the next round.
- An enemy acting while Stealth is active rolls detection. Compare the Rogue’s effective Cunning against enemy raw Initiative with the existing 1,024-die limit. The enemy skips its action only when the Rogue rolls strictly more successes.
- Successful detection leaves Stealth active. Prepare maintains a single instance. Melee, Exploit, and combat exit clear it on resolution.
- Keep Exploit’s first-place and stack requirements, the Rogue’s entry Resource floor and carryover, and the existing roster and checkpoint schemas.
- Add the work to `codex/iteration-15` and draft PR #16. Keep the equipment catalog and wave gates available for the combined acceptance build.

## Review focus

- An invalid command leaves the opening choice available. One valid standard command closes it. Opening Prepare consumes no enemy turn or combat dice, regardless of rolled order.
- Detection rolls before the enemy attack and consumes attack dice only when detected. A normal Prepare grants protection against an enemy later in the same round without changing the current turn order.
- A prior enemy action can detect Stealth before a later player command. Melee clears the buff even on a miss. Repeated Prepare refreshes Stealth without adding copies.
- Opening feedback leaves the next action labeled Turn 1. A held click or key cannot spend twice or accidentally activate a replacement control.
- Victory and Run store Resource costs normally. An interrupted encounter reloads its last safe checkpoint. The change introduces no new persisted state.

## Task 1 — Implement the opening window and Stealth rules

**Files** — `src/game/battle.ts`, `src/game/combat-actions.ts`, `src/game/types.ts`, `tests/rogue-stealth.test.ts`, `tests/rogue.test.ts`, and any affected class Resources fixtures.

**Interfaces** — Add `openingPrepare` to `CombatCommand` and recognize it in `isCombatCommand`. Extend the Rogue battle variant with `openingPrepareAvailable: boolean`, `stealthed: boolean`, and `stealthPool: number`. The existing `prepare` entry and new `openingPrepare` entry carry `successes` and `currentResources`. Add `{ kind: 'stealth'; cunning: PoolRoll; detection: PoolRoll; detected: boolean }` to `TurnRolls`.

- [ ] Write and observe failing tests for a fresh Rogue at an initial 3–1 deficit. Opening Prepare spends one point, changes the order’s scores to 3–2, sets Stealth, leaves HP and Exploit stacks alone, uses zero additional dice, and rejects a duplicate request. At 2–1 with better raw Initiative, opening Prepare ties the scores and moves the Rogue first in round one. An available Melee command skips the opening and a blocked Exploit leaves it available. Test that another class cannot use it.
- [ ] Write and observe failing round tests. A stealthed Rogue who acts second and wins detection takes no hit before their action, with no enemy attack dice drawn. Tie and enemy-win detection allow a normal attack. Successful detection leaves Stealth active unless a later action clears it. Test a missed Melee and a successful Exploit clearing Stealth before any later enemy action. Verify both orders of normal Prepare, including the earlier enemy’s possible lethal attack and the later enemy’s immediate detection check. Test two Prepare actions and the dice cap.
- [ ] Run `npx vitest run tests/rogue-stealth.test.ts`. Verify the failures concern the new rules.
- [ ] Implement the opening action before the normal round loop. Reuse one Prepare calculation for tally, Resource debit, Stealth, and reranking. A normal command consumes the opening flag and continues in the original order for that round. At an enemy action, record the detection roll before proceeding to the existing attack branch or skipping it. Clear temporary Stealth and opening state at encounter exit.
- [ ] Exercise `transition` and checkpoint assertions using a Rogue who opens and then wins or Runs. Assert the resulting saved Resource balance and the absence of Stealth state in the checkpoint. Verify a losing enemy detection roll can allow a Rogue who acts second to Run unharmed. Run the Rogue, initiative, combat, and class Resources unit suites.

## Task 2 — Present the opening choice and feedback

**Files** — `src/view/ui.ts`, `src/style.css`, `src/main.ts` if needed for the existing command guard, `e2e/rogue-stealth.spec.ts`, and affected browser fixtures.

- [ ] Add failing browser scenarios for choosing Melee immediately after winning initiative, and for using Opening Prepare after a 3–1 loss. In the second case verify the visible 3–2 order, the debit, Stealth indicator, and opening feedback without a Turn 1 prefix. The first normal action must announce Turn 1. Confirm the dice breakdown and an enemy skip from a scripted Stealth win. Exercise touch and keyboard, including held input, at 320×568, 390×844, and 844×390.
- [ ] Run the new Playwright spec and verify it fails at the missing Opening Prepare control.
- [ ] Render **Opening Prepare** next to Turn Order with its 1-Resource cost. Route it through the combat busy and held-input protections. Hide the choice after use or the first normal action. When the focused opening button disappears, move focus to the Rogue’s standard attack after the guard releases. Show active Stealth, ordered detection outcomes, and both dice pools in Roll details. Announce opening preparation separately from the numbered rounds. Update the Rogue’s Prepare description.
- [ ] Run the focused browser tests and verify ordinary Prepare, Exploit, Run, and other classes still use their existing controls and order.

## Task 3 — Verify and update the Iteration 15 candidate

**Files** — `README.md`, `scripts/verify-deployment.mjs`.

- [ ] Document both forms of Prepare and the detection rules. Extend the Iteration 15 smoke path with a Rogue initially behind at 2–0 who uses Opening Prepare and remains second at 2–1. Script one Stealth win and verify the enemy skips its action before the Rogue’s first normal attack. Keep the separate Exploit, equipment, XP, and storage checks. Continue supporting Iteration 14 on main.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:e2e`, and `git diff --check`. Smoke-test local Iteration 14/15 and 15/15 deployments and stop the test servers. Run one independent review of the Stealth changes, address material findings, then push to PR #16 and verify CI on the updated head before acceptance handoff.
