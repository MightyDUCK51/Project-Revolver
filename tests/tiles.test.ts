import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MINI_DUNGEON, SALVAGE_BASIN } from "../src/game/maps";
import { HAZARD_ZONES } from "../src/game/hazards";
import { sampleVisibleTiles } from "../src/game/tiles";

describe("extruded tilesets", () => {
  it("keeps Salvage Basin and Pump-House 04 collision, portals, and hazard geometry", () => {
    expect(SALVAGE_BASIN.walls.length).toBeGreaterThan(0);
    expect(SALVAGE_BASIN.portal).toEqual({ x: 504, y: 360 });
    expect(MINI_DUNGEON.exit).toEqual({ x: 56, y: 200 });
    expect(HAZARD_ZONES.map((hazard) => [hazard.id, hazard.x, hazard.y, hazard.radius])).toEqual([
      ["stagnant-runoff", 80, 88, 28],
      ["spore-mist", 680, 88, 30],
      ["rust-blight", 120, 280, 28],
      ["sepsis-surge", 680, 280, 28],
    ]);
  });

  it("reads 2px-extruded atlas frames and animates contaminated water", () => {
    for (const id of ["salvage_basin", "pumphouse_04", "contaminated_water"] as const) {
      const atlas = JSON.parse(readFileSync(join(process.cwd(), `public/assets/tilesets/${id}/${id}_atlas.json`), "utf8")) as {
        meta: { extrude: number; tileSize: number };
        frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }>;
      };
      expect(atlas.meta.extrude).toBe(2);
      expect(atlas.meta.tileSize).toBe(16);
      const first = Object.values(atlas.frames)[0]!;
      expect(first.frame.w).toBe(16);
      expect(first.frame.h).toBe(16);
    }

    const camera = { x: 0, y: 0 };
    const waterA = sampleVisibleTiles(SALVAGE_BASIN, camera, 0).filter((tile) => tile.atlas === "contaminated_water");
    const waterB = sampleVisibleTiles(SALVAGE_BASIN, camera, 0.3).filter((tile) => tile.atlas === "contaminated_water");
    expect(waterA.length).toBeGreaterThan(0);
    expect(waterA.some((tile) => tile.name.startsWith("cw_shore_"))).toBe(true);
    expect(waterA.some((tile) => /cw_(deep|shallow)_0[123]/.test(tile.name))).toBe(true);
    expect(waterA.map((tile) => tile.name).join(",")).not.toBe(waterB.map((tile) => tile.name).join(","));
    expect(waterA.every((tile) => Number.isInteger(tile.sx) && Number.isInteger(tile.sy))).toBe(true);

    const dungeon = sampleVisibleTiles(MINI_DUNGEON, camera, 0);
    expect(dungeon.every((tile) => tile.atlas === "pumphouse_04")).toBe(true);
    expect(dungeon.some((tile) => tile.name.startsWith("ph_wall_"))).toBe(true);
  });
});
