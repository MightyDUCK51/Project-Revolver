import { abilitiesFor, CLASS_KITS } from "./classes";
import type { PlayerState, SceneId } from "./types";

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
  }

  setSha(sha: string): void {
    this.sha.textContent = `SHA ${sha.slice(0, 12)}`;
    const meta = document.querySelector('meta[name="revolver-sha"]');
    if (meta) meta.setAttribute("content", sha);
  }

  sync(scene: SceneId, player: PlayerState | null, zoneName: string | null): void {
    const inPlay = scene === "basin" || scene === "dungeon";
    this.root.hidden = !inPlay;
    this.selector.hidden = scene !== "selector";
    this.introHint.hidden = scene !== "intro";
    this.zone.textContent = zoneName ?? "";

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
  }

  className(classId: PlayerState["classId"]): string {
    return CLASS_KITS[classId].name;
  }
}

function required(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el;
}
