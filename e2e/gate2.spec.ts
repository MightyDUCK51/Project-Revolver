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
    kills: number;
    screenX: number;
    screenY: number;
    damageMul: number;
    moveMul: number;
    takenMul: number;
    cooldownRate: number;
    exoticId: string | null;
    exoticProcs: number;
    projectileCount: number;
  } | null;
  abilities: Array<{ slot: number; id: string; name: string }>;
  enemies: Array<{ id: number; x: number; y: number; hp: number; alive: boolean; screenX: number; screenY: number }>;
  portal: { x: number; y: number; screenX: number; screenY: number } | null;
  dungeonEntered: boolean;
  patrolKills: number;
  sha: string;
  errors: string[];
  hazards: Array<{
    id: string;
    name: string;
    x: number;
    y: number;
    active: boolean;
    remaining: number;
    stacks: number;
    screenX: number;
    screenY: number;
  }>;
  decon: { x: number; y: number; screenX: number; screenY: number } | null;
  boss: {
    name: string;
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    alive: boolean;
    screenX: number;
    screenY: number;
    telegraph: { kind: string; remaining: number; x: number; y: number; x2: number; y2: number } | null;
  } | null;
  lootDrops: Array<{ id: string; collected: boolean; rarity: string; name: string; x: number; y: number }>;
  inventory: Array<{ id: string; name: string; rarity: string; perks: Array<{ id: string }>; classId: string | null }>;
  equipped: { weapon: string | null; armor: string | null; exotic: string | null };
  loadoutOpen: boolean;
  lootToast: string | null;
  bossKills: number;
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

async function walkToward(page: Page, tx: number, ty: number, timeoutMs = 18_000, arriveScene?: string) {
  const start = Date.now();
  const held = new Set<string>();
  const setKey = async (key: string, down: boolean) => {
    if (down && !held.has(key)) {
      await page.keyboard.down(key);
      held.add(key);
    } else if (!down && held.has(key)) {
      await page.keyboard.up(key);
      held.delete(key);
    }
  };

  try {
    while (Date.now() - start < timeoutMs) {
      const snap = await state(page);
      if (arriveScene && snap.scene === arriveScene) return;
      if (!snap.player) throw new Error("player missing");
      const dx = tx - snap.player.x;
      const dy = ty - snap.player.y;
      if (Math.hypot(dx, dy) < 12) return;
      await setKey("KeyD", dx > 4);
      await setKey("KeyA", dx < -4);
      await setKey("KeyS", dy > 4);
      await setKey("KeyW", dy < -4);
      await page.waitForTimeout(50);
      const after = await state(page);
      if (arriveScene && after.scene === arriveScene) return;
      if (after.player && Math.hypot(after.player.x - snap.player.x, after.player.y - snap.player.y) < 0.4) {
        await setKey("KeyD", false);
        await setKey("KeyA", false);
        await setKey("KeyS", dy >= 0);
        await setKey("KeyW", dy < 0);
        await page.waitForTimeout(180);
        await setKey("KeyS", false);
        await setKey("KeyW", false);
        await setKey("KeyD", dx >= 0);
        await setKey("KeyA", dx < 0);
        await page.waitForTimeout(180);
      }
    }
    throw new Error(`timed out walking to ${tx},${ty}`);
  } finally {
    for (const key of held) await page.keyboard.up(key);
  }
}

async function walkPortal(page: Page) {
  const portal = (await state(page)).portal;
  if (!portal) throw new Error("portal missing");
  const targetScene = (await state(page)).scene === "basin" ? "dungeon" : "basin";
  await walkToward(page, portal.x, portal.y, 20_000, targetScene);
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

async function burstMove(page: Page, dx: number, dy: number, holdMs = 280) {
  const keys: string[] = [];
  if (dx > 4) keys.push("KeyD");
  if (dx < -4) keys.push("KeyA");
  if (dy > 4) keys.push("KeyS");
  if (dy < -4) keys.push("KeyW");
  for (const key of keys) await page.keyboard.down(key);
  await page.waitForTimeout(holdMs);
  for (const key of keys) await page.keyboard.up(key);
}

async function killBoss(page: Page) {
  const start = Date.now();
  while (Date.now() - start < 120_000) {
    let snap = await state(page);
    if (snap.boss && !snap.boss.alive) return;
    if (snap.scene === "basin") {
      await page.evaluate(() => {
        const api = (window as unknown as { __REVOLVER__: { getState: () => DebugState; teleport: (x: number, y: number) => void } }).__REVOLVER__;
        const portal = api.getState().portal;
        if (!portal) throw new Error("portal missing");
        api.teleport(portal.x, portal.y);
      });
      await expect.poll(async () => (await state(page)).scene).toBe("dungeon");
      continue;
    }
    if (!snap.boss || !snap.player) throw new Error("boss missing");

    if (snap.boss.telegraph) {
      const tel = snap.boss.telegraph;
      if (tel.kind === "charge") {
        await burstMove(page, -(tel.y2 - tel.y), tel.x2 - tel.x, 420);
      } else {
        await burstMove(page, snap.player.x - tel.x + 18, snap.player.y - tel.y + 18, 420);
      }
    }

    snap = await state(page);
    if (snap.boss && !snap.boss.alive) return;
    if (snap.scene === "basin") continue;
    if (!snap.boss || !snap.player) throw new Error("boss missing");

    if (snap.classId === "chassis-shifter") {
      if (snap.form !== "combat") await fireSlot(page, 5, 80);
      if (snap.player.hp < snap.player.maxHp - 18) await fireSlot(page, 4, 80);
    }
    if (Math.hypot(snap.boss.x - snap.player.x, snap.boss.y - snap.player.y) > 28) {
      await walkToward(page, snap.boss.x, snap.boss.y + 16, 2_000).catch(() => undefined);
    }
    const latest = await state(page);
    if (latest.scene === "basin") continue;
    if (!latest.boss?.alive) return;
    if (!latest.boss || !latest.player) throw new Error("boss missing");
    await aimAt(page, latest.boss.screenX, latest.boss.screenY);
    if (latest.classId === "chemist") {
      await page.keyboard.down("Digit1");
      await page.keyboard.down("Digit2");
      await page.waitForTimeout(280);
      await page.keyboard.up("Digit1");
      await page.keyboard.up("Digit2");
    } else {
      await fireSlot(page, 1, 90);
    }
    await page.waitForTimeout(20);
  }
  throw new Error("failed to kill the vault boss");
}

test.beforeAll(() => {
  mkdirSync(ARTIFACTS, { recursive: true });
});

test("FX-03 Salvage Basin hazards apply, show HUD, and cleanse", async ({ page }) => {
  const errors = attachErrorGuards(page);
  await skipIntro(page);
  await page.getByTestId("select-chassis-shifter").click();
  await expect.poll(async () => (await state(page)).scene).toBe("basin");

  const names = ["Stagnant Runoff", "Spore Mist", "Rust-Blight", "Sepsis Surge"];
  const ids = ["stagnant-runoff", "spore-mist", "rust-blight", "sepsis-surge"];

  for (let i = 0; i < ids.length; i += 1) {
    const hazard = (await state(page)).hazards.find((entry) => entry.id === ids[i]);
    expect(hazard?.name).toBe(names[i]);
    const snap = await state(page);
    await walkToward(page, snap.player!.x, hazard!.y, 12_000);
    await walkToward(page, hazard!.x, hazard!.y, 16_000);
    await expect.poll(async () => (await state(page)).hazards.find((entry) => entry.id === ids[i])?.active).toBe(true);
    await expect(page.getByTestId(`hazard-${ids[i]}`)).toBeVisible();
    await expect(page.getByTestId(`hazard-${ids[i]}`)).toContainText(names[i]!);
    await page.evaluate(() => {
      (window as unknown as { __REVOLVER__: { clearHazards: () => void } }).__REVOLVER__.clearHazards();
    });
  }

  await page.evaluate(() => {
    const api = (window as unknown as { __REVOLVER__: { applyHazard: (id: string) => void } }).__REVOLVER__;
    api.applyHazard("stagnant-runoff");
    api.applyHazard("spore-mist");
    api.applyHazard("rust-blight");
    api.applyHazard("sepsis-surge");
  });
  const afflicted = await state(page);
  expect(afflicted.hazards.filter((hazard) => hazard.active)).toHaveLength(4);
  expect(afflicted.player!.moveMul).toBeLessThan(1);
  expect(afflicted.player!.damageMul).toBeLessThan(1);
  expect(afflicted.player!.takenMul).toBeGreaterThan(1);
  expect(afflicted.player!.cooldownRate).toBeLessThan(1);
  await expect(page.getByTestId("hazard-stagnant-runoff")).toBeVisible();
  await expect(page.getByTestId("hazard-spore-mist")).toBeVisible();
  await expect(page.getByTestId("hazard-rust-blight")).toBeVisible();
  await expect(page.getByTestId("hazard-sepsis-surge")).toBeVisible();
  await page.screenshot({ path: `${ARTIFACTS}/ac4_hazards_hud.png` });

  const runoff = afflicted.hazards.find((hazard) => hazard.id === "stagnant-runoff")!;
  await walkToward(page, runoff.x, runoff.y);
  await expect.poll(async () => (await state(page)).player!.moveMul).toBeLessThan(1);

  const decon = (await state(page)).decon;
  expect(decon).toBeTruthy();
  await walkToward(page, decon!.x, decon!.y);
  await page.waitForTimeout(500);
  await expect.poll(async () => (await state(page)).hazards.every((hazard) => !hazard.active)).toBe(true);
  const cleaned = await state(page);
  expect(cleaned.player!.moveMul).toBe(1);
  expect(cleaned.player!.damageMul).toBe(1);
  expect(cleaned.player!.takenMul).toBe(1);
  expect(cleaned.player!.cooldownRate).toBe(1);
  await expect(page.getByTestId("hazard-status")).toBeHidden();

  expect(errors, errors.join("\n")).toEqual([]);
  expect((await state(page)).errors).toEqual([]);
});

test("FX-04 boss, loot, loadout, and exotic combat", async ({ page }) => {
  const errors = attachErrorGuards(page);
  await skipIntro(page);
  await page.getByTestId("select-chassis-shifter").click();
  await expect.poll(async () => (await state(page)).scene).toBe("basin");

  await walkPortal(page);
  await expect.poll(async () => (await state(page)).scene).toBe("dungeon");
  await expect(page.getByTestId("boss-bar")).toBeVisible();
  await expect(page.getByTestId("zone-label")).toHaveText("Pump-House 04");
  await expect(page.getByTestId("boss-name")).toHaveText("Foreman Vex, the Valve-Keep");
  await expect(page.getByTestId("comms-line")).toContainText(
    "Unscheduled trespass in Pump-House 04. Chamber-6 graft? That's scrap walking. Clock in—you're late for processing.",
  );
  await page.screenshot({ path: `${ARTIFACTS}/foreman_vex_pump_house_04.png` });
  await page.screenshot({ path: `${ARTIFACTS}/story_vex_intro.png` });
  expect((await state(page)).boss!.hp).toBe((await state(page)).boss!.maxHp);

  const telegraphStart = Date.now();
  while (Date.now() - telegraphStart < 8_000) {
    const snap = await state(page);
    if (snap.boss?.telegraph) break;
    await page.waitForTimeout(80);
  }
  expect((await state(page)).boss?.telegraph).toBeTruthy();
  await page.screenshot({ path: `${ARTIFACTS}/ac5_boss_telegraph.png` });

  await killBoss(page);
  expect((await state(page)).boss!.hp).toBe(0);
  await expect.poll(async () => (await state(page)).lootDrops.length).toBeGreaterThan(0);
  const drop = (await state(page)).lootDrops.find((entry) => !entry.collected);
  expect(drop).toBeTruthy();
  await page.evaluate((pos) => {
    (window as unknown as { __REVOLVER__: { teleport: (x: number, y: number) => void } }).__REVOLVER__.teleport(pos.x, pos.y);
  }, drop!);
  await expect.poll(async () => (await state(page)).inventory.length).toBeGreaterThan(0);
  await expect(page.getByTestId("loot-toast")).toBeVisible();

  await page.getByTestId("reset-boss").click();
  await expect.poll(async () => (await state(page)).boss!.hp).toBe((await state(page)).boss!.maxHp);
  expect((await state(page)).boss!.alive).toBe(true);
  await page.screenshot({ path: `${ARTIFACTS}/ac5_boss_kill_reset.png` });

  await walkPortal(page);
  await expect.poll(async () => (await state(page)).scene).toBe("basin");
  await walkPortal(page);
  await expect.poll(async () => (await state(page)).scene).toBe("dungeon");
  expect((await state(page)).boss!.hp).toBe((await state(page)).boss!.maxHp);
  expect((await state(page)).boss!.alive).toBe(true);

  await page.evaluate(() => {
    (window as unknown as { __REVOLVER__: { sampleTenDrops: () => unknown } }).__REVOLVER__.sampleTenDrops();
  });
  await expect(page.getByTestId("loadout-panel")).toBeVisible();
  const sampled = await state(page);
  const rarities = new Set(sampled.inventory.map((item) => item.rarity));
  expect(rarities.has("rare")).toBe(true);
  expect(rarities.has("legendary")).toBe(true);
  expect(rarities.has("prototype-exotic")).toBe(true);
  const legendaryPerks = sampled.inventory
    .filter((item) => item.rarity === "legendary")
    .map((item) => item.perks.map((perk) => perk.id).sort().join("+"));
  expect(new Set(legendaryPerks).size).toBeGreaterThanOrEqual(2);

  const exotic = sampled.inventory.find((item) => item.rarity === "prototype-exotic");
  expect(exotic).toBeTruthy();
  await page.evaluate((id) => {
    (window as unknown as { __REVOLVER__: { equipItem: (itemId: string) => boolean } }).__REVOLVER__.equipItem(id);
  }, exotic!.id);
  await expect.poll(async () => (await state(page)).player!.exoticId).toBe("exotic-sixth-chamber");
  await expect(page.getByTestId("loadout-panel")).toContainText("prototype Exotic");
  await expect(page.getByTestId("loadout-panel")).toContainText("legendary");
  const before = (await state(page)).player!.exoticProcs;
  if ((await state(page)).scene === "dungeon") {
    await page.evaluate(() => {
      const api = (window as unknown as { __REVOLVER__: { getState: () => DebugState; teleport: (x: number, y: number) => void } }).__REVOLVER__;
      const exit = api.getState().portal;
      if (exit) api.teleport(exit.x, exit.y);
    });
    await expect.poll(async () => (await state(page)).scene).toBe("basin");
  }
  await page.keyboard.up("Digit1");
  for (let i = 0; i < 12; i += 1) {
    if ((await state(page)).player!.exoticProcs > before) break;
    await fireSlot(page, 1, 90);
    await page.waitForTimeout(320);
  }
  await expect.poll(async () => (await state(page)).player!.exoticProcs).toBeGreaterThan(before);
  await fireSlot(page, 1, 90);
  await expect(page.getByTestId("exotic-banner")).toBeVisible();
  await expect(page.getByTestId("loadout-panel")).toContainText("The Sixth Chamber");
  await expect(page.getByTestId("loadout-panel")).toContainText("Dead Water Cycling");
  await expect(page.getByTestId("loadout-panel")).toContainText("rare");
  await expect(page.getByTestId("loadout-panel")).toContainText("legendary");
  await page.screenshot({ path: `${ARTIFACTS}/ac6_loadout_exotic_combat.png` });

  const version = await page.request.get("/version.json");
  const payload = (await version.json()) as { sha: string; gate: number; name: string };
  expect(payload.gate).toBe(2);
  expect(payload.name).toBe("Chamber-6");
  expect(payload.sha).toMatch(/^[0-9a-f]{7,40}$/i);

  expect(errors, errors.join("\n")).toEqual([]);
  expect((await state(page)).errors).toEqual([]);
});

test("FX-04 Chemist can kill Foreman Vex, the Valve-Keep", async ({ page }) => {
  const errors = attachErrorGuards(page);
  await skipIntro(page);
  await page.getByTestId("select-chemist").click();
  await expect.poll(async () => (await state(page)).scene).toBe("basin");
  await walkPortal(page);
  await expect.poll(async () => (await state(page)).scene).toBe("dungeon");
  await killBoss(page);
  expect((await state(page)).boss!.alive).toBe(false);
  expect((await state(page)).boss!.hp).toBe(0);
  expect(errors, errors.join("\n")).toEqual([]);
});
