import { BattlePlayback } from './battle-playback';
import { motionSpeed } from './motion-settings';
import { combatMotion, type Actor, type Cue } from './combat-motion';
import { opponents, isSleeping } from '../game/opponents';
import { UNDEAD_KINDS, UNDEAD, living, isNecromancer, GROUP_LIMIT } from '../game/undead';
import { revealedRoom, revealedSanctuary, SANCTUARIES, roomFrame } from '../game/secret-room';
import Phaser from 'phaser';
import { debtCollected } from '../game/cultist';
import { CHOMP_DURATION, drawDebtCollector } from './debt-collector';
import { drawMapMonster, GLOW_COLORS, type MapMonsterStyle } from './map-monster';
import { heroArtId, battleHeroArtId } from './hero-art';
import { PATH_NAMES } from '../game/specialization';
import { CLASS_DEFINITIONS } from '../game/combat-actions';
import { BIOME_IDS } from '../game/biomes';
import { SHOP_LABELS, type ShopKind } from '../game/shops';
import { BOSSES, type BossId } from '../game/bosses';
import { BossRoomAccess } from '../game/boss-room';
import { BESTIARY } from '../game/monsters';
import {
  GameStateKind,
  type GameState,
  type Position,
  type WorldDefinition,
  type Checkpoint,
} from '../game/types';
import type { MonsterRarity } from '../game/monster-rarity';
import { MAX_WAVE_MONSTERS } from '../game/waves';
import { generateWorld } from '../game/world';
import { VIEWPORT_TILES, TILE_SIZE, updateViewport, worldToScreen } from '../game/viewport';
import {
  BATTLE_GROUND,
  BATTLE_STAGE,
  DESKTOP_BATTLE_QUERY,
  MAP_ZOOM,
  PORTRAIT_BATTLE_GROUND,
  PORTRAIT_BATTLE_QUERY,
  PORTRAIT_BATTLE_STAGE,
  RENDER_SCALE,
  TALL_PORTRAIT_BATTLE_GROUND,
  TALL_PORTRAIT_BATTLE_QUERY,
  TALL_PORTRAIT_BATTLE_STAGE,
  WIDE_BATTLE_GROUND,
  WIDE_BATTLE_STAGE,
  WORLD_STAGE,
  battleSpriteOrigin,
} from './stage-layout';
const PREVIEW_WORLD = generateWorld(() => 0);
type Graphics = Phaser.GameObjects.Graphics;
type BattleSceneState = Extract<GameState, { kind: 'battle' | 'victory' | 'defeat' }>;
type MapSceneState = Extract<GameState, { kind: 'title' | 'exploring' }>;
type Stage = { width: number; height: number };
const inView = (p: Position) => p.x >= 0 && p.y >= 0 && p.x < VIEWPORT_TILES && p.y < VIEWPORT_TILES;
const FALLBACK_TERRAIN = [0x294b3b, 0x2d503e, 0x806c4b, 0x776445, 0x142f2d, 0x193630, 0x434f49, 0x4d5851];
const FOREST_TINTS = [0xedf1e8, 0xedf1e8, 0xffefda, 0xffefda, 0xbfc8cb, 0xbfc8cb, 0xbfc8cb, 0xbfc8cb];
const FACING_COUNT = 4;
const MAP_FRAME_SIZE = TILE_SIZE * RENDER_SCALE;
const BATTLE_HERO_SIZE = 32;
const BATTLE_ENEMY_SIZE = 48;
const HERO_BATTLE_FEET = 62 / RENDER_SCALE;
const MONSTER_BATTLE_FEET = 91 / RENDER_SCALE;
const BOSS_BATTLE_FEET = {
  'bandit-lord': 106,
  'black-dragon': 120,
  'cave-bear': 122,
  'dire-boar': 106,
  'flesh-golem': 126,
  // The detached forms have two extra transparent rows below the toes.
  'flesh-golem-one-arm': 124,
  'flesh-golem-armless': 124,
  'flesh-golem-left-arm': 75,
  'flesh-golem-right-arm': 75,
  'ogre-hulk': 122,
  slymok: 74,
  'stone-basilisk': 122,
  'toxic-scorpion': 106,
  sly: 74,
  mok: 74,
  'cave-bear-spirit': 90, // Virtual ground, seven pixels below the wisp.
} satisfies Record<
  | BossId
  | 'sly'
  | 'mok'
  | 'cave-bear-spirit'
  | `flesh-golem-${'one-arm' | 'armless' | 'left-arm' | 'right-arm'}`,
  number
>;
const GLOW_PADDING = 2;

function drawFallbackShop(g: Phaser.GameObjects.Graphics, kind: ShopKind, x: number, y: number) {
  g.fillStyle(0x292035).fillRect(x + 2, y + 4, 12, 10);
  if (kind === 'traveling') {
    g.fillStyle(0xb78748).fillRect(x + 3, y + 6, 10, 5);
    g.fillStyle(0xe5c684)
      .fillRect(x + 4, y + 12, 3, 3)
      .fillRect(x + 10, y + 12, 3, 3);
  } else if (kind === 'general') {
    g.fillStyle(0xe7cda2).fillRect(x + 2, y + 5, 12, 4);
    g.fillStyle(0xa65143)
      .fillRect(x + 3, y + 5, 2, 4)
      .fillRect(x + 7, y + 5, 2, 4)
      .fillRect(x + 11, y + 5, 2, 4);
  } else {
    g.fillStyle(0x9d70a8).fillTriangle(x + 2, y + 10, x + 8, y + 2, x + 14, y + 10);
  }
}

export class GameScene extends Phaser.Scene {
  private terrainTiles: Phaser.GameObjects.Image[] = [];
  private battleBackground?: Phaser.GameObjects.Image;
  private drawing?: Phaser.GameObjects.Graphics;
  private collector?: Graphics;
  private playback?: BattlePlayback;
  private collection?: { elapsed: number; stage: Stage; ground: Position };
  private servants: { sprite: Phaser.GameObjects.Image; count: Phaser.GameObjects.Text }[] = [];
  private heroSprite?: Phaser.GameObjects.Image;
  private bossSprite?: Phaser.GameObjects.Image;
  private gatePending = false;
  private readonly desktopBattle = window.matchMedia(DESKTOP_BATTLE_QUERY);
  private readonly portraitBattle = window.matchMedia(PORTRAIT_BATTLE_QUERY);
  private readonly tallPortraitBattle = window.matchMedia(TALL_PORTRAIT_BATTLE_QUERY);
  private merchantSprites: Phaser.GameObjects.Image[] = [];
  private monsterSprites: Phaser.GameObjects.Image[] = [];
  private current: GameState = { kind: GameStateKind.Title };
  private viewport: Position = { x: 0, y: 0 };
  private previousHeroPosition?: Position;
  private walkFrame = 0;

  resetViewport(): void {
    this.viewport = { x: 0, y: 0 };
    this.previousHeroPosition = undefined;
    this.walkFrame = 0;
  }

  constructor() {
    super('world');
  }

  preload() {
    const path = `${import.meta.env.BASE_URL}sprites/`;
    for (const biome of BIOME_IDS) {
      this.load.image(`background-${biome}`, `${path}backgrounds/${biome}.png`);
      this.load.spritesheet(`terrain-${biome}`, `${path}terrain/${biome}.png`, {
        frameWidth: MAP_FRAME_SIZE,
        frameHeight: MAP_FRAME_SIZE,
      });
    }
    for (const kind of UNDEAD_KINDS)
      this.load.image('servant-' + kind, path + 'classes/necromancer-' + kind + '-battle.png');
    this.load.image('squire', path + 'classes/squire-battle.png');
    this.load.image('battle-scout-wolf', path + 'classes/scout-wolf-battle.png');
    for (const classId of [...Object.keys(CLASS_DEFINITIONS), ...Object.keys(PATH_NAMES)]) {
      this.load.image(`battle-${classId}`, `${path}classes/${classId}-battle.png`);
      this.load.spritesheet(`walk-${classId}`, `${path}classes/${classId}.png`, {
        frameWidth: MAP_FRAME_SIZE,
        frameHeight: MAP_FRAME_SIZE,
      });
    }
    for (const kind of Object.keys(SHOP_LABELS)) this.load.image(`shop-${kind}`, `${path}shops/${kind}.png`);
    for (const boss of Object.keys(BOSSES))
      this.load.image(`boss-map-${boss}`, `${path}bosses/${boss}-map.png`);
    for (const boss of Object.keys(BOSS_BATTLE_FEET))
      this.load.image(`boss-battle-${boss}`, `${path}bosses/${boss}-battle.png`);
    for (const species of Object.keys(BESTIARY)) {
      this.load.image(`monster-map-${species}`, `${path}monsters/${species}-map.png`);
      this.load.image(`monster-battle-${species}`, `${path}monsters/${species}-battle.png`);
    }
  }

  create() {
    this.prepareForestTiles();
    this.terrainTiles = Array.from({ length: VIEWPORT_TILES ** 2 }, (_, index) =>
      this.add
        .image(
          (index % VIEWPORT_TILES) * TILE_SIZE,
          Math.floor(index / VIEWPORT_TILES) * TILE_SIZE,
          '__MISSING',
        )
        .setOrigin(0)
        .setVisible(false),
    );
    this.battleBackground = this.add.image(0, 0, '__MISSING').setVisible(false);
    this.drawing = this.add.graphics().setScale(RENDER_SCALE);
    this.merchantSprites = Object.keys(SHOP_LABELS).map(() =>
      this.add.image(0, 0, '__MISSING').setOrigin(0).setVisible(false),
    );
    this.heroSprite = this.add.image(0, 0, '__MISSING').setOrigin(0).setVisible(false);
    this.monsterSprites = Array.from({ length: MAX_WAVE_MONSTERS }, () =>
      this.add.image(0, 0, '__MISSING').setOrigin(0).setVisible(false),
    );
    this.bossSprite = this.add.image(0, 0, '__MISSING').setOrigin(0).setVisible(false);
    this.servants = Array.from({ length: GROUP_LIMIT }, () => ({
      sprite: this.add.image(0, 0, '__MISSING').setOrigin(0.5, 1).setVisible(false),
      count: this.add
        .text(0, 0, '', {
          fontFamily: 'Arial',
          fontStyle: 'bold',
          fontSize: '24px',
          color: '#ffedbe',
          backgroundColor: '#081329',
          padding: { x: 5, y: 1 },
        })
        .setOrigin(0.5, 0)
        .setVisible(false),
    }));
    this.collector = this.add.graphics().setScale(RENDER_SCALE);
    this.playback = new BattlePlayback(this);
    const resizeBattle = () => {
      if (
        this.current.kind === GameStateKind.Battle ||
        this.current.kind === GameStateKind.Victory ||
        this.current.kind === GameStateKind.Defeat
      ) {
        this.renderState(this.current, this.gatePending);
      }
    };
    for (const layout of [this.desktopBattle, this.portraitBattle, this.tallPortraitBattle]) {
      layout.addEventListener('change', resizeBattle);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
        layout.removeEventListener('change', resizeBattle),
      );
    }
    this.renderState(this.current, this.gatePending);
  }

  private prepareForestTiles(): void {
    if (!this.textures.exists('terrain-forest')) return;
    for (const [index, tint] of FOREST_TINTS.entries()) {
      const key = `terrain-forest-shaded-${index}`;
      if (this.textures.exists(key)) continue;
      const frame = this.textures.getFrame('terrain-forest', index);
      const texture = this.textures.createCanvas(key, MAP_FRAME_SIZE, MAP_FRAME_SIZE);
      if (!frame || !texture) continue;
      const context = texture.context;
      context.drawImage(
        frame.source.image as HTMLImageElement,
        frame.cutX,
        frame.cutY,
        MAP_FRAME_SIZE,
        MAP_FRAME_SIZE,
        0,
        0,
        MAP_FRAME_SIZE,
        MAP_FRAME_SIZE,
      );
      const pixels = context.getImageData(0, 0, MAP_FRAME_SIZE, MAP_FRAME_SIZE);
      const red = (tint >> 16) / 255,
        green = ((tint >> 8) & 255) / 255,
        blue = (tint & 255) / 255;
      for (let pixel = 0; pixel < pixels.data.length; pixel += 4) {
        pixels.data[pixel] *= red;
        pixels.data[pixel + 1] *= green;
        pixels.data[pixel + 2] *= blue;
      }
      context.putImageData(pixels, 0, 0);
      texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      texture.refresh();
    }
  }

  private showSprite(
    sprite: Phaser.GameObjects.Image | undefined,
    texture: string,
    x: number,
    y: number,
    frame?: number,
  ): boolean {
    if (!sprite || !this.textures.exists(texture)) return false;
    sprite
      .setTexture(texture, frame)
      .setPosition(x * RENDER_SCALE, y * RENDER_SCALE)
      .setVisible(true);
    return true;
  }

  private showBattleMonster(key: string, rarity: MonsterRarity, x: number, y: number): boolean {
    const sprite = this.monsterSprites[0];
    if (rarity === 'common' || !this.textures.exists(key)) return this.showSprite(sprite, key, x, y);
    const glowKey = this.outlinedTexture(
      key,
      rarity,
      '#' + GLOW_COLORS[rarity].toString(16),
      GLOW_PADDING * RENDER_SCALE,
    );
    if (!glowKey) return this.showSprite(sprite, key, x, y);
    return this.showSprite(sprite, glowKey, x - GLOW_PADDING, y - GLOW_PADDING);
  }

  private outlinedTexture(key: string, style: string, color: string, pad: number) {
    const glowKey = `${key}-${style}`;
    const frame = this.textures.getFrame(key);
    if (!this.textures.exists(glowKey)) {
      const source = frame.source.image as HTMLImageElement | HTMLCanvasElement;
      const texture = this.textures.createCanvas(glowKey, frame.width + pad * 2, frame.height + pad * 2);
      if (!texture) return null;
      const { context } = texture;
      for (let dy = -pad; dy <= pad; dy++)
        for (let dx = -pad; dx <= pad; dx++) {
          const distance = Math.abs(dx) + Math.abs(dy);
          if (distance === 0 || distance > pad) continue;
          context.globalAlpha = distance <= RENDER_SCALE ? 1 : 0.32;
          context.drawImage(source, dx + pad, dy + pad);
        }
      context.globalAlpha = 1;
      context.globalCompositeOperation = 'source-in';
      context.fillStyle = color;
      context.fillRect(0, 0, texture.width, texture.height);
      context.globalCompositeOperation = 'source-over';
      context.drawImage(source, pad, pad);
      texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      texture.refresh();
    }
    return glowKey;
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

  update(_time: number, delta: number) {
    if (this.playback?.tick(delta)) this.paintState(this.current);
    const effect = this.collection;
    if (!effect || effect.elapsed >= CHOMP_DURATION || !this.collector || !this.heroSprite) return;
    effect.elapsed += delta;
    this.paintCollection();
  }
  private paintCollection() {
    const effect = this.collection;
    if (effect && this.collector && this.heroSprite)
      drawDebtCollector(this.collector, this.heroSprite, effect.ground, effect.stage, effect.elapsed);
  }
  renderState(state: GameState, gatePending = false): void {
    const before = this.current;
    this.current = state;
    this.gatePending = gatePending;
    this.playback?.stop();
    if (
      before.kind === 'battle' &&
      (state.kind === 'battle' || state.kind === 'victory' || state.kind === 'defeat') &&
      this.animateTurn(before, state)
    )
      return;
    this.paintState(state);
  }

  private animateTurn(before: Extract<GameState, { kind: 'battle' }>, next: BattleSceneState) {
    if (!this.playback || motionSpeed() === 'Off') return false;
    const turn = next.kind === 'battle' ? next.battle.lastTurn : next.lastTurn;
    if (next.kind === 'defeat' && debtCollected(turn)) return false;
    const cues = combatMotion(before.battle, turn);
    if (!cues.length) return false;
    this.appendDefeats(cues, before, next);
    this.paintState(before);
    return this.playback.start(cues, this.actorSprites(before.battle));
  }

  private appendDefeats(cues: Cue[], before: Extract<GameState, { kind: 'battle' }>, next: BattleSceneState) {
    if (next.kind === 'defeat') return;
    const alive = next.kind === 'battle' ? opponents(next.battle).filter((o) => o.hp) : [];
    for (const target of opponents(before.battle)) {
      if (!target.hp || alive.some((o) => o.id === target.id)) continue;
      const id = target.enemy.kind === 'boss' ? 'enemy' : (target.enemy.child ?? 'enemy');
      const encounter = before.battle.formation?.encounter;
      const flee =
        encounter?.kind === 'boss' && encounter.bossId === 'bandit-lord' && id !== 'enemy' && !alive.length;
      cues.push({ kind: flee ? 'flee' : 'death', from: id, to: id, label: '' });
    }
  }

  private actorSprites(battle: Extract<GameState, { kind: 'battle' }>['battle']) {
    const foes = opponents(battle);
    const actors = new Map<Actor, Phaser.GameObjects.Image>();
    if (this.heroSprite) actors.set('hero', this.heroSprite);
    if (battle.bossEffects.burrowed) this.bossSprite?.setVisible(true);
    if (this.bossSprite?.visible) actors.set('enemy', this.bossSprite);
    for (const [index, sprite] of this.monsterSprites.entries()) {
      if (!sprite.visible) continue;
      const enemy = foes.find((o) => o.id === index)?.enemy;
      actors.set(enemy?.kind === 'boss' ? 'enemy' : (enemy?.child ?? 'enemy'), sprite);
    }
    for (const { sprite } of this.servants) {
      if (!sprite.visible) continue;
      const unit = UNDEAD_KINDS.find((kind) => sprite.texture.key === 'servant-' + kind);
      actors.set(unit ?? 'squire', sprite);
    }
    return actors;
  }

  private paintState(state: GameState) {
    if (state.kind === GameStateKind.Shopping) return;
    if (state.kind === GameStateKind.Exploring) this.updateWalkFrame(state.checkpoint.position);
    const g = this.drawing;
    if (!g) return;
    g.clear();
    this.collector?.clear();
    if (state.kind !== GameStateKind.Defeat) this.collection = undefined;
    this.battleBackground?.setVisible(false);
    this.hideServants();
    this.heroSprite?.setAlpha(1).setVisible(false);
    this.bossSprite?.setVisible(false);
    for (const sprite of [...this.monsterSprites, ...this.merchantSprites])
      sprite.setScale(1).setVisible(false);
    const canvas = document.querySelector<HTMLElement>('#canvas');
    const inBattle =
      state.kind === GameStateKind.Battle ||
      state.kind === GameStateKind.Defeat ||
      state.kind === GameStateKind.Victory;
    const layout = this.stageLayout(inBattle);
    if (canvas) canvas.dataset.stage = inBattle ? 'battle' : 'world';
    this.resizeStage(layout.stage, inBattle ? state : undefined);
    if (inBattle) {
      for (const sprite of this.terrainTiles) sprite.setVisible(false);
      canvas?.setAttribute('aria-label', 'Battle stage');
      canvas?.setAttribute('aria-description', 'Battle scene.');
      this.drawBattleBackground(g, state, layout);
      this.drawOpponents(g, state, layout.ground.enemy, canvas);
      const ground = this.drawHost(state, layout.stage, layout.ground.hero, canvas);
      this.drawBattleHero(g, ground, battleHeroArtId(state));
      this.showHeroStatus(state);
      this.renderCollection(state, layout.ground.hero, layout.stage, canvas);
      return;
    }
    this.drawOverworld(g, state, canvas);
  }

  private showHeroStatus(state: BattleSceneState) {
    if (state.kind === 'battle' && state.battle.bossEffects.swallowed) this.heroSprite?.setVisible(false);
    if (
      state.kind === 'battle' &&
      state.battle.classAction.kind === 'exploit' &&
      state.battle.classAction.stealthed
    )
      this.heroSprite?.setAlpha(0.55);
  }
  private renderCollection(
    state: BattleSceneState,
    ground: Position,
    stage: Stage,
    canvas: HTMLElement | null,
  ) {
    if (state.kind === GameStateKind.Defeat && debtCollected(state.lastTurn)) {
      const elapsed =
        this.collection?.elapsed ??
        (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? CHOMP_DURATION : 0);
      this.collection = { elapsed, ground, stage };
      this.paintCollection();
      canvas?.setAttribute('aria-description', 'A demon collects your debt. Only a boot remains.');
    }
  }
  private drawOverworld(g: Graphics, state: MapSceneState, canvas: HTMLElement | null) {
    const world = state.kind === GameStateKind.Title ? PREVIEW_WORLD : state.checkpoint.world;
    const hero = state.kind === GameStateKind.Title ? world.spawn : state.checkpoint.position;
    this.viewport = updateViewport(world, hero, this.viewport);
    const view = this.viewport;
    this.drawTerrain(
      g,
      world,
      state.kind === GameStateKind.Title ? undefined : revealedRoom(state.checkpoint),
      state.kind === GameStateKind.Title ? undefined : revealedSanctuary(state.checkpoint),
    );
    const featuresInView: string[] = [];
    if (state.kind === GameStateKind.Exploring) {
      this.drawFeatures(g, state.checkpoint, featuresInView);
      this.drawMerchants(g, state.checkpoint);
    }
    this.drawMapHero(g, hero, state);
    this.drawEncounters(
      g,
      world,
      state.kind === GameStateKind.Title ? [] : state.checkpoint.completedEncounterIds,
    );
    if (state.kind === GameStateKind.Exploring) this.drawBossRoom(g, state.checkpoint, featuresInView);
    const biomeName = world.tileset[0].toUpperCase() + world.tileset.slice(1);
    canvas?.setAttribute('aria-label', `${biomeName} overworld`);
    canvas?.setAttribute(
      'aria-description',
      [
        `World columns ${view.x}–${view.x + VIEWPORT_TILES - 1}, rows ${view.y}–${view.y + VIEWPORT_TILES - 1}.`,
        ...featuresInView,
      ].join(' '),
    );
  }

  private stageLayout(inBattle: boolean) {
    const wideBattle = inBattle && this.desktopBattle.matches;
    const portraitBattle = inBattle && this.portraitBattle.matches;
    const tallPortrait = portraitBattle && this.tallPortraitBattle.matches;
    let stage: { width: number; height: number } = WORLD_STAGE;
    let ground: Record<'hero' | 'enemy', Position> = BATTLE_GROUND;
    if (wideBattle) {
      stage = WIDE_BATTLE_STAGE;
      ground = WIDE_BATTLE_GROUND;
    } else if (tallPortrait) {
      stage = TALL_PORTRAIT_BATTLE_STAGE;
      ground = TALL_PORTRAIT_BATTLE_GROUND;
    } else if (portraitBattle) {
      stage = PORTRAIT_BATTLE_STAGE;
      ground = PORTRAIT_BATTLE_GROUND;
    } else if (inBattle) {
      stage = BATTLE_STAGE;
    }
    return { stage, ground, wideBattle };
  }

  private resizeStage(stage: Stage, battle?: BattleSceneState) {
    // Only the larger path battle art needs compensation. Walking sprites
    // scale with the map camera just like terrain and encounters.
    const heroScale = battle && battle.checkpoint.character.specialization ? 0.5 : 1;
    const zoom = battle ? 1 / heroScale : MAP_ZOOM;
    this.heroSprite?.setScale(heroScale);
    const width = stage.width * RENDER_SCALE * zoom;
    const height = stage.height * RENDER_SCALE * zoom;
    this.cameras.main.setOrigin(0, 0).setZoom(zoom);
    // Map coordinates are already integral. Phaser's Canvas rounding adds
    // half a source pixel to each tile, overlapping its neighbor at 2×.
    this.cameras.main.roundPixels = !!battle;
    if (this.scale.gameSize.width !== width || this.scale.gameSize.height !== height) {
      this.scale.resize(width, height);
    }
  }

  private drawBattleBackground(
    g: Graphics,
    state: BattleSceneState,
    { stage, wideBattle }: { stage: Stage; wideBattle: boolean },
  ) {
    const width = stage.width * RENDER_SCALE;
    const height = stage.height * RENDER_SCALE;
    const background = `background-${state.checkpoint.world.tileset}`;
    if (this.battleBackground && this.textures.exists(background)) {
      const frame = this.textures.getFrame(background);
      const cover = Math.max(width / frame.width, height / frame.height);
      const extraHeight = frame.height * cover - height;
      const centerY = height / 2 + (wideBattle ? extraHeight * 0.075 : 0);
      this.battleBackground
        .setTexture(background)
        .setScale(cover)
        .setPosition(width / 2, centerY)
        .setVisible(true);
    } else {
      const horizon = wideBattle ? 40 : 64;
      g.fillStyle(0x213732).fillRect(0, 0, stage.width, stage.height);
      g.fillStyle(0x365344).fillRect(0, horizon, stage.width, stage.height - horizon);
      g.lineStyle(1, 0x648268).lineBetween(0, horizon, stage.width, horizon);
    }
  }

  private drawOpponents(g: Graphics, state: BattleSceneState, ground: Position, canvas: HTMLElement | null) {
    if (
      state.kind === 'battle' &&
      opponents(state.battle).some(
        (o) => o.bossEffects.golemPhase === 'severed' || o.bossEffects.golemPhase === 'armless',
      )
    )
      this.drawGolem(g, state.battle, ground);
    else if (state.kind === 'battle' && state.battle.formation) this.drawFormation(g, state.battle, ground);
    else this.drawBattleEnemy(g, state, ground, canvas);
  }
  private drawSlumber(
    g: Graphics,
    battle: Extract<GameState, { kind: 'battle' }>['battle'],
    enemyGround: Position,
  ) {
    const bear = { x: enemyGround.x - 17, y: enemyGround.y };
    this.drawBattleBoss(g, 'cave-bear', bear);
    const spirit = 'boss-battle-cave-bear-spirit';
    const outlined = this.outlinedTexture(spirit, 'moonlight', 'rgba(240, 255, 255, 0.7)', 3);
    const padding = outlined ? 1 : 0;
    for (const { id, enemy, hp } of opponents(battle)) {
      if (!hp) continue;
      if (enemy.kind === 'boss') {
        if (battle.formation?.selected === id)
          g.lineStyle(1, 0xffd579).strokeEllipse(bear.x, bear.y - 1, 48, 7);
        continue;
      }
      const x = bear.x + 26 + 7 * (enemy.distance ?? 0);
      const y = bear.y - (id === 1 ? 31 : 1);
      if (battle.formation?.selected === id) g.lineStyle(1, 0xffd579).strokeEllipse(x, y - 2, 24, 5);
      const sprite = this.monsterSprites[id];
      this.showSprite(
        sprite,
        outlined ?? spirit,
        x - 16 - padding,
        y - BOSS_BATTLE_FEET['cave-bear-spirit'] / 3 - padding,
      );
      sprite?.setScale(2 / 3);
    }
  }
  private drawGolem(g: Graphics, battle: Extract<GameState, { kind: 'battle' }>['battle'], ground: Position) {
    for (const { id, hp, bossEffects } of opponents(battle)) {
      if (!hp) continue;
      const body = id === 0;
      const x = ground.x + (body ? (battle.formation ? 14 : 0) : id === 1 ? -35 : -29);
      const y = ground.y + (body ? 0 : id === 1 ? 6 : -28);
      const key = body
        ? bossEffects.golemPhase === 'armless'
          ? 'flesh-golem-armless'
          : 'flesh-golem-one-arm'
        : id === 1
          ? 'flesh-golem-left-arm'
          : 'flesh-golem-right-arm';
      g.fillStyle(0x152c29, 0.55).fillEllipse(x, y - 2, body ? 46 : 24, 6);
      this.showSprite(
        body ? this.bossSprite : this.monsterSprites[id],
        'boss-battle-' + key,
        x - (body ? 32 : 20),
        y - BOSS_BATTLE_FEET[key] / RENDER_SCALE,
      );
      if (id === battle.formation?.selected)
        g.lineStyle(1, 0xffd579).strokeEllipse(x, y - 1, body ? 46 : 26, 6);
    }
  }
  private drawBandits(
    g: Graphics,
    battle: Extract<GameState, { kind: 'battle' }>['battle'],
    ground: Position,
  ) {
    for (const { id, enemy, hp } of opponents(battle)) {
      if (!hp) continue;
      const boss = enemy.kind === 'boss';
      const x = ground.x + (boss ? 16 : -22);
      const y = ground.y + (boss ? -4 : id === 1 ? -28 : 5);
      if (boss) this.drawBattleBoss(g, 'bandit-lord', { x, y });
      else {
        g.fillStyle(0x152c29, 0.55).fillEllipse(x, y - 1, 25, 5);
        const scale = 0.7;
        const origin = battleSpriteOrigin({ x, y }, BATTLE_ENEMY_SIZE * scale, MONSTER_BATTLE_FEET * scale);
        const sprite = this.monsterSprites[id];
        this.showSprite(sprite, 'monster-battle-' + enemy.species, origin.x, origin.y);
        sprite?.setScale(scale);
      }
      if (id === battle.formation?.selected)
        g.lineStyle(1, 0xffd579).strokeEllipse(x, y - 1, boss ? 44 : 28, 6);
    }
  }
  private drawFormation(
    g: Graphics,
    battle: Extract<GameState, { kind: 'battle' }>['battle'],
    enemyGround: Position,
  ) {
    const encounter = battle.formation?.encounter;
    if (encounter?.kind === 'boss' && encounter.bossId === 'bandit-lord')
      return this.drawBandits(g, battle, enemyGround);
    if (isSleeping(battle)) return this.drawSlumber(g, battle, enemyGround);

    for (const target of opponents(battle)) {
      if (!target.hp || target.enemy.kind === 'boss' || !target.enemy.child) continue;
      const id = target.enemy.child === 'Sly' ? 'sly' : 'mok';
      const x = enemyGround.x + (id === 'sly' ? -17 : 17);
      const y = enemyGround.y - (id === 'sly' ? 0 : 10);
      g.fillStyle(0x152c29, 0.55).fillEllipse(x, y - 1, 23, 4);
      if (target.id === battle.formation?.selected) g.lineStyle(1, 0xffd579).strokeEllipse(x, y - 1, 28, 6);
      const origin = battleSpriteOrigin({ x, y }, 80 / RENDER_SCALE, BOSS_BATTLE_FEET[id] / RENDER_SCALE);
      this.showSprite(this.monsterSprites[target.id], 'boss-battle-' + id, origin.x, origin.y);
    }
  }
  private drawBattleEnemy(
    g: Graphics,
    state: BattleSceneState,
    enemyGround: Position,
    canvas: HTMLElement | null,
  ) {
    const enemy = state.kind === GameStateKind.Battle ? state.battle.enemy : undefined;
    const variant =
      enemy?.kind !== 'boss'
        ? (enemy ?? (state.kind === GameStateKind.Defeat ? state.enemyVariant : undefined))
        : undefined;
    const bossId =
      enemy?.kind === 'boss'
        ? enemy.bossId
        : state.kind === GameStateKind.Defeat
          ? state.enemyBossId
          : undefined;
    const species =
      variant?.species ?? (state.kind === GameStateKind.Defeat ? state.enemySpecies : undefined);
    const rarity = variant?.rarity ?? 'common';
    if (bossId) {
      canvas?.setAttribute('aria-description', `Battle scene. Boss: ${BOSSES[bossId].name}.`);
      this.drawBattleBoss(g, bossId, enemyGround);
      this.drawBurrow(g, state, enemyGround, canvas);
    } else if (species) {
      const { x, y } = battleSpriteOrigin(enemyGround, BATTLE_ENEMY_SIZE, MONSTER_BATTLE_FEET);
      g.fillStyle(0x152c29, 0.55).fillEllipse(enemyGround.x, enemyGround.y - 2, 38, 7);
      if (!this.showBattleMonster(`monster-battle-${species}`, rarity, x, y)) {
        if (rarity !== 'common')
          g.lineStyle(2, GLOW_COLORS[rarity]).strokeRoundedRect(x - 1, y + 7, 42, 29, 9);
        g.fillStyle(0xa6c777).fillRoundedRect(x, y + 8, 40, 27, 9);
        g.fillStyle(0xc9dfa1).fillRect(x + 7, y + 13, 9, 4);
        g.fillStyle(0x243f33)
          .fillRect(x + 11, y + 21, 3, 4)
          .fillRect(x + 27, y + 21, 3, 4);
      }
    }
  }

  private drawBurrow(
    g: Graphics,
    state: BattleSceneState,
    enemyGround: Position,
    canvas: HTMLElement | null,
  ) {
    if (state.kind === GameStateKind.Battle && state.battle.bossEffects.burrowed) {
      this.bossSprite?.setVisible(false);
      const { x, y } = enemyGround;
      g.fillStyle(0x92643c).fillEllipse(x, y - 3, 46, 11);
      g.fillStyle(0x301e19).fillEllipse(x, y - 3, 36, 7);
      canvas?.setAttribute('aria-description', 'Toxic Scorpion underground.');
    }
  }
  private drawBattleBoss(g: Graphics, bossId: BossId, enemyGround: Position) {
    const texture = `boss-battle-${bossId}`;
    const frame = this.textures.exists(texture) ? this.textures.getFrame(texture) : undefined;
    const bossWidth = frame ? frame.realWidth / RENDER_SCALE : BATTLE_ENEMY_SIZE;
    const bossFeet = frame ? BOSS_BATTLE_FEET[bossId] / RENDER_SCALE : BATTLE_ENEMY_SIZE;
    const shadowWidth = 44 + Math.round((bossWidth - BATTLE_ENEMY_SIZE) / 3);
    const origin = battleSpriteOrigin(enemyGround, bossWidth, bossFeet);
    g.fillStyle(0x152c29, 0.55).fillEllipse(enemyGround.x, enemyGround.y - 2, shadowWidth, 8);
    if (!this.showSprite(this.bossSprite, texture, origin.x, origin.y)) {
      g.fillStyle(0x94623c).fillRoundedRect(origin.x, origin.y + 9, 39, 26, 5);
      g.fillStyle(0xffdf9d).fillRect(origin.x, origin.y + 23, 8, 3);
    }
  }

  private hideServants() {
    for (const { sprite, count } of this.servants) {
      sprite.setVisible(false);
      count.setVisible(false);
    }
  }
  private drawHost(state: BattleSceneState, stage: Stage, ground: Position, canvas: HTMLElement | null) {
    if (
      state.kind === 'battle' &&
      state.battle.classAction.kind === 'momentum' &&
      state.battle.classAction.squire?.hp
    ) {
      const x = stage.width === WIDE_BATTLE_STAGE.width ? ground.x - 39 : 20;
      this.servants
        .at(0)
        ?.sprite.setTexture('squire')
        .setDisplaySize(42 * RENDER_SCALE, 42 * RENDER_SCALE)
        .setPosition(x * RENDER_SCALE, (ground.y - 4) * RENDER_SCALE)
        .setVisible(true);
      canvas?.setAttribute('aria-description', 'Guardian and Squire');
      return { x: ground.x + 10, y: ground.y };
    }
    return this.drawUndead(state, stage, ground, canvas);
  }
  private drawUndead(state: BattleSceneState, stage: Stage, ground: Position, canvas: HTMLElement | null) {
    if (state.kind !== 'battle' || !isNecromancer(state.battle.classAction)) return ground;
    const groups = state.battle.classAction.host.groups.filter((g) => living(g));
    if (!groups.length) return ground;
    const wide = stage.width === WIDE_BATTLE_STAGE.width;
    const size = wide ? 26 : 27;
    const descriptions: string[] = [];
    let front = 0,
      back = 0;
    const sorted = groups.slice().sort((a, b) => UNDEAD[b.kind].weight - UNDEAD[a.kind].weight);
    for (const [i, group] of sorted.entries()) {
      const ranged = ['lich', 'wraith', 'skeletal-archer'].includes(group.kind);
      const forward = back === 2 || (!ranged && front < 2);
      const row = forward ? front++ : back++;
      const x = wide ? (forward ? 134 : 91) : forward ? 78 : 47;
      const y = ground.y - (row === 0 ? 35 : 0);
      const display = this.servants.at(i);
      if (!display) break;
      const { sprite, count } = display;
      sprite
        .setTexture('servant-' + group.kind)
        .setDisplaySize(size * RENDER_SCALE, size * RENDER_SCALE)
        .setPosition(x * RENDER_SCALE, y * RENDER_SCALE)
        .setVisible(true);
      count
        .setText('×' + living(group))
        .setScale(Math.min(0.5, 50 / count.width))
        .setPosition(x * RENDER_SCALE, (y - 1) * RENDER_SCALE)
        .setVisible(true);
      descriptions.push(UNDEAD[group.kind].name + ' ×' + living(group));
    }
    canvas?.setAttribute('aria-description', 'Undead host · ' + descriptions.join(', '));
    return { x: wide ? 43 : 17, y: ground.y - 10 };
  }
  private drawBattleHero(g: Graphics, heroGround: Position, classId: string) {
    const { x, y } = battleSpriteOrigin(heroGround, BATTLE_HERO_SIZE, HERO_BATTLE_FEET);
    g.fillStyle(0x152c29, 0.55).fillEllipse(heroGround.x, heroGround.y - 2, 27, 6);
    if (!this.showSprite(this.heroSprite, `battle-${classId}`, x, y)) {
      g.fillStyle(0xe4c69a).fillRect(x + 8, y, 12, 12);
      g.fillStyle(0x79b8bf).fillRect(x + 5, y + 12, 18, 16);
      g.fillStyle(0x152c29)
        .fillRect(x + 7, y + 25, 5, 7)
        .fillRect(x + 17, y + 25, 5, 7);
      g.fillStyle(0xd5dfaa).fillRect(x + 26, y + 1, 2, 23);
    }
  }

  private drawTerrain(
    g: Graphics,
    world: WorldDefinition,
    room?: WorldDefinition['secretRoom'],
    sanctuary?: WorldDefinition['sanctuary'],
  ) {
    const view = this.viewport;
    const terrainTexture = `terrain-${world.tileset}`;
    for (let y = 0; y < VIEWPORT_TILES; y++)
      for (let x = 0; x < VIEWPORT_TILES; x++) {
        const frame =
          roomFrame(room, { x: x + view.x, y: y + view.y }) ??
          roomFrame(sanctuary, { x: x + view.x, y: y + view.y }) ??
          Number(world.tiles[y + view.y][x + view.x]);
        const sprite = this.terrainTiles[y * VIEWPORT_TILES + x];
        const px = x * TILE_SIZE,
          py = y * TILE_SIZE;
        const shaded = `terrain-forest-shaded-${frame}`;
        const useShaded = world.tileset === 'forest' && this.textures.exists(shaded);
        if (
          !this.showSprite(sprite, useShaded ? shaded : terrainTexture, px, py, useShaded ? undefined : frame)
        ) {
          sprite.setVisible(false);
          g.fillStyle(FALLBACK_TERRAIN[frame]).fillRect(px, py, TILE_SIZE, TILE_SIZE);
        }
      }
  }

  private drawSanctuary(g: Graphics, cp: Checkpoint, labels: string[]) {
    const site = revealedSanctuary(cp);
    if (!site) return;
    const name = SANCTUARIES[cp.character.classId];
    const entry = worldToScreen(site.entrance, this.viewport);
    if (inView(entry)) {
      const x = entry.x * TILE_SIZE,
        y = entry.y * TILE_SIZE;
      g.fillStyle(0x10172d).fillRect(x + 1, y + 1, 14, 14);
      g.lineStyle(2, 0x62f0de).strokeRect(x + 2, y + 2, 12, 12);
      g.fillStyle(0xffde82).fillTriangle(x + 3, y + 10, x + 8, y + 4, x + 13, y + 10);
      labels.push(name + ' entrance at ' + site.entrance.x + ', ' + site.entrance.y + '.');
    }
    const tile = worldToScreen(site.center, this.viewport);
    if (!inView(tile)) return;
    const glyph = {
      warrior: ['.....##', '....###', '...###.', '#.###..', '.###...', '..#.#..', '.#.....'],
      wizard: ['###.###', '#.###.#', '#.###.#', '#.###.#', '#.###.#', '###.###', '...#...'],
      cleric: ['..###..', '..###..', '#######', '#######', '..###..', '..###..', '..###..'],
      rogue: ['..###..', '..#.#..', '..#.#..', '.##.##.', '#.....#', '#.#####', '.#####.'],
    }[cp.character.classId];
    const x = tile.x * TILE_SIZE,
      y = tile.y * TILE_SIZE;
    g.fillStyle(0x10172d).fillRect(x, y, 16, 16);
    g.fillStyle(cp.sanctuarySearch?.opened ? 0x798695 : 0xffdf8e);
    glyph.forEach((row, j) =>
      [...row].forEach((pixel, i) => {
        if (pixel === '#') g.fillRect(x + 1 + i * 2, y + 1 + j * 2, 2, 2);
      }),
    );
    labels.push(name + ' at ' + site.center.x + ', ' + site.center.y + '.');
  }

  private drawFeatures(g: Graphics, checkpoint: Checkpoint, featuresInView: string[]) {
    const view = this.viewport;
    this.drawSanctuary(g, checkpoint, featuresInView);
    const room = revealedRoom(checkpoint);
    if (room) {
      const entry = worldToScreen(room.entrance, view);
      if (inView(entry)) {
        const x = entry.x * TILE_SIZE,
          y = entry.y * TILE_SIZE;
        g.lineStyle(1, 0xffda75).strokeRect(x + 1, y + 1, 14, 14);
        g.fillStyle(0x50245e).fillRect(x + 5, y + 5, 6, 6);
        g.fillStyle(0xffeea0)
          .fillRect(x + 7, y + 3, 2, 10)
          .fillRect(x + 3, y + 7, 10, 2);
        g.fillStyle(0xce86ff).fillRect(x + 7, y + 7, 2, 2);
        featuresInView.push('Secret entrance at ' + room.entrance.x + ', ' + room.entrance.y + '.');
      }
      const chest = worldToScreen(room.center, view);
      if (!checkpoint.secretSearch?.opened && inView(chest)) {
        const x = chest.x * TILE_SIZE,
          y = chest.y * TILE_SIZE;
        g.fillStyle(0x24132f)
          .fillRect(x + 1, y + 4, 14, 11)
          .fillRect(x + 3, y + 2, 10, 2);
        g.fillStyle(0xf9c94e).fillRect(x + 4, y + 3, 8, 2);
        g.fillStyle(0xf9c94e).fillRect(x + 2, y + 5, 12, 9);
        g.fillStyle(0x77368b)
          .fillRect(x + 4, y + 6, 8, 2)
          .fillRect(x + 4, y + 10, 8, 3);
        g.fillStyle(0xfff4b0).fillRect(x + 7, y + 8, 2, 4);
        featuresInView.push('Secret chest at ' + room.center.x + ', ' + room.center.y + '.');
      }
    }
    const features = checkpoint.world.features;
    const progress = checkpoint.mapFeatures;
    if (features && progress) {
      const detected = progress.trapDetected && !progress.trapSpent;
      const chest = worldToScreen(features.chest.position, view);
      if (!progress.chestOpened && inView(chest)) {
        const x = chest.x * TILE_SIZE,
          y = chest.y * TILE_SIZE;
        g.fillStyle(0x392821).fillRect(x + 2, y + 5, 12, 9);
        g.fillStyle(0xb98039).fillRect(x + 3, y + 6, 10, 7);
        g.fillStyle(0xf1c967)
          .fillRect(x + 3, y + 9, 10, 1)
          .fillRect(x + 7, y + 8, 2, 4);
        const warned = detected && features.trap?.kind === 'chest';
        if (warned) {
          g.fillStyle(0x5d2d25).fillRect(x + 10, y + 1, 5, 7);
          g.fillStyle(0xffe0a3)
            .fillRect(x + 12, y + 2, 1, 3)
            .fillRect(x + 12, y + 6, 1, 1);
        }
        featuresInView.push(
          `${warned ? 'Trapped chest' : 'Treasure chest'} at ${features.chest.position.x}, ${features.chest.position.y}.`,
        );
      }
      if (detected && features.trap?.kind === 'floor') {
        const tile = worldToScreen(features.trap.position, view);
        if (inView(tile)) {
          const x = tile.x * TILE_SIZE,
            y = tile.y * TILE_SIZE;
          g.fillStyle(0x77372c).fillTriangle(x + 2, y + 13, x + 8, y + 2, x + 14, y + 13);
          g.fillStyle(0xffd689)
            .fillRect(x + 7, y + 5, 2, 4)
            .fillRect(x + 7, y + 10, 2, 2);
          featuresInView.push(
            `Trap (Tier ${features.trap.tier}) at ${features.trap.position.x}, ${features.trap.position.y}.`,
          );
        }
      }
    }
  }

  private drawMerchants(g: Graphics, checkpoint: Checkpoint) {
    const view = this.viewport;
    for (const [index, shop] of checkpoint.shops.entries()) {
      const tile = worldToScreen(shop.position, view);
      if (!inView(tile)) continue;
      const x = tile.x * TILE_SIZE,
        y = tile.y * TILE_SIZE;
      if (!this.showSprite(this.merchantSprites[index], `shop-${shop.kind}`, x, y)) {
        drawFallbackShop(g, shop.kind, x, y);
      }
    }
  }

  private drawGroundShadow(g: Graphics, x: number, y: number) {
    g.fillStyle(0x192c2b).fillEllipse(x + 8, y + 14, 12, 4);
  }

  private drawMapHero(
    g: Graphics,
    hero: Position,
    state: Extract<GameState, { kind: 'exploring' | 'title' }>,
  ) {
    const view = this.viewport;
    const classId = state.kind === GameStateKind.Title ? 'warrior' : heroArtId(state.checkpoint.character);
    const p = worldToScreen(hero, view);
    if (inView(p)) {
      const px = p.x * TILE_SIZE,
        py = p.y * TILE_SIZE;
      this.drawGroundShadow(g, px, py);
      if (
        !this.showSprite(
          this.heroSprite,
          `walk-${classId}`,
          px,
          py,
          state.kind === GameStateKind.Title ? 0 : this.walkFrame,
        )
      ) {
        g.fillStyle(0xe4c69a).fillRect(px + 5, py + 2, 7, 6);
        g.fillStyle(0x79b8bf).fillRect(px + 4, py + 8, 9, 5);
        g.fillStyle(0x253c4a)
          .fillRect(px + 5, py + 13, 3, 3)
          .fillRect(px + 10, py + 13, 3, 3);
      }
    }
  }

  private mapMonsterTexture(sourceKey: string, style: MapMonsterStyle): string {
    const key = sourceKey + '-' + style;
    if (this.textures.exists(key)) return key;
    if (!this.textures.exists(sourceKey)) return sourceKey;
    const texture = this.textures.createCanvas(key, MAP_FRAME_SIZE, MAP_FRAME_SIZE);
    if (!texture) return sourceKey;
    const source = this.textures.getFrame(sourceKey).source.image as HTMLImageElement;
    drawMapMonster(texture.context, source, style);
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    texture.refresh();
    return key;
  }

  private drawEncounters(
    g: Graphics,
    world: WorldDefinition,
    completed: Checkpoint['completedEncounterIds'],
  ) {
    const view = this.viewport;
    for (const [index, placement] of world.encounters.entries()) {
      if (completed.includes(placement.id)) continue;
      const tile = worldToScreen(placement.position, view);
      if (!inView(tile)) continue;
      const px = tile.x * TILE_SIZE,
        py = tile.y * TILE_SIZE;
      this.drawGroundShadow(g, px, py);
      const key = this.mapMonsterTexture('monster-map-' + placement.species, placement.rarity);
      if (!this.showSprite(this.monsterSprites[index], key, px, py)) {
        if (placement.rarity !== 'common')
          g.lineStyle(1, GLOW_COLORS[placement.rarity]).strokeRoundedRect(px + 1, py + 3, 15, 11, 4);
        g.fillStyle(0x9dc67c).fillRoundedRect(px + 2, py + 4, 13, 9, 4);
        g.fillStyle(0x203b32)
          .fillRect(px + 5, py + 7, 2, 2)
          .fillRect(px + 10, py + 7, 2, 2);
      }
    }
  }

  private drawBossRoom(g: Graphics, checkpoint: Checkpoint, featuresInView: string[]) {
    const view = this.viewport;
    const room = checkpoint.world.bossRoom;
    if (!room) return;
    const status = this.gatePending ? 'sealed' : new BossRoomAccess(checkpoint).status;
    const gate = worldToScreen(room.entrance, view);
    if (inView(gate)) {
      const x = gate.x * TILE_SIZE,
        y = gate.y * TILE_SIZE;
      g.fillStyle(0x3e2d25).fillRect(x + 2, y + 2, 12, 13);
      g.lineStyle(1, 0xffd483).strokeRect(x + 2, y + 2, 12, 13);
      if (status === 'sealed') {
        g.fillStyle(0xa76442).fillRect(x + 4, y + 4, 8, 10);
        g.fillStyle(0xffd483).fillRect(x + 7, y + 8, 2, 3);
      }
      featuresInView.push(`Boss room ${status} at ${room.entrance.x}, ${room.entrance.y}.`);
    }
    if (status === 'open') {
      const tile = worldToScreen(room.bossPosition, view);
      if (inView(tile)) {
        const x = tile.x * TILE_SIZE,
          y = tile.y * TILE_SIZE;
        this.drawGroundShadow(g, x, y);
        const key = this.mapMonsterTexture('boss-map-' + room.bossId, 'boss');
        if (!this.showSprite(this.bossSprite, key, x, y)) {
          g.fillStyle(0xa76442).fillRect(x + 3, y + 3, 10, 10);
        }
      }
    }
  }
}
