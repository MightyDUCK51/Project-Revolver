import { PALETTE, VIEW_H, VIEW_W } from "./palette";
import { tileAt, worldSize } from "./maps";
import { beatAt } from "./intro";
import { DECON_PAD, HAZARD_ZONES } from "./hazards";
import type { BossState, BurstFx, EnemyState, LootDrop, PlayerState, Projectile, ZoneMap } from "./types";

export interface Camera {
  x: number;
  y: number;
}

export function followCamera(player: PlayerState, map: ZoneMap): Camera {
  const size = worldSize(map);
  const x = Math.max(0, Math.min(size.w - VIEW_W, player.x - VIEW_W / 2));
  const y = Math.max(0, Math.min(size.h - VIEW_H, player.y - VIEW_H / 2));
  return { x, y };
}

export function worldToScreen(wx: number, wy: number, camera: Camera): { x: number; y: number } {
  return { x: wx - camera.x, y: wy - camera.y };
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

function outlinedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
): void {
  px(ctx, x - 1, y - 1, w + 2, h + 2, PALETTE.outline);
  px(ctx, x, y, w, h, fill);
}

export function drawZone(
  ctx: CanvasRenderingContext2D,
  map: ZoneMap,
  camera: Camera,
  time: number,
): void {
  const startX = Math.floor(camera.x / map.tileSize);
  const startY = Math.floor(camera.y / map.tileSize);
  const endX = Math.ceil((camera.x + VIEW_W) / map.tileSize);
  const endY = Math.ceil((camera.y + VIEW_H) / map.tileSize);

  for (let ty = startY; ty <= endY; ty += 1) {
    for (let tx = startX; tx <= endX; tx += 1) {
      const wx = tx * map.tileSize;
      const wy = ty * map.tileSize;
      const sx = wx - camera.x;
      const sy = wy - camera.y;
      const kind = tileAt(map, wx + 1, wy + 1);
      if (kind === "wall") {
        px(ctx, sx, sy, map.tileSize, map.tileSize, PALETTE.outline);
        px(ctx, sx + 1, sy + 1, map.tileSize - 2, map.tileSize - 2, PALETTE.rust);
        px(ctx, sx + 2, sy + 2, 4, 3, PALETTE.rustDark);
      } else if (kind === "water") {
        const wave = Math.sin(time * 2 + tx * 0.7 + ty) > 0 ? PALETTE.water : PALETTE.waterDeep;
        px(ctx, sx, sy, map.tileSize, map.tileSize, wave);
      } else {
        const alt = (tx + ty) % 2 === 0 ? PALETTE.ground : PALETTE.groundAlt;
        px(ctx, sx, sy, map.tileSize, map.tileSize, alt);
      }
    }
  }

  if (map.id === "basin") {
    drawDecon(ctx, camera, time);
    for (const hazard of HAZARD_ZONES) {
      drawHazardZone(ctx, hazard.x - camera.x, hazard.y - camera.y, hazard.radius, hazard.color, hazard.name, time);
    }
  }

  if (map.portal) {
    drawPortal(ctx, map.portal.x - camera.x, map.portal.y - camera.y, time, "PUMP");
  }
  if (map.exit) {
    drawPortal(ctx, map.exit.x - camera.x, map.exit.y - camera.y, time, "BASIN");
  }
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
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = PALETTE.hud;
  ctx.font = "6px monospace";
  ctx.textAlign = "center";
  ctx.fillText(name, x, y - radius - 4);
}

function drawDecon(ctx: CanvasRenderingContext2D, camera: Camera, time: number): void {
  const x = DECON_PAD.x - camera.x;
  const y = DECON_PAD.y - camera.y;
  const pulse = DECON_PAD.radius + Math.sin(time * 4) * 1.2;
  ctx.strokeStyle = "#8FBF6A";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(143,191,106,0.22)";
  ctx.beginPath();
  ctx.arc(x, y, pulse - 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.hud;
  ctx.font = "6px monospace";
  ctx.textAlign = "center";
  ctx.fillText("DECON", x, y - DECON_PAD.radius - 4);
}

function drawPortal(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, label: string): void {
  const pulse = 7 + Math.sin(time * 4) * 1.5;
  ctx.strokeStyle = PALETTE.outline;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, pulse + 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.portal;
  ctx.beginPath();
  ctx.arc(x, y, pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = PALETTE.hud;
  ctx.font = "6px monospace";
  ctx.textAlign = "center";
  ctx.fillText(label, x, y - 12);
}

export function drawPlayer(ctx: CanvasRenderingContext2D, player: PlayerState, camera: Camera): void {
  const x = Math.round(player.x - camera.x);
  const y = Math.round(player.y - camera.y);
  if (!player.alive) {
    outlinedRect(ctx, x - 5, y - 2, 10, 4, PALETTE.rustDark);
    return;
  }

  if (player.classId === "chassis-shifter") {
    if (player.form === "combat") {
      outlinedRect(ctx, x - 8, y - 6, 16, 12, PALETTE.rust);
      outlinedRect(ctx, x - 11, y - 3, 4, 6, PALETTE.rustDark);
      outlinedRect(ctx, x + 7, y - 3, 4, 6, PALETTE.rustDark);
      px(ctx, x - 2, y - 8, 4, 3, PALETTE.fire);
    } else {
      outlinedRect(ctx, x - 5, y - 6, 10, 11, "#7A6A58");
      outlinedRect(ctx, x - 3, y - 9, 6, 4, PALETTE.bone);
      px(ctx, x - 4, y + 5, 3, 3, PALETTE.outline);
      px(ctx, x + 1, y + 5, 3, 3, PALETTE.outline);
    }
  } else {
    outlinedRect(ctx, x - 5, y - 6, 10, 11, "#6E7C86");
    outlinedRect(ctx, x - 7, y - 4, 3, 7, PALETTE.cryo);
    outlinedRect(ctx, x + 4, y - 4, 3, 7, PALETTE.fire);
    outlinedRect(ctx, x - 3, y - 9, 6, 4, PALETTE.bone);
  }

  const ax = x + Math.cos(player.aimAngle) * 12;
  const ay = y + Math.sin(player.aimAngle) * 12;
  ctx.strokeStyle = PALETTE.hud;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(ax, ay);
  ctx.stroke();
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
    px(ctx, shot.x - camera.x - shot.radius, shot.y - camera.y - shot.radius, shot.radius * 2, shot.radius * 2, shot.color);
  }
}

export function drawBursts(ctx: CanvasRenderingContext2D, bursts: BurstFx[], camera: Camera): void {
  for (const burst of bursts) {
    const t = burst.life / burst.maxLife;
    ctx.globalAlpha = Math.max(0.15, t);
    ctx.strokeStyle = burst.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(burst.x - camera.x, burst.y - camera.y, burst.radius * (1.1 - t * 0.3), 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

export function drawBoss(ctx: CanvasRenderingContext2D, boss: BossState, camera: Camera): void {
  const x = Math.round(boss.x - camera.x);
  const y = Math.round(boss.y - camera.y);
  if (boss.telegraph) {
    const t = 1 - boss.telegraph.remaining / boss.telegraph.duration;
    ctx.globalAlpha = 0.35 + t * 0.4;
    if (boss.telegraph.kind === "slam") {
      ctx.fillStyle = "#D64545";
      ctx.beginPath();
      ctx.arc(boss.telegraph.x - camera.x, boss.telegraph.y - camera.y, boss.telegraph.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#F2E6D0";
      ctx.stroke();
    } else {
      ctx.strokeStyle = "#FF7A1A";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(boss.telegraph.x - camera.x, boss.telegraph.y - camera.y);
      ctx.lineTo(boss.telegraph.x2 - camera.x, boss.telegraph.y2 - camera.y);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    ctx.globalAlpha = 1;
  }

  if (!boss.alive) {
    outlinedRect(ctx, x - 12, y - 4, 24, 8, PALETTE.shadow);
    return;
  }
  const fill = boss.hitFlash > 0 ? PALETTE.bone : "#A33A32";
  outlinedRect(ctx, x - 12, y - 10, 24, 20, fill);
  outlinedRect(ctx, x - 16, y - 4, 5, 10, PALETTE.rustDark);
  outlinedRect(ctx, x + 11, y - 4, 5, 10, PALETTE.rustDark);
  px(ctx, x - 4, y - 14, 8, 4, PALETTE.fire);
}

export function drawLoot(ctx: CanvasRenderingContext2D, drops: LootDrop[], camera: Camera, time: number): void {
  for (const drop of drops) {
    if (drop.collected) continue;
    const x = Math.round(drop.x - camera.x);
    const y = Math.round(drop.y - camera.y + Math.sin(time * 5 + drop.x) * 1.5);
    const color =
      drop.item.rarity === "prototype-exotic" ? "#E6C35C" : drop.item.rarity === "legendary" ? "#B57BFF" : "#4F8CFF";
    outlinedRect(ctx, x - 5, y - 5, 10, 10, color);
    ctx.fillStyle = PALETTE.hud;
    ctx.font = "5px monospace";
    ctx.textAlign = "center";
    ctx.fillText(drop.item.rarity === "prototype-exotic" ? "EXO" : drop.item.rarity === "legendary" ? "LEG" : "RARE", x, y - 8);
  }
}

export function drawReticle(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.strokeStyle = PALETTE.hud;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 6, y);
  ctx.lineTo(x - 2, y);
  ctx.moveTo(x + 2, y);
  ctx.lineTo(x + 6, y);
  ctx.moveTo(x, y - 6);
  ctx.lineTo(x, y - 2);
  ctx.moveTo(x, y + 2);
  ctx.lineTo(x, y + 6);
  ctx.stroke();
}

export function drawIntro(ctx: CanvasRenderingContext2D, elapsed: number): void {
  const { index, beat, local } = beatAt(elapsed);
  px(ctx, 0, 0, VIEW_W, VIEW_H, "#1A1714");

  if (index === 0) {
    px(ctx, 0, 120, VIEW_W, 60, PALETTE.ground);
    for (let i = 0; i < 8; i += 1) {
      outlinedRect(ctx, 18 + i * 38, 78 - (i % 3) * 10, 22, 42 + (i % 3) * 10, PALETTE.rustDark);
    }
    outlinedRect(ctx, 148, 108, 10, 14, "#7A6A58");
  } else if (index === 1) {
    px(ctx, 0, 124, VIEW_W, 56, PALETTE.shadow);
    outlinedRect(ctx, 210, 70, 36, 28, PALETTE.rust);
    outlinedRect(ctx, 198, 78, 14, 10, PALETTE.rustDark);
    outlinedRect(ctx, 244, 78, 18, 8, PALETTE.fire);
    const shotX = 198 - local * 40;
    px(ctx, shotX, 82, 8, 2, PALETTE.fire);
    outlinedRect(ctx, 70, 112, 10, 14, "#7A6A58");
  } else if (index === 2) {
    px(ctx, 0, 124, VIEW_W, 56, PALETTE.shadow);
    outlinedRect(ctx, 150, 118, 16, 6, PALETTE.rustDark);
    px(ctx, 168, 108, 3, 3, PALETTE.danger);
    ctx.fillStyle = `rgba(20,18,26,${Math.min(0.7, local / 3)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  } else if (index === 3) {
    px(ctx, 0, 0, VIEW_W, VIEW_H, PALETTE.outline);
    outlinedRect(ctx, 146, 86, 28, 10, PALETTE.rustDark);
  } else {
    px(ctx, 70, 70, 180, 50, "#3A342C");
    outlinedRect(ctx, 118, 82, 84, 18, "#6E7C86");
    outlinedRect(ctx, 148, 74, 24, 10, PALETTE.bone);
  }

  ctx.fillStyle = PALETTE.hud;
  ctx.font = "10px monospace";
  ctx.textAlign = "center";
  ctx.fillText(beat.title, VIEW_W / 2, 22);
  ctx.font = "6px monospace";
  wrapCaption(ctx, beat.caption, VIEW_W / 2, 156, 300);
}

function wrapCaption(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
): void {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  lines.slice(0, 3).forEach((line, index) => {
    ctx.fillText(line, x, y + index * 8);
  });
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
  px(ctx, 0, 0, VIEW_W, VIEW_H, "#221E1A");
  px(ctx, 40, 78, 240, 46, "#3A342C");
  outlinedRect(ctx, 108, 88, 104, 20, "#6E7C86");
  outlinedRect(ctx, 146, 78, 28, 12, PALETTE.bone);
  ctx.fillStyle = PALETTE.hud;
  ctx.font = "8px monospace";
  ctx.textAlign = "center";
  ctx.fillText(SELECTOR_BANNER.title, VIEW_W / 2, 22);
  ctx.font = "6px monospace";
  ctx.fillText(SELECTOR_BANNER.subtitle, VIEW_W / 2, 34);
  ctx.fillText(SELECTOR_BANNER.doctor, VIEW_W / 2, 44);
}

