import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chassisSpritePath } from "../src/game/assets";
import { abilitiesFor, formLabel, moveSpeedFor, nextForm } from "../src/game/classes";
import { activateAbility, createPlayer, createSquad } from "../src/game/combat";
import { chassisPose, classSpriteSize, type AnimClock } from "../src/game/sprites";
import type { FormId } from "../src/game/types";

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

function shift(player: ReturnType<typeof createPlayer>): void {
  player.cooldowns[4] = 0;
  const world = { player, enemies: [], projectiles: [], bursts: [] };
  expect(activateAbility(world, 5, 0.016, true)).toBe(true);
}

describe("Chassis-Shifter multi-form Gate 1", () => {
  it("cycles Base -> Bulwark -> Mantis -> Symbiont -> Base with distinct kits and labels", () => {
    const player = createPlayer("chassis-shifter", 40, 40);
    const seenForms: FormId[] = [player.form];
    const seenKits: string[][] = [abilitiesFor(player.classId, player.form).map((ability) => ability.id)];
    const seenLabels = [formLabel(player.form)];

    for (let i = 0; i < 4; i += 1) {
      shift(player);
      seenForms.push(player.form);
      seenKits.push(abilitiesFor(player.classId, player.form).map((ability) => ability.id));
      seenLabels.push(formLabel(player.form));
    }

    expect(seenForms).toEqual(["base", "combat", "mantis", "symbiont", "base"]);
    expect(seenLabels).toEqual(["BASE CHASSIS", "BULWARK", "MANTIS STALKER", "SYMBIONT POD", "BASE CHASSIS"]);
    expect(new Set(seenKits.map((kit) => kit.join(","))).size).toBe(4);
    for (const kit of seenKits) {
      expect(kit).toHaveLength(6);
      expect(kit[4]).toBe("form-shift");
    }
    expect(nextForm("symbiont")).toBe("base");
  });

  it("moves Mantis Stalker faster than Base Chassis", () => {
    expect(moveSpeedFor("chassis-shifter", "mantis")).toBeGreaterThan(moveSpeedFor("chassis-shifter", "base"));
  });

  it("restores player HULL when Symbiont siphon hits an enemy", () => {
    const player = createPlayer("chassis-shifter", 40, 40);
    player.form = "symbiont";
    player.hp = 70;
    const enemies = createSquad(1, [{ x: 58, y: 40 }]);
    const world = { player, enemies, projectiles: [], bursts: [] };
    const beforeEnemy = enemies[0]!.hp;
    expect(activateAbility(world, 1, 0.016, true)).toBe(true);
    expect(enemies[0]!.hp).toBeLessThan(beforeEnemy);
    expect(player.hp).toBeGreaterThan(70);
    expect(player.hp).toBeLessThanOrEqual(player.maxHp);
  });

  it("caps Symbiont siphon healing at max HULL", () => {
    const player = createPlayer("chassis-shifter", 40, 40);
    player.form = "symbiont";
    player.hp = player.maxHp;
    const enemies = createSquad(1, [{ x: 58, y: 40 }]);
    const world = { player, enemies, projectiles: [], bursts: [] };
    expect(activateAbility(world, 1, 0.016, true)).toBe(true);
    expect(player.hp).toBe(player.maxHp);
  });

  it("keeps Mantis and Symbiont ground pivots aligned and loads all 96 frames", () => {
    const player = createPlayer("chassis-shifter", 40, 40);
    const root = join(process.cwd(), "public/assets");

    player.form = "mantis";
    const mantis = chassisPose(player, clock({ moving: true, facing: "e" }));
    expect(mantis.width).toBe(48);
    expect(mantis.height).toBe(48);
    expect(mantis.pivotX).toBe(24);
    expect(mantis.pivotY).toBe(42);
    expect(mantis.anim).toBe("idle");
    expect(classSpriteSize("chassis-shifter", "mantis")).toEqual({ w: 48, h: 48, pivotX: 24, pivotY: 42 });

    player.form = "symbiont";
    const symbiont = chassisPose(player, clock({ moving: true, facing: "w" }));
    expect(symbiont.width).toBe(32);
    expect(symbiont.height).toBe(32);
    expect(symbiont.pivotX).toBe(16);
    expect(symbiont.pivotY).toBe(28);
    expect(symbiont.anim).toBe("idle");
    expect(classSpriteSize("chassis-shifter", "symbiont")).toEqual({ w: 32, h: 32, pivotX: 16, pivotY: 28 });

    player.alive = false;
    const deathHold = chassisPose(player, clock({ facing: "n", deathTimer: 1 }));
    expect(deathHold.anim).toBe("idle");
    expect(deathHold.path).toContain("symbiont_idle_n_");

    for (const form of ["mantis", "symbiont"] as const) {
      for (const facing of ["n", "s", "e", "w"] as const) {
        for (let i = 1; i <= 4; i += 1) {
          expect(existsSync(join(root, chassisSpritePath(form, "idle", facing, i)))).toBe(true);
        }
        for (let i = 1; i <= 5; i += 1) {
          expect(existsSync(join(root, chassisSpritePath(form, "attack", facing, i)))).toBe(true);
        }
        for (let i = 1; i <= 3; i += 1) {
          expect(existsSync(join(root, chassisSpritePath(form, "hit", facing, i)))).toBe(true);
        }
      }
    }
  });

  it("lets Mantis melee abilities damage a nearby patrol enemy", () => {
    const player = createPlayer("chassis-shifter", 40, 40);
    player.form = "mantis";
    player.aimAngle = 0;
    const enemies = createSquad(1, [{ x: 58, y: 40 }]);
    const world = { player, enemies, projectiles: [], bursts: [] };
    const before = enemies[0]!.hp;
    expect(activateAbility(world, 1, 0.016, true)).toBe(true);
    expect(enemies[0]!.hp).toBeLessThan(before);
  });
});
