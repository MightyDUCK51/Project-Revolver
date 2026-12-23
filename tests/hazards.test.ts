import { describe, expect, it } from "vitest";
import { createPlayer } from "../src/game/combat";
import {
  applyHazard,
  baselineHazardStats,
  clearHazards,
  createHazardRuntime,
  DECON_PAD,
  HAZARD_ZONES,
  hazardCooldownRate,
  hazardDamageMul,
  hazardMoveMul,
  hazardResourceRate,
  hazardTakenMul,
  tickHazards,
} from "../src/game/hazards";

describe("FX-03 contaminated water hazards", () => {
  it("defines all four named Salvage Basin hazards", () => {
    expect(HAZARD_ZONES.map((zone) => zone.name)).toEqual([
      "Stagnant Runoff",
      "Spore Mist",
      "Rust-Blight",
      "Sepsis Surge",
    ]);
  });

  it("applies four distinct measurable debuffs", () => {
    const runtime = createHazardRuntime();
    applyHazard(runtime, "stagnant-runoff");
    expect(hazardMoveMul(runtime)).toBeLessThan(1);
    expect(hazardDamageMul(runtime)).toBe(1);

    clearHazards(runtime);
    applyHazard(runtime, "spore-mist");
    const player = createPlayer("chassis-shifter", 40, 40);
    const hp = player.hp;
    tickHazards(runtime, player, 0.6, "basin");
    expect(player.hp).toBeLessThan(hp);

    clearHazards(runtime);
    applyHazard(runtime, "rust-blight");
    expect(hazardDamageMul(runtime)).toBeLessThan(1);
    expect(hazardTakenMul(runtime)).toBeGreaterThan(1);

    clearHazards(runtime);
    applyHazard(runtime, "sepsis-surge");
    expect(hazardCooldownRate(runtime)).toBeLessThan(1);
    expect(hazardResourceRate(runtime)).toBeLessThan(1);
  });

  it("clears each hazard by linger timer and restores baseline stats", () => {
    const runtime = createHazardRuntime();
    const player = createPlayer("chemist", 400, 200);
    for (const zone of HAZARD_ZONES) {
      applyHazard(runtime, zone.id);
      const status = runtime.statuses.find((entry) => entry.id === zone.id);
      expect(status).toBeTruthy();
      status!.inside = false;
      tickHazards(runtime, player, zone.linger + 0.05, "basin");
      expect(runtime.statuses.find((entry) => entry.id === zone.id)).toBeUndefined();
    }
    expect(hazardMoveMul(runtime)).toBe(baselineHazardStats().moveMul);
    expect(hazardDamageMul(runtime)).toBe(1);
    expect(hazardTakenMul(runtime)).toBe(1);
    expect(hazardCooldownRate(runtime)).toBe(1);
    expect(hazardResourceRate(runtime)).toBe(1);
  });

  it("clears active hazards on the decontamination pad", () => {
    const runtime = createHazardRuntime();
    const player = createPlayer("chassis-shifter", DECON_PAD.x, DECON_PAD.y);
    applyHazard(runtime, "stagnant-runoff");
    applyHazard(runtime, "spore-mist");
    applyHazard(runtime, "rust-blight");
    applyHazard(runtime, "sepsis-surge");
    tickHazards(runtime, player, 0.4, "basin");
    expect(runtime.statuses).toEqual([]);
    expect(hazardMoveMul(runtime)).toBe(1);
  });
});
