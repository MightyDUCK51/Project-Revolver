import { hurtBoss } from "./boss";
import { abilitiesFor, nextForm, radiusFor } from "./classes";
import { circlesOverlap, dist, normalize } from "./math";
import type { BossState, BurstFx, ClassId, EnemyState, PlayerState, Projectile } from "./types";

export interface CombatWorld {
  player: PlayerState;
  enemies: EnemyState[];
  projectiles: Projectile[];
  bursts: BurstFx[];
  boss?: BossState | null;
}

function outgoing(world: CombatWorld, damage: number): number {
  return damage * (world.player.damageMul || 1);
}

function hitBoss(world: CombatWorld, damage: number): void {
  if (!world.boss?.alive) return;
  hurtBoss(world.boss, damage);
}

function hurtEnemy(enemy: EnemyState, damage: number): boolean {
  if (!enemy.alive) return false;
  enemy.hp -= damage;
  enemy.hitFlash = 0.12;
  enemy.aggro = true;
  if (enemy.hp <= 0) {
    enemy.hp = 0;
    enemy.alive = false;
    return true;
  }
  return false;
}

function addKill(player: PlayerState, killed: boolean): void {
  if (killed) player.kills += 1;
}

export function spawnProjectile(
  world: CombatWorld,
  x: number,
  y: number,
  angle: number,
  speed: number,
  damage: number,
  radius: number,
  color: string,
  life: number,
  pierce = false,
): void {
  world.projectiles.push({
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    life,
    damage,
    radius,
    fromPlayer: true,
    color,
    pierce,
    hitIds: [],
  });
}

export function coneHit(
  world: CombatWorld,
  range: number,
  halfArc: number,
  damage: number,
): number {
  const { player } = world;
  let hits = 0;
  for (const enemy of world.enemies) {
    if (!enemy.alive) continue;
    const d = dist(player.x, player.y, enemy.x, enemy.y);
    if (d > range + enemy.radius) continue;
    const ang = Math.atan2(enemy.y - player.y, enemy.x - player.x);
    let diff = ang - player.aimAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) <= halfArc) {
      addKill(player, hurtEnemy(enemy, outgoing(world, damage)));
      hits += 1;
    }
  }
  if (world.boss?.alive) {
    const d = dist(player.x, player.y, world.boss.x, world.boss.y);
    if (d <= range + world.boss.radius) {
      const ang = Math.atan2(world.boss.y - player.y, world.boss.x - player.x);
      let diff = ang - player.aimAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) <= halfArc) {
        hitBoss(world, outgoing(world, damage));
        hits += 1;
      }
    }
  }
  return hits;
}

export function aoeHit(world: CombatWorld, x: number, y: number, radius: number, damage: number): number {
  let hits = 0;
  for (const enemy of world.enemies) {
    if (!enemy.alive) continue;
    if (circlesOverlap(x, y, radius, enemy.x, enemy.y, enemy.radius)) {
      addKill(world.player, hurtEnemy(enemy, outgoing(world, damage)));
      hits += 1;
    }
  }
  if (world.boss?.alive && circlesOverlap(x, y, radius, world.boss.x, world.boss.y, world.boss.radius)) {
    hitBoss(world, outgoing(world, damage));
    hits += 1;
  }
  return hits;
}

function restoreHull(player: PlayerState, amount: number): void {
  player.hp = Math.min(player.maxHp, player.hp + amount);
}

export function canPayCosts(player: PlayerState, slot: number): boolean {
  const ability = abilitiesFor(player.classId, player.form)[slot - 1];
  if (!ability) return false;
  if ((ability.cryoCost ?? 0) > player.cryo) return false;
  if ((ability.fireCost ?? 0) > player.fire) return false;
  return true;
}

export function activateAbility(world: CombatWorld, slot: number, dt: number, held: boolean): boolean {
  const player = world.player;
  const ability = abilitiesFor(player.classId, player.form)[slot - 1];
  if (!ability || !player.alive) return false;
  if (player.cooldowns[slot - 1] > 0 && !ability.hold) return false;
  if (ability.hold && !held) return false;
  if (!canPayCosts(player, slot) && (ability.cryoCost || ability.fireCost)) return false;

  const aim = player.aimAngle;
  const dir = { x: Math.cos(aim), y: Math.sin(aim) };

  switch (ability.id) {
    case "rivet-shot":
      spawnProjectile(world, player.x, player.y, aim, 210, 16, 2, "#E6D7BE", 0.7);
      notePrimaryShot(world);
      if (player.exoticId === "exotic-revolver-heart") {
        spawnProjectile(world, player.x, player.y, aim + 0.04, 240, 12, 3, "#FF7A1A", 0.8, true);
        player.exoticProcs += 1;
        world.bursts.push({ x: player.x, y: player.y, radius: 10, life: 0.12, maxLife: 0.12, color: "#FF7A1A" });
      }
      player.cooldowns[0] = ability.cooldown;
      return true;
    case "boost-dash": {
      player.x += dir.x * 28;
      player.y += dir.y * 28;
      player.invuln = Math.max(player.invuln, 0.18);
      player.cooldowns[1] = ability.cooldown;
      return true;
    }
    case "arc-sweep":
      coneHit(world, 26, 0.9, 22);
      world.bursts.push({ x: player.x, y: player.y, radius: 26, life: 0.18, maxLife: 0.18, color: "#E6D7BE" });
      player.cooldowns[2] = ability.cooldown;
      return true;
    case "repair-pulse":
      player.hp = Math.min(player.maxHp, player.hp + 22);
      world.bursts.push({ x: player.x, y: player.y, radius: 18, life: 0.25, maxLife: 0.25, color: "#8FBF6A" });
      player.cooldowns[3] = ability.cooldown;
      return true;
    case "form-shift":
      player.form = nextForm(player.form);
      player.radius = radiusFor(player.classId, player.form);
      player.cooldowns[4] = ability.cooldown;
      world.bursts.push({
        x: player.x,
        y: player.y,
        radius: 16,
        life: 0.3,
        maxLife: 0.3,
        color:
          player.form === "combat"
            ? "#FF7A1A"
            : player.form === "mantis"
              ? "#C25A4A"
              : player.form === "symbiont"
                ? "#3FD1A0"
                : "#D9C7A3",
      });
      return true;
    case "guard-plate":
      player.guard = 2.4;
      player.cooldowns[5] = ability.cooldown;
      return true;
    case "siege-round":
      spawnProjectile(world, player.x, player.y, aim, 170, 30, 3, "#FF7A1A", 0.85);
      notePrimaryShot(world);
      if (player.exoticId === "exotic-revolver-heart") {
        spawnProjectile(world, player.x, player.y, aim + 0.05, 210, 16, 3, "#FFD27A", 0.9, true);
        player.exoticProcs += 1;
        world.bursts.push({ x: player.x, y: player.y, radius: 12, life: 0.12, maxLife: 0.12, color: "#FFD27A" });
      }
      player.cooldowns[0] = ability.cooldown;
      return true;
    case "thruster-charge":
      player.x += dir.x * 40;
      player.y += dir.y * 40;
      coneHit(world, 22, 0.7, 18);
      player.invuln = Math.max(player.invuln, 0.22);
      player.cooldowns[1] = ability.cooldown;
      return true;
    case "rotary-burst":
      for (let i = -2; i <= 2; i += 1) {
        spawnProjectile(world, player.x, player.y, aim + i * 0.16, 200, 12, 2, "#FFB067", 0.65);
      }
      player.cooldowns[2] = ability.cooldown;
      return true;
    case "ground-slam":
      aoeHit(world, player.x, player.y, 30, 26);
      world.bursts.push({ x: player.x, y: player.y, radius: 30, life: 0.28, maxLife: 0.28, color: "#8E4A2A" });
      player.cooldowns[3] = ability.cooldown;
      return true;
    case "overload-beam":
      spawnProjectile(world, player.x, player.y, aim, 260, 38, 3, "#FF7A1A", 0.55, true);
      player.cooldowns[5] = ability.cooldown;
      return true;
    case "cryo-jet": {
      const drain = (ability.cryoCost ?? 16) * dt;
      if (player.cryo < drain) return false;
      player.cryo = Math.max(0, player.cryo - drain);
      player.fire = Math.min(100, player.fire + 10 * dt);
      coneHit(world, 34, 0.45, 22 * dt);
      world.bursts.push({
        x: player.x + dir.x * 16,
        y: player.y + dir.y * 16,
        radius: 10,
        life: 0.08,
        maxLife: 0.08,
        color: "#6FD3F5",
      });
      if (player.exoticId === "exotic-catalyst-twin") {
        const px = player.x + dir.x * 28;
        const py = player.y + dir.y * 28;
        aoeHit(world, px, py, 16, 14 * dt);
        player.exoticProcs += 1;
        world.bursts.push({ x: px, y: py, radius: 16, life: 0.16, maxLife: 0.16, color: "#F2E6D0" });
      }
      player.jetShotTimer += dt;
      while (player.jetShotTimer >= 0.28) {
        player.jetShotTimer -= 0.28;
        notePrimaryShot(world);
      }
      return true;
    }
    case "fire-jet": {
      const drain = (ability.fireCost ?? 16) * dt;
      if (player.fire < drain) return false;
      player.fire = Math.max(0, player.fire - drain);
      player.cryo = Math.min(100, player.cryo + 10 * dt);
      coneHit(world, 34, 0.45, 26 * dt);
      world.bursts.push({
        x: player.x + dir.x * 16,
        y: player.y + dir.y * 16,
        radius: 10,
        life: 0.08,
        maxLife: 0.08,
        color: "#FF7A1A",
      });
      if (player.exoticId === "exotic-catalyst-twin") {
        const px = player.x + dir.x * 28;
        const py = player.y + dir.y * 28;
        aoeHit(world, px, py, 16, 16 * dt);
        player.exoticProcs += 1;
        world.bursts.push({ x: px, y: py, radius: 16, life: 0.16, maxLife: 0.16, color: "#C9A227" });
      }
      player.jetShotTimer += dt;
      while (player.jetShotTimer >= 0.28) {
        player.jetShotTimer -= 0.28;
        notePrimaryShot(world);
      }
      return true;
    }
    case "cryo-flask": {
      player.cryo -= ability.cryoCost ?? 24;
      const tx = player.x + dir.x * 42;
      const ty = player.y + dir.y * 42;
      aoeHit(world, tx, ty, 18, 20);
      world.bursts.push({ x: tx, y: ty, radius: 18, life: 0.3, maxLife: 0.3, color: "#6FD3F5" });
      notePrimaryShot(world);
      player.cooldowns[2] = ability.cooldown;
      return true;
    }
    case "fire-flask": {
      player.fire -= ability.fireCost ?? 24;
      const tx = player.x + dir.x * 42;
      const ty = player.y + dir.y * 42;
      aoeHit(world, tx, ty, 18, 24);
      world.bursts.push({ x: tx, y: ty, radius: 18, life: 0.3, maxLife: 0.3, color: "#FF7A1A" });
      notePrimaryShot(world);
      player.cooldowns[3] = ability.cooldown;
      return true;
    }
    case "thermal-shock": {
      player.cryo -= ability.cryoCost ?? 18;
      player.fire -= ability.fireCost ?? 18;
      aoeHit(world, player.x, player.y, 36, 32);
      world.bursts.push({ x: player.x, y: player.y, radius: 36, life: 0.35, maxLife: 0.35, color: "#F2E6D0" });
      player.cooldowns[4] = ability.cooldown;
      return true;
    }
    case "mantis-slash":
      coneHit(world, 28, 0.85, 20);
      world.bursts.push({ x: player.x + dir.x * 14, y: player.y + dir.y * 14, radius: 16, life: 0.14, maxLife: 0.14, color: "#C25A4A" });
      notePrimaryShot(world);
      player.cooldowns[0] = ability.cooldown;
      return true;
    case "mantis-lunge": {
      player.x += dir.x * 34;
      player.y += dir.y * 34;
      coneHit(world, 24, 0.75, 18);
      player.invuln = Math.max(player.invuln, 0.16);
      world.bursts.push({ x: player.x, y: player.y, radius: 18, life: 0.16, maxLife: 0.16, color: "#F2D38A" });
      player.cooldowns[1] = ability.cooldown;
      return true;
    }
    case "mantis-flurry":
      coneHit(world, 26, 1.15, 12);
      coneHit(world, 26, 1.15, 12);
      world.bursts.push({ x: player.x, y: player.y, radius: 26, life: 0.18, maxLife: 0.18, color: "#E8E8E8" });
      player.cooldowns[2] = ability.cooldown;
      return true;
    case "mantis-rend":
      coneHit(world, 32, 0.55, 28);
      world.bursts.push({ x: player.x + dir.x * 18, y: player.y + dir.y * 18, radius: 14, life: 0.2, maxLife: 0.2, color: "#FF7A1A" });
      player.cooldowns[3] = ability.cooldown;
      return true;
    case "mantis-impale":
      coneHit(world, 40, 0.32, 36);
      world.bursts.push({ x: player.x + dir.x * 22, y: player.y + dir.y * 22, radius: 12, life: 0.22, maxLife: 0.22, color: "#FFD24A" });
      player.cooldowns[5] = ability.cooldown;
      return true;
    case "bio-siphon": {
      const hits = coneHit(world, 34, 0.7, 14);
      if (hits > 0) restoreHull(player, 8 + hits * 6);
      world.bursts.push({ x: player.x + dir.x * 12, y: player.y + dir.y * 12, radius: 18, life: 0.2, maxLife: 0.2, color: "#3FD1A0" });
      notePrimaryShot(world);
      player.cooldowns[0] = ability.cooldown;
      return true;
    }
    case "spore-lash":
      coneHit(world, 30, 0.95, 16);
      world.bursts.push({ x: player.x, y: player.y, radius: 22, life: 0.16, maxLife: 0.16, color: "#8FBF3F" });
      player.cooldowns[1] = ability.cooldown;
      return true;
    case "pod-burst":
      aoeHit(world, player.x, player.y, 28, 18);
      world.bursts.push({ x: player.x, y: player.y, radius: 28, life: 0.24, maxLife: 0.24, color: "#C9D68A" });
      player.cooldowns[2] = ability.cooldown;
      return true;
    case "carapace-mend":
      restoreHull(player, 18);
      world.bursts.push({ x: player.x, y: player.y, radius: 16, life: 0.25, maxLife: 0.25, color: "#5BD65B" });
      player.cooldowns[3] = ability.cooldown;
      return true;
    case "leech-cloud": {
      const hits = aoeHit(world, player.x, player.y, 36, 12);
      if (hits > 0) restoreHull(player, 6 + hits * 4);
      world.bursts.push({ x: player.x, y: player.y, radius: 36, life: 0.26, maxLife: 0.26, color: "#5FA6A0" });
      player.cooldowns[5] = ability.cooldown;
      return true;
    }
    case "siphon": {
      let hits = 0;
      for (const enemy of world.enemies) {
        if (!enemy.alive) continue;
        if (dist(player.x, player.y, enemy.x, enemy.y) <= 40) {
          addKill(player, hurtEnemy(enemy, outgoing(world, 10)));
          hits += 1;
        }
      }
      if (world.boss?.alive && dist(player.x, player.y, world.boss.x, world.boss.y) <= 40 + world.boss.radius) {
        hitBoss(world, outgoing(world, 10));
        hits += 1;
      }
      player.cryo = Math.min(100, player.cryo + 18 + hits * 8);
      player.fire = Math.min(100, player.fire + 18 + hits * 8);
      world.bursts.push({ x: player.x, y: player.y, radius: 40, life: 0.25, maxLife: 0.25, color: "#C9A227" });
      player.cooldowns[5] = ability.cooldown;
      return true;
    }
    default:
      return false;
  }
}

export function updateProjectiles(world: CombatWorld, dt: number, wallsHit: (x: number, y: number, r: number) => boolean): void {
  for (const shot of world.projectiles) {
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
    shot.life -= dt;
    if (wallsHit(shot.x, shot.y, shot.radius)) {
      shot.life = 0;
      continue;
    }
    if (!shot.fromPlayer) continue;
    for (const enemy of world.enemies) {
      if (!enemy.alive || shot.hitIds.includes(enemy.id)) continue;
      if (circlesOverlap(shot.x, shot.y, shot.radius, enemy.x, enemy.y, enemy.radius)) {
        addKill(world.player, hurtEnemy(enemy, outgoing(world, shot.damage)));
        shot.hitIds.push(enemy.id);
        if (!shot.pierce) shot.life = 0;
      }
    }
    if (world.boss?.alive && !shot.hitIds.includes(world.boss.id)) {
      if (circlesOverlap(shot.x, shot.y, shot.radius, world.boss.x, world.boss.y, world.boss.radius)) {
        hitBoss(world, outgoing(world, shot.damage));
        shot.hitIds.push(world.boss.id);
        if (!shot.pierce) shot.life = 0;
      }
    }
  }
  world.projectiles = world.projectiles.filter((shot) => shot.life > 0);
}

export function updateEnemies(
  world: CombatWorld,
  dt: number,
  moveEnemy: (enemy: EnemyState, dx: number, dy: number) => void,
): void {
  const player = world.player;
  for (const enemy of world.enemies) {
    if (!enemy.alive) continue;
    enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
    enemy.attackCd = Math.max(0, enemy.attackCd - dt);
    const toPlayer = dist(enemy.x, enemy.y, player.x, player.y);
    if (toPlayer < 92) enemy.aggro = true;
    if (toPlayer > 150) enemy.aggro = false;

    let tx: number;
    let ty: number;
    if (enemy.aggro && player.alive) {
      tx = player.x;
      ty = player.y;
    } else {
      const waypoint = enemy.patrol[enemy.patrolIndex] ?? { x: enemy.x, y: enemy.y };
      tx = waypoint.x;
      ty = waypoint.y;
      if (dist(enemy.x, enemy.y, tx, ty) < 4) {
        enemy.patrolIndex = (enemy.patrolIndex + 1) % enemy.patrol.length;
      }
    }

    const dir = normalize(tx - enemy.x, ty - enemy.y);
    const speed = enemy.aggro ? 42 : 26;
    moveEnemy(enemy, dir.x * speed * dt, dir.y * speed * dt);

    if (player.alive && enemy.attackCd <= 0 && dist(enemy.x, enemy.y, player.x, player.y) < enemy.radius + player.radius + 3) {
      enemy.attackCd = 0.85;
      if (player.invuln <= 0) {
        const raw = 9;
        const mitigated = (player.guard > 0 ? raw * 0.45 : raw) * (player.takenMul || 1);
        player.hp -= mitigated;
        if (player.hp <= 0) {
          player.hp = 0;
          player.alive = false;
        }
      }
    }
  }
}

export function tickPlayerResources(player: PlayerState, dt: number): void {
  const cooldownRate = player.cooldownRate || 1;
  const resourceRate = player.resourceRate || 1;
  for (let i = 0; i < 6; i += 1) {
    player.cooldowns[i] = Math.max(0, player.cooldowns[i] - dt * cooldownRate);
  }
  player.invuln = Math.max(0, player.invuln - dt);
  player.guard = Math.max(0, player.guard - dt);
  if (player.classId === "chemist") {
    player.cryo = Math.min(100, player.cryo + 5 * dt * resourceRate);
    player.fire = Math.min(100, player.fire + 5 * dt * resourceRate);
  }
}

export function createPlayer(classId: ClassId, x: number, y: number): PlayerState {
  const maxHp = classId === "chassis-shifter" ? 120 : 100;
  return {
    x,
    y,
    radius: 6,
    hp: maxHp,
    maxHp,
    classId,
    form: "base",
    aimAngle: 0,
    cryo: 100,
    fire: 100,
    cooldowns: [0, 0, 0, 0, 0, 0],
    kills: 0,
    alive: true,
    invuln: 0.6,
    guard: 0,
    spawnX: x,
    spawnY: y,
    damageMul: 1,
    moveMul: 1,
    takenMul: 1,
    cooldownRate: 1,
    resourceRate: 1,
    exoticId: null,
    exoticProcs: 0,
    primaryShots: 0,
    jetShotTimer: 0,
    pendingHazardClear: false,
  };
}

function notePrimaryShot(world: CombatWorld): void {
  const player = world.player;
  player.primaryShots += 1;
  if (player.exoticId !== "exotic-sixth-chamber") return;
  if (player.primaryShots % 6 !== 0) return;
  const aim = player.aimAngle;
  spawnProjectile(world, player.x, player.y, aim, 280, 34, 6, "#FFF4A8", 1.1, true);
  const tx = player.x + Math.cos(aim) * 36;
  const ty = player.y + Math.sin(aim) * 36;
  aoeHit(world, tx, ty, 22, 28);
  world.bursts.push({ x: tx, y: ty, radius: 22, life: 0.28, maxLife: 0.28, color: "#FFF4A8" });
  world.bursts.push({ x: player.x, y: player.y, radius: 14, life: 0.2, maxLife: 0.2, color: "#6FD3F5" });
  player.exoticProcs += 1;
  player.pendingHazardClear = true;
}

export function createSquad(idStart: number, members: { x: number; y: number }[]): EnemyState[] {
  return members.map((member, index) => ({
    id: idStart + index,
    x: member.x,
    y: member.y,
    hp: 52,
    maxHp: 52,
    radius: 6,
    patrol: members.map((point) => ({ x: point.x, y: point.y })),
    patrolIndex: index % members.length,
    aggro: false,
    alive: true,
    attackCd: 0.4,
    hitFlash: 0,
  }));
}
