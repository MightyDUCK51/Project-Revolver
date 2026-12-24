import { describe, expect, it } from "vitest";
import { abilitiesFor } from "../src/game/classes";
import { activateAbility, createPlayer, createSquad } from "../src/game/combat";
import { introDuration } from "../src/game/intro";
import { MINI_DUNGEON, SALVAGE_BASIN } from "../src/game/maps";

describe("class kits", () => {
  it("maps six distinct Chassis-Shifter abilities in each form", () => {
    const base = abilitiesFor("chassis-shifter", "base");
    const combat = abilitiesFor("chassis-shifter", "combat");
    expect(base).toHaveLength(6);
    expect(combat).toHaveLength(6);
    expect(base.map((ability) => ability.id)).not.toEqual(combat.map((ability) => ability.id));
    expect(base[4]?.id).toBe("form-shift");
    expect(combat[4]?.id).toBe("form-shift");
  });

  it("shifts Chassis-Shifter into combat form", () => {
    const player = createPlayer("chassis-shifter", 40, 40);
    const world = { player, enemies: [], projectiles: [], bursts: [] };
    expect(activateAbility(world, 5, 0.016, true)).toBe(true);
    expect(player.form).toBe("combat");
    expect(player.radius).toBe(8);
  });

  it("drains Chemist cryo and rebuilds fire on Cryo Jet", () => {
    const player = createPlayer("chemist", 40, 40);
    player.cryo = 80;
    player.fire = 40;
    const world = { player, enemies: createSquad(1, [{ x: 70, y: 40 }]), projectiles: [], bursts: [] };
    expect(activateAbility(world, 1, 0.5, true)).toBe(true);
    expect(player.cryo).toBeLessThan(80);
    expect(player.fire).toBeGreaterThan(40);
  });
});

describe("gate 1 content", () => {
  it("keeps the intro well under the 90s AC-1 budget", () => {
    expect(introDuration()).toBeLessThan(30);
  });

  it("uses the locked Enforcer scrap-sweep line in the intro", async () => {
    const { INTRO_BEATS } = await import("../src/game/intro");
    expect(INTRO_BEATS.some((beat) => beat.caption === "Blood-readout's flat. Tag 'em Chamber-6. Leave 'em for the scrap sweep.")).toBe(
      true,
    );
  });

  it("places a patrol squad and dungeon portal in Salvage Basin", () => {
    expect(SALVAGE_BASIN.enemySpawns[0]?.length).toBeGreaterThanOrEqual(3);
    expect(SALVAGE_BASIN.portal).not.toBeNull();
    expect(MINI_DUNGEON.playerSpawn).toBeTruthy();
  });
});
