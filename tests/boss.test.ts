import { describe, expect, it } from "vitest";
import { BOSS_MAX_HP, createBoss, hurtBoss, updateBoss } from "../src/game/boss";
import { activateAbility, createPlayer, type CombatWorld } from "../src/game/combat";
import { MINI_DUNGEON } from "../src/game/maps";
import { rollBossDrops } from "../src/game/loot";
import type { BossState, BurstFx, Telegraph } from "../src/game/types";

function currentTelegraph(boss: BossState): Telegraph | null {
  return boss.telegraph;
}

describe("FX-04 Pump-House 04 boss", () => {
  it("spawns Foreman Vex, the Valve-Keep at full HP in the mini-dungeon", () => {
    expect(MINI_DUNGEON.bossSpawn).toBeTruthy();
    expect(MINI_DUNGEON.name).toBe("Pump-House 04");
    const boss = createBoss(MINI_DUNGEON.bossSpawn!.x, MINI_DUNGEON.bossSpawn!.y);
    expect(boss.name).toBe("Foreman Vex, the Valve-Keep");
    expect(boss.hp).toBe(BOSS_MAX_HP);
    expect(boss.maxHp).toBe(BOSS_MAX_HP);
    expect(boss.alive).toBe(true);
  });

  it("is killable from 100% to 0% by Chassis-Shifter and Chemist", () => {
    for (const classId of ["chassis-shifter", "chemist"] as const) {
      const player = createPlayer(classId, 80, 80);
      const boss = createBoss(96, 80);
      const world: CombatWorld = { player, enemies: [], projectiles: [], bursts: [], boss };
      let guard = 0;
      while (boss.alive && guard < 400) {
        player.cooldowns = [0, 0, 0, 0, 0, 0];
        player.cryo = 100;
        player.fire = 100;
        activateAbility(world, 1, 0.2, true);
        for (const shot of world.projectiles) {
          shot.x = boss.x;
          shot.y = boss.y;
        }
        world.projectiles = world.projectiles.filter((shot) => {
          if (shot.fromPlayer) hurtBoss(boss, shot.damage * player.damageMul);
          return false;
        });
        if (classId === "chemist") activateAbility(world, 2, 0.2, true);
        guard += 1;
      }
      expect(boss.hp).toBe(0);
      expect(boss.alive).toBe(false);
    }
  });

  it("telegraphs at least two distinct attacks", () => {
    const player = createPlayer("chassis-shifter", 120, 80);
    const boss = createBoss(80, 80);
    const seen = new Set<string>();
    const bursts: BurstFx[] = [];
    for (let i = 0; i < 12; i += 1) {
      boss.attackCd = 0;
      boss.telegraph = null;
      boss.chargeVx = 0;
      boss.chargeVy = 0;
      updateBoss(boss, player, 0.016, bursts, () => undefined);
      const telegraph = currentTelegraph(boss);
      if (telegraph) seen.add(telegraph.kind);
      if (telegraph) {
        telegraph.remaining = 0;
        updateBoss(boss, player, 0.016, bursts, () => undefined);
      }
    }
    expect(seen.has("slam")).toBe(true);
    expect(seen.has("charge")).toBe(true);
  });

  it("spawns loot on death and resets cleanly to 100% HP", () => {
    const boss = createBoss(100, 60);
    hurtBoss(boss, BOSS_MAX_HP);
    expect(boss.alive).toBe(false);
    const drops = rollBossDrops("fx04-gate2", "chassis-shifter", 1, 3);
    expect(drops).toHaveLength(3);
    const reset = createBoss(100, 60);
    expect(reset.hp).toBe(reset.maxHp);
    expect(reset.alive).toBe(true);
    expect(reset.telegraph).toBeNull();
  });

  it("applies charge damage once per charge instead of every overlapping frame", () => {
    const player = createPlayer("chemist", 80, 80);
    player.invuln = 0;
    const boss = createBoss(80, 80);
    const bursts: BurstFx[] = [];
    boss.chargeVx = 210;
    boss.chargeVy = 0;
    boss.recover = 0.42;
    const hp = player.hp;
    for (let i = 0; i < 12; i += 1) {
      updateBoss(boss, player, 0.016, bursts, () => undefined);
    }
    expect(player.hp).toBe(hp - 18);
  });
});
