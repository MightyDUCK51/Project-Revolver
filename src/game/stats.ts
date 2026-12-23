import { equippedItems } from "./loadout";
import {
  hazardCooldownRate,
  hazardDamageMul,
  hazardMoveMul,
  hazardResourceRate,
  hazardTakenMul,
  type HazardRuntime,
} from "./hazards";
import type { DerivedStats, LoadoutState, LootItem, PlayerState } from "./types";

function perkMul(items: LootItem[], perkId: string, amount: number): number {
  return items.some((item) => item.perks.some((perk) => perk.id === perkId)) ? amount : 0;
}

export function computeDerivedStats(
  player: PlayerState,
  loadout: LoadoutState,
  hazards: HazardRuntime,
): DerivedStats {
  const items = equippedItems(loadout);
  const power = items.reduce((sum, item) => sum + item.stats.power, 0);
  const armor = items.reduce((sum, item) => sum + item.stats.armor, 0);
  const vitality = items.reduce((sum, item) => sum + item.stats.vitality, 0);
  const speed = items.reduce((sum, item) => sum + item.stats.speed, 0);

  const damageMul =
    (1 + power * 0.012 + perkMul(items, "keen-rivets", 0.1) + (items.some((item) => item.exotic) ? 0.08 : 0)) *
    hazardDamageMul(hazards);
  const moveMul =
    (1 + speed * 0.008 + perkMul(items, "overclocked-servos", 0.12)) * hazardMoveMul(hazards);
  const takenMul =
    Math.max(0.55, 1 - armor * 0.012 - perkMul(items, "ablative-plate", 0.12)) * hazardTakenMul(hazards);
  const cooldownRate =
    (1 + perkMul(items, "quick-cycle", 0.14)) * hazardCooldownRate(hazards);
  const resourceRate = (1 + perkMul(items, "reagent-loop", 0.2)) * hazardResourceRate(hazards);
  const maxHpBonus = vitality + perkMul(items, "hull-weave", 16);
  const exotic = items.find((item) => item.exotic) ?? null;

  return {
    damageMul,
    moveMul,
    takenMul,
    cooldownRate,
    resourceRate,
    maxHp: playerBaseHp(player) + maxHpBonus,
    exoticId: exotic?.effectId ?? exotic?.id ?? null,
    exoticName: exotic?.name ?? null,
    power,
    armor,
    vitality,
    speed,
  };
}

export function playerBaseHp(player: PlayerState): number {
  return player.classId === "chassis-shifter" ? 120 : 100;
}

export function applyDerivedStats(player: PlayerState, stats: DerivedStats): void {
  const previousMax = player.maxHp;
  player.damageMul = stats.damageMul;
  player.moveMul = stats.moveMul;
  player.takenMul = stats.takenMul;
  player.cooldownRate = stats.cooldownRate;
  player.resourceRate = stats.resourceRate;
  player.exoticId = stats.exoticId;
  player.maxHp = stats.maxHp;
  if (player.maxHp > previousMax) {
    player.hp += player.maxHp - previousMax;
  } else if (player.hp > player.maxHp) {
    player.hp = player.maxHp;
  }
}
