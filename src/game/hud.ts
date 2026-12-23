import { abilitiesFor, CLASS_KITS } from "./classes";
import { equippedItems } from "./loadout";
import type {
  BossState,
  DerivedStats,
  HazardStatus,
  LoadoutState,
  LootItem,
  LootSlot,
  PlayerState,
  SceneId,
} from "./types";

export class Hud {
  private root: HTMLElement;
  private hpFill: HTMLElement;
  private hpText: HTMLElement;
  private resource: HTMLElement;
  private slots: HTMLElement[];
  private zone: HTMLElement;
  private sha: HTMLElement;
  private selector: HTMLElement;
  private introHint: HTMLElement;
  private hazardList: HTMLElement;
  private bossBar: HTMLElement;
  private bossName: HTMLElement;
  private bossFill: HTMLElement;
  private bossText: HTMLElement;
  private lootToast: HTMLElement;
  private loadoutPanel: HTMLElement;
  private loadoutList: HTMLElement;
  private loadoutButton: HTMLButtonElement;
  private resetBossButton: HTMLButtonElement;
  private exoticBanner: HTMLElement;
  private commsLine: HTMLElement;
  private loadoutSignature = "";
  onToggleLoadout: (() => void) | null = null;
  onResetBoss: (() => void) | null = null;
  onEquip: ((id: string) => void) | null = null;
  onUnequip: ((slot: LootSlot) => void) | null = null;

  constructor() {
    this.root = required("hud");
    this.hpFill = required("hp-fill");
    this.hpText = required("hp-text");
    this.resource = required("resource");
    this.zone = required("zone-label");
    this.sha = required("sha-label");
    this.selector = required("selector");
    this.introHint = required("intro-hint");
    this.slots = [1, 2, 3, 4, 5, 6].map((slot) => required(`slot-${slot}`));
    this.hazardList = required("hazard-status");
    this.bossBar = required("boss-bar");
    this.bossName = required("boss-name");
    this.bossFill = required("boss-fill");
    this.bossText = required("boss-text");
    this.lootToast = required("loot-toast");
    this.loadoutPanel = required("loadout-panel");
    this.loadoutList = required("loadout-list");
    this.loadoutButton = required("loadout-toggle") as HTMLButtonElement;
    this.resetBossButton = required("reset-boss") as HTMLButtonElement;
    this.exoticBanner = required("exotic-banner");
    this.commsLine = required("comms-line");
    this.loadoutButton.addEventListener("click", (event) => {
      event.preventDefault();
      this.onToggleLoadout?.();
    });
    this.resetBossButton.addEventListener("click", (event) => {
      event.preventDefault();
      this.onResetBoss?.();
    });
    this.loadoutList.addEventListener("click", (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest("button");
      if (!button) return;
      event.preventDefault();
      const equipId = button.getAttribute("data-equip");
      const slot = button.getAttribute("data-unequip") as LootSlot | null;
      if (equipId) this.onEquip?.(equipId);
      if (slot) this.onUnequip?.(slot);
    });
  }

  setSha(sha: string): void {
    this.sha.textContent = `SHA ${sha.slice(0, 12)}`;
    const meta = document.querySelector('meta[name="revolver-sha"]');
    if (meta) meta.setAttribute("content", sha);
  }

  sync(
    scene: SceneId,
    player: PlayerState | null,
    zoneName: string | null,
    extras?: {
      hazards: HazardStatus[];
      boss: BossState | null;
      loadout: LoadoutState;
      derived: DerivedStats | null;
      canResetBoss: boolean;
      comms: string | null;
    },
  ): void {
    const inPlay = scene === "basin" || scene === "dungeon";
    this.root.hidden = !inPlay;
    this.selector.hidden = scene !== "selector";
    this.introHint.hidden = scene !== "intro";
    this.zone.textContent = zoneName ?? "";
    this.commsLine.hidden = !inPlay || !extras?.comms;
    this.commsLine.textContent = extras?.comms ?? "";

    if (!player || !inPlay) return;

    const hpPct = Math.max(0, player.hp / player.maxHp);
    this.hpFill.style.width = `${Math.round(hpPct * 100)}%`;
    this.hpText.textContent = `${Math.ceil(player.hp)} / ${player.maxHp}`;

    if (player.classId === "chassis-shifter") {
      const formLabel = player.form === "combat" ? "COMBAT FRAME" : "BASE CHASSIS";
      this.resource.innerHTML = `<div class="form-pill" data-testid="form-indicator">${formLabel}</div>`;
    } else {
      this.resource.innerHTML = `
        <div class="tanks" data-testid="dual-tanks">
          <div class="tank cryo"><span>CRYO</span><i style="width:${Math.round(player.cryo)}%"></i><b>${Math.round(player.cryo)}</b></div>
          <div class="tank fire"><span>FIRE</span><i style="width:${Math.round(player.fire)}%"></i><b>${Math.round(player.fire)}</b></div>
        </div>`;
    }

    const abilities = abilitiesFor(player.classId, player.form);
    abilities.forEach((ability, index) => {
      const slot = this.slots[index]!;
      const remaining = player.cooldowns[index] ?? 0;
      slot.querySelector(".slot-key")!.textContent = String(ability.slot);
      slot.querySelector(".slot-name")!.textContent = ability.name;
      const cd = slot.querySelector(".slot-cd") as HTMLElement;
      cd.style.height = remaining > 0 ? `${Math.min(100, (remaining / ability.cooldown) * 100)}%` : "0%";
      slot.dataset.ability = ability.id;
      slot.classList.toggle("on-cd", remaining > 0.02);
    });

    this.root.dataset.class = player.classId;
    this.root.dataset.form = player.form;
    this.root.dataset.kills = String(player.kills);

    this.syncHazards(extras?.hazards ?? []);
    this.syncBoss(scene, extras?.boss ?? null, extras?.canResetBoss ?? false);
    this.syncLoadout(player, extras?.loadout, extras?.derived ?? null);
  }

  className(classId: PlayerState["classId"]): string {
    return CLASS_KITS[classId].name;
  }

  private syncHazards(hazards: HazardStatus[]): void {
    if (hazards.length === 0) {
      this.hazardList.innerHTML = "";
      this.hazardList.hidden = true;
      return;
    }
    this.hazardList.hidden = false;
    this.hazardList.innerHTML = hazards
      .map(
        (hazard) => `
        <div class="hazard-badge" data-testid="hazard-${hazard.id}" data-hazard="${hazard.id}">
          <span class="hazard-icon">${hazard.icon}</span>
          <span class="hazard-name">${hazard.name}</span>
          <span class="hazard-meta">${hazard.stacks}x · ${hazard.remaining.toFixed(1)}s</span>
        </div>`,
      )
      .join("");
  }

  private syncBoss(scene: SceneId, boss: BossState | null, canReset: boolean): void {
    const show = scene === "dungeon" && boss;
    this.bossBar.hidden = !show;
    this.resetBossButton.hidden = !(scene === "dungeon" && canReset);
    if (!show || !boss) return;
    this.bossName.textContent = boss.name;
    const pct = Math.max(0, boss.hp / boss.maxHp);
    this.bossFill.style.width = `${Math.round(pct * 100)}%`;
    this.bossText.textContent = `${Math.ceil(boss.hp)} / ${boss.maxHp}`;
    this.bossBar.dataset.alive = boss.alive ? "1" : "0";
  }

  private syncLoadout(player: PlayerState, loadout: LoadoutState | undefined, derived: DerivedStats | null): void {
    if (!loadout) return;
    this.loadoutPanel.hidden = !loadout.open;
    this.lootToast.hidden = !loadout.toast;
    this.lootToast.textContent = loadout.toast ?? "";
    const exotic = derived?.exoticName;
    this.exoticBanner.hidden = !exotic;
    this.exoticBanner.textContent = exotic ? `EXOTIC ${exotic}` : "";

    if (!loadout.open) {
      this.loadoutSignature = "";
      return;
    }
    const signature = JSON.stringify({
      inventory: loadout.inventory.map((item) => item.id),
      equipped: loadout.equipped,
      classId: player.classId,
    });
    if (signature === this.loadoutSignature) return;
    this.loadoutSignature = signature;
    const equipped = equippedItems(loadout);
    const equippedIds = new Set(equipped.map((item) => item.id));
    const featured: LootItem[] = [];
    for (const rarity of ["prototype-exotic", "legendary", "rare"] as const) {
      const match = loadout.inventory.find((item) => item.rarity === rarity);
      if (match) featured.push(match);
    }
    const rest = loadout.inventory.filter((item) => !featured.includes(item));
    this.loadoutList.innerHTML = [...featured, ...rest]
      .map((item) => this.itemCard(item, equippedIds.has(item.id), player.classId))
      .join("");
  }

  private itemCard(item: LootItem, equipped: boolean, classId: PlayerState["classId"]): string {
    const locked = item.classId !== null && item.classId !== classId;
    const perks = item.perks.map((perk) => `<li>${perk.name}: ${perk.summary}</li>`).join("");
    const action = equipped
      ? `<button type="button" data-unequip="${item.slot}">Unequip</button>`
      : `<button type="button" data-equip="${item.id}" ${locked ? "disabled" : ""}>Equip</button>`;
    return `
      <article class="loot-card rarity-${item.rarity}" data-testid="loot-${item.id}" data-rarity="${item.rarity}">
        <header>
          <strong>${item.name}</strong>
          <span>${item.rarity === "prototype-exotic" ? "prototype Exotic" : item.rarity}</span>
        </header>
        <p>PWR ${item.stats.power} · ARM ${item.stats.armor} · VIT ${item.stats.vitality} · SPD ${item.stats.speed}</p>
        ${item.flavor ? `<p class="loot-flavor">"${item.flavor}"</p>` : ""}
        ${perks ? `<ul>${perks}</ul>` : "<p>Stat bonuses only</p>"}
        ${action}
      </article>`;
  }
}

function required(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el;
}
