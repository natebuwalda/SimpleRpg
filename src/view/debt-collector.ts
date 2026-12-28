import type Phaser from 'phaser';
import type { Position } from '../game/types';

export const CHOMP_DURATION = 2100;
type Graphics = Phaser.GameObjects.Graphics;
const ink = 0x0c071b,
  purple = 0x392047;
const clamp = (t: number) => Math.max(0, Math.min(1, t));

/** Pixel coordinates are logical battle units. Keep the stage live behind the jaws. */
export function drawDebtCollector(
  g: Graphics,
  hero: Phaser.GameObjects.Image,
  ground: Position,
  stage: { width: number; height: number },
  elapsed: number,
) {
  const t = Math.floor(elapsed / 40) * 40;
  const x = ground.x,
    y = ground.y - 15;
  const bite = clamp((t - 960) / 120);
  const fade = 1 - clamp((t - 1340) / 300);
  const gap = Math.round((1 - bite) * 22);
  const top = y - gap,
    bottom = y + gap;

  g.clear();
  hero.setVisible(t < 1040);
  if (t < 1640) {
    g.fillStyle(0x0c0419, 0.64 * clamp(t / 360) * fade).fillRect(0, 0, stage.width, stage.height);
    if (t >= 280) {
      const rise = Math.round(6 * (1 - clamp((t - 280) / 350)));
      g.fillStyle(ink, fade).fillEllipse(x, top - 5 + rise, 68, 26);
      for (const side of [-1, 1]) {
        const edge = x + side * 24;
        g.fillStyle(ink, fade).fillTriangle(
          edge - side * 9,
          top - 10 + rise,
          edge + side * 10,
          top - 26 + rise,
          edge + side * 6,
          top - 3 + rise,
        );
        g.fillStyle(0xa25167, fade).fillTriangle(
          edge,
          top - 13 + rise,
          edge + side * 8,
          top - 23 + rise,
          edge + side * 4,
          top - 10 + rise,
        );
        const eye = x + side * 14,
          ey = top - 9 + rise;
        g.fillStyle(0xb20e43, fade * 0.5).fillEllipse(eye, ey, 22, 10);
        g.fillStyle(0xff334d, fade).fillTriangle(
          eye - side * 9,
          ey + 2,
          eye + side * 9,
          ey - 5,
          eye + side * 5,
          ey + 3,
        );
        g.fillStyle(0xffeb8f, fade).fillRect(eye - 3, ey, 6, 2);
        g.fillStyle(ink, fade).fillRect(eye, ey - 2, 1, 5);
      }
    }
    if (t >= 600) {
      drawJaws(g, x, top, bottom, t, fade);
    }
    if (t >= 1000 && t < 1320) {
      const burst = (t - 1000) / 320;
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        g.fillStyle(0xffd476, 1 - burst).fillRect(
          Math.round(x + Math.cos(a) * (32 + burst * 14)),
          Math.round(y + Math.sin(a) * (12 + burst * 13)),
          3,
          2,
        );
      }
    }
  }
  if (t >= 1440) {
    const drop = clamp((t - 1440) / 360),
      bounce = clamp((t - 1800) / 260);
    const h = Math.round(35 * (1 - drop * drop) + 5 * 4 * bounce * (1 - bounce));
    const bx = x + Math.round(10 * drop) - 5,
      by = ground.y - h;
    g.fillStyle(ink)
      .fillRect(bx - 1, by - 9, 8, 9)
      .fillRect(bx + 6, by - 5, 5, 5);
    g.fillStyle(0x793e38)
      .fillRect(bx, by - 8, 6, 6)
      .fillRect(bx + 4, by - 4, 6, 2);
    g.fillStyle(0xf2b35f)
      .fillRect(bx, by - 7, 6, 1)
      .fillRect(bx + 4, by - 5, 2, 2);
  }
}

function drawJaws(g: Graphics, x: number, top: number, bottom: number, t: number, fade: number) {
  const width = Math.round(32 * clamp((t - 560) / 240));
  for (const side of [-1, 1]) {
    const lip = side < 0 ? top : bottom;
    g.fillStyle(ink, fade).fillRect(x - width, lip + (side < 0 ? -5 : 0), width * 2, 7);
    g.fillStyle(purple, fade).fillRect(x - width + 2, lip + side * 3, width * 2 - 4, 3);
    g.fillStyle(0x982844, fade).fillRect(x - width, lip, width * 2, 2);
    for (let i = -4; i <= 4; i++) {
      const tooth = x + i * 7 + (side > 0 ? 2 : 0);
      if (Math.abs(tooth - x) > width - 3) continue;
      const tip = lip - side * (Math.abs(i) === 3 ? 12 : 6) + 1;
      g.fillStyle(0xffdfaf, fade).fillTriangle(tooth - 3, lip + 1, tooth + 3, lip + 1, tooth, tip);
      g.fillStyle(0xc16967, fade).fillTriangle(tooth + 1, lip + 1, tooth + 3, lip + 1, tooth, tip);
    }
  }
}
