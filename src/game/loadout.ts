import type { ClassId, LootItem, LootSlot, LoadoutState } from "./types";

export function createLoadout(): LoadoutState {
  return {
    inventory: [],
    equipped: { weapon: null, armor: null, exotic: null },
    open: false,
    toast: null,
    toastTimer: 0,
  };
}

export function addToInventory(loadout: LoadoutState, item: LootItem): void {
  if (loadout.inventory.some((entry) => entry.id === item.id)) return;
  loadout.inventory.push(item);
  loadout.toast = `${item.rarity === "prototype-exotic" ? "EXOTIC" : item.rarity.toUpperCase()}  ${item.name}`;
  loadout.toastTimer = 2.6;
}

export function tickToast(loadout: LoadoutState, dt: number): void {
  if (loadout.toastTimer <= 0) return;
  loadout.toastTimer = Math.max(0, loadout.toastTimer - dt);
  if (loadout.toastTimer === 0) loadout.toast = null;
}

export function canEquip(item: LootItem, classId: ClassId): boolean {
  return item.classId === null || item.classId === classId;
}

export function equipItem(loadout: LoadoutState, itemId: string, classId: ClassId): boolean {
  const item = loadout.inventory.find((entry) => entry.id === itemId);
  if (!item || !canEquip(item, classId)) return false;
  loadout.equipped[item.slot] = item.id;
  return true;
}

export function unequipSlot(loadout: LoadoutState, slot: LootSlot): void {
  loadout.equipped[slot] = null;
}

export function equippedItems(loadout: LoadoutState): LootItem[] {
  return (["weapon", "armor", "exotic"] as LootSlot[])
    .map((slot) => loadout.inventory.find((item) => item.id === loadout.equipped[slot]))
    .filter((item): item is LootItem => Boolean(item));
}

export function equippedExotic(loadout: LoadoutState): LootItem | null {
  const id = loadout.equipped.exotic;
  return loadout.inventory.find((item) => item.id === id) ?? null;
}
