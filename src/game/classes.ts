import type { AbilityDef, ClassId, ClassKit, FormId } from "./types";

export const FORM_CYCLE: FormId[] = ["base", "combat", "mantis", "symbiont"];

export const CLASS_KITS: Record<ClassId, ClassKit> = {
  "chassis-shifter": {
    id: "chassis-shifter",
    name: "Chassis-Shifter",
    summary: "Walk a compact salvage chassis, then shift through Bulwark, Mantis, and Symbiont combat forms.",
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
  { slot: 5, id: "form-shift", name: "Shift", cooldown: 1.1 },
  { slot: 6, id: "overload-beam", name: "Beam", cooldown: 7 },
];

const SHIFTER_MANTIS: AbilityDef[] = [
  { slot: 1, id: "mantis-slash", name: "Slash", cooldown: 0.26 },
  { slot: 2, id: "mantis-lunge", name: "Lunge", cooldown: 2.2 },
  { slot: 3, id: "mantis-flurry", name: "Flurry", cooldown: 3.4 },
  { slot: 4, id: "mantis-rend", name: "Rend", cooldown: 4.6 },
  { slot: 5, id: "form-shift", name: "Shift", cooldown: 1.1 },
  { slot: 6, id: "mantis-impale", name: "Impale", cooldown: 6.2 },
];

const SHIFTER_SYMBIONT: AbilityDef[] = [
  { slot: 1, id: "bio-siphon", name: "Siphon", cooldown: 0.42 },
  { slot: 2, id: "spore-lash", name: "Lash", cooldown: 2.6 },
  { slot: 3, id: "pod-burst", name: "Burst", cooldown: 3.8 },
  { slot: 4, id: "carapace-mend", name: "Mend", cooldown: 7.2 },
  { slot: 5, id: "form-shift", name: "Shift", cooldown: 1.1 },
  { slot: 6, id: "leech-cloud", name: "Leech", cooldown: 6.4 },
];

const CHEMIST_KIT: AbilityDef[] = [
  { slot: 1, id: "cryo-jet", name: "Cryo Jet", cooldown: 0.05, hold: true, cryoCost: 16 },
  { slot: 2, id: "fire-jet", name: "Fire Jet", cooldown: 0.05, hold: true, fireCost: 16 },
  { slot: 3, id: "cryo-flask", name: "Cryo Flask", cooldown: 3.6, cryoCost: 24 },
  { slot: 4, id: "fire-flask", name: "Fire Flask", cooldown: 3.6, fireCost: 24 },
  { slot: 5, id: "thermal-shock", name: "Thermal", cooldown: 7.5, cryoCost: 18, fireCost: 18 },
  { slot: 6, id: "siphon", name: "Siphon", cooldown: 6 },
];

export function nextForm(form: FormId): FormId {
  const index = FORM_CYCLE.indexOf(form);
  return FORM_CYCLE[(index + 1) % FORM_CYCLE.length] ?? "base";
}

export function formLabel(form: FormId): string {
  if (form === "combat") return "BULWARK";
  if (form === "mantis") return "MANTIS STALKER";
  if (form === "symbiont") return "SYMBIONT POD";
  return "BASE CHASSIS";
}

export function abilitiesFor(classId: ClassId, form: FormId): AbilityDef[] {
  if (classId === "chemist") return CHEMIST_KIT;
  if (form === "combat") return SHIFTER_COMBAT;
  if (form === "mantis") return SHIFTER_MANTIS;
  if (form === "symbiont") return SHIFTER_SYMBIONT;
  return SHIFTER_BASE;
}

export function moveSpeedFor(classId: ClassId, form: FormId): number {
  const kit = CLASS_KITS[classId];
  if (classId === "chassis-shifter" && form === "combat") return kit.moveSpeed * 0.78;
  if (classId === "chassis-shifter" && form === "mantis") return kit.moveSpeed * 1.32;
  if (classId === "chassis-shifter" && form === "symbiont") return kit.moveSpeed * 0.92;
  return kit.moveSpeed;
}

export function radiusFor(classId: ClassId, form: FormId): number {
  if (classId === "chassis-shifter" && form === "combat") return 8;
  if (classId === "chassis-shifter" && form === "mantis") return 6;
  if (classId === "chassis-shifter" && form === "symbiont") return 6;
  return CLASS_KITS[classId].radius;
}
