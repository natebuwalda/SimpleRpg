import { saveStatus } from './save-status';
import { isCombatCommand } from '../game/combat-actions';
import { GameStateKind, type UiAction, type GameState } from '../game/types';
import type { GameService, GameEvent, GameResponse } from '../application/game-service';
import type { GameSnapshot } from '../application/game-snapshot';
import type { Ui } from '../view/ui';
import { screenViewModel } from './game-view-model';

interface ControllerOptions {
  readonly ui: Ui;
  readonly scene: { renderState(state: GameState, gatePending: boolean): void; resetViewport(): void };
  readonly service: GameService;
}

export class GameController {
  private current: GameSnapshot;
  private active = true;
  private busy = false;
  private pending = 0;

  constructor(private readonly options: ControllerOptions) {
    this.current = options.service.snapshot();
  }

  get isExploring() {
    return this.current.state.kind === GameStateKind.Exploring;
  }

  setActive(active: boolean) {
    this.active = active;
    if (active) this.refresh();
  }

  refresh() {
    const response = this.options.service.refresh();
    if (!response) return;
    this.apply(response);
    this.render();
  }

  private apply(response: GameResponse) {
    this.current = response.snapshot;
    for (const event of response.events) this.present(event);
  }

  private present(event: GameEvent) {
    const { ui, scene } = this.options;
    switch (event.type) {
      case 'rosterObserved':
        return ui.setRoster(event.roster, event.canMutate);
      case 'saveFailed':
        ui.showCreationMessage(saveStatus(event.notice));
        return ui.showRosterMessage(saveStatus(event.notice));
      case 'rosterMessage':
        return ui.showRosterMessage(saveStatus(event.notice));
      case 'adventureEntered':
        scene.resetViewport();
        return ui.completeCreation();
      case 'mapChanged':
        return scene.resetViewport();
      case 'expeditionMapEntered':
        return ui.focusMap();
      case 'discardRequested':
        return ui.confirmDiscard();
      case 'characterCreated':
        ui.completeCreation(false);
        this.render();
        return ui.selectCharacter(event.id);
    }
  }

  private render() {
    const snapshot = this.current;
    const screen = screenViewModel(snapshot);
    if (screen.kind === 'expedition') this.options.ui.renderExpedition(screen.panel);
    else this.options.ui.render(screen.game);
    this.options.scene.renderState(snapshot.state, snapshot.gatePending);
    this.options.ui.setBusy(this.busy || this.pending > 0);
  }

  dispatch(action: UiAction) {
    const combatInput =
      isCombatCommand(action.type) ||
      (this.current.state.kind === GameStateKind.Battle && action.type === 'useItem');
    if (
      !this.active ||
      this.pending > 0 ||
      (this.options.ui.isConfirming() && action.type !== 'discardProgress') ||
      (this.busy && combatInput)
    )
      return;
    const resolving = this.current.state.kind === GameStateKind.Battle && combatInput;
    let done = false,
      delayDone = !resolving;
    const unlock = () => {
      if (resolving && done && delayDone) this.busy = false;
      this.options.ui.setBusy(this.busy || this.pending > 0);
    };
    if (resolving) {
      this.busy = true;
      globalThis.setTimeout(() => {
        delayDone = true;
        unlock();
      }, 300);
    }
    this.pending++;
    this.options.ui.setCreationPending(true);
    this.options.ui.setBusy(true);
    void this.options.service
      .execute(action)
      .then((response) => this.apply(response))
      .catch((error: unknown) => console.error('Game command failed', action.type, error))
      .finally(() => {
        this.pending--;
        done = true;
        this.options.ui.setCreationPending(false);
        this.render();
        unlock();
      });
  }
}
