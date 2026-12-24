import { PALETTE, VIEW_H, VIEW_W, snapCanvasToPalette, snapCssColor } from "./palette";
import { worldSize } from "./maps";
import { beatAt } from "./intro";
import { DECON_PAD, HAZARD_ZONES } from "./hazards";
import {
  drawDitherCircle,
  drawPixelCircle,
  drawPixelLine,
  drawPixelText,
  outlinedRect,
  px,
  wrapPixelText,
} from "./pixel";
import { drawSprite, playerPose, vexPose, type AnimClock, type SpritePose } from "./sprites";
import { drawTileset, type Camera } from "./tiles";
import type { BossState, BurstFx, EnemyState, LootDrop, PlayerState, Projectile, ZoneMap } from "./types";
import type { Facing } from "./assets";

export type { Camera };

export function followCamera(player: PlayerState, map: ZoneMap): Camera {
  const size = worldSize(map);
  const x = Math.max(0, Math.min(size.w - VIEW_W, player.x - VIEW_W / 2));
  const y = Math.max(0, Math.min(size.h - VIEW_H, player.y - VIEW_H / 2));
  return { x, y };
}

export function worldToScreen(wx: number, wy: number, camera: Camera): { x: number; y: number } {
  return { x: wx - camera.x, y: wy - camera.y };
}

export function drawZone(
  ctx: CanvasRenderingContext2D,
  map: ZoneMap,
  camera: Camera,
  time: number,
): void {
  px(ctx, 0, 0, VIEW_W, VIEW_H, PALETTE.outline);
  drawTileset(ctx, map, camera, time);

  if (map.id === "basin") {
    drawDecon(ctx, camera, time);
    for (const hazard of HAZARD_ZONES) {
      drawHazardZone(ctx, hazard.x - camera.x, hazard.y - camera.y, hazard.radius, hazardColor(hazard.id), hazard.name, time);
    }
  }

  if (map.portal) {
    drawPortal(ctx, map.portal.x - camera.x, map.portal.y - camera.y, time, "PUMP");
  }
  if (map.exit) {
    drawPortal(ctx, map.exit.x - camera.x, map.exit.y - camera.y, time, "BASIN");
  }
}

function hazardColor(id: string): string {
  if (id === "stagnant-runoff") return PALETTE.water;
  if (id === "spore-mist") return PALETTE.spore;
  if (id === "rust-blight") return PALETTE.rustLight;
  return PALETTE.gold;
}

function drawHazardZone(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  name: string,
  time: number,
): void {
  const pulse = radius + Math.sin(time * 3) * 1.4;
  drawDitherCircle(ctx, x, y, pulse, color);
  drawPixelCircle(ctx, x, y, pulse, color);
  drawPixelText(ctx, name, x, y - radius - 2, PALETTE.hud, "center");
}

function drawDecon(ctx: CanvasRenderingContext2D, camera: Camera, time: number): void {
  const x = DECON_PAD.x - camera.x;
  const y = DECON_PAD.y - camera.y;
  const pulse = DECON_PAD.radius + Math.sin(time * 4) * 1.2;
  drawPixelCircle(ctx, x, y, pulse, PALETTE.heal);
  drawDitherCircle(ctx, x, y, pulse - 2, PALETTE.moss);
  drawPixelText(ctx, "DECON", x, y - DECON_PAD.radius - 2, PALETTE.hud, "center");
}

function drawPortal(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, label: string): void {
  const pulse = 7 + Math.sin(time * 4) * 1.5;
  drawPixelCircle(ctx, x, y, pulse + 2, PALETTE.outline);
  drawPixelCircle(ctx, x, y, pulse, PALETTE.portal);
  drawPixelText(ctx, label, x, y - 10, PALETTE.hud, "center");
}

export function drawPlayer(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  camera: Camera,
  clock: AnimClock,
): SpritePose {
  const pose = playerPose(player, clock);
  drawSprite(ctx, pose, player.x, player.y, camera.x, camera.y);
  const x = Math.round(player.x - camera.x);
  const y = Math.round(player.y - camera.y);
  const ax = x + Math.cos(player.aimAngle) * 12;
  const ay = y + Math.sin(player.aimAngle) * 12;
  drawPixelLine(ctx, x, y, ax, ay, PALETTE.hud);
  return pose;
}

export function drawEnemies(ctx: CanvasRenderingContext2D, enemies: EnemyState[], camera: Camera): void {
  for (const enemy of enemies) {
    const x = Math.round(enemy.x - camera.x);
    const y = Math.round(enemy.y - camera.y);
    if (!enemy.alive) {
      outlinedRect(ctx, x - 6, y - 2, 12, 5, PALETTE.shadow);
      px(ctx, x - 3, y - 1, 6, 2, PALETTE.rustDark);
      continue;
    }
    const fill = enemy.hitFlash > 0 ? PALETTE.bone : enemy.aggro ? PALETTE.danger : PALETTE.rust;
    outlinedRect(ctx, x - 6, y - 6, 12, 12, fill);
    px(ctx, x - 2, y - 8, 4, 3, PALETTE.outline);
    const hpW = 12;
    px(ctx, x - 6, y - 11, hpW, 2, PALETTE.outline);
    px(ctx, x - 6, y - 11, Math.max(1, Math.round((enemy.hp / enemy.maxHp) * hpW)), 2, PALETTE.danger);
  }
}

export function drawProjectiles(ctx: CanvasRenderingContext2D, shots: Projectile[], camera: Camera): void {
  for (const shot of shots) {
    px(
      ctx,
      shot.x - camera.x - shot.radius,
      shot.y - camera.y - shot.radius,
      shot.radius * 2,
      shot.radius * 2,
      snapCssColor(shot.color),
    );
  }
}

export function drawBursts(ctx: CanvasRenderingContext2D, bursts: BurstFx[], camera: Camera): void {
  for (const burst of bursts) {
    const t = burst.life / burst.maxLife;
    const radius = burst.radius * (1.1 - t * 0.3);
    drawPixelCircle(ctx, burst.x - camera.x, burst.y - camera.y, radius, snapCssColor(burst.color));
  }
}

export function drawBoss(
  ctx: CanvasRenderingContext2D,
  boss: BossState,
  camera: Camera,
  clock: AnimClock,
  facing: Facing,
): SpritePose {
  if (boss.telegraph) {
    if (boss.telegraph.kind === "slam") {
      drawDitherCircle(ctx, boss.telegraph.x - camera.x, boss.telegraph.y - camera.y, boss.telegraph.radius, PALETTE.danger);
      drawPixelCircle(ctx, boss.telegraph.x - camera.x, boss.telegraph.y - camera.y, boss.telegraph.radius, PALETTE.hud);
    } else {
      drawPixelLine(
        ctx,
        boss.telegraph.x - camera.x,
        boss.telegraph.y - camera.y,
        boss.telegraph.x2 - camera.x,
        boss.telegraph.y2 - camera.y,
        PALETTE.fire,
      );
    }
  }

  const pose = vexPose(boss, clock, facing);
  if (!boss.alive) {
    outlinedRect(ctx, Math.round(boss.x - camera.x) - 12, Math.round(boss.y - camera.y) - 4, 24, 8, PALETTE.shadow);
  }
  drawSprite(ctx, pose, boss.x, boss.y, camera.x, camera.y);
  return pose;
}

export function drawLoot(ctx: CanvasRenderingContext2D, drops: LootDrop[], camera: Camera, time: number): void {
  for (const drop of drops) {
    if (drop.collected) continue;
    const x = Math.round(drop.x - camera.x);
    const y = Math.round(drop.y - camera.y + Math.sin(time * 5 + drop.x) * 1.5);
    const color =
      drop.item.rarity === "prototype-exotic" ? PALETTE.exotic : drop.item.rarity === "legendary" ? PALETTE.legendary : PALETTE.rare;
    outlinedRect(ctx, x - 5, y - 5, 10, 10, color);
    drawPixelText(
      ctx,
      drop.item.rarity === "prototype-exotic" ? "EXO" : drop.item.rarity === "legendary" ? "LEG" : "RARE",
      x,
      y - 6,
      PALETTE.hud,
      "center",
    );
  }
}

export function drawReticle(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const cx = Math.round(x);
  const cy = Math.round(y);
  px(ctx, cx - 6, cy, 4, 1, PALETTE.hud);
  px(ctx, cx + 3, cy, 4, 1, PALETTE.hud);
  px(ctx, cx, cy - 6, 1, 4, PALETTE.hud);
  px(ctx, cx, cy + 3, 1, 4, PALETTE.hud);
  drawPixelCircle(ctx, cx, cy, 4, PALETTE.hud);
}

export function drawIntro(ctx: CanvasRenderingContext2D, elapsed: number): void {
  const { index, beat, local } = beatAt(elapsed);
  px(ctx, 0, 0, VIEW_W, VIEW_H, PALETTE.ink);

  if (index === 0) {
    px(ctx, 0, 120, VIEW_W, 60, PALETTE.ground);
    for (let i = 0; i < 8; i += 1) {
      outlinedRect(ctx, 18 + i * 38, 78 - (i % 3) * 10, 22, 42 + (i % 3) * 10, PALETTE.rustDark);
    }
    outlinedRect(ctx, 148, 108, 10, 14, PALETTE.dust);
  } else if (index === 1) {
    px(ctx, 0, 124, VIEW_W, 56, PALETTE.shadow);
    outlinedRect(ctx, 210, 70, 36, 28, PALETTE.rust);
    outlinedRect(ctx, 198, 78, 14, 10, PALETTE.rustDark);
    outlinedRect(ctx, 244, 78, 18, 8, PALETTE.fire);
    const shotX = 198 - local * 40;
    px(ctx, shotX, 82, 8, 2, PALETTE.fire);
    outlinedRect(ctx, 70, 112, 10, 14, PALETTE.dust);
  } else if (index === 2) {
    px(ctx, 0, 124, VIEW_W, 56, PALETTE.shadow);
    outlinedRect(ctx, 150, 118, 16, 6, PALETTE.rustDark);
    px(ctx, 168, 108, 3, 3, PALETTE.danger);
    const fade = Math.min(1, local / 3);
    if (fade > 0.15) {
      for (let y = 0; y < VIEW_H; y += 1) {
        for (let x = (y + Math.floor(fade * 4)) % 2; x < VIEW_W; x += 2) {
          px(ctx, x, y, 1, 1, PALETTE.outline);
        }
      }
    }
  } else if (index === 3) {
    px(ctx, 0, 0, VIEW_W, VIEW_H, PALETTE.outline);
    outlinedRect(ctx, 146, 86, 28, 10, PALETTE.rustDark);
  } else {
    px(ctx, 70, 70, 180, 50, PALETTE.shadow);
    outlinedRect(ctx, 118, 82, 84, 18, PALETTE.slate);
    outlinedRect(ctx, 148, 74, 24, 10, PALETTE.bone);
  }

  drawPixelText(ctx, beat.title, VIEW_W / 2, 22, PALETTE.hud, "center", 2);
  wrapPixelText(beat.caption, 48).forEach((line, lineIndex) => {
    drawPixelText(ctx, line, VIEW_W / 2, 156 + lineIndex * 8, PALETTE.hud, "center");
  });
  snapCanvasToPalette(ctx);
}

export const SELECTOR_BANNER = {
  title: "CLINIC 9",
  subtitle: "CLINIC 9 // GRAFT COMPATIBILITY TERMINAL",
  doctor: "Dr. Iona Voss: two anchor rigs are graft-ready.",
} as const;

export function selectorBannerLines(): string[] {
  return [SELECTOR_BANNER.title, SELECTOR_BANNER.subtitle, SELECTOR_BANNER.doctor];
}

export function drawSelectorBackdrop(ctx: CanvasRenderingContext2D): void {
  px(ctx, 0, 0, VIEW_W, VIEW_H, PALETTE.ink);
  px(ctx, 40, 78, 240, 46, PALETTE.shadow);
  outlinedRect(ctx, 108, 88, 104, 20, PALETTE.slate);
  outlinedRect(ctx, 146, 78, 28, 12, PALETTE.bone);
  drawPixelText(ctx, SELECTOR_BANNER.title, VIEW_W / 2, 22, PALETTE.hud, "center", 2);
  drawPixelText(ctx, SELECTOR_BANNER.subtitle, VIEW_W / 2, 36, PALETTE.hud, "center");
  drawPixelText(ctx, SELECTOR_BANNER.doctor, VIEW_W / 2, 46, PALETTE.hud, "center");
  snapCanvasToPalette(ctx);
}

export function finishCanvas(ctx: CanvasRenderingContext2D): void {
  snapCanvasToPalette(ctx);
}
