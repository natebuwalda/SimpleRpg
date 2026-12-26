import Phaser from 'phaser';
import { GameScene } from './view/GameScene';
import { mountUi } from './view/ui';
import { ROSTER_KEY } from './infrastructure/roster-storage';
import { isAcceptanceBase } from './game/save-keys';
import type { SaveLocks } from './infrastructure/save-coordinator';
import { MAP_ZOOM, RENDER_SCALE, WORLD_STAGE } from './view/stage-layout';
import { Direction } from './game/types';
import { RosterService } from './application/roster-service';
import { LocalRosterRepository } from './infrastructure/local-roster-repository';
import { GameController } from './presentation/game-controller';
import { LocalGameService } from './application/local-game-service';
import './style.css';
import './view/ui-art.css';
import './view/submenu.css';
import './view/shop-art.css';
import './view/character-art.css';
import './view/expedition-summary.css';
import './view/outcome-recovery.css';

const lootRandom = Math.random;
const acceptance = isAcceptanceBase(import.meta.env.BASE_URL);
const testing = acceptance || (import.meta.env.DEV && import.meta.env.BASE_URL === '/SimpleRpg/');
const ui = mountUi(document.querySelector<HTMLElement>('#app')!, acceptance, testing);
const scene = new GameScene();
let storage: Storage | null = null,
  locks: SaveLocks | undefined;
try {
  storage = window.localStorage;
} catch {
  /* Read failure is visible in the roster. */
}
try {
  locks = navigator.locks;
} catch {
  /* Browsers without locks can resume read-only. */
}
const repository = new LocalRosterRepository({ storage, locks, key: ROSTER_KEY });
const store = new RosterService(repository, { allowEarlyBiome: acceptance, allowPathTesting: testing });

const service = new LocalGameService({
  store,
  canMutate: !!storage && !!locks,
  allowEarlyBiome: acceptance,
  lootRandom,
  random: () => Math.random(),
  newRunId: () => crypto.randomUUID(),
});
const controller = new GameController({ ui, scene, service });
ui.onAction((action) => controller.dispatch(action));
controller.refresh();
window.addEventListener('storage', () => controller.refresh());
window.addEventListener('blur', () => controller.setActive(false));
window.addEventListener('focus', () => controller.setActive(true));
document.addEventListener('visibilitychange', () => controller.setActive(!document.hidden));

const directions: Record<string, Direction> = {
  ArrowUp: Direction.Up,
  w: Direction.Up,
  ArrowDown: Direction.Down,
  s: Direction.Down,
  ArrowLeft: Direction.Left,
  a: Direction.Left,
  ArrowRight: Direction.Right,
  d: Direction.Right,
};
window.addEventListener('keydown', (event) => {
  if (ui.isConfirming()) return;
  if (
    event.target instanceof Element &&
    event.target.closest('input,textarea,select,[contenteditable="true"]')
  )
    return;
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
  const direction = directions[event.key];
  const readingDetails = event.target instanceof Element && event.target.closest('details');
  if (direction && controller.isExploring && !readingDetails) {
    event.preventDefault();
    if (!event.repeat) controller.dispatch({ type: 'move', direction });
  }
});
new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'canvas',
  width: WORLD_STAGE.width * RENDER_SCALE * MAP_ZOOM,
  height: WORLD_STAGE.height * RENDER_SCALE * MAP_ZOOM,
  pixelArt: true,
  backgroundColor: '#223f35',
  banner: false,
  scene: [scene],
  audio: { noAudio: true },
});
