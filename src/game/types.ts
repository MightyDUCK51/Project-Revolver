export type SceneId = "boot" | "intro" | "selector" | "basin" | "dungeon";
export type ClassId = "chassis-shifter" | "chemist";
export type FormId = "base" | "combat";
export type TileKind = "ground" | "wall" | "water" | "portal" | "exit";

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AbilityDef {
  slot: 1 | 2 | 3 | 4 | 5 | 6;
  id: string;
  name: string;
  cooldown: number;
  hold?: boolean;
  cryoCost?: number;
  fireCost?: number;
}

export interface ClassKit {
  id: ClassId;
  name: string;
  summary: string;
  maxHp: number;
  moveSpeed: number;
  radius: number;
}

export interface PlayerState {
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  classId: ClassId;
  form: FormId;
  aimAngle: number;
  cryo: number;
  fire: number;
  cooldowns: [number, number, number, number, number, number];
  kills: number;
  alive: boolean;
  invuln: number;
  guard: number;
  spawnX: number;
  spawnY: number;
}

export interface EnemyState {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  radius: number;
  patrol: Vec2[];
  patrolIndex: number;
  aggro: boolean;
  alive: boolean;
  attackCd: number;
  hitFlash: number;
}

export interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  damage: number;
  radius: number;
  fromPlayer: boolean;
  color: string;
  pierce: boolean;
  hitIds: number[];
}

export interface BurstFx {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface ZoneMap {
  id: "basin" | "dungeon";
  name: string;
  tileSize: number;
  cols: number;
  rows: number;
  tiles: TileKind[];
  walls: Rect[];
  playerSpawn: Vec2;
  portal: Vec2 | null;
  exit: Vec2 | null;
  enemySpawns: Vec2[][];
}

export interface DebugEnemy {
  id: number;
  x: number;
  y: number;
  hp: number;
  alive: boolean;
  aggro: boolean;
  screenX: number;
  screenY: number;
}

export interface DebugState {
  scene: SceneId;
  introBeat: number;
  introElapsed: number;
  classId: ClassId | null;
  form: FormId | null;
  zone: "basin" | "dungeon" | null;
  player: {
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    aimAngle: number;
    cryo: number;
    fire: number;
    kills: number;
    screenX: number;
    screenY: number;
  } | null;
  abilities: Array<{ slot: number; id: string; name: string; cooldown: number; remaining: number }>;
  enemies: DebugEnemy[];
  portal: { x: number; y: number; screenX: number; screenY: number } | null;
  dungeonEntered: boolean;
  patrolKills: number;
  sha: string;
  errors: string[];
}
