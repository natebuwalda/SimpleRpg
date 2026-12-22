# Game architecture

The browser runs the entire game. [main.ts](../../src/main.ts) connects the UI and Phaser scene to a controller, a local game service, and browser storage. Each game session has its own service instance.

## Follow a move

1. A button or key produces a typed move request with a direction. [GameController](../../src/presentation/game-controller.ts) checks focus, confirmation state and input timing.
2. [LocalGameService](../../src/application/local-game-service.ts) processes commands in order. It checks map interactions and asks the domain rules in [session.ts](../../src/game/session.ts) to resolve ordinary movement or start a battle.
3. For a normal move to a new tile, the service submits a checkpoint and expected slot revision to [RosterService](../../src/application/roster-service.ts). Entering an adventure battle keeps the last safe checkpoint intact.
4. [LocalRosterRepository](../../src/infrastructure/local-roster-repository.ts) obtains the browser lock, reads the latest save, runs the change callback and writes an accepted change before releasing the lock. The callback checks the revision and game rules against that fresh read.
5. The controller receives a [GameResponse](../../src/application/game-service.ts). Its snapshot describes the current session. Its ordered events describe one-time effects such as a map change or character creation. The controller presents those events once and renders the snapshot through the [screen view model](../../src/presentation/game-view-model.ts).

## Where changes belong

| Directory | Responsibility |
| --- | --- |
| `src/game` | Combat, movement, progression, equipment, expedition rules and save validation |
| `src/application` | Command execution, current session, encounter history, pending outcomes, revision checks and repository contract |
| `src/infrastructure` | Browser locks, storage keys, previous-save lookup and writes |
| `src/presentation` | Input coordination, screen projections, action previews and save messages |
| `src/view` | Phaser rendering, HTML, input drafts, accessibility and focus |

Views can calculate previews from domain rules. The application rechecks actions when applying them. Treat snapshots as read-only. Local snapshots share references with session data.

## Where behavior lives

Commands, snapshots and combat entries remain plain data. The objects that act on them belong to a session or to the module that defines the rule. Keep those objects out of the save format.

| Change | Starting point | Invariant |
| --- | --- | --- |
| Handle a shop or adventure action | [AdventureCommands](../../src/application/adventure-commands.ts) | Use the selected slot revision. Only a clean, writable session supplies a slot for mutation. |
| Handle expedition navigation or movement | [ExpeditionCommands](../../src/application/expedition-commands.ts) | Generate a seed only for an accepted action that needs one. The service retains pending work for retry. |
| Change permitted turns | [Session state handlers](../../src/game/session.ts) | Each state handles its own commands. Ignored turns return the same object without consuming randomness. |
| Create battles | [BattleFactory](../../src/game/battle-setup.ts) | Roll hero initiative before enemy initiative. Both draws use the supplied random source. |
| Add a class ability | [Combat rules](../../src/game/battle-rules.ts) and [class strategies](../../src/game/class-combat.ts) | Check encounter status, basic actions, equipment and class rules in that order. Keep the class eligibility reason alongside the action it governs. The round applies shared effects and records outcomes. |
| Select a boss turn | [Boss strategies](../../src/game/boss-combat.ts) | Use a cycle for a repeating pattern. Keep conditional decisions such as Stitch Flesh in the boss strategy. |
| Add a trail family | [Trail plans](../../src/game/trail-layouts.ts) | Preserve the initial six random draws shared by all layouts. Later map generation uses the same random stream. |
| Change wave difficulty or monster composition | [Wave](../../src/game/waves.ts) | Generation and save validation share the wave number. Preserve the rule set recorded in older saves when validating encounters and calculating stats. |
| Change rewards or shop stock | [LootRoller](../../src/game/loot.ts) | Use the supplied random source for the entire roll. An extra draw changes later rewards. |
| Change access to a boss room | [BossRoomAccess](../../src/game/boss-room.ts) | Movement, save validation and views derive access from the same room and completed encounters. A pending unlock stays blocked until saved. |
| Change item costs, effects or duration | [Consumables and ExplorationItems](../../src/game/consumable-effects.ts) | Finish live combat with the inventory that already reflects item use. When replaying a settlement, start with the previous inventory and expose each intermediate effect to trap detection. |
| Preview a loadout | [EquipmentComparison](../../src/view/equipment.ts) | Build a fresh comparison for each draft. The shop and character sheet share the same stat caps and action changes. |
| Present a combat entry | [Turn visitors](../../src/view/turn-details.ts) | Every entry needs a description. Supply a dice renderer only when the default no-roll text is insufficient. |

## Save and recovery contracts

- The repository operates on a whole roster because one saved document contains all slots. A write to one slot must preserve newer changes to other slots.
- A failed write can leave playable progress ahead of the durable checkpoint. Retry uses the pending outcome so it does not repeat movement or roll another reward. A stale revision blocks further saves for that session.
- Adventure battles resume from the safe checkpoint after a reload. Expeditions use their existing pending-fight record and seed. Session history and presentation events stay out of the save.

## Verification

`npm run typecheck` checks the full project and compiles the game and application layers without DOM or Vite client types. Lint enforces import boundaries. [Service tests](../../tests/game-service.test.ts) exercise command order, concurrent sessions, failure recovery and reload behavior with an in-memory repository. [View-model tests](../../tests/view-models.test.ts) cover previews and progress. Run `npm run test:e2e` for the production build and browser suite.

## Future server boundary

`GameService.execute` is the asynchronous boundary for player actions. The current interface also exposes synchronous snapshots and roster refresh. A remote implementation would need a local cache or asynchronous refresh, explicit session identity, and handling for delayed or repeated requests.

Keep roster updates, calculated checkpoints, random seeds and rewards inside the authoritative service. A network protocol should accept validated player intent and return only the state that player can see. The local snapshot includes internal game state, and roster observations can contain raw save data. Define a separate transport format before sending either over a network.
