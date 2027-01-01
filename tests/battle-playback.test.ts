import { expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { BattlePlayback } from '../src/view/battle-playback';
import type { Actor } from '../src/view/combat-motion';

vi.mock('../src/view/motion-settings', () => ({ motionSpeed: () => 'Normal' }));

function sprite() {
  return {
    x: 10,
    y: 10,
    displayHeight: 64,
    alpha: 1,
    visible: true,
    getBottomCenter: () => ({ x: 42, y: 74 }),
    setOrigin() {
      return this;
    },
    setPosition() {
      return this;
    },
    setScale() {
      return this;
    },
    setAlpha(alpha: number) {
      this.alpha = alpha;
      return this;
    },
    setVisible(visible: boolean) {
      this.visible = visible;
      return this;
    },
  };
}

it('keeps Cave Bear and each fallen spirit gone throughout subsequent fades', () => {
  const scene = {
    add: {
      image: sprite,
      text: sprite,
      graphics: () => ({
        clear() {},
        fillStyle() {
          return this;
        },
        fillRect() {},
      }),
    },
    game: { canvas: { dataset: {} } },
  };
  const playback = new BattlePlayback(scene as unknown as Phaser.Scene);
  const names: Actor[] = ['enemy', 'Spirit I', 'Spirit II'];
  const actors = new Map(names.map((name) => [name, sprite()]));
  playback.start(
    names.map((name) => ({ kind: 'death', from: name, to: name, label: '' })),
    actors as unknown as Map<Actor, Phaser.GameObjects.Image>,
  );
  const visible = () => [...actors.values()].map((s) => s.visible && s.alpha > 0);
  playback.tick(340);
  expect(visible()).toEqual([false, true, true]);
  playback.tick(170);
  expect(visible()).toEqual([false, true, true]);
  playback.tick(170);
  playback.tick(170);
  expect(visible()).toEqual([false, false, true]);
  expect(playback.tick(170)).toBe(true);
  expect(visible()).toEqual([false, false, false]);
});

it('keeps combat text readable after playback finishes without delaying the result', () => {
  const label = {
    ...sprite(),
    width: 36,
    height: 24,
    setText() {
      return this;
    },
    setColor() {
      return this;
    },
  };
  const scene = {
    add: {
      image: sprite,
      text: vi.fn().mockReturnValueOnce(label).mockReturnValueOnce(sprite()),
      graphics: () => ({
        clear() {},
        fillStyle() {
          return this;
        },
        fillRect() {
          return this;
        },
      }),
    },
    game: { canvas: { dataset: {} } },
    scale: { gameSize: { width: 320 } },
    cameras: { main: { zoom: 1 } },
  };
  const playback = new BattlePlayback(scene as unknown as Phaser.Scene);
  playback.start(
    [{ kind: 'heal', from: 'hero', to: 'hero', label: '+2' }],
    new Map([['hero', sprite() as unknown as Phaser.GameObjects.Image]]),
  );
  expect(playback.tick(340)).toBe(true);
  expect(playback.tick(140)).toBe(false);
  expect(label.visible).toBe(true);
  expect(label.alpha).toBe(1);
  playback.tick(90);
  expect(label.alpha).toBeCloseTo(0.5);
  playback.tick(90);
  expect(label.visible).toBe(false);
});
