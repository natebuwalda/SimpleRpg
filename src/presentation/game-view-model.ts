import { saveStatus } from './save-status';
import type { GameSnapshot, ExpeditionScreen } from '../application/game-snapshot';
import type { EncounterLogEntry } from '../application/encounter-log';
import type { RosterSlot } from '../game/roster';
import { GameStateKind, type GameState } from '../game/types';
import { EXPEDITION_ROUTES, type ExpeditionDifficulty } from '../game/expedition-routes';

export interface GameViewModel {
  readonly state: GameState;
  readonly selected: RosterSlot | null;
  readonly saveStatus: string;
  readonly unsavedProgress: boolean;
  readonly canSave: boolean;
  readonly canRetrySave: boolean;
  readonly restartPending: boolean;
  readonly featurePending: boolean;
  readonly gatePending: boolean;
  readonly history: readonly EncounterLogEntry[];
  readonly expedition?: ExpeditionMapDisplay;
}

export type ExpeditionPanel = {
  slot: RosterSlot;
  previewDifficulty: ExpeditionDifficulty;
  screen: Exclude<ExpeditionScreen, 'map'>;
  saveStatus: string;
  canChange: boolean;
  retry: boolean;
};

export type ExpeditionMapDisplay = {
  node: string;
  routeName: string;
  fortitude: number;
  maximumFortitude: number;
  afterBattle?: string;
};

function expeditionMapDisplay({ selected, state }: GameSnapshot): ExpeditionMapDisplay | undefined {
  const save = selected?.expedition;
  if (save?.kind !== 'run') return;
  const { route } = save.run;
  const node = route.nodes[route.mapNode ?? route.cursor];
  if (!node) return;
  const afterBattle =
    state.kind === GameStateKind.Defeat || (state.kind === GameStateKind.Victory && route.phase === 'ended')
      ? 'View expedition summary'
      : state.kind === GameStateKind.Victory && route.phase === 'route'
        ? 'Return to route'
        : undefined;
  return {
    node: node.name,
    routeName: EXPEDITION_ROUTES[route.offer.difficulty].name,
    fortitude: route.fortitude,
    maximumFortitude: route.maximumFortitude,
    afterBattle,
  };
}

export type ScreenViewModel =
  { kind: 'expedition'; panel: ExpeditionPanel } | { kind: 'game'; game: GameViewModel };

export function screenViewModel(snapshot: GameSnapshot): ScreenViewModel {
  const {
    state,
    selected,
    saveNotice,
    history,
    previewDifficulty,
    expeditionScreen,
    canSave,
    gatePending,
    pendingExpedition,
  } = snapshot;
  if (expeditionScreen && expeditionScreen !== 'map' && selected) {
    return {
      kind: 'expedition',
      panel: {
        slot: selected,
        screen: expeditionScreen,
        previewDifficulty,
        saveStatus: saveStatus(saveNotice),
        canChange: canSave && !pendingExpedition,
        retry: pendingExpedition,
      },
    };
  }
  const featurePending = snapshot.pendingFeature || pendingExpedition;
  const unsavedProgress = snapshot.dirty || featurePending;
  const expedition = expeditionScreen === 'map' ? expeditionMapDisplay(snapshot) : undefined;
  const canRetrySave =
    unsavedProgress &&
    canSave &&
    !!saveNotice.retryable &&
    (state.kind !== GameStateKind.Battle || !!expedition);
  return {
    kind: 'game',
    game: {
      state,
      selected,
      saveStatus: saveStatus(saveNotice),
      unsavedProgress,
      canRetrySave,
      restartPending: saveNotice.kind === 'restartPending',
      canSave,
      featurePending,
      gatePending,
      history,
      expedition,
    },
  };
}
