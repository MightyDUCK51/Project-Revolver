import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

const ARTIFACTS = "/opt/cursor/artifacts";

type DebugState = {
  scene: string;
  introTitle: string;
  introCaption: string;
  comms: string | null;
  selectorBanner: string[] | null;
  player: { x: number; y: number } | null;
  enemies: Array<{ id: number; x: number; y: number; alive: boolean; screenX: number; screenY: number }>;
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

async function walkToward(page: Page, tx: number, ty: number, timeoutMs = 16_000) {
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
      if (!snap.player) throw new Error("player missing");
      const dx = tx - snap.player.x;
      const dy = ty - snap.player.y;
      if (Math.hypot(dx, dy) < 12) return;
      await setKey("KeyD", dx > 4);
      await setKey("KeyA", dx < -4);
      await setKey("KeyS", dy > 4);
      await setKey("KeyW", dy < -4);
      await page.waitForTimeout(50);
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

async function skipIntro(page: Page) {
  const start = Date.now();
  while (Date.now() - start < 30_000) {
    const snap = await state(page);
    if (snap.scene === "selector") return;
    await page.keyboard.press("Space");
    await page.waitForTimeout(80);
  }
  await expect(page.getByTestId("operating-table")).toBeVisible({ timeout: 90_000 });
}

async function killAllPatrol(page: Page) {
  const start = Date.now();
  while (Date.now() - start < 40_000) {
    const snap = await state(page);
    const living = snap.enemies.filter((enemy) => enemy.alive);
    if (living.length === 0) return;
    const target = living[0]!;
    if (snap.player && Math.hypot(target.x - snap.player.x, target.y - snap.player.y) > 28) {
      await walkToward(page, target.x, target.y + 20, 4_000).catch(() => undefined);
    }
    const latest = await state(page);
    const live = latest.enemies.find((enemy) => enemy.alive);
    if (!live) return;
    await aimAt(page, live.screenX, live.screenY);
    await fireSlot(page, 1, 90);
    await page.waitForTimeout(40);
  }
  throw new Error("failed to clear the basin patrol");
}

test.beforeAll(() => {
  mkdirSync(ARTIFACTS, { recursive: true });
});

test("Chamber-6 title and revised story lines", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  await page.goto("/");
  await expect(page).toHaveTitle("Chamber-6");
  await expect(page.getByTestId("game-canvas")).toBeVisible();
  await expect.poll(async () => (await state(page)).introTitle).toBe("CHAMBER-6");
  await page.screenshot({ path: `${ARTIFACTS}/chamber6_title.png` });

  await expect
    .poll(async () => (await state(page)).introCaption)
    .toBe("Blood-readout's flat. Tag 'em Chamber-6. Leave 'em for the scrap sweep.");
  await page.screenshot({ path: `${ARTIFACTS}/story_enforcer_intro.png` });

  const clinicStart = Date.now();
  while (Date.now() - clinicStart < 30_000) {
    const snap = await state(page);
    if (snap.introCaption === "Dr. Iona Voss opens the graft compatibility terminal.") break;
    if (snap.scene === "selector") break;
    await page.keyboard.press("Space");
    await page.waitForTimeout(80);
  }
  await expect
    .poll(async () => (await state(page)).introCaption)
    .toBe("Dr. Iona Voss opens the graft compatibility terminal.");
  await page.screenshot({ path: `${ARTIFACTS}/story_voss_intro.png` });

  await skipIntro(page);
  await expect(page.getByTestId("clinic-banner")).toHaveCount(0);
  await expect(page.locator(".clinic-banner")).toHaveCount(0);
  await expect(page.getByTestId("operating-table")).not.toContainText("Clinic 9");
  await expect
    .poll(async () => ((await state(page)).selectorBanner ?? []).join(" "))
    .toContain("Dr. Iona Voss");
  await page.screenshot({ path: `${ARTIFACTS}/story_voss_selector.png` });
  await page.getByTestId("select-chassis-shifter").click();
  await expect.poll(async () => (await state(page)).scene).toBe("basin");
  await expect.poll(async () => (await state(page)).comms ?? "").toContain("Dr. Iona Voss");
  await expect(page.getByTestId("comms-line")).toContainText("Dr. Iona Voss: Rig radio: Dead Water, Live Wire.");
  await page.screenshot({ path: `${ARTIFACTS}/story_voss_basin_comms.png` });

  const patrol = (await state(page)).enemies.find((enemy) => enemy.alive);
  expect(patrol).toBeTruthy();
  await walkToward(page, patrol!.x, patrol!.y + 28);
  await expect(page.getByTestId("comms-line")).toContainText(
    "Clinic 9's still drawing power off the dead grid. Command wants the surgeon bagged and the scrap recovered.",
  );
  await page.screenshot({ path: `${ARTIFACTS}/story_patrol_overheard.png` });

  await killAllPatrol(page);
  await expect(page.getByTestId("comms-line")).toContainText(
    "Hold everything—your pre-war ID is on this chip. Stamped 'CHAMBER-6: VIABLE.' Revolver calls that a dead body. Don't ask me why I know otherwise.",
  );
  await page.screenshot({ path: `${ARTIFACTS}/story_voss_after_patrol.png` });

  expect(errors, errors.join("\n")).toEqual([]);
});
