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
  player: {
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    alive: boolean;
    screenX: number;
    screenY: number;
  } | null;
  abilities: Array<{ slot: number; id: string; name: string }>;
  enemies: Array<{ id: number; x: number; y: number; hp: number; alive: boolean; screenX: number; screenY: number }>;
  portal: { x: number; y: number } | null;
  boss: { x: number; y: number; hp: number; maxHp: number; alive: boolean; screenX: number; screenY: number } | null;
  errors: string[];
  visual: {
    assetsReady: boolean;
    playerSprite: {
      path: string;
      anim: string;
      facing: string;
      width: number;
      height: number;
      pivotX: number;
      pivotY: number;
      pivotScreenX: number;
      pivotScreenY: number;
    } | null;
    catalog: {
      mantis: Record<string, string[]>;
      symbiont: Record<string, string[]>;
    };
  };
};

const FORM_STEPS = [
  { form: "base", label: "BASE CHASSIS", path: "chassis_base_", width: 32, pivotX: 16, pivotY: 28 },
  { form: "combat", label: "BULWARK", path: "bulwark_", width: 48, pivotX: 24, pivotY: 42 },
  { form: "mantis", label: "MANTIS STALKER", path: "mantis_", width: 48, pivotX: 24, pivotY: 42 },
  { form: "symbiont", label: "SYMBIONT POD", path: "symbiont_", width: 32, pivotX: 16, pivotY: 28 },
] as const;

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
    let semi = 0;
    const samples: string[] = [];
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3] ?? 0;
      if (alpha === 0) continue;
      if (alpha < 255) {
        semi += 1;
        if (samples.length < 6) samples.push(`a${alpha}`);
      }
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
    return { opaque, off, semi, samples, width: canvas.width, height: canvas.height };
  }, PALETTE);
}

async function enterChassis(page: Page) {
  await skipIntro(page);
  await expect(page.getByTestId("select-chassis-shifter")).toContainText("Bulwark, Mantis, and Symbiont");
  await page.getByTestId("select-chassis-shifter").click();
  await expect.poll(async () => (await state(page)).scene).toBe("basin");
  await expect.poll(async () => (await state(page)).visual.assetsReady).toBe(true);
}

async function shiftForm(page: Page, expected: string) {
  await fireSlot(page, 5, 90);
  await expect.poll(async () => (await state(page)).form).toBe(expected);
  await page.waitForTimeout(1150);
}

async function abilitySignature(page: Page) {
  return (await state(page)).abilities.map((ability) => `${ability.slot}:${ability.id}:${ability.name}`).join("|");
}

async function measureMove(page: Page, holdMs = 360) {
  const before = await state(page);
  await page.keyboard.down("KeyD");
  await page.waitForTimeout(holdMs);
  await page.keyboard.up("KeyD");
  const after = await state(page);
  return Math.hypot(after.player!.x - before.player!.x, after.player!.y - before.player!.y);
}

test.beforeAll(() => {
  mkdirSync(ARTIFACTS, { recursive: true });
});

test("AC-1 cycles four Chassis-Shifter forms with distinct HUD bars and planted pivots", async ({ page }) => {
  const errors = attachErrorGuards(page);
  await enterChassis(page);
  await expect(page.getByTestId("form-indicator")).toHaveText("BASE CHASSIS");

  const signatures = new Set<string>();
  let planted = {
    x: (await state(page)).player!.x,
    y: (await state(page)).player!.y,
    px: (await state(page)).visual.playerSprite!.pivotScreenX,
    py: (await state(page)).visual.playerSprite!.pivotScreenY,
  };

  for (let i = 0; i < FORM_STEPS.length; i += 1) {
    const step = FORM_STEPS[i]!;
    const snap = await state(page);
    expect(snap.form).toBe(step.form);
    await expect(page.getByTestId("form-indicator")).toHaveText(step.label);
    expect(snap.abilities).toHaveLength(6);
    expect(snap.visual.playerSprite?.path ?? "").toContain(step.path);
    expect(snap.visual.playerSprite?.width).toBe(step.width);
    expect(snap.visual.playerSprite?.pivotX).toBe(step.pivotX);
    expect(snap.visual.playerSprite?.pivotY).toBe(step.pivotY);
    expect(snap.player!.x).toBe(planted.x);
    expect(snap.player!.y).toBe(planted.y);
    expect(snap.visual.playerSprite!.pivotScreenX).toBe(planted.px);
    expect(snap.visual.playerSprite!.pivotScreenY).toBe(planted.py);
    signatures.add(await abilitySignature(page));
    await page.screenshot({ path: `${ARTIFACTS}/multiform_${step.form}.png` });
    if (i < FORM_STEPS.length - 1) {
      await shiftForm(page, FORM_STEPS[i + 1]!.form);
    }
  }

  await shiftForm(page, "base");
  await expect(page.getByTestId("form-indicator")).toHaveText("BASE CHASSIS");
  expect((await state(page)).visual.playerSprite?.path ?? "").toContain("chassis_base_");
  expect(signatures.size).toBe(4);

  const version = await page.request.get("/version.json");
  const payload = (await version.json()) as { sha: string; name: string; cut: string; gate: number };
  expect(payload.name).toBe("Chamber-6");
  expect(payload.cut).toBe("2026-12-23b");
  expect(payload.gate).toBe(1);
  expect(payload.sha).toMatch(/^[0-9a-f]{7,40}$/i);
  const metaSha = await page.locator('meta[name="revolver-sha"]').getAttribute("content");
  expect(metaSha).toBe(payload.sha);
  const metaCut = await page.locator('meta[name="revolver-cut"]').getAttribute("content");
  expect(metaCut).toBe("2026-12-23b");

  expect(errors, errors.join("\n")).toEqual([]);
  expect((await state(page)).errors).toEqual([]);
});

test("AC-2 Mantis Stalker is faster, fights, and stays palette-locked", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = attachErrorGuards(page);
  await enterChassis(page);

  const baseSpeed = await measureMove(page);
  await page.evaluate(() => {
    (window as unknown as { __REVOLVER__: { teleport: (x: number, y: number) => void } }).__REVOLVER__.teleport(
      (window as unknown as { __REVOLVER__: { getState: () => DebugState } }).__REVOLVER__.getState().player!.x - 40,
      (window as unknown as { __REVOLVER__: { getState: () => DebugState } }).__REVOLVER__.getState().player!.y,
    );
  });

  await shiftForm(page, "combat");
  await shiftForm(page, "mantis");
  await expect(page.getByTestId("form-indicator")).toHaveText("MANTIS STALKER");
  expect((await state(page)).visual.playerSprite?.path ?? "").toContain("mantis_");
  expect((await state(page)).visual.playerSprite?.width).toBe(48);
  expect((await state(page)).visual.playerSprite?.pivotX).toBe(24);
  expect((await state(page)).visual.playerSprite?.pivotY).toBe(42);

  const mantisSpeed = await measureMove(page);
  expect(mantisSpeed).toBeGreaterThan(baseSpeed);

  const patrol = (await state(page)).enemies.find((enemy) => enemy.alive);
  expect(patrol).toBeTruthy();
  await page.evaluate((pos) => {
    (window as unknown as { __REVOLVER__: { teleport: (x: number, y: number) => void } }).__REVOLVER__.teleport(pos.x - 16, pos.y);
  }, patrol!);
  const beforePatrol = (await state(page)).enemies.find((enemy) => enemy.id === patrol!.id)!;
  await aimAt(page, beforePatrol.screenX, beforePatrol.screenY);
  await fireSlot(page, 1, 90);
  await fireSlot(page, 3, 90);
  await fireSlot(page, 4, 90);
  await expect
    .poll(async () => (await state(page)).enemies.find((enemy) => enemy.id === patrol!.id)?.hp ?? 0)
    .toBeLessThan(beforePatrol.hp);

  const mantisFrame = await canvasOffPalette(page);
  expect(mantisFrame.width).toBe(320);
  expect(mantisFrame.height).toBe(180);
  expect(mantisFrame.off, mantisFrame.samples.join(",")).toBe(0);
  expect(mantisFrame.semi, mantisFrame.samples.join(",")).toBe(0);
  await page.screenshot({ path: `${ARTIFACTS}/multiform_mantis_combat.png` });

  await page.evaluate(() => {
    const api = (window as unknown as { __REVOLVER__: { getState: () => DebugState; teleport: (x: number, y: number) => void } }).__REVOLVER__;
    const portal = api.getState().portal;
    if (!portal) throw new Error("portal missing");
    api.teleport(portal.x, portal.y);
  });
  await expect.poll(async () => (await state(page)).scene).toBe("dungeon");
  await expect.poll(async () => (await state(page)).form).toBe("mantis");
  const bossBefore = (await state(page)).boss!;
  await page.evaluate(() => {
    const api = (window as unknown as { __REVOLVER__: { getState: () => DebugState; teleport: (x: number, y: number) => void } }).__REVOLVER__;
    const boss = api.getState().boss;
    if (!boss) throw new Error("boss missing");
    api.teleport(boss.x - 18, boss.y);
  });
  const aimed = await state(page);
  await aimAt(page, aimed.boss!.screenX, aimed.boss!.screenY);
  await fireSlot(page, 1, 90);
  await fireSlot(page, 2, 90);
  await fireSlot(page, 6, 90);
  await expect.poll(async () => (await state(page)).boss!.hp).toBeLessThan(bossBefore.hp);

  expect(errors, errors.join("\n")).toEqual([]);
  expect((await state(page)).errors).toEqual([]);
});

test("AC-3 Symbiont siphon damages enemies, restores HULL, and stays palette-locked", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = attachErrorGuards(page);
  await enterChassis(page);
  await shiftForm(page, "combat");
  await shiftForm(page, "mantis");
  await shiftForm(page, "symbiont");
  await expect(page.getByTestId("form-indicator")).toHaveText("SYMBIONT POD");
  expect((await state(page)).visual.playerSprite?.path ?? "").toContain("symbiont_");
  expect((await state(page)).visual.playerSprite?.width).toBe(32);
  expect((await state(page)).visual.playerSprite?.pivotX).toBe(16);
  expect((await state(page)).visual.playerSprite?.pivotY).toBe(28);

  await page.evaluate(() => {
    (window as unknown as { __REVOLVER__: { applyHazard: (id: string) => void } }).__REVOLVER__.applyHazard("spore-mist");
  });
  await expect
    .poll(async () => {
      const snap = await state(page);
      return Boolean(snap.player?.alive && snap.player.hp < snap.player.maxHp && snap.player.hp > 80);
    })
    .toBe(true);
  await page.evaluate(() => {
    (window as unknown as { __REVOLVER__: { clearHazards: () => void } }).__REVOLVER__.clearHazards();
  });
  expect((await state(page)).form).toBe("symbiont");
  expect((await state(page)).player!.alive).toBe(true);

  const patrol = (await state(page)).enemies.find((enemy) => enemy.alive);
  expect(patrol).toBeTruthy();
  await page.evaluate((pos) => {
    (window as unknown as { __REVOLVER__: { teleport: (x: number, y: number) => void } }).__REVOLVER__.teleport(pos.x - 22, pos.y);
  }, patrol!);
  const before = await state(page);
  expect(before.form).toBe("symbiont");
  expect(before.player!.alive).toBe(true);
  expect(before.player!.hp).toBeLessThan(before.player!.maxHp);
  const enemyBefore = before.enemies.find((enemy) => enemy.id === patrol!.id)!;
  await aimAt(page, enemyBefore.screenX, enemyBefore.screenY);
  await fireSlot(page, 1, 90);
  await expect
    .poll(async () => (await state(page)).enemies.find((enemy) => enemy.id === patrol!.id)?.hp ?? 0)
    .toBeLessThan(enemyBefore.hp);
  const afterSiphon = await state(page);
  expect(afterSiphon.form).toBe("symbiont");
  expect(afterSiphon.player!.alive).toBe(true);
  expect(afterSiphon.player!.hp).toBeGreaterThan(before.player!.hp);
  expect(afterSiphon.player!.hp).toBeLessThanOrEqual(afterSiphon.player!.maxHp);
  await expect(page.getByTestId("form-indicator")).toHaveText("SYMBIONT POD");

  const symbiontFrame = await canvasOffPalette(page);
  expect(symbiontFrame.width).toBe(320);
  expect(symbiontFrame.height).toBe(180);
  expect(symbiontFrame.off, symbiontFrame.samples.join(",")).toBe(0);
  expect(symbiontFrame.semi, symbiontFrame.samples.join(",")).toBe(0);
  await page.screenshot({ path: `${ARTIFACTS}/multiform_symbiont_siphon.png` });

  expect(errors, errors.join("\n")).toEqual([]);
  expect((await state(page)).errors).toEqual([]);
});

test("AC-2/AC-3 serve all 96 Mantis and Symbiont sprites with HTTP 200", async ({ page }) => {
  const errors = attachErrorGuards(page);
  await enterChassis(page);
  const catalog = (await state(page)).visual.catalog;
  const paths = [
    ...Object.values(catalog.mantis).flat(),
    ...Object.values(catalog.symbiont).flat(),
  ];
  expect(paths).toHaveLength(96);
  for (const path of paths) {
    const response = await page.request.get(`/assets/${path}`);
    expect(response.status(), path).toBe(200);
    const bytes = await response.body();
    expect(bytes.byteLength).toBeGreaterThan(32);
  }
  expect(errors, errors.join("\n")).toEqual([]);
});
