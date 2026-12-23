import { dist } from "./math";
import type { HazardId, HazardStatus, HazardZone, PlayerState, Vec2 } from "./types";

export const HAZARD_ORDER: HazardId[] = ["stagnant-runoff", "spore-mist", "rust-blight", "sepsis-surge"];

export const HAZARD_ZONES: HazardZone[] = [
  {
    id: "stagnant-runoff",
    name: "Stagnant Runoff",
    x: 80,
    y: 88,
    radius: 28,
    linger: 12,
    icon: "RN",
    color: "#4E8A46",
    summary: "Move speed reduced",
  },
  {
    id: "spore-mist",
    name: "Spore Mist",
    x: 680,
    y: 88,
    radius: 30,
    linger: 12,
    icon: "SP",
    color: "#B7D36A",
    summary: "Damage over time",
  },
  {
    id: "rust-blight",
    name: "Rust-Blight",
    x: 120,
    y: 280,
    radius: 28,
    linger: 12,
    icon: "RB",
    color: "#C46A32",
    summary: "Outgoing damage and armor penalty",
  },
  {
    id: "sepsis-surge",
    name: "Sepsis Surge",
    x: 680,
    y: 280,
    radius: 28,
    linger: 12,
    icon: "SS",
    color: "#C9A227",
    summary: "Cooldown and reagent drag",
  },
];

export const DECON_PAD: Vec2 & { radius: number; name: string } = {
  x: 120,
  y: 168,
  radius: 18,
  name: "Decontamination Pad",
};

export interface HazardRuntime {
  statuses: HazardStatus[];
  sporeTick: number;
  deconTimer: number;
}

export function createHazardRuntime(): HazardRuntime {
  return { statuses: [], sporeTick: 0, deconTimer: 0 };
}

export function hazardById(id: HazardId): HazardZone {
  const zone = HAZARD_ZONES.find((entry) => entry.id === id);
  if (!zone) throw new Error(`Unknown hazard ${id}`);
  return zone;
}

export function applyHazard(runtime: HazardRuntime, id: HazardId): HazardStatus {
  const zone = hazardById(id);
  const existing = runtime.statuses.find((status) => status.id === id);
  if (existing) {
    existing.remaining = zone.linger;
    if (!existing.inside) existing.stacks = Math.min(3, existing.stacks + 1);
    existing.inside = true;
    return existing;
  }
  const status: HazardStatus = {
    id,
    name: zone.name,
    icon: zone.icon,
    remaining: zone.linger,
    stacks: 1,
    inside: true,
  };
  runtime.statuses.push(status);
  return status;
}

export function clearHazards(runtime: HazardRuntime): void {
  runtime.statuses = [];
  runtime.sporeTick = 0;
  runtime.deconTimer = 0;
}

export function clearHazard(runtime: HazardRuntime, id: HazardId): void {
  runtime.statuses = runtime.statuses.filter((status) => status.id !== id);
  if (id === "spore-mist") runtime.sporeTick = 0;
}

export function hazardInside(zone: HazardZone, x: number, y: number): boolean {
  return dist(zone.x, zone.y, x, y) <= zone.radius;
}

export function onDeconPad(x: number, y: number): boolean {
  return dist(DECON_PAD.x, DECON_PAD.y, x, y) <= DECON_PAD.radius;
}

export function tickHazards(
  runtime: HazardRuntime,
  player: PlayerState,
  dt: number,
  zoneId: "basin" | "dungeon" | null,
): void {
  if (zoneId !== "basin") {
    for (const status of runtime.statuses) status.inside = false;
  } else {
    for (const zone of HAZARD_ZONES) {
      const inside = hazardInside(zone, player.x, player.y);
      if (inside) applyHazard(runtime, zone.id);
      const status = runtime.statuses.find((entry) => entry.id === zone.id);
      if (status) status.inside = inside;
    }

    if (onDeconPad(player.x, player.y)) {
      runtime.deconTimer += dt;
      if (runtime.deconTimer >= 0.35) clearHazards(runtime);
    } else {
      runtime.deconTimer = 0;
    }
  }

  const spore = runtime.statuses.find((status) => status.id === "spore-mist");
  if (spore && player.alive) {
    runtime.sporeTick += dt;
    while (runtime.sporeTick >= 0.55) {
      runtime.sporeTick -= 0.55;
      const tick = 3 + spore.stacks;
      player.hp -= tick;
      if (player.hp <= 0) {
        player.hp = 0;
        player.alive = false;
      }
    }
  } else {
    runtime.sporeTick = 0;
  }

  runtime.statuses = runtime.statuses
    .map((status) => {
      if (status.inside) return status;
      return { ...status, remaining: status.remaining - dt };
    })
    .filter((status) => status.inside || status.remaining > 0);
}

export function hazardMoveMul(runtime: HazardRuntime): number {
  const runoff = runtime.statuses.find((status) => status.id === "stagnant-runoff");
  if (!runoff) return 1;
  return Math.max(0.42, 0.62 - (runoff.stacks - 1) * 0.06);
}

export function hazardDamageMul(runtime: HazardRuntime): number {
  const blight = runtime.statuses.find((status) => status.id === "rust-blight");
  if (!blight) return 1;
  return Math.max(0.45, 0.62 - (blight.stacks - 1) * 0.05);
}

export function hazardTakenMul(runtime: HazardRuntime): number {
  const blight = runtime.statuses.find((status) => status.id === "rust-blight");
  if (!blight) return 1;
  return 1.28 + (blight.stacks - 1) * 0.08;
}

export function hazardCooldownRate(runtime: HazardRuntime): number {
  const sepsis = runtime.statuses.find((status) => status.id === "sepsis-surge");
  if (!sepsis) return 1;
  return Math.max(0.32, 0.48 - (sepsis.stacks - 1) * 0.05);
}

export function hazardResourceRate(runtime: HazardRuntime): number {
  const sepsis = runtime.statuses.find((status) => status.id === "sepsis-surge");
  if (!sepsis) return 1;
  return 0.4;
}

export function baselineHazardStats(): {
  moveMul: number;
  damageMul: number;
  takenMul: number;
  cooldownRate: number;
  resourceRate: number;
} {
  return { moveMul: 1, damageMul: 1, takenMul: 1, cooldownRate: 1, resourceRate: 1 };
}
