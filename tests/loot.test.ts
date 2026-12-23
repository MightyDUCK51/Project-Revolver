import { describe, expect, it } from "vitest";
import { activateAbility, createPlayer, type CombatWorld } from "../src/game/combat";
import { createLoadout, equipItem } from "../src/game/loadout";
import {
  EXOTICS,
  SIXTH_CHAMBER,
  perkSignature,
  QA_LOOT_SEED,
  sampleHasAllRarities,
  sampleTenDrops,
} from "../src/game/loot";
import { createHazardRuntime } from "../src/game/hazards";
import { applyDerivedStats, computeDerivedStats } from "../src/game/stats";

describe("FX-04 randomized loot and loadout", () => {
  it("rolls a deterministic 10-drop sample with Rare, Legendary perk variety, and prototype Exotic", () => {
    for (const classId of ["chassis-shifter", "chemist"] as const) {
      const sample = sampleTenDrops(QA_LOOT_SEED, classId);
      expect(sample).toHaveLength(10);
      expect(sampleHasAllRarities(sample)).toBe(true);
      const legendaries = sample.filter((item) => item.rarity === "legendary");
      const signatures = new Set(legendaries.map(perkSignature));
      expect(signatures.size).toBeGreaterThanOrEqual(2);
      expect(sample.some((item) => item.rarity === "prototype-exotic" && item.name === "The Sixth Chamber")).toBe(true);
      expect(sampleTenDrops(QA_LOOT_SEED, classId).map((item) => item.id + item.rarity)).toEqual(
        sample.map((item) => item.id + item.rarity),
      );
    }
  });

  it("applies Rare and Legendary stats immediately on equip", () => {
    const player = createPlayer("chassis-shifter", 40, 40);
    const loadout = createLoadout();
    const sample = sampleTenDrops(QA_LOOT_SEED, "chassis-shifter");
    const rare = sample.find((item) => item.rarity === "rare")!;
    loadout.inventory.push(rare);
    const before = computeDerivedStats(player, loadout, createHazardRuntime());
    expect(equipItem(loadout, rare.id, player.classId)).toBe(true);
    const after = computeDerivedStats(player, loadout, createHazardRuntime());
    applyDerivedStats(player, after);
    expect(after.power).toBeGreaterThan(before.power);
    expect(player.damageMul).toBeGreaterThan(1);
  });

  it("makes each class prototype Exotic change combat behavior when equipped", () => {
    const chassis = createPlayer("chassis-shifter", 40, 40);
    const chassisLoadout = createLoadout();
    chassisLoadout.inventory.push({ ...EXOTICS["chassis-shifter"] });
    equipItem(chassisLoadout, EXOTICS["chassis-shifter"].id, "chassis-shifter");
    applyDerivedStats(chassis, computeDerivedStats(chassis, chassisLoadout, createHazardRuntime()));
    const chassisWorld: CombatWorld = { player: chassis, enemies: [], projectiles: [], bursts: [], boss: null };
    activateAbility(chassisWorld, 1, 0.016, true);
    expect(chassis.exoticId).toBe("exotic-revolver-heart");
    expect(chassis.exoticProcs).toBeGreaterThan(0);
    expect(chassisWorld.projectiles.length).toBeGreaterThan(1);
    expect(chassisWorld.projectiles.some((shot) => shot.color === "#FF7A1A" && shot.pierce)).toBe(true);

    const chemist = createPlayer("chemist", 40, 40);
    const chemistLoadout = createLoadout();
    chemistLoadout.inventory.push({ ...EXOTICS.chemist });
    equipItem(chemistLoadout, EXOTICS.chemist.id, "chemist");
    applyDerivedStats(chemist, computeDerivedStats(chemist, chemistLoadout, createHazardRuntime()));
    const chemistWorld: CombatWorld = { player: chemist, enemies: [], projectiles: [], bursts: [], boss: null };
    activateAbility(chemistWorld, 1, 0.2, true);
    expect(chemist.exoticId).toBe("exotic-catalyst-twin");
    expect(chemist.exoticProcs).toBeGreaterThan(0);
    expect(chemistWorld.bursts.some((burst) => burst.color === "#F2E6D0")).toBe(true);
  });

  it("lets both anchor classes equip The Sixth Chamber and trigger Dead Water Cycling", () => {
    for (const classId of ["chassis-shifter", "chemist"] as const) {
      const player = createPlayer(classId, 40, 40);
      const loadout = createLoadout();
      loadout.inventory.push({ ...SIXTH_CHAMBER, perks: SIXTH_CHAMBER.perks.map((perk) => ({ ...perk })) });
      expect(equipItem(loadout, SIXTH_CHAMBER.id, classId)).toBe(true);
      applyDerivedStats(player, computeDerivedStats(player, loadout, createHazardRuntime()));
      const world: CombatWorld = { player, enemies: [], projectiles: [], bursts: [], boss: null };
      if (classId === "chassis-shifter") {
        for (let i = 0; i < 6; i += 1) {
          player.cooldowns[0] = 0;
          activateAbility(world, 1, 0.016, true);
        }
      } else {
        activateAbility(world, 1, 1.8, true);
      }
      expect(player.exoticId).toBe("exotic-sixth-chamber");
      expect(player.exoticProcs).toBeGreaterThan(0);
      expect(player.pendingHazardClear).toBe(true);
      expect(world.projectiles.some((shot) => shot.color === "#FFF4A8")).toBe(true);
    }
  });
});
