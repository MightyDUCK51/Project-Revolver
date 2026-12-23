import { describe, expect, it } from "vitest";
import { isOutOfBounds, moveWithCollision } from "../src/game/collision";
import { SALVAGE_BASIN, worldSize } from "../src/game/maps";

describe("collision", () => {
  it("keeps the player inside Salvage Basin bounds", () => {
    const size = worldSize(SALVAGE_BASIN);
    const moved = moveWithCollision(20, 20, -400, -400, 6, SALVAGE_BASIN.walls, size.w, size.h);
    expect(isOutOfBounds(moved.x, moved.y, 6, size.w, size.h)).toBe(false);
    expect(moved.x).toBeGreaterThanOrEqual(6);
    expect(moved.y).toBeGreaterThanOrEqual(6);
  });

  it("blocks walking through a wall tile", () => {
    const size = worldSize(SALVAGE_BASIN);
    const startX = 16 + 8;
    const startY = 16 + 24;
    const moved = moveWithCollision(startX, startY, -40, 0, 6, SALVAGE_BASIN.walls, size.w, size.h);
    expect(moved.x).toBeGreaterThanOrEqual(16 + 6);
    expect(moved.x).toBeLessThan(startX);
  });
});
