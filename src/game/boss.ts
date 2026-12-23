import { circlesOverlap, dist, normalize } from "./math";
import type { BossState, BurstFx, PlayerState, Telegraph } from "./types";

export const BOSS_NAME = "Foreman Vex, the Valve-Keep";
export const BOSS_MAX_HP = 240;
export const BOSS_ID = 100;

export function createBoss(x: number, y: number): BossState {
  return {
    id: BOSS_ID,
    name: BOSS_NAME,
    x,
    y,
    hp: BOSS_MAX_HP,
    maxHp: BOSS_MAX_HP,
    radius: 12,
    alive: true,
    hitFlash: 0,
    attackCd: 1.1,
    attackIndex: 0,
    telegraph: null,
    recover: 0,
    chargeVx: 0,
    chargeVy: 0,
    chargeHit: false,
  };
}

export function hurtBoss(boss: BossState, damage: number): boolean {
  if (!boss.alive) return false;
  boss.hp -= damage;
  boss.hitFlash = 0.12;
  if (boss.hp <= 0) {
    boss.hp = 0;
    boss.alive = false;
    boss.telegraph = null;
    return true;
  }
  return false;
}

function startTelegraph(boss: BossState, player: PlayerState): void {
  const slam = boss.attackIndex % 2 === 0;
  boss.attackIndex += 1;
  if (slam) {
    boss.telegraph = {
      kind: "slam",
      x: player.x,
      y: player.y,
      radius: 28,
      x2: player.x,
      y2: player.y,
      remaining: 0.95,
      duration: 0.95,
    };
    return;
  }
  const dir = normalize(player.x - boss.x, player.y - boss.y);
  boss.telegraph = {
    kind: "charge",
    x: boss.x,
    y: boss.y,
    radius: 10,
    x2: boss.x + dir.x * 92,
    y2: boss.y + dir.y * 92,
    remaining: 0.9,
    duration: 0.9,
  };
}

function resolveTelegraph(boss: BossState, player: PlayerState, bursts: BurstFx[]): void {
  const telegraph = boss.telegraph;
  if (!telegraph) return;
  if (telegraph.kind === "slam") {
    bursts.push({
      x: telegraph.x,
      y: telegraph.y,
      radius: telegraph.radius,
      life: 0.28,
      maxLife: 0.28,
      color: "#D64545",
    });
    if (player.alive && player.invuln <= 0 && circlesOverlap(player.x, player.y, player.radius, telegraph.x, telegraph.y, telegraph.radius)) {
      applyBossDamage(player, 22);
    }
  } else {
    const dir = normalize(telegraph.x2 - telegraph.x, telegraph.y2 - telegraph.y);
    boss.chargeVx = dir.x * 210;
    boss.chargeVy = dir.y * 210;
    boss.recover = 0.42;
    boss.chargeHit = false;
    bursts.push({
      x: boss.x,
      y: boss.y,
      radius: 16,
      life: 0.2,
      maxLife: 0.2,
      color: "#FF7A1A",
    });
  }
  boss.telegraph = null;
  boss.attackCd = 1.35;
}

export function applyBossDamage(player: PlayerState, raw: number): void {
  if (!player.alive || player.invuln > 0) return;
  const guarded = player.guard > 0 ? raw * 0.45 : raw;
  player.hp -= guarded * player.takenMul;
  if (player.hp <= 0) {
    player.hp = 0;
    player.alive = false;
  }
}

export function updateBoss(
  boss: BossState,
  player: PlayerState,
  dt: number,
  bursts: BurstFx[],
  moveBoss: (dx: number, dy: number) => void,
): void {
  if (!boss.alive) return;
  boss.hitFlash = Math.max(0, boss.hitFlash - dt);
  boss.attackCd = Math.max(0, boss.attackCd - dt);
  boss.recover = Math.max(0, boss.recover - dt);

  if (boss.chargeVx !== 0 || boss.chargeVy !== 0) {
    moveBoss(boss.chargeVx * dt, boss.chargeVy * dt);
    if (
      !boss.chargeHit &&
      player.alive &&
      dist(boss.x, boss.y, player.x, player.y) < boss.radius + player.radius + 4
    ) {
      applyBossDamage(player, 18);
      boss.chargeHit = true;
    }
    if (boss.recover <= 0) {
      boss.chargeVx = 0;
      boss.chargeVy = 0;
      boss.chargeHit = false;
    }
    return;
  }

  if (boss.telegraph) {
    boss.telegraph.remaining -= dt;
    if (boss.telegraph.kind === "charge") {
      boss.telegraph.x = boss.x;
      boss.telegraph.y = boss.y;
    }
    if (boss.telegraph.remaining <= 0) resolveTelegraph(boss, player, bursts);
    return;
  }

  if (player.alive) {
    const dir = normalize(player.x - boss.x, player.y - boss.y);
    const range = dist(boss.x, boss.y, player.x, player.y);
    if (range > 26) moveBoss(dir.x * 28 * dt, dir.y * 28 * dt);
    if (boss.attackCd <= 0 && range < 120) startTelegraph(boss, player);
  }
}

export function telegraphActive(telegraph: Telegraph | null): boolean {
  return Boolean(telegraph && telegraph.remaining > 0);
}
