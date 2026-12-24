import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { chassisSpritePath, chemistSpritePath, vexSpritePath } from "../src/game/assets";
import { chemistPose, chassisPose, facingFromVector, vexPose, type AnimClock } from "../src/game/sprites";
import { createPlayer } from "../src/game/combat";
import { createBoss } from "../src/game/boss";

const clock = (overrides: Partial<AnimClock> = {}): AnimClock => ({
  facing: "s",
  moving: false,
  attackTimer: 0,
  hitTimer: 0,
  deathTimer: 0,
  cast: null,
  time: 0,
  ...overrides,
});

describe("cleaned sprite catalogs", () => {
  it("loads every required Chemist frame and never mirrors west", () => {
    const root = join(process.cwd(), "public/assets");
    for (const facing of ["n", "s", "e", "w"] as const) {
      expect(existsSync(join(root, chemistSpritePath("idle", facing, 1)))).toBe(true);
    }
    for (const facing of ["n", "s", "e"] as const) {
      for (let i = 1; i <= 9; i += 1) {
        expect(existsSync(join(root, chemistSpritePath("walk", facing, i)))).toBe(true);
        expect(existsSync(join(root, chemistSpritePath("death", facing, i)))).toBe(true);
      }
    }
    expect(chemistSpritePath("walk", "w", 4)).toBe("sprites/chemist/idle/chemist_idle_w_01.png");
    expect(chemistSpritePath("death", "w", 4)).toBe("sprites/chemist/idle/chemist_idle_w_01.png");
    expect(existsSync(join(root, "sprites/chemist/walk/chemist_walk_w_01.png"))).toBe(false);
    for (const kind of ["cast_cryo", "cast_thermite"] as const) {
      for (const facing of ["n", "s", "e", "w"] as const) {
        for (let i = 1; i <= 5; i += 1) {
          expect(existsSync(join(root, chemistSpritePath(kind, facing, i)))).toBe(true);
        }
      }
    }
    expect(chemistSpritePath("cast_cryo", "e", 1)).not.toBe(chemistSpritePath("cast_cryo", "w", 1));
  });

  it("holds Chassis-Shifter and Foreman Vex walk/death on idle and keeps pivots", () => {
    const player = createPlayer("chassis-shifter", 40, 40);
    const idle = chassisPose(player, clock({ moving: true, facing: "e" }));
    expect(idle.anim).toBe("idle");
    expect(idle.pivotX).toBe(16);
    expect(idle.pivotY).toBe(28);
    player.form = "combat";
    const bulwark = chassisPose(player, clock({ facing: "n" }));
    expect(bulwark.width).toBe(48);
    expect(bulwark.pivotX).toBe(24);
    expect(bulwark.pivotY).toBe(42);
    const boss = createBoss(80, 80);
    const vex = vexPose(boss, clock(), "s");
    expect(vex.anim).toBe("idle");
    expect(vex.pivotX).toBe(32);
    expect(vex.pivotY).toBe(56);
    expect(existsSync(join(process.cwd(), "public/assets", chassisSpritePath("base", "attack", "w", 5)))).toBe(true);
    expect(existsSync(join(process.cwd(), "public/assets", chassisSpritePath("mantis", "idle", "e", 1)))).toBe(true);
    expect(existsSync(join(process.cwd(), "public/assets", chassisSpritePath("symbiont", "hit", "w", 3)))).toBe(true);
    expect(existsSync(join(process.cwd(), "public/assets", vexSpritePath("attack_hose", "e", 5)))).toBe(true);
    expect(existsSync(join(process.cwd(), "public/assets", vexSpritePath("attack_wrench", "n", 5)))).toBe(true);
  });

  it("plays Chemist walk at 5 fps on north/south/east and holds west idle", () => {
    const player = createPlayer("chemist", 20, 20);
    const east = chemistPose(player, clock({ moving: true, facing: "e", time: 0.4 }));
    expect(east.anim).toBe("walk");
    expect(east.fps).toBe(5);
    expect(east.frame).toBe(3);
    const west = chemistPose(player, clock({ moving: true, facing: "w", time: 0.4 }));
    expect(west.anim).toBe("idle");
    expect(west.path).toContain("chemist_idle_w_01");
    expect(west.mirrored).toBe(false);
    expect(facingFromVector(-1, 0)).toBe("w");
    expect(facingFromVector(1, 0)).toBe("e");
  });

  it("plays Chemist death frames and loops held cast frames", () => {
    const player = createPlayer("chemist", 20, 20);
    player.alive = false;
    const death = chemistPose(player, clock({ facing: "e", deathTimer: 1.0 }));
    expect(death.anim).toBe("death");
    expect(death.path).toContain("chemist_death_e_06");
    const west = chemistPose(player, clock({ facing: "w", deathTimer: 1.0 }));
    expect(west.path).toContain("chemist_idle_w_01");
    player.alive = true;
    const cryo = chemistPose(player, clock({ cast: "cryo", time: 0.3 }));
    expect(cryo.anim).toBe("cast_cryo");
    expect(cryo.frame).toBe(4);
  });
});
