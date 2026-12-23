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
    aimAngle: number;
    cryo: number;
    fire: number;
    kills: number;
    screenX: number;
    screenY: number;
  } | null;
  abilities: Array<{ slot: number; id: string; name: string }>;
  enemies: Array<{ id: number; x: number; y: number; hp: number; alive: boolean; screenX: number; screenY: number }>;
  portal: { x: number; y: number; screenX: number; screenY: number } | null;
  dungeonEntered: boolean;
  patrolKills: number;
  sha: string;
  errors: string[];
  selectorBanner: string[] | null;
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

async function walkToward(page: Page, tx: number, ty: number, timeoutMs = 12_000) {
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
      if (snap.scene === "dungeon") return;
      if (!snap.player) throw new Error("player missing");
      const dx = tx - snap.player.x;
      const dy = ty - snap.player.y;
      if (Math.hypot(dx, dy) < 10) return;
      const stuck = Math.hypot(dx, dy) > 12 && Math.abs(dx) + Math.abs(dy) > 0;
      await setKey("KeyD", dx > 4);
      await setKey("KeyA", dx < -4);
      await setKey("KeyS", dy > 4);
      await setKey("KeyW", dy < -4);
      await page.waitForTimeout(50);
      const after = await state(page);
      if (stuck && after.player && Math.hypot(after.player.x - snap.player.x, after.player.y - snap.player.y) < 0.4) {
        await setKey("KeyD", false);
        await setKey("KeyA", false);
        await setKey("KeyS", dy >= 0);
        await setKey("KeyW", dy < 0);
        await page.waitForTimeout(180);
      }
    }
    throw new Error(`timed out walking to ${tx},${ty}`);
  } finally {
    for (const key of held) await page.keyboard.up(key);
  }
}

async function fireSlot(page: Page, slot: number, holdMs = 80) {
  await page.keyboard.down(`Digit${slot}`);
  await page.waitForTimeout(holdMs);
  await page.keyboard.up(`Digit${slot}`);
}

async function killNearestPatrol(page: Page) {
  const start = Date.now();
  while (Date.now() - start < 25_000) {
    const snap = await state(page);
    if ((snap.patrolKills ?? 0) >= 1) return;
    const living = snap.enemies.filter((enemy) => enemy.alive);
    const target = living.sort((a, b) => {
      const pa = snap.player!;
      return Math.hypot(a.x - pa.x, a.y - pa.y) - Math.hypot(b.x - pa.x, b.y - pa.y);
    })[0];
    if (!target || !snap.player) throw new Error("no patrol target");
    if (Math.hypot(target.x - snap.player.x, target.y - snap.player.y) > 28) {
      await walkToward(page, target.x, target.y, 4_000).catch(() => undefined);
    }
    const latest = await state(page);
    const live = latest.enemies.find((enemy) => enemy.id === target.id && enemy.alive) ?? latest.enemies.find((enemy) => enemy.alive);
    if (!live) return;
    await aimAt(page, live.screenX, live.screenY);
    await fireSlot(page, 1, latest.classId === "chemist" ? 220 : 90);
    if (latest.classId === "chemist") await fireSlot(page, 2, 220);
    await page.waitForTimeout(40);
  }
  throw new Error("failed to kill a patrol enemy");
}

function attachErrorGuards(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

test.beforeAll(() => {
  mkdirSync(ARTIFACTS, { recursive: true });
});

test("FX-01 Chassis-Shifter Gate 1 loop", async ({ page }) => {
  const errors = attachErrorGuards(page);
  const bootAt = Date.now();
  await page.goto("/");
  await expect(page.getByTestId("game-canvas")).toBeVisible();

  await expect(page.getByTestId("operating-table")).toBeVisible({ timeout: 90_000 });
  const selectorSeconds = (Date.now() - bootAt) / 1000;
  expect(selectorSeconds).toBeLessThanOrEqual(90);
  await expect(page.getByTestId("clinic-banner")).toHaveCount(0);
  await expect(page.locator(".clinic-banner")).toHaveCount(0);
  await expect(page.getByTestId("operating-table")).not.toContainText("Clinic 9");
  await expect
    .poll(async () => ((await state(page)).selectorBanner ?? []).join(" "))
    .toMatch(/Clinic 9/i);
  await expect
    .poll(async () => ((await state(page)).selectorBanner ?? []).join(" "))
    .toContain("Dr. Iona Voss");
  await page.screenshot({ path: `${ARTIFACTS}/ac1_operating_table.png` });
  await page.screenshot({ path: `${ARTIFACTS}/clinic9_operating_table.png` });
  await page.screenshot({ path: `${ARTIFACTS}/gate1_clinic9_single_banner.png` });

  await page.getByTestId("select-chassis-shifter").click();
  await expect.poll(async () => (await state(page)).scene).toBe("basin");
  await expect(page.getByTestId("hud")).toBeVisible();
  expect((await state(page)).abilities).toHaveLength(6);

  const before = await state(page);
  await page.keyboard.down("KeyD");
  await page.waitForTimeout(350);
  await page.keyboard.up("KeyD");
  await page.keyboard.down("KeyS");
  await page.waitForTimeout(250);
  await page.keyboard.up("KeyS");
  const afterMove = await state(page);
  expect(afterMove.player!.x).not.toBe(before.player!.x);

  await aimAt(page, 40, 40);
  const aimA = (await state(page)).player!.aimAngle;
  await aimAt(page, 280, 140);
  await page.waitForTimeout(50);
  const aimB = (await state(page)).player!.aimAngle;
  expect(aimA).not.toBe(aimB);

  for (const slot of [1, 2, 3, 4, 6]) {
    await fireSlot(page, slot, 90);
    await page.waitForTimeout(80);
  }
  await fireSlot(page, 5, 90);
  await expect.poll(async () => (await state(page)).form).toBe("combat");
  await expect(page.getByTestId("form-indicator")).toHaveText("COMBAT FRAME");
  await page.screenshot({ path: `${ARTIFACTS}/ac2_chassis_shifter_combat_form.png` });

  for (const slot of [1, 2, 3, 4, 6]) {
    await fireSlot(page, slot, 90);
    await page.waitForTimeout(80);
  }

  const patrol = (await state(page)).enemies.find((enemy) => enemy.alive);
  expect(patrol).toBeTruthy();
  await walkToward(page, patrol!.x, patrol!.y + 36);
  const chassisLive = (await state(page)).enemies.find((enemy) => enemy.alive);
  expect(chassisLive).toBeTruthy();
  await aimAt(page, chassisLive!.screenX, chassisLive!.screenY);
  await page.screenshot({ path: `${ARTIFACTS}/ac3_chassis_patrol_combat.png` });
  await killNearestPatrol(page);
  expect((await state(page)).patrolKills).toBeGreaterThanOrEqual(1);
  await page.screenshot({ path: `${ARTIFACTS}/ac3_chassis_patrol_kill.png` });

  const portal = (await state(page)).portal;
  expect(portal).toBeTruthy();
  await walkToward(page, portal!.x, portal!.y, 16_000);
  await expect.poll(async () => (await state(page)).scene).toBe("dungeon");
  expect((await state(page)).dungeonEntered).toBe(true);
  await expect(page.getByTestId("zone-label")).toHaveText("Pump-House 04");
  await expect(page.getByTestId("zone-label")).toHaveCount(1);
  await page.screenshot({ path: `${ARTIFACTS}/ac3_chassis_dungeon_entry.png` });
  await page.screenshot({ path: `${ARTIFACTS}/gate1_salvage_vault_hud_sha.png` });

  const version = await page.request.get("/version.json");
  expect(version.ok()).toBeTruthy();
  const payload = (await version.json()) as { sha: string; name: string };
  expect(payload.name).toBe("Chamber-6");
  expect(payload.sha).toMatch(/^[0-9a-f]{7,40}$/i);
  await expect(page).toHaveTitle("Chamber-6");
  expect(payload.sha).not.toBe("unknown");
  const metaSha = await page.locator('meta[name="revolver-sha"]').getAttribute("content");
  expect(metaSha).toBe(payload.sha);
  await expect(page.getByTestId("sha-label")).toHaveText(`SHA ${payload.sha.slice(0, 12)}`);

  expect(errors, errors.join("\n")).toEqual([]);
  expect((await state(page)).errors).toEqual([]);
});

test("FX-02 Chemist Gate 1 loop", async ({ page }) => {
  const errors = attachErrorGuards(page);
  await page.goto("/");
  await expect(page.getByTestId("operating-table")).toBeVisible({ timeout: 90_000 });
  await page.getByTestId("select-chemist").click();
  await expect.poll(async () => (await state(page)).scene).toBe("basin");
  expect((await state(page)).classId).toBe("chemist");
  expect((await state(page)).abilities).toHaveLength(6);

  await page.keyboard.down("KeyA");
  await page.waitForTimeout(300);
  await page.keyboard.up("KeyA");
  await aimAt(page, 250, 50);
  await page.waitForTimeout(40);

  const tanksBefore = await state(page);
  await fireSlot(page, 1, 450);
  const afterCryo = await state(page);
  expect(afterCryo.player!.cryo).toBeLessThan(tanksBefore.player!.cryo);
  await fireSlot(page, 2, 450);
  const afterFire = await state(page);
  expect(afterFire.player!.fire).toBeLessThan(afterCryo.player!.fire + 8);
  await fireSlot(page, 3, 90);
  await fireSlot(page, 4, 90);
  await fireSlot(page, 5, 90);
  await fireSlot(page, 6, 90);
  await expect(page.getByTestId("dual-tanks")).toBeVisible();
  await page.screenshot({ path: `${ARTIFACTS}/ac2_chemist_dual_tanks.png` });

  const patrol = (await state(page)).enemies.find((enemy) => enemy.alive);
  expect(patrol).toBeTruthy();
  await walkToward(page, patrol!.x, patrol!.y + 36);
  const chemistLive = (await state(page)).enemies.find((enemy) => enemy.alive);
  expect(chemistLive).toBeTruthy();
  await aimAt(page, chemistLive!.screenX, chemistLive!.screenY);
  await page.screenshot({ path: `${ARTIFACTS}/ac3_chemist_patrol_combat.png` });
  await killNearestPatrol(page);
  expect((await state(page)).patrolKills).toBeGreaterThanOrEqual(1);
  await page.screenshot({ path: `${ARTIFACTS}/ac3_chemist_patrol_kill.png` });

  const portal = (await state(page)).portal;
  expect(portal).toBeTruthy();
  await walkToward(page, portal!.x, portal!.y, 16_000);
  await expect.poll(async () => (await state(page)).scene).toBe("dungeon");
  await page.screenshot({ path: `${ARTIFACTS}/ac3_chemist_dungeon_entry.png` });

  expect(errors, errors.join("\n")).toEqual([]);
  expect((await state(page)).errors).toEqual([]);
});
