import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

const ARTIFACTS = "/opt/cursor/artifacts";

type DebugState = {
  scene: string;
  classId: string | null;
  form: string | null;
  zone: string | null;
  player: {
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    cryo: number;
    fire: number;
    alive: boolean;
    exoticId: string | null;
  } | null;
  abilities: Array<{ slot: number; id: string; name: string; cooldown: number; remaining: number }>;
  hazards: Array<{
    id: string;
    name: string;
    active: boolean;
    remaining: number;
    stacks: number;
  }>;
  boss: {
    name: string;
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    alive: boolean;
    screenX: number;
    screenY: number;
  } | null;
  portal: { x: number; y: number } | null;
  inventory: Array<{ id: string; name: string; rarity: string; classId: string | null; slot: string }>;
  equipped: { weapon: string | null; armor: string | null; exotic: string | null };
  loadoutOpen: boolean;
  deaths: number;
  lastDeathCause: string | null;
  errors: string[];
};

async function state(page: Page): Promise<DebugState> {
  return page.evaluate(() => (window as unknown as { __REVOLVER__: { getState: () => DebugState } }).__REVOLVER__.getState());
}

async function canvasBox(page: Page) {
  const box = await page.locator("#game").boundingBox();
  if (!box) throw new Error("canvas missing");
  return box;
}

async function aimAt(page: Page, screenX: number, screenY: number) {
  const box = await canvasBox(page);
  await page.mouse.move(box.x + (screenX / 320) * box.width, box.y + (screenY / 180) * box.height);
}

async function fireSlot(page: Page, slot: number, holdMs = 80) {
  await page.keyboard.down(`Digit${slot}`);
  await page.waitForTimeout(holdMs);
  await page.keyboard.up(`Digit${slot}`);
}

async function skipIntro(page: Page) {
  await page.goto("/?seed=fx04-gate2");
  await expect(page.getByTestId("game-canvas")).toBeVisible();
  const start = Date.now();
  while (Date.now() - start < 30_000) {
    const snap = await state(page);
    if (snap.scene === "selector") return;
    await page.keyboard.press("Space");
    await page.waitForTimeout(80);
  }
  await expect(page.getByTestId("operating-table")).toBeVisible({ timeout: 90_000 });
}

function attachErrorGuards(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

async function hudReading(page: Page) {
  return page.evaluate(() => {
    const hp = document.getElementById("hp-text")?.textContent ?? "";
    const slots = [1, 2, 3, 4, 5, 6].map((slot) => {
      const el = document.getElementById(`slot-${slot}`);
      return {
        name: el?.querySelector(".slot-name")?.textContent ?? "",
        remaining: Number(el?.dataset.remaining ?? "0"),
        cdText: el?.querySelector(".slot-cd-text")?.textContent ?? "",
        onCd: el?.classList.contains("on-cd") ?? false,
      };
    });
    const hazards = [...document.querySelectorAll("#hazard-status .hazard-badge")].map((el) => ({
      id: (el as HTMLElement).dataset.hazard ?? "",
      name: el.querySelector(".hazard-name")?.textContent ?? "",
      stacks: Number((el as HTMLElement).dataset.stacks ?? "0"),
      remaining: Number((el as HTMLElement).dataset.remaining ?? "0"),
    }));
    return {
      hp,
      slots,
      hazards,
      form: document.querySelector("[data-testid=form-indicator]")?.textContent ?? null,
      cryo: document.querySelector("[data-testid=cryo-value]")?.textContent ?? null,
      fire: document.querySelector("[data-testid=fire-value]")?.textContent ?? null,
      bossHidden: (document.getElementById("boss-bar") as HTMLElement | null)?.hidden ?? true,
      bossText: document.getElementById("boss-text")?.textContent ?? "",
      zone: document.getElementById("zone-label")?.textContent ?? "",
    };
  });
}

async function expectHudMatchesLive(page: Page) {
  const snap = await state(page);
  const hud = await hudReading(page);
  expect(snap.player).toBeTruthy();
  const hudHp = Number((hud.hp.split("/")[0] ?? "").trim());
  const hudMax = Number((hud.hp.split("/")[1] ?? "").trim());
  expect(hudMax).toBe(snap.player!.maxHp);
  expect(Math.abs(hudHp - Math.ceil(snap.player!.hp))).toBeLessThanOrEqual(1);
  expect(hud.slots).toHaveLength(6);
  for (const ability of snap.abilities) {
    const slot = hud.slots[ability.slot - 1]!;
    expect(slot.name).toBe(ability.name);
    expect(Math.abs(slot.remaining - ability.remaining)).toBeLessThanOrEqual(0.2);
    if (ability.remaining > 0.2) {
      expect(slot.onCd).toBe(true);
      expect(Number(slot.cdText)).toBeGreaterThan(0);
    }
  }
  if (snap.classId === "chassis-shifter") {
    expect(hud.form).toBe(
      snap.form === "combat"
        ? "BULWARK"
        : snap.form === "mantis"
          ? "MANTIS STALKER"
          : snap.form === "symbiont"
            ? "SYMBIONT POD"
            : "BASE CHASSIS",
    );
  } else {
    expect(Math.abs(Number(hud.cryo) - Math.round(snap.player!.cryo))).toBeLessThanOrEqual(1);
    expect(Math.abs(Number(hud.fire) - Math.round(snap.player!.fire))).toBeLessThanOrEqual(1);
  }
  const active = snap.hazards.filter((hazard) => hazard.active);
  expect(hud.hazards).toHaveLength(active.length);
  for (const hazard of active) {
    const badge = hud.hazards.find((entry) => entry.id === hazard.id);
    expect(badge?.name).toBe(hazard.name);
    expect(badge?.stacks).toBe(hazard.stacks);
    expect(badge?.remaining).toBeCloseTo(hazard.remaining, 0);
  }
  if (snap.scene === "dungeon" && snap.boss) {
    expect(hud.bossHidden).toBe(false);
    const bossHp = Number((hud.bossText.split("/")[0] ?? "").trim());
    const bossMax = Number((hud.bossText.split("/")[1] ?? "").trim());
    expect(bossMax).toBe(snap.boss.maxHp);
    expect(Math.abs(bossHp - Math.ceil(snap.boss.hp))).toBeLessThanOrEqual(1);
  }
}

async function equipSampleLoadout(page: Page) {
  await page.evaluate(() => {
    const api = (window as unknown as {
      __REVOLVER__: {
        sampleTenDrops: () => unknown;
        getState: () => DebugState;
        equipItem: (id: string) => boolean;
      };
    }).__REVOLVER__;
    api.sampleTenDrops();
    const snap = api.getState();
    const classId = snap.classId;
    for (const slot of ["weapon", "armor", "exotic"] as const) {
      const item = snap.inventory.find(
        (entry) => entry.slot === slot && (entry.classId === null || entry.classId === classId),
      );
      if (item) api.equipItem(item.id);
    }
  });
  await expect.poll(async () => (await state(page)).equipped.exotic).toBeTruthy();
  if ((await state(page)).loadoutOpen) await page.getByTestId("loadout-toggle").click();
  await expect(page.getByTestId("loadout-panel")).toBeHidden();
  return (await state(page)).equipped;
}

async function waitForRespawn(page: Page, deathsBefore: number, timeoutMs = 45_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const snap = await state(page);
    if (snap.deaths > deathsBefore && snap.scene === "basin" && snap.player?.alive) return snap;
    await page.waitForTimeout(120);
  }
  throw new Error("timed out waiting for Salvage Basin respawn");
}

async function assertCleanRespawn(page: Page, equipped: DebugState["equipped"]) {
  const snap = await state(page);
  expect(snap.scene).toBe("basin");
  expect(snap.zone).toBe("basin");
  await expect(page.getByTestId("zone-label")).toHaveText("Salvage Basin");
  expect(snap.player!.alive).toBe(true);
  expect(snap.player!.hp).toBe(snap.player!.maxHp);
  expect(snap.equipped).toEqual(equipped);
  expect(snap.player!.exoticId).toBeTruthy();
  expect(snap.hazards.every((hazard) => !hazard.active)).toBe(true);
  await expect(page.getByTestId("hud")).toBeVisible();
  await expectHudMatchesLive(page);

  const beforeMove = snap.player!;
  await page.keyboard.down("KeyD");
  await page.waitForTimeout(280);
  await page.keyboard.up("KeyD");
  const afterMove = await state(page);
  expect(afterMove.player!.x).not.toBe(beforeMove.x);
  await fireSlot(page, snap.classId === "chemist" ? 3 : 2, 90);
  await expect.poll(async () => (await state(page)).abilities.find((ability) => ability.slot === (snap.classId === "chemist" ? 3 : 2))!.remaining).toBeGreaterThan(0);

  await page.getByTestId("loadout-toggle").click();
  await expect(page.getByTestId("loadout-panel")).toBeVisible();
  if (equipped.exotic) await expect(page.getByTestId(`loot-${equipped.exotic}`)).toContainText("Unequip");
  if (equipped.armor) await expect(page.getByTestId(`loot-${equipped.armor}`)).toContainText("Unequip");
  if (equipped.weapon) await expect(page.getByTestId(`loot-${equipped.weapon}`)).toContainText("Unequip");
}

test.beforeAll(() => {
  mkdirSync(ARTIFACTS, { recursive: true });
});

for (const klass of [
  { id: "chassis-shifter", testId: "select-chassis-shifter", slug: "chassis" },
  { id: "chemist", testId: "select-chemist", slug: "chemist" },
] as const) {
  test(`FX-04 AC-7 ${klass.slug} HUD accuracy and clean respawn`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = attachErrorGuards(page);
    await skipIntro(page);
    await page.getByTestId(klass.testId).click();
    await expect.poll(async () => (await state(page)).scene).toBe("basin");
    expect((await state(page)).classId).toBe(klass.id);

    const equipped = await equipSampleLoadout(page);
    await expect(page.getByTestId("loadout-panel")).toBeHidden();

    await page.evaluate(() => {
      const api = (window as unknown as { __REVOLVER__: { applyHazard: (id: string) => void } }).__REVOLVER__;
      api.applyHazard("stagnant-runoff");
      api.applyHazard("spore-mist");
      api.applyHazard("rust-blight");
      api.applyHazard("sepsis-surge");
    });
    await fireSlot(page, klass.id === "chemist" ? 3 : 2, klass.id === "chemist" ? 90 : 90);
    if (klass.id === "chemist") {
      await page.keyboard.down("Digit1");
      await page.waitForTimeout(280);
      await page.keyboard.up("Digit1");
    } else {
      await fireSlot(page, 5, 90);
    }
    await page.waitForTimeout(200);
    await expect(page.getByTestId("hazard-spore-mist")).toBeVisible();
    await expect.poll(async () => (await state(page)).player!.hp).toBeLessThan((await state(page)).player!.maxHp);
    await expectHudMatchesLive(page);
    await page.screenshot({ path: `${ARTIFACTS}/ac7_hud_hazard_combat_${klass.slug}.png` });

    const spore = (await state(page)).hazards.find((hazard) => hazard.id === "spore-mist");
    expect(spore).toBeTruthy();
    await page.evaluate(() => {
      const api = (window as unknown as {
        __REVOLVER__: { getState: () => DebugState; teleport: (x: number, y: number) => void };
      }).__REVOLVER__;
      const mist = api.getState().hazards.find((hazard) => hazard.id === "spore-mist");
      if (!mist) throw new Error("spore mist missing");
      api.teleport(mist.x, mist.y);
    });
    const deathsBeforeHazard = (await state(page)).deaths;
    await waitForRespawn(page, deathsBeforeHazard, 50_000);
    expect((await state(page)).lastDeathCause).toBe("hazard");
    await assertCleanRespawn(page, equipped);
    await page.screenshot({ path: `${ARTIFACTS}/ac7_respawn_hazard_${klass.slug}.png` });
    if ((await state(page)).loadoutOpen) await page.getByTestId("loadout-toggle").click();

    await page.evaluate(() => {
      const snap = (window as unknown as { __REVOLVER__: { getState: () => DebugState; teleport: (x: number, y: number) => void } }).__REVOLVER__;
      const portal = snap.getState().portal;
      if (!portal) throw new Error("portal missing");
      snap.teleport(portal.x, portal.y);
    });
    await expect.poll(async () => (await state(page)).scene).toBe("dungeon");
    await expect(page.getByTestId("boss-bar")).toBeVisible();
    const bossBefore = (await state(page)).boss!;
    expect(bossBefore.hp).toBe(bossBefore.maxHp);

    const fightStart = Date.now();
    while (Date.now() - fightStart < 8_000) {
      const snap = await state(page);
      if (snap.boss && snap.boss.hp < snap.boss.maxHp) break;
      if (snap.boss) await aimAt(page, snap.boss.screenX, snap.boss.screenY);
      await fireSlot(page, 1, klass.id === "chemist" ? 220 : 90);
      if (klass.id === "chemist") await fireSlot(page, 2, 220);
    }
    await fireSlot(page, klass.id === "chemist" ? 3 : 2, 90);
    await page.waitForTimeout(80);
    const damagedBoss = (await state(page)).boss!;
    expect(damagedBoss.hp).toBeLessThan(damagedBoss.maxHp);
    await expectHudMatchesLive(page);
    await page.screenshot({ path: `${ARTIFACTS}/ac7_hud_boss_fight_${klass.slug}.png` });

    const deathsBeforeBoss = (await state(page)).deaths;
    const deathStart = Date.now();
    while (Date.now() - deathStart < 40_000) {
      const snap = await state(page);
      if (snap.deaths > deathsBeforeBoss) break;
      if (snap.boss) {
        await page.evaluate(() => {
          const api = (window as unknown as { __REVOLVER__: { getState: () => DebugState; teleport: (x: number, y: number) => void } }).__REVOLVER__;
          const live = api.getState();
          if (live.boss) api.teleport(live.boss.x + 6, live.boss.y + 6);
        });
      }
      await page.waitForTimeout(120);
    }
    await waitForRespawn(page, deathsBeforeBoss, 8_000);
    expect((await state(page)).lastDeathCause).toBe("boss");
    await assertCleanRespawn(page, equipped);
    await page.screenshot({ path: `${ARTIFACTS}/ac7_respawn_boss_${klass.slug}.png` });

    const version = await page.request.get("/version.json");
    const payload = (await version.json()) as { sha: string; gate: number; name: string };
    expect(payload.gate).toBe(1);
    expect(payload.name).toBe("Chamber-6");
    expect(payload.sha).toMatch(/^[0-9a-f]{7,40}$/i);
    const metaSha = await page.locator('meta[name="revolver-sha"]').getAttribute("content");
    expect(metaSha).toBe(payload.sha);

    expect(errors, errors.join("\n")).toEqual([]);
    expect((await state(page)).errors).toEqual([]);
  });
}
