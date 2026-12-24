import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

const ARTIFACTS = "/opt/cursor/artifacts";

type DebugState = {
  scene: string;
  selectorBanner: string[] | null;
  pointer: { x: number; y: number };
  pixelScale: number;
  player: { x: number; y: number; aimAngle: number; screenX: number; screenY: number } | null;
  errors: string[];
};

async function state(page: Page): Promise<DebugState> {
  return page.evaluate(() => (window as unknown as { __REVOLVER__: { getState: () => DebugState } }).__REVOLVER__.getState());
}

async function skipIntro(page: Page) {
  await page.goto("/");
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

async function canvasMetrics(page: Page) {
  return page.evaluate(() => {
    const canvas = document.getElementById("game");
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("canvas missing");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d context missing");
    const rect = canvas.getBoundingClientRect();
    const style = getComputedStyle(canvas);
    return {
      width: canvas.width,
      height: canvas.height,
      rectWidth: rect.width,
      rectHeight: rect.height,
      imageSmoothingEnabled: ctx.imageSmoothingEnabled,
      imageRendering: style.imageRendering,
      cssWidth: style.width,
      cssHeight: style.height,
    };
  });
}

async function expectLockedPixelGrid(page: Page) {
  const metrics = await canvasMetrics(page);
  expect(metrics.width).toBe(320);
  expect(metrics.height).toBe(180);
  expect(Number.isInteger(metrics.rectWidth)).toBe(true);
  expect(Number.isInteger(metrics.rectHeight)).toBe(true);
  expect(metrics.rectWidth % 320).toBe(0);
  expect(metrics.rectHeight % 180).toBe(0);
  expect(metrics.rectWidth / 320).toBe(metrics.rectHeight / 180);
  expect(metrics.rectWidth / 320).toBeGreaterThanOrEqual(1);
  expect(metrics.imageSmoothingEnabled).toBe(false);
  expect(["pixelated", "crisp-edges", "-moz-crisp-edges"]).toContain(metrics.imageRendering);
  expect(metrics.cssWidth).toBe(`${metrics.rectWidth}px`);
  expect(metrics.cssHeight).toBe(`${metrics.rectHeight}px`);
}

test.beforeAll(() => {
  mkdirSync(ARTIFACTS, { recursive: true });
});

test("AC-1 class selector shows one in-canvas Clinic 9 banner naming Dr. Iona Voss", async ({ page }) => {
  const errors = attachErrorGuards(page);
  await skipIntro(page);
  await expect(page.getByTestId("operating-table")).toBeVisible();
  await expect(page.getByTestId("clinic-banner")).toHaveCount(0);
  await expect(page.locator(".clinic-banner")).toHaveCount(0);
  await expect(page.locator("#selector")).not.toContainText("Clinic 9");
  await expect(page.locator("body")).not.toContainText("CLINIC 9 // GRAFT COMPATIBILITY TERMINAL");
  const banner = ((await state(page)).selectorBanner ?? []).join(" ");
  expect(banner).toMatch(/Clinic 9/i);
  expect(banner).toContain("Dr. Iona Voss");
  await expect(page.getByTestId("select-chassis-shifter")).toBeVisible();
  await expect(page.getByTestId("select-chemist")).toBeVisible();
  await page.screenshot({ path: `${ARTIFACTS}/gate1_clinic9_single_banner.png` });
  expect(errors, errors.join("\n")).toEqual([]);
});

for (const viewport of [
  { width: 1280, height: 720, slug: "1280x720" },
  { width: 1366, height: 768, slug: "1366x768" },
  { width: 1280, height: 800, slug: "1280x800" },
] as const) {
  test(`AC-2 locked integer pixel grid at ${viewport.slug}`, async ({ page }) => {
    const errors = attachErrorGuards(page);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await skipIntro(page);
    await expectLockedPixelGrid(page);

    await page.getByTestId("select-chassis-shifter").click();
    await expect.poll(async () => (await state(page)).scene).toBe("basin");
    await expectLockedPixelGrid(page);

    const box = await page.locator("#game").boundingBox();
    if (!box) throw new Error("canvas missing");
    const targetX = 80;
    const targetY = 40;
    await page.mouse.move(box.x + (targetX / 320) * box.width, box.y + (targetY / 180) * box.height);
    await expect.poll(async () => (await state(page)).pointer.x).toBeGreaterThan(targetX - 1.5);
    const pointer = (await state(page)).pointer;
    expect(Math.abs(pointer.x - targetX)).toBeLessThan(1.5);
    expect(Math.abs(pointer.y - targetY)).toBeLessThan(1.5);

    await expect
      .poll(async () => {
        const snap = await state(page);
        if (!snap.player) return Number.POSITIVE_INFINITY;
        const expected = Math.atan2(targetY - snap.player.screenY, targetX - snap.player.screenX);
        let delta = snap.player.aimAngle - expected;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        return Math.abs(delta);
      })
      .toBeLessThan(0.08);

    if (viewport.slug === "1280x720") {
      await page.screenshot({ path: `${ARTIFACTS}/gate1_salvage_basin_integer_canvas.png` });
    }
    expect(errors, errors.join("\n")).toEqual([]);
    expect((await state(page)).errors).toEqual([]);
  });
}

test("version.json reports Chamber-6 cut 2026-12-23b gate 1", async ({ page }) => {
  const errors = attachErrorGuards(page);
  await page.goto("/");
  const version = await page.request.get("/version.json");
  expect(version.ok()).toBeTruthy();
  const payload = (await version.json()) as { sha: string; name: string; cut: string; gate: number };
  expect(payload.name).toBe("Chamber-6");
  expect(payload.cut).toBe("2026-12-23b");
  expect(payload.gate).toBe(1);
  expect(payload.sha).toMatch(/^[0-9a-f]{7,40}$/i);
  expect(payload.sha).not.toBe("unknown");
  const metaSha = await page.locator('meta[name="revolver-sha"]').getAttribute("content");
  expect(metaSha).toBe(payload.sha);
  const metaCut = await page.locator('meta[name="revolver-cut"]').getAttribute("content");
  expect(metaCut).toBe("2026-12-23b");
  expect(errors, errors.join("\n")).toEqual([]);
});
