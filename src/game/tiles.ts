import { getVisualAssets, type LoadedAtlas } from "./assets";
import { tileAt } from "./maps";
import { VIEW_H, VIEW_W } from "./palette";
import type { TileKind, ZoneMap } from "./types";

export interface Camera {
  x: number;
  y: number;
}

export interface DrawnTile {
  atlas: string;
  name: string;
  tx: number;
  ty: number;
  sx: number;
  sy: number;
}

function atlasFor(map: ZoneMap): LoadedAtlas | null {
  const assets = getVisualAssets();
  if (!assets) return null;
  return map.id === "dungeon" ? assets.atlases.pumphouse_04 : assets.atlases.salvage_basin;
}

function waterAtlas(): LoadedAtlas | null {
  return getVisualAssets()?.atlases.contaminated_water ?? null;
}

function neighborKind(map: ZoneMap, tx: number, ty: number): TileKind {
  return tileAt(map, tx * map.tileSize + 1, ty * map.tileSize + 1);
}

function waterFrameName(map: ZoneMap, tx: number, ty: number, time: number): string {
  const nWater = neighborKind(map, tx, ty - 1) === "water";
  const sWater = neighborKind(map, tx, ty + 1) === "water";
  const eWater = neighborKind(map, tx + 1, ty) === "water";
  const wWater = neighborKind(map, tx - 1, ty) === "water";
  const waterNeighbors = Number(nWater) + Number(sWater) + Number(eWater) + Number(wWater);
  const frame = (Math.floor(time * 4) % 3) + 1;
  if (waterNeighbors === 4) return `cw_deep_0${frame}`;
  if (waterNeighbors >= 3) return `cw_shallow_0${frame}`;
  const n = !nWater;
  const s = !sWater;
  const e = !eWater;
  const w = !wWater;
  if (n && w) return "cw_shore_nw";
  if (n && e) return "cw_shore_ne";
  if (n) return "cw_shore_n";
  if (s) return "cw_shore_s";
  if (e) return "cw_shore_e";
  if (w) return "cw_shore_w";
  return `cw_shallow_0${frame}`;
}

function groundFrameName(map: ZoneMap, tx: number, ty: number, kind: TileKind): string {
  if (map.id === "dungeon") {
    if (kind === "wall") {
      const below = neighborKind(map, tx, ty + 1);
      return below === "wall" ? "ph_wall_face" : "ph_wall_top";
    }
    if (kind === "portal" || kind === "exit") return "ph_valve_pad_01";
    const variant = (tx + ty) % 2 === 0 ? "ph_concrete_01" : "ph_concrete_02";
    if ((tx * 3 + ty) % 11 === 0) return "ph_grate_01";
    if ((tx + ty * 2) % 13 === 0) return "ph_rust_plate_01";
    return variant;
  }

  if (kind === "wall") {
    const below = neighborKind(map, tx, ty + 1);
    return below === "wall" ? "sb_wall_face" : "sb_wall_top";
  }
  if (kind === "portal" || kind === "exit") return "sb_clinic_door_01";
  const n = neighborKind(map, tx, ty - 1);
  if (n === "wall") return (tx + ty) % 2 === 0 ? "sb_silt_01" : "sb_silt_02";
  const variants = ["sb_earth_01", "sb_earth_02", "sb_asphalt_01", "sb_asphalt_02", "sb_sidewalk_01"] as const;
  return variants[(tx + ty * 3) % variants.length]!;
}

export function drawAtlasTile(
  ctx: CanvasRenderingContext2D,
  atlas: LoadedAtlas,
  name: string,
  sx: number,
  sy: number,
): void {
  const frame = atlas.json.frames[name];
  if (!frame) return;
  const dx = Math.round(sx);
  const dy = Math.round(sy);
  ctx.drawImage(
    atlas.image,
    frame.frame.x,
    frame.frame.y,
    frame.frame.w,
    frame.frame.h,
    dx,
    dy,
    frame.frame.w,
    frame.frame.h,
  );
}

export function drawTileset(
  ctx: CanvasRenderingContext2D,
  map: ZoneMap,
  camera: Camera,
  time: number,
): DrawnTile[] {
  const atlas = atlasFor(map);
  const water = waterAtlas();
  const drawn: DrawnTile[] = [];
  if (!atlas) return drawn;

  const camX = Math.round(camera.x);
  const camY = Math.round(camera.y);
  const startX = Math.floor(camX / map.tileSize);
  const startY = Math.floor(camY / map.tileSize);
  const endX = Math.ceil((camX + VIEW_W) / map.tileSize);
  const endY = Math.ceil((camY + VIEW_H) / map.tileSize);

  for (let ty = startY; ty <= endY; ty += 1) {
    for (let tx = startX; tx <= endX; tx += 1) {
      const kind = neighborKind(map, tx, ty);
      const sx = tx * map.tileSize - camX;
      const sy = ty * map.tileSize - camY;
      if (kind === "water" && water) {
        const name = waterFrameName(map, tx, ty, time);
        drawAtlasTile(ctx, water, name, sx, sy);
        drawn.push({ atlas: "contaminated_water", name, tx, ty, sx, sy });
        continue;
      }
      const name = groundFrameName(map, tx, ty, kind);
      drawAtlasTile(ctx, atlas, name, sx, sy);
      drawn.push({ atlas: atlas.id, name, tx, ty, sx, sy });
    }
  }
  return drawn;
}

export function sampleVisibleTiles(map: ZoneMap, camera: Camera, time: number): DrawnTile[] {
  const camX = Math.round(camera.x);
  const camY = Math.round(camera.y);
  const startX = Math.floor(camX / map.tileSize);
  const startY = Math.floor(camY / map.tileSize);
  const endX = Math.ceil((camX + VIEW_W) / map.tileSize);
  const endY = Math.ceil((camY + VIEW_H) / map.tileSize);
  const tiles: DrawnTile[] = [];
  for (let ty = startY; ty <= endY; ty += 1) {
    for (let tx = startX; tx <= endX; tx += 1) {
      const kind = neighborKind(map, tx, ty);
      const sx = tx * map.tileSize - camX;
      const sy = ty * map.tileSize - camY;
      if (kind === "water") {
        tiles.push({ atlas: "contaminated_water", name: waterFrameName(map, tx, ty, time), tx, ty, sx, sy });
      } else {
        tiles.push({
          atlas: map.id === "dungeon" ? "pumphouse_04" : "salvage_basin",
          name: groundFrameName(map, tx, ty, kind),
          tx,
          ty,
          sx,
          sy,
        });
      }
    }
  }
  return tiles;
}
