import type { Rect, TileKind, Vec2, ZoneMap } from "./types";

const TILE = 16;

function parseMap(
  id: ZoneMap["id"],
  name: string,
  rows: string[],
): ZoneMap {
  const cols = rows[0]?.length ?? 0;
  if (rows.some((row) => row.length !== cols)) {
    throw new Error(`Map ${id} has ragged rows`);
  }

  const tiles: TileKind[] = [];
  const walls: Rect[] = [];
  let playerSpawn: Vec2 = { x: TILE * 2, y: TILE * 2 };
  let portal: Vec2 | null = null;
  let exit: Vec2 | null = null;
  let bossSpawn: Vec2 | null = null;
  const enemyMarks: Vec2[] = [];

  for (let y = 0; y < rows.length; y += 1) {
    const row = rows[y] ?? "";
    for (let x = 0; x < cols; x += 1) {
      const ch = row[x] ?? "#";
      const px = x * TILE;
      const py = y * TILE;
      const center = { x: px + TILE / 2, y: py + TILE / 2 };
      let kind: TileKind = "ground";
      if (ch === "#") {
        kind = "wall";
        walls.push({ x: px, y: py, w: TILE, h: TILE });
      } else if (ch === "~") {
        kind = "water";
      } else if (ch === "P") {
        playerSpawn = center;
      } else if (ch === "D") {
        kind = "portal";
        portal = center;
      } else if (ch === "X") {
        kind = "exit";
        exit = center;
      } else if (ch === "E") {
        enemyMarks.push(center);
      } else if (ch === "B") {
        bossSpawn = center;
      }
      tiles.push(kind);
    }
  }

  const enemySpawns = enemyMarks.map((mark, index) => {
    const spread = 18;
    return [
      { x: mark.x - spread, y: mark.y },
      { x: mark.x + spread, y: mark.y - 10 },
      { x: mark.x, y: mark.y + 16 },
    ].map((point, i) => ({
      x: point.x + (index + i) * 0,
      y: point.y,
    }));
  });

  return {
    id,
    name,
    tileSize: TILE,
    cols,
    rows: rows.length,
    tiles,
    walls,
    playerSpawn,
    portal,
    exit,
    enemySpawns,
    bossSpawn,
  };
}

export const SALVAGE_BASIN = parseMap("basin", "Salvage Basin", [
  "################################################",
  "#..............................................#",
  "#..~~~~........................................#",
  "#..~~~~......####..............................#",
  "#............####..............................#",
  "#..............................................#",
  "#......####....................................#",
  "#......####..............~~~~..................#",
  "#........................~~~~..................#",
  "#..............................................#",
  "#..................P...........................#",
  "#..............................................#",
  "#..........####................####............#",
  "#..........####................####............#",
  "#..............................................#",
  "#......................E.......................#",
  "#..............................................#",
  "#..............................................#",
  "#..........~~~~................................#",
  "#..........~~~~......................####......#",
  "#....................................####......#",
  "#..............................................#",
  "#..............................D...............#",
  "#..............................................#",
  "################################################",
]);

export const MINI_DUNGEON = parseMap("dungeon", "Salvage Vault", [
  "##############################",
  "#............................#",
  "#............................#",
  "#............................#",
  "#.............B..............#",
  "#............................#",
  "#............................#",
  "#............................#",
  "#............................#",
  "#............................#",
  "#.............P..............#",
  "#............................#",
  "#..X.........................#",
  "#............................#",
  "##############################",
]);

export function tileAt(map: ZoneMap, x: number, y: number): TileKind {
  const tx = Math.floor(x / map.tileSize);
  const ty = Math.floor(y / map.tileSize);
  if (tx < 0 || ty < 0 || tx >= map.cols || ty >= map.rows) return "wall";
  return map.tiles[ty * map.cols + tx] ?? "wall";
}

export function worldSize(map: ZoneMap): { w: number; h: number } {
  return { w: map.cols * map.tileSize, h: map.rows * map.tileSize };
}
