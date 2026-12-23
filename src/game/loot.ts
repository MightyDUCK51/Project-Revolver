import { SIXTH_CHAMBER_FLAVOR } from "./narrative";
import { SeededRng } from "./rng";
import type { ClassId, LootItem, LootPerk, LootRarity, LootSlot, LootStats } from "./types";

export const QA_LOOT_SEED = "fx04-gate2";

export const LEGENDARY_PERKS: LootPerk[] = [
  { id: "keen-rivets", name: "Keen Rivets", summary: "+10% outgoing damage" },
  { id: "overclocked-servos", name: "Overclocked Servos", summary: "+12% move speed" },
  { id: "ablative-plate", name: "Ablative Plate", summary: "12% incoming damage reduction" },
  { id: "quick-cycle", name: "Quick Cycle", summary: "Cooldowns recover 14% faster" },
  { id: "hull-weave", name: "Hull Weave", summary: "+16 max HULL" },
  { id: "reagent-loop", name: "Reagent Loop", summary: "+20% reagent regeneration" },
];

export const EXOTICS: Record<ClassId, LootItem> = {
  "chassis-shifter": {
    id: "exotic-revolver-heart",
    name: "Revolver Heart",
    rarity: "prototype-exotic",
    slot: "exotic",
    classId: "chassis-shifter",
    stats: { power: 18, armor: 6, vitality: 10, speed: 4 },
    perks: [
      {
        id: "echo-slug",
        name: "Echo Slug",
        summary: "Every primary shot fires a second piercing orange slug.",
      },
    ],
    exotic: true,
    effectId: "exotic-revolver-heart",
    flavor: null,
  },
  chemist: {
    id: "exotic-catalyst-twin",
    name: "Catalyst Twin",
    rarity: "prototype-exotic",
    slot: "exotic",
    classId: "chemist",
    stats: { power: 16, armor: 4, vitality: 8, speed: 6 },
    perks: [
      {
        id: "twin-catalyst",
        name: "Twin Catalyst",
        summary: "Cryo and fire jets leave a lingering mixed-reagent pool.",
      },
    ],
    exotic: true,
    effectId: "exotic-catalyst-twin",
    flavor: null,
  },
};

export const SIXTH_CHAMBER: LootItem = {
  id: "exotic-sixth-chamber",
  name: "The Sixth Chamber",
  rarity: "prototype-exotic",
  slot: "exotic",
  classId: null,
  stats: { power: 17, armor: 5, vitality: 9, speed: 5 },
  perks: [
    {
      id: "dead-water-cycling",
      name: "Dead Water Cycling",
      summary: "Every 6th primary shot fires a superheated purifying slug that detonates for burst damage and clears 1 hazard stack.",
    },
  ],
  exotic: true,
  effectId: "exotic-sixth-chamber",
  flavor: SIXTH_CHAMBER_FLAVOR,
};

const RARE_NAMES = ["Basin Sidearm", "Yard Plate", "Runoff Greaves", "Salvage Coil"];
const LEGENDARY_NAMES = ["Warden Repeater", "Vault Carapace", "Reclaimer Drive", "Mistward Mantle"];

function rarityFromRoll(roll: number): LootRarity {
  if (roll < 0.12) return "prototype-exotic";
  if (roll < 0.46) return "legendary";
  return "rare";
}

function statsFor(rarity: LootRarity, rng: SeededRng): LootStats {
  if (rarity === "rare") {
    return {
      power: 6 + rng.int(5),
      armor: 3 + rng.int(4),
      vitality: 4 + rng.int(5),
      speed: 2 + rng.int(3),
    };
  }
  if (rarity === "legendary") {
    return {
      power: 11 + rng.int(6),
      armor: 6 + rng.int(5),
      vitality: 8 + rng.int(6),
      speed: 4 + rng.int(4),
    };
  }
  return { power: 16, armor: 6, vitality: 10, speed: 5 };
}

function rollLegendaryPerks(rng: SeededRng): LootPerk[] {
  const shuffled = rng.shuffle(LEGENDARY_PERKS);
  return [shuffled[0]!, shuffled[1]!];
}

function slotFor(rarity: LootRarity, rng: SeededRng): LootSlot {
  if (rarity === "prototype-exotic") return "exotic";
  return rng.next() < 0.5 ? "weapon" : "armor";
}

export function perkSignature(item: LootItem): string {
  return item.perks
    .map((perk) => perk.id)
    .sort()
    .join("+");
}

export function cloneItem(item: LootItem, instanceId: string): LootItem {
  return {
    ...item,
    id: instanceId,
    stats: { ...item.stats },
    perks: item.perks.map((perk) => ({ ...perk })),
    effectId: item.effectId,
    flavor: item.flavor,
  };
}

export function rollLootItem(rng: SeededRng, classId: ClassId, serial: number): LootItem {
  const rarity = rarityFromRoll(rng.next());
  if (rarity === "prototype-exotic") {
    void classId;
    return cloneItem(SIXTH_CHAMBER, `drop-${serial}-exotic`);
  }

  const slot = slotFor(rarity, rng);
  const namePool = rarity === "legendary" ? LEGENDARY_NAMES : RARE_NAMES;
  return {
    id: `drop-${serial}-${rarity}`,
    name: rng.pick(namePool),
    rarity,
    slot,
    classId: null,
    stats: statsFor(rarity, rng),
    perks: rarity === "legendary" ? rollLegendaryPerks(rng) : [],
    exotic: false,
    effectId: null,
    flavor: null,
  };
}

export function rollBossDrops(seed: string, classId: ClassId, killIndex: number, count = 3): LootItem[] {
  const rng = new SeededRng(`${seed}:boss:${classId}:${killIndex}`);
  return Array.from({ length: count }, (_, index) => rollLootItem(rng, classId, killIndex * 10 + index + 1));
}

export function sampleTenDrops(seed: string, classId: ClassId): LootItem[] {
  const rng = new SeededRng(`${seed}:sample10`);
  return Array.from({ length: 10 }, (_, index) => rollLootItem(rng, classId, index + 1));
}

export function sampleHasAllRarities(items: LootItem[]): boolean {
  const rarities = new Set(items.map((item) => item.rarity));
  const legendaries = items.filter((item) => item.rarity === "legendary");
  const signatures = new Set(legendaries.map(perkSignature));
  return (
    rarities.has("rare") &&
    rarities.has("legendary") &&
    rarities.has("prototype-exotic") &&
    legendaries.length >= 2 &&
    signatures.size >= 2
  );
}

export function findQaSeed(classId: ClassId, preferred = QA_LOOT_SEED): string {
  if (sampleHasAllRarities(sampleTenDrops(preferred, classId))) return preferred;
  for (let i = 0; i < 400; i += 1) {
    const seed = `${preferred}-${i}`;
    if (sampleHasAllRarities(sampleTenDrops(seed, classId))) return seed;
  }
  return preferred;
}
