import type { Rect, Vec2 } from "./types";
import { clamp } from "./math";

export function circleHitsRect(cx: number, cy: number, radius: number, rect: Rect): boolean {
  const nearestX = clamp(cx, rect.x, rect.x + rect.w);
  const nearestY = clamp(cy, rect.y, rect.y + rect.h);
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy < radius * radius;
}

export function hitsAnyWall(cx: number, cy: number, radius: number, walls: Rect[]): boolean {
  return walls.some((wall) => circleHitsRect(cx, cy, radius, wall));
}

function blocked(
  x: number,
  y: number,
  radius: number,
  walls: Rect[],
  worldW: number,
  worldH: number,
): boolean {
  if (x - radius < 0 || y - radius < 0 || x + radius > worldW || y + radius > worldH) return true;
  return hitsAnyWall(x, y, radius, walls);
}

export function moveWithCollision(
  x: number,
  y: number,
  dx: number,
  dy: number,
  radius: number,
  walls: Rect[],
  worldW: number,
  worldH: number,
): Vec2 {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2));
  const sx = dx / steps;
  const sy = dy / steps;
  let nx = x;
  let ny = y;

  for (let i = 0; i < steps; i += 1) {
    const tryX = clamp(nx + sx, radius, worldW - radius);
    if (!blocked(tryX, ny, radius, walls, worldW, worldH)) nx = tryX;
    const tryY = clamp(ny + sy, radius, worldH - radius);
    if (!blocked(nx, tryY, radius, walls, worldW, worldH)) ny = tryY;
  }

  return { x: nx, y: ny };
}

export function isOutOfBounds(
  x: number,
  y: number,
  radius: number,
  worldW: number,
  worldH: number,
): boolean {
  return x - radius < -0.01 || y - radius < -0.01 || x + radius > worldW + 0.01 || y + radius > worldH + 0.01;
}
