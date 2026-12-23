import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ARTIFACTS = "/opt/cursor/artifacts";
const PALETTE = readFileSync(join(process.cwd(), "public/assets/palette.hex"), "utf8")
  .split(/\s+/)
  .map((entry) => entry.trim().replace("#", "").toUpperCase())
  .filter(Boolean);

type DebugState = {
  scene: string;
  classId: string | null;
  form: string | null;
  selectorBanner: string[] | null;
  player: { x: number; y: number; screenX: number; screenY: number } | null;
  portal: { x: number; y: number } | null;
  hazards: Array<{ id: string; x: number; y: number; radius: number; active: boolean }>;
  errors: string[];
  visual: {
    assetsReady: boolean;
    paletteSize: number;
    playerSprite: {
      path: string;
      anim: string;
      facing: string;
      frame: number;
      width: number;
      height: number;
      pivotX: number;
      pivotY: number;
      mirrored: boolean;
      pivotScreenX: number;
      pivotScreenY: number;
    } | null;
    bossSprite: {
      path: string;
      anim: string;
      facing: string;
      width: number;
      height: number;
      pivotX: number;
      pivotY: number;
      mirrored: boolean;
    } | null;
    tiles: Array<{ atlas: string; name: string; sx: number; sy: number }>;
    collision: {
      wallCount: number;
      portal: { x: number; y: number } | null;
      exit: { x: number; y: number } | null;
      hazards: Array<{ id: string; x: number; y: number; radius: number }>;
    } | null;
    catalog: {
      chemist: Record<string, string[]>;
    };
  };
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

async function canvasOffPalette(page: Page) {
  return page.evaluate((palette) => {
    const canvas = document.getElementById("game");
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("canvas missing");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d context missing");
    const allowed = new Set(palette);
    const data = ctx.getImageData(0, 0, 320, 180).data;
    let opaque = 0;
    let off = 0;
    const samples: string[] = [];
    for (let i = 0; i < data.length; i += 4) {
      if ((data[i + 3] ?? 0) === 0) continue;
      opaque += 1;
      const hex = [data[i], data[i + 1], data[i + 2]]
        .map((value) => (value ?? 0).toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase();
      if (!allowed.has(hex)) {
        off += 1;
        if (samples.length < 6) samples.push(`#${hex}`);
      }
    }
    return { opaque, off, samples, width: canvas.width, height: canvas.height };
  }, PALETTE);
}

async function imageBytes(page: Page, path: string) {
  return page.evaluate(async (src) => {
    const response = await fetch(src);
    const buffer = await response.arrayBuffer();
    return Array.from(new Uint8Array(buffer));
  }, path);
}

test.beforeAll(() => {
  mkdirSync(ARTIFACTS, { recursive: true });
});

test("AC-3 sampled canvas frames stay inside the locked 39-color palette", async ({ page }) => {
  const errors = attachErrorGuards(page);
  expect(PALETTE).toHaveLength(39);
  await skipIntro(page);
  await expect.poll(async () => (await state(page)).visual.assetsReady).toBe(true);
  const selector = await canvasOffPalette(page);
  expect(selector.width).toBe(320);
  expect(selector.height).toBe(180);
  expect(selector.opaque).toBeGreaterThan(1000);
  expect(selector.off, selector.samples.join(",")).toBe(0);
  const banner = ((await state(page)).selectorBanner ?? []).join(" ");
  expect(banner).toContain("Dr. Iona Voss");
  await page.screenshot({ path: `${ARTIFACTS}/gate2_selector_palette.png` });

  await page.getByTestId("select-chemist").click();
  await expect.poll(async () => (await state(page)).scene).toBe("basin");
  await page.evaluate(() => {
    (window as unknown as { __REVOLVER__: { applyHazard: (id: string) => void } }).__REVOLVER__.applyHazard("spore-mist");
  });
  await expect.poll(async () => (await state(page)).hazards.find((hazard) => hazard.id === "spore-mist")?.active).toBe(true);
  const basin = await canvasOffPalette(page);
  expect(basin.off, basin.samples.join(",")).toBe(0);
  await page.screenshot({ path: `${ARTIFACTS}/gate2_salvage_basin_chemist.png` });

  await page.evaluate(() => {
    const api = (window as unknown as { __REVOLVER__: { getState: () => DebugState; teleport: (x: number, y: number) => void } }).__REVOLVER__;
    const portal = api.getState().portal;
    if (!portal) throw new Error("portal missing");
    api.teleport(portal.x, portal.y);
  });
  await expect.poll(async () => (await state(page)).scene).toBe("dungeon");
  const dungeon = await canvasOffPalette(page);
  expect(dungeon.off, dungeon.samples.join(",")).toBe(0);
  await page.screenshot({ path: `${ARTIFACTS}/gate2_pumphouse_vex.png` });

  expect(errors, errors.join("\n")).toEqual([]);
  expect((await state(page)).errors).toEqual([]);
});

test("AC-4 Chemist cleaned sprites use dedicated east/west frames", async ({ page }) => {
  const errors = attachErrorGuards(page);
  await skipIntro(page);
  await page.getByTestId("select-chemist").click();
  await expect.poll(async () => (await state(page)).scene).toBe("basin");
  await expect.poll(async () => (await state(page)).visual.playerSprite?.path ?? "").toContain("chemist_");

  const catalog = (await state(page)).visual.catalog.chemist;
  expect(catalog.idle).toHaveLength(4);
  expect(catalog.walk).toHaveLength(28);
  expect(catalog.death).toHaveLength(28);
  expect(catalog.cast_cryo).toHaveLength(20);
  expect(catalog.cast_thermite).toHaveLength(20);
  expect(catalog.walk?.some((path) => path.includes("chemist_idle_w_01"))).toBe(true);
  expect(catalog.walk?.some((path) => path.includes("chemist_walk_w_"))).toBe(false);

  const east = await imageBytes(page, "./assets/sprites/chemist/idle/chemist_idle_e_01.png");
  const west = await imageBytes(page, "./assets/sprites/chemist/idle/chemist_idle_w_01.png");
  expect(east.join(",")).not.toBe(west.join(","));
  const cryoE = await imageBytes(page, "./assets/sprites/chemist/casts/chemist_cast_cryo_e_03.png");
  const cryoW = await imageBytes(page, "./assets/sprites/chemist/casts/chemist_cast_cryo_w_03.png");
  expect(cryoE.join(",")).not.toBe(cryoW.join(","));

  await page.keyboard.down("KeyD");
  await page.waitForTimeout(250);
  await expect.poll(async () => (await state(page)).visual.playerSprite?.facing).toBe("e");
  await expect.poll(async () => (await state(page)).visual.playerSprite?.anim).toBe("walk");
  expect((await state(page)).visual.playerSprite?.path).toContain("chemist_walk_e_");
  expect((await state(page)).visual.playerSprite?.mirrored).toBe(false);
  await page.keyboard.up("KeyD");

  await page.keyboard.down("KeyA");
  await page.waitForTimeout(250);
  await expect.poll(async () => (await state(page)).visual.playerSprite?.facing).toBe("w");
  expect((await state(page)).visual.playerSprite?.path).toContain("chemist_idle_w_01");
  expect((await state(page)).visual.playerSprite?.anim).toBe("idle");
  await page.keyboard.up("KeyA");

  await page.keyboard.down("Digit1");
  await expect.poll(async () => (await state(page)).visual.playerSprite?.anim).toBe("cast_cryo");
  expect((await state(page)).visual.playerSprite?.path).toContain("chemist_cast_cryo_");
  await page.keyboard.up("Digit1");

  expect(errors, errors.join("\n")).toEqual([]);
});

test("AC-5 Chassis-Shifter pivots stay planted and Foreman Vex uses cleaned sprites", async ({ page }) => {
  const errors = attachErrorGuards(page);
  await skipIntro(page);
  await page.getByTestId("select-chassis-shifter").click();
  await expect.poll(async () => (await state(page)).scene).toBe("basin");
  await expect.poll(async () => (await state(page)).visual.playerSprite?.path ?? "").toContain("chassis_base_");
  const base = (await state(page)).visual.playerSprite!;
  expect(base.width).toBe(32);
  expect(base.pivotX).toBe(16);
  expect(base.pivotY).toBe(28);
  expect(base.anim).toBe("idle");
  const before = { x: (await state(page)).player!.x, y: (await state(page)).player!.y, px: base.pivotScreenX, py: base.pivotScreenY };
  await page.screenshot({ path: `${ARTIFACTS}/gate2_chassis_base.png` });

  await page.keyboard.down("Digit5");
  await page.waitForTimeout(80);
  await page.keyboard.up("Digit5");
  await expect.poll(async () => (await state(page)).form).toBe("combat");
  await expect.poll(async () => (await state(page)).visual.playerSprite?.path ?? "").toContain("bulwark_");
  const combat = (await state(page)).visual.playerSprite!;
  expect(combat.width).toBe(48);
  expect(combat.pivotX).toBe(24);
  expect(combat.pivotY).toBe(42);
  expect((await state(page)).player!.x).toBe(before.x);
  expect((await state(page)).player!.y).toBe(before.y);
  expect(combat.pivotScreenX).toBe(before.px);
  expect(combat.pivotScreenY).toBe(before.py);
  await page.screenshot({ path: `${ARTIFACTS}/gate2_chassis_base_and_bulwark.png` });

  await page.evaluate(() => {
    const api = (window as unknown as { __REVOLVER__: { getState: () => DebugState; teleport: (x: number, y: number) => void } }).__REVOLVER__;
    const portal = api.getState().portal;
    if (!portal) throw new Error("portal missing");
    api.teleport(portal.x, portal.y);
  });
  await expect.poll(async () => (await state(page)).scene).toBe("dungeon");
  await expect.poll(async () => (await state(page)).visual.bossSprite?.path ?? "").toContain("vex_");
  const vex = (await state(page)).visual.bossSprite!;
  expect(vex.width).toBe(64);
  expect(vex.height).toBe(64);
  expect(vex.pivotX).toBe(32);
  expect(vex.pivotY).toBe(56);
  expect(vex.mirrored).toBe(false);
  expect(["idle", "attack_hose", "attack_wrench", "hit"]).toContain(vex.anim);

  expect(errors, errors.join("\n")).toEqual([]);
});

test("AC-6 extruded tilesets render without changing collision or hazard geometry", async ({ page }) => {
  const errors = attachErrorGuards(page);
  await skipIntro(page);
  await page.getByTestId("select-chassis-shifter").click();
  await expect.poll(async () => (await state(page)).scene).toBe("basin");
  const basin = await state(page);
  expect(basin.visual.collision?.portal).toEqual({ x: 504, y: 360 });
  expect(basin.visual.collision?.hazards).toEqual([
    { id: "stagnant-runoff", x: 80, y: 88, radius: 28 },
    { id: "spore-mist", x: 680, y: 88, radius: 30 },
    { id: "rust-blight", x: 120, y: 280, radius: 28 },
    { id: "sepsis-surge", x: 680, y: 280, radius: 28 },
  ]);
  expect(basin.visual.tiles.some((tile) => tile.atlas === "salvage_basin")).toBe(true);
  expect(basin.visual.tiles.some((tile) => tile.atlas === "contaminated_water")).toBe(true);
  expect(basin.visual.tiles.every((tile) => Number.isInteger(tile.sx) && Number.isInteger(tile.sy))).toBe(true);
  const waterNames = new Set<string>();
  const start = Date.now();
  while (Date.now() - start < 1200) {
    for (const tile of (await state(page)).visual.tiles) {
      if (tile.atlas === "contaminated_water") waterNames.add(tile.name);
    }
    await page.waitForTimeout(80);
  }
  expect([...waterNames].some((name) => name.startsWith("cw_shore_"))).toBe(true);
  expect([...waterNames].some((name) => /cw_(deep|shallow)_0[123]/.test(name))).toBe(true);
  expect(waterNames.size).toBeGreaterThan(1);

  await page.evaluate(() => {
    const api = (window as unknown as { __REVOLVER__: { getState: () => DebugState; teleport: (x: number, y: number) => void } }).__REVOLVER__;
    const portal = api.getState().portal;
    if (!portal) throw new Error("portal missing");
    api.teleport(portal.x, portal.y);
  });
  await expect.poll(async () => (await state(page)).scene).toBe("dungeon");
  const dungeon = await state(page);
  expect(dungeon.visual.collision?.exit).toEqual({ x: 56, y: 200 });
  expect(dungeon.visual.tiles.every((tile) => tile.atlas === "pumphouse_04")).toBe(true);
  expect(dungeon.visual.tiles.some((tile) => tile.name.startsWith("ph_"))).toBe(true);

  const version = await page.request.get("/version.json");
  const payload = (await version.json()) as { sha: string; name: string; cut: string; gate: number };
  expect(payload.name).toBe("Chamber-6");
  expect(payload.cut).toBe("2026-12-23");
  expect(payload.gate).toBe(2);
  expect(payload.sha).toMatch(/^[0-9a-f]{7,40}$/i);

  expect(errors, errors.join("\n")).toEqual([]);
});
