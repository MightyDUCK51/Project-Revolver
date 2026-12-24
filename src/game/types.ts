export type SceneId = "boot" | "intro" | "selector" | "basin" | "dungeon";
export type ClassId = "chassis-shifter" | "chemist";
export type FormId = "base" | "combat" | "mantis" | "symbiont";
export type TileKind = "ground" | "wall" | "water" | "portal" | "exit";
export type HazardId = "stagnant-runoff" | "spore-mist" | "rust-blight" | "sepsis-surge";
export type LootRarity = "rare" | "legendary" | "prototype-exotic";
export type LootSlot = "weapon" | "armor" | "exotic";
export type TelegraphKind = "slam" | "charge";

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
  damageMul: number;
  moveMul: number;
  takenMul: number;
  cooldownRate: number;
  resourceRate: number;
  exoticId: string | null;
  exoticProcs: number;
  primaryShots: number;
  jetShotTimer: number;
  pendingHazardClear: boolean;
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
  bossSpawn: Vec2 | null;
}

export interface HazardZone {
  id: HazardId;
  name: string;
  x: number;
  y: number;
  radius: number;
  linger: number;
  icon: string;
  color: string;
  summary: string;
}

export interface HazardStatus {
  id: HazardId;
  name: string;
  icon: string;
  remaining: number;
  stacks: number;
  inside: boolean;
}

export interface LootPerk {
  id: string;
  name: string;
  summary: string;
}

export interface LootStats {
  power: number;
  armor: number;
  vitality: number;
  speed: number;
}

export interface LootItem {
  id: string;
  name: string;
  rarity: LootRarity;
  slot: LootSlot;
  classId: ClassId | null;
  stats: LootStats;
  perks: LootPerk[];
  exotic: boolean;
  effectId: string | null;
  flavor: string | null;
}

export interface LootDrop {
  id: string;
  x: number;
  y: number;
  item: LootItem;
  collected: boolean;
}

export interface LoadoutState {
  inventory: LootItem[];
  equipped: Record<LootSlot, string | null>;
  open: boolean;
  toast: string | null;
  toastTimer: number;
}

export interface Telegraph {
  kind: TelegraphKind;
  x: number;
  y: number;
  radius: number;
  x2: number;
  y2: number;
  remaining: number;
  duration: number;
}

export interface BossState {
  id: number;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  radius: number;
  alive: boolean;
  hitFlash: number;
  attackCd: number;
  attackIndex: number;
  telegraph: Telegraph | null;
  recover: number;
  chargeVx: number;
  chargeVy: number;
  chargeHit: boolean;
}

export interface DerivedStats {
  damageMul: number;
  moveMul: number;
  takenMul: number;
  cooldownRate: number;
  resourceRate: number;
  maxHp: number;
  exoticId: string | null;
  exoticName: string | null;
  power: number;
  armor: number;
  vitality: number;
  speed: number;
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
    alive: boolean;
    screenX: number;
    screenY: number;
    damageMul: number;
    moveMul: number;
    takenMul: number;
    cooldownRate: number;
    resourceRate: number;
    exoticId: string | null;
    exoticProcs: number;
    projectileCount: number;
  } | null;
  abilities: Array<{ slot: number; id: string; name: string; cooldown: number; remaining: number }>;
  enemies: DebugEnemy[];
  portal: { x: number; y: number; screenX: number; screenY: number } | null;
  dungeonEntered: boolean;
  patrolKills: number;
  sha: string;
  errors: string[];
  comms: string | null;
  introTitle: string;
  introCaption: string;
  selectorBanner: string[] | null;
  pointer: { x: number; y: number };
  pixelScale: number;
  seed: string;
  hazards: Array<{
    id: HazardId;
    name: string;
    x: number;
    y: number;
    radius: number;
    screenX: number;
    screenY: number;
    active: boolean;
    remaining: number;
    stacks: number;
    inside: boolean;
  }>;
  decon: { x: number; y: number; screenX: number; screenY: number; radius: number } | null;
  boss: {
    id: number;
    name: string;
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    alive: boolean;
    screenX: number;
    screenY: number;
    telegraph: Telegraph | null;
  } | null;
  lootDrops: Array<{
    id: string;
    x: number;
    y: number;
    collected: boolean;
    rarity: LootRarity;
    name: string;
    screenX: number;
    screenY: number;
  }>;
  inventory: LootItem[];
  equipped: Record<LootSlot, string | null>;
  loadoutOpen: boolean;
  lootToast: string | null;
  bossKills: number;
  derived: DerivedStats | null;
  deaths: number;
  lastDeathCause: "hazard" | "boss" | "combat" | null;
  visual: {
    assetsReady: boolean;
    paletteSize: number;
    playerSprite: {
      path: string;
      anim: string;
      facing: string;
      frame: number;
      frames: number;
      width: number;
      height: number;
      pivotX: number;
      pivotY: number;
      mirrored: boolean;
      pivotScreenX: number;
      pivotScreenY: number;
    } | null;
    bossSprite: {
      path: string;
      anim: string;
      facing: string;
      frame: number;
      frames: number;
      width: number;
      height: number;
      pivotX: number;
      pivotY: number;
      mirrored: boolean;
      pivotScreenX: number;
      pivotScreenY: number;
    } | null;
    tiles: Array<{ atlas: string; name: string; tx: number; ty: number; sx: number; sy: number }>;
    collision: {
      wallCount: number;
      portal: { x: number; y: number } | null;
      exit: { x: number; y: number } | null;
      hazards: Array<{ id: string; x: number; y: number; radius: number }>;
    } | null;
    catalog: {
      chemist: Record<string, string[]>;
      chassis_base: Record<string, string[]>;
      bulwark: Record<string, string[]>;
      mantis: Record<string, string[]>;
      symbiont: Record<string, string[]>;
      foreman_vex: Record<string, string[]>;
    };
  };
}
