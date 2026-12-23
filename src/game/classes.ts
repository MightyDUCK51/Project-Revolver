import type { AbilityDef, ClassId, ClassKit, FormId } from "./types";

export const CLASS_KITS: Record<ClassId, ClassKit> = {
  "chassis-shifter": {
    id: "chassis-shifter",
    name: "Chassis-Shifter",
    summary: "Walk a compact salvage chassis, then shift into a combat frame with heavier guns.",
    maxHp: 120,
    moveSpeed: 78,
    radius: 6,
  },
  chemist: {
    id: "chemist",
    name: "Chemist",
    summary: "Dual cryo and fire tanks. Spend one reagent, rebuild the other, and mix both for a burst.",
    maxHp: 100,
    moveSpeed: 74,
    radius: 6,
  },
};

const SHIFTER_BASE: AbilityDef[] = [
  { slot: 1, id: "rivet-shot", name: "Rivet", cooldown: 0.28 },
  { slot: 2, id: "boost-dash", name: "Dash", cooldown: 2.4 },
  { slot: 3, id: "arc-sweep", name: "Sweep", cooldown: 3.2 },
  { slot: 4, id: "repair-pulse", name: "Repair", cooldown: 8 },
  { slot: 5, id: "form-shift", name: "Shift", cooldown: 1.1 },
  { slot: 6, id: "guard-plate", name: "Guard", cooldown: 9 },
];

const SHIFTER_COMBAT: AbilityDef[] = [
  { slot: 1, id: "siege-round", name: "Siege", cooldown: 0.48 },
  { slot: 2, id: "thruster-charge", name: "Charge", cooldown: 3.1 },
  { slot: 3, id: "rotary-burst", name: "Rotary", cooldown: 4.2 },
  { slot: 4, id: "ground-slam", name: "Slam", cooldown: 5 },
  { slot: 5, id: "form-shift", name: "Revert", cooldown: 1.1 },
  { slot: 6, id: "overload-beam", name: "Beam", cooldown: 7 },
];

const CHEMIST_KIT: AbilityDef[] = [
  { slot: 1, id: "cryo-jet", name: "Cryo Jet", cooldown: 0.05, hold: true, cryoCost: 16 },
  { slot: 2, id: "fire-jet", name: "Fire Jet", cooldown: 0.05, hold: true, fireCost: 16 },
  { slot: 3, id: "cryo-flask", name: "Cryo Flask", cooldown: 3.6, cryoCost: 24 },
  { slot: 4, id: "fire-flask", name: "Fire Flask", cooldown: 3.6, fireCost: 24 },
  { slot: 5, id: "thermal-shock", name: "Thermal", cooldown: 7.5, cryoCost: 18, fireCost: 18 },
  { slot: 6, id: "siphon", name: "Siphon", cooldown: 6 },
];

export function abilitiesFor(classId: ClassId, form: FormId): AbilityDef[] {
  if (classId === "chemist") return CHEMIST_KIT;
  return form === "combat" ? SHIFTER_COMBAT : SHIFTER_BASE;
}

export function moveSpeedFor(classId: ClassId, form: FormId): number {
  const kit = CLASS_KITS[classId];
  if (classId === "chassis-shifter" && form === "combat") return kit.moveSpeed * 0.78;
  return kit.moveSpeed;
}

export function radiusFor(classId: ClassId, form: FormId): number {
  if (classId === "chassis-shifter" && form === "combat") return 8;
  return CLASS_KITS[classId].radius;
}
