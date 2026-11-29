import Phaser from 'phaser';
import { CLASS_DEFINITIONS } from '../game/combat-actions';
import type { GameState, Position, WorldDefinition } from '../game/types';
import { isWalkable, getLandmarks } from '../game/world';
import { VIEWPORT_TILES, TILE_SIZE, updateViewport, worldToScreen } from '../game/viewport';
const PREVIEW_WORLD: WorldDefinition = {version:3,layout:'woodland',width:20,height:20,encounters:[
  {id:'slime-1',species:'slime',position:{x:5,y:3}}, {id:'slime-2',species:'slime',position:{x:8,y:8}}, {id:'slime-3',species:'slime',position:{x:15,y:15}},
]};
const FACING_COUNT = 4;
const BATTLE_HERO_SIZE = 32;
const BATTLE_HERO_CENTER_X = 44;
const BATTLE_HERO_BOTTOM = 112;

export class GameScene extends Phaser.Scene {
  private drawing?: Phaser.GameObjects.Graphics;
  private heroSprite?: Phaser.GameObjects.Image;
  private current: GameState = { kind: 'title' };
  private viewport: Position = {x:0,y:0};
  private previousHeroPosition?: Position;
  private walkFrame = 0;

  resetViewport(): void {
    this.viewport = { x: 0, y: 0 };
    this.previousHeroPosition = undefined;
    this.walkFrame = 0;
  }

  constructor() { super('world'); }

  preload() {
    const path = `${import.meta.env.BASE_URL}sprites/classes/`;
    for (const classId of Object.keys(CLASS_DEFINITIONS)) {
      this.load.spritesheet(`walk-${classId}`, `${path}${classId}.png`, { frameWidth: TILE_SIZE, frameHeight: TILE_SIZE });
      this.load.image(`battle-${classId}`, `${path}${classId}-battle.png`);
    }
  }

  create() {
    this.drawing = this.add.graphics();
    this.heroSprite = this.add.image(0, 0, '__MISSING').setOrigin(0).setVisible(false);
    this.renderState(this.current);
  }

  private showHero(texture: string, x: number, y: number, frame?: number): boolean {
    if (!this.heroSprite || !this.textures.exists(texture)) return false;
    this.heroSprite.setTexture(texture, frame).setPosition(x, y).setVisible(true);
    return true;
  }

  private updateWalkFrame(position: Position): void {
    const previous = this.previousHeroPosition;
    this.previousHeroPosition = position;
    if (!previous) return;
    const dx = position.x - previous.x;
    const dy = position.y - previous.y;
    if (Math.abs(dx) + Math.abs(dy) !== 1) return;
    // Sheet columns are down, left, right, and up.
    const facing = dy > 0 ? 0 : dx < 0 ? 1 : dx > 0 ? 2 : 3;
    const sameFacing = this.walkFrame % FACING_COUNT === facing;
    this.walkFrame = facing + (sameFacing && this.walkFrame < FACING_COUNT ? FACING_COUNT : 0);
  }

  renderState(state: GameState): void {
    this.current = state;
    if (state.kind === 'exploring') this.updateWalkFrame(state.checkpoint.position);
    const g = this.drawing;
    if (!g) return;
    g.clear();
    this.heroSprite?.setVisible(false);
    const classId = state.kind === 'title' ? 'warrior' : state.checkpoint.character.classId;
    if (state.kind === 'battle' || state.kind === 'defeat' || state.kind === 'victory') {
      document.querySelector('#canvas')?.setAttribute('aria-description', 'Battle scene.');
      g.fillStyle(0x213732).fillRect(0, 0, 160, 160);
      g.fillStyle(0x365344).fillRect(0, 100, 160, 60);
      g.lineStyle(1, 0x648268).lineBetween(0, 100, 160, 100);
      for (let i = 0; i < 8; i++) g.fillStyle(0x789371, .3).fillRect(i * 23, 112 + i % 3 * 10, 10, 1);
      g.fillStyle(0x152c29).fillEllipse(104, 105, 44, 10);
      if (state.kind !== 'victory') {
        g.fillStyle(0xa6c777).fillRoundedRect(84, 76, 40, 27, 9);
        g.fillStyle(0xc9dfa1).fillRect(91, 81, 9, 4);
        g.fillStyle(0x243f33).fillRect(95, 89, 3, 4).fillRect(111, 89, 3, 4);
      }
      if (!this.showHero(`battle-${classId}`, BATTLE_HERO_CENTER_X - BATTLE_HERO_SIZE / 2, BATTLE_HERO_BOTTOM - BATTLE_HERO_SIZE)) {
        g.fillStyle(0xe4c69a).fillRect(36, 77, 12, 12);
        g.fillStyle(0x79b8bf).fillRect(33, 89, 18, 16);
        g.fillStyle(0x152c29).fillRect(35, 105, 5, 7).fillRect(45, 105, 5, 7);
        g.fillStyle(0xd5dfaa).fillRect(54, 78, 2, 23);
      }
      return;
    }
    const world = state.kind === 'title' ? PREVIEW_WORLD : state.checkpoint.world;
    const {spawn, encounter} = getLandmarks(world);
    const hero = state.kind === 'title' ? spawn : state.checkpoint.position;
    this.viewport = updateViewport(world, hero, this.viewport);
    const view = this.viewport;
    const inView = (p: Position) => p.x >= 0 && p.y >= 0 && p.x < VIEWPORT_TILES && p.y < VIEWPORT_TILES;
    for (let y = 0; y < VIEWPORT_TILES; y++) for (let x = 0; x < VIEWPORT_TILES; x++) {
      const wx = x + view.x, wy = y + view.y;
      const px = x * TILE_SIZE, py = y * TILE_SIZE;
      g.fillStyle((wx + wy) % 2 ? 0x294b3b : 0x2d503e).fillRect(px, py, TILE_SIZE, TILE_SIZE);
      g.fillStyle(0x41634a).fillRect(px + 4, py + 5, 2, 1);
      if (!isWalkable(world, {x:wx,y:wy})) {
        g.fillStyle(0x142f2d).fillRect(px + 1, py + 3, 14, 12);
        g.fillStyle(0x3e6248).fillRect(px + 3, py + 1, 10, 8);
      } else if ((wy === spawn.y && wx >= spawn.x && wx <= encounter.x) || (wx === encounter.x && wy >= spawn.y && wy <= encounter.y)) {
        g.fillStyle(0xc4b18a).fillRect(px, py, TILE_SIZE, TILE_SIZE);
      }
    }
    const p = worldToScreen(hero, view);
    if (inView(p)) {
      const px = p.x * TILE_SIZE, py = p.y * TILE_SIZE;
      g.fillStyle(0x192c2b).fillEllipse(px + 8, py + 14, 12, 4);
      if (!this.showHero(`walk-${classId}`, px, py, state.kind === 'title' ? 0 : this.walkFrame)) {
        g.fillStyle(0xe4c69a).fillRect(px + 5, py + 2, 7, 6);
        g.fillStyle(0x79b8bf).fillRect(px + 4, py + 8, 9, 5);
        g.fillStyle(0x253c4a).fillRect(px + 5, py + 13, 3, 3).fillRect(px + 10, py + 13, 3, 3);
      }
    }
    for (const placement of world.encounters) {
      if (state.kind !== 'title' && state.checkpoint.completedEncounterIds.includes(placement.id)) continue;
      const tile = worldToScreen(placement.position, view);
      if (!inView(tile)) continue;
      const px = tile.x * TILE_SIZE, py = tile.y * TILE_SIZE;
      g.fillStyle(0x9dc67c).fillRoundedRect(px + 2, py + 4, 13, 9, 4);
      g.fillStyle(0x203b32).fillRect(px + 5, py + 7, 2, 2).fillRect(px + 10, py + 7, 2, 2);
    }
    document.querySelector('#canvas')?.setAttribute('aria-description', `World columns ${view.x}–${view.x + VIEWPORT_TILES - 1}, rows ${view.y}–${view.y + VIEWPORT_TILES - 1}.`);
  }
}
