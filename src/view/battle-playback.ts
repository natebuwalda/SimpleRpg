import type Phaser from 'phaser';
import type { Actor, Cue } from './combat-motion';
import { motionSpeed } from './motion-settings';

type Sprite = Phaser.GameObjects.Image;
type Graphics = Phaser.GameObjects.Graphics;
type Point = { x: number; y: number };
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const mix = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);
const arc = (t: number) => Math.sin(Math.PI * clamp(t));

function pose(sprite: Sprite) {
  const { x, y, scaleX, scaleY, alpha } = sprite;
  const foot = sprite.getBottomCenter();
  const center = { x: Math.round(foot.x), y: Math.round(foot.y - Math.min(38, sprite.displayHeight * 0.34)) };
  return {
    sprite,
    center,
    foot,
    reset() {
      sprite.setPosition(x, y).setScale(scaleX, scaleY).setAlpha(alpha);
    },
  };
}
type Pose = ReturnType<typeof pose>;

function sparks(g: Graphics, p: Point, t: number, color: number, count = 9) {
  const radius = 5 + 25 * t;
  for (let i = 0; i < count; i++) {
    const angle = (i * 2 * Math.PI) / count;
    const x = Math.round(p.x + Math.cos(angle) * radius);
    const y = Math.round(p.y + Math.sin(angle) * radius + t * t * 9);
    g.fillStyle(color, 1 - t).fillRect(x - 2, y - 2, 4, 4);
  }
}

function projectile(g: Graphics, from: Point, to: Point, t: number, magic: boolean) {
  const x = mix(from.x, to.x, t),
    y = mix(from.y, to.y, t);
  const dir = Math.sign(to.x - from.x);
  if (magic) {
    for (let i = 4; i >= 0; i--) g.fillStyle(0x558aff, 0.35).fillCircle(x - i * 4 * dir, y, 9 - i);
    g.fillStyle(0x79eeff)
      .fillCircle(x, y, 5)
      .fillStyle(0xffffff)
      .fillRect(x - 2, y - 2, 4, 4);
  } else {
    g.lineStyle(2, 0xffcf78).lineBetween(x - 20 * dir, y, x, y);
    g.fillStyle(0xfff8d2).fillTriangle(x + 5 * dir, y, x - 3 * dir, y - 4, x - 3 * dir, y + 4);
    g.fillStyle(0xe26949).fillRect(x - 20 * dir, y - 3, 4, 6);
  }
}

function acidSpray(g: Graphics, from: Point, to: Point, t: number) {
  const head = t / 0.44;
  for (let i = 0; i < 16; i++) {
    const p = head - i * 0.045;
    if (p < 0 || p > 1) continue;
    const x = mix(from.x, to.x, p);
    const y = mix(from.y - 18, to.y, p) - Math.round(12 * arc(p));
    const spread = 2 + Math.round(18 * p);
    g.fillStyle(0x78d331, 0.35).fillCircle(x, y, spread);
    g.fillStyle(i % 2 ? 0xe7ff86 : 0xa4f535, 0.95).fillRect(
      x - 2,
      y + Math.round(spread * Math.sin(i * 5) * 0.85),
      5,
      4,
    );
  }
}

function launch(g: Graphics, actor: Pose, target: Pose, cue: Cue, t: number) {
  const { sprite, center, foot } = actor;
  const dir = Math.sign(target.center.x - center.x);
  const lunge = arc(t / 0.86);
  g.lineStyle(2, 0xffdf84, 1 - t).strokeEllipse(foot.x, foot.y - 5, 46, 10);
  if (cue.kind === 'acid') return acidSpray(g, center, target.center, t);
  if (cue.kind === 'melee') {
    sprite.x += Math.round((target.center.x - center.x) * 0.32 * lunge);
    sprite.y -= Math.round(4 * lunge);
    if (t > 0.28 && t < 0.58) {
      const { x, y } = target.center;
      g.lineStyle(4, 0xffefae).lineBetween(x - 15 * dir, y + 16, x + 14 * dir, y - 17);
    }
  } else if (cue.kind === 'magic' || cue.kind === 'ranged') {
    sprite.x -= Math.round(dir * 6 * lunge);
    if (t < 0.47) projectile(g, center, target.center, clamp((t - 0.08) / 0.39), cue.kind === 'magic');
  }
}

function impact(g: Graphics, target: Pose, cue: Cue, t: number, dir: number) {
  const { sprite, center } = target;
  const hit = arc(t);
  if (cue.kind === 'heal') {
    for (let i = 0; i < 5; i++) {
      const x = center.x + (i - 2) * 9,
        y = center.y + 14 - Math.round(t * 36) - (i % 2) * 9;
      g.fillStyle(0x80ffaf, hit)
        .fillRect(x - 4, y, 10, 2)
        .fillRect(x, y - 4, 2, 10);
    }
    return;
  }
  if (cue.label === 'MISS') {
    sprite.y -= Math.round(9 * hit);
    sprite.x += Math.round(dir * 8 * hit);
    return;
  }
  const block = cue.label === 'BLOCK';
  const color =
    cue.kind === 'acid' || cue.kind === 'splash'
      ? 0xb0f440
      : block
        ? 0x80d8ff
        : cue.kind === 'poison'
          ? 0xcc82ff
          : 0xff6956;
  sprite.x += Math.round(dir * (block ? 3 : 9) * hit);
  sparks(g, center, t, color);
  if (block) g.lineStyle(3, color, 1 - t).strokeEllipse(center.x - dir * 12, center.y, 18, 42);
  else if (t < 0.5) {
    g.fillStyle(color, 0.45 * (1 - 2 * t)).fillCircle(center.x, center.y, 18);
    sprite.setAlpha(0.5 + Math.abs(t - 0.25) * 2);
  }
}

function labelColor(cue: Cue) {
  if (cue.kind === 'heal') return '#8affab';
  if (cue.kind === 'poison') return '#e0a2ff';
  if (cue.label === 'BLOCK') return '#80dcff';
  return cue.label.startsWith('−') ? '#ff8175' : '#fff3d6';
}

// Replay already resolved events. Never roll, mutate battle state or delay input.
export class BattlePlayback {
  private readonly g: Graphics;
  private trailing: Phaser.GameObjects.Text;
  private label: Phaser.GameObjects.Text;
  private readonly children: Sprite[];
  private elapsed = 0;
  private fadeRemaining = 0;
  private cues: Cue[] = [];
  private actors = new Map<Actor, Pose>();
  constructor(private readonly scene: Phaser.Scene) {
    this.g = scene.add.graphics();
    const createLabel = () =>
      scene.add
        .text(0, 0, '', {
          fontFamily: 'monospace',
          fontStyle: 'bold',
          fontSize: '20px',
          stroke: '#0a1020',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setVisible(false);
    this.label = createLabel();
    this.trailing = createLabel();
    this.children = ['sly', 'mok'].map((id) =>
      scene.add
        .image(0, 0, 'boss-battle-' + id)
        .setOrigin(0.5, 74 / 80)
        .setVisible(false),
    );
  }

  start(cues: Cue[], actors: Map<Actor, Sprite>) {
    this.actors = new Map(Array.from(actors, ([id, s]) => [id, pose(s)]));
    this.cues = cues.filter((cue) => actors.has(cue.from) && actors.has(cue.to));
    if (!this.cues.length) return false;
    this.elapsed = 0;
    this.tick(0);
    return true;
  }

  private clear() {
    for (const actor of this.actors.values()) actor.reset();
    this.g.clear();
    for (const child of this.children) child.setVisible(false);
  }
  stop() {
    this.fadeRemaining = 0;
    this.label.setVisible(false);
    this.trailing.setVisible(false);
    this.finish();
  }
  private finish() {
    if (!this.cues.length) return;
    this.clear();
    this.cues = [];
    this.actors.clear();
    delete this.scene.game.canvas.dataset.motion;
  }

  // True means the scene should now draw the committed result.
  tick(delta: number) {
    const cue = this.cues.at(0);
    if (!cue && !this.fadeRemaining) return false;
    const speed = motionSpeed();
    if (speed === 'Off') {
      this.stop();
      return !!cue;
    }
    // Hold the previous result at full opacity before fading it during the next action.
    const fade = speed === 'Fast' ? 70 : 180;
    if (this.fadeRemaining) {
      this.fadeRemaining = Math.max(0, this.fadeRemaining - delta);
      this.trailing.setAlpha(clamp(this.fadeRemaining / fade)).setVisible(this.fadeRemaining > 0);
    }
    if (!cue) return false;
    this.elapsed += delta;
    const duration = (speed === 'Fast' ? 130 : 340) * (cue.kind === 'split' ? 1.45 : 1);
    const t = clamp(this.elapsed / duration);
    this.clear();
    if (t === 1) {
      // Pose resets restore alpha each frame. Hide fallen actors until the scene repaints.
      if (cue.kind === 'swallow' || cue.kind === 'spit')
        this.actors.get('hero')?.sprite.setVisible(cue.kind === 'spit');
      if (cue.kind === 'death' || cue.kind === 'flee') this.actors.get(cue.to)?.sprite.setVisible(false);
      if (this.label.visible) {
        this.trailing.setVisible(false);
        [this.trailing, this.label] = [this.label, this.trailing];
        this.fadeRemaining = fade + (speed === 'Fast' ? 50 : 140);
      }
      if (this.cues.length === 1) {
        this.finish();
        return true;
      }
      this.cues.shift();
      this.elapsed = 0;
      return false;
    }
    if (this.scene.game.canvas.dataset.motion !== cue.kind) this.scene.game.canvas.dataset.motion = cue.kind;
    this.draw(cue, t);
    return false;
  }

  private draw(cue: Cue, t: number) {
    const actor = this.actors.get(cue.from)!;
    const target = this.actors.get(cue.to)!;
    const { sprite, center } = target;
    if (cue.kind === 'split') return this.split(target, t);
    if (cue.kind === 'flee') {
      sprite.x += 120 * t;
      sprite.setAlpha(1 - t);
      return;
    }
    if (cue.kind === 'death') {
      sprite.setAlpha(1 - t * t);
      sparks(this.g, center, t, 0xffdc98, 16);
      return;
    }
    if (cue.kind === 'hide') {
      sparks(this.g, center, t, 0x7a66b5, 14);
      sprite.setAlpha(1 - 0.65 * t);
    }
    const travel =
      cue.kind === 'acid' || cue.kind === 'melee' || cue.kind === 'magic' || cue.kind === 'ranged';
    if (travel) launch(this.g, actor, target, cue, t);
    const phase = travel ? (t - 0.42) / 0.58 : t;
    if (phase < 0) return;
    if (cue.kind === 'swallow' || cue.kind === 'spit') {
      const p = cue.kind === 'swallow' ? t : 1 - t;
      const hero = actor.sprite;
      hero
        .setVisible(true)
        .setPosition(
          Math.round(hero.x + (center.x - actor.center.x) * p),
          Math.round(hero.y + (center.y - actor.center.y) * p - 32 * arc(p)),
        )
        .setAlpha(1 - p * p);
    } else if (cue.kind === 'airborne') sprite.setY(sprite.y - Math.round(32 * arc(t)));
    else if (cue.kind !== 'hide') impact(this.g, target, cue, phase, Math.sign(center.x - actor.center.x));
    const size = this.scene.scale.gameSize;
    this.label.setText(cue.label).setColor(labelColor(cue)).setAlpha(1).setVisible(true);
    const pad = Math.ceil(this.label.width / 2) + 1;
    this.label.setPosition(
      Math.max(pad, Math.min(size.width / this.scene.cameras.main.zoom - pad, center.x)),
      Math.max(14, Math.round(center.y - 22 - 24 * phase)),
    );
    // Consecutive hits on the same target must never print over each other.
    const previous = this.trailing;
    if (
      previous.visible &&
      Math.abs(previous.x - this.label.x) < (previous.width + this.label.width) / 2 &&
      Math.abs(previous.y - this.label.y) < this.label.height
    ) {
      previous.setVisible(false);
      this.fadeRemaining = 0;
    }
  }

  private split(parent: Pose, t: number) {
    const { sprite, foot } = parent;
    const x = foot.x,
      y = foot.y - 6;
    const squash = arc(t / 0.36);
    sprite.setScale(1 + 0.23 * squash, 1 - 0.36 * squash);
    sprite.setPosition(x - sprite.displayWidth / 2, y - 74 * sprite.scaleY);
    if (t < 0.34) return;
    sprite.setAlpha(0);
    const p = (t - 0.34) / 0.66;
    sparks(this.g, { x, y: y - 15 }, p, 0xc8ff53, 18);
    this.children.forEach((child, i) => {
      const rise = 32 * arc(p / 0.75) + 6 * arc((p - 0.75) / 0.25);
      child.setVisible(true).setPosition(mix(x, x + (i ? 34 : -34), p), Math.round(y - rise - i * 20 * p));
    });
  }
}
