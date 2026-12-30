import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ARTIFACTS = "/opt/cursor/artifacts";
const PALETTE = readFileSync(join(process.cwd(), "public/assets/palette.hex"), "utf8")
  .split(/\s+/)
  .map((entry) => entry.trim().replace("#", "").toUpperCase())
  .filter(Boolean);

const BASIN_SAFE = { x: 200, y: 140 };
const DUNGEON_SAFE = { x: 440, y: 48 };
const PATROL_KEEP_AWAY = 120;
const BOSS_KEEP_AWAY = 150;

type Zone = "basin" | "dungeon";

type DebugState = {
  scene: string;
  classId: string | null;
  form: string | null;
  deaths: number;
  player: {
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    cryo: number;
    fire: number;
    alive: boolean;
    screenX: number;
    screenY: number;
  } | null;
  abilities: Array<{ slot: number; id: string; name: string }>;
  enemies: Array<{ id: number; x: number; y: number; hp: number; alive: boolean }>;
  portal: { x: number; y: number } | null;
  boss: { x: number; y: number; hp: number; maxHp: number; alive: boolean } | null;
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
    } | null;
    bossSprite: {
      path: string;
      anim: string;
      width: number;
      height: number;
      pivotX: number;
      pivotY: number;
      mirrored: boolean;
    } | null;
  };
};

const FORM_STEPS = [
  { form: "base", path: "chassis_base_", width: 32, height: 32, pivotX: 16, pivotY: 28 },
  { form: "combat", path: "bulwark_", width: 48, height: 48, pivotX: 24, pivotY: 42 },
  { form: "mantis", path: "mantis_", width: 48, height: 48, pivotX: 24, pivotY: 42 },
  { form: "symbiont", path: "symbiont_", width: 32, height: 32, pivotX: 16, pivotY: 28 },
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
}

function formStep(form: string) {
  const step = FORM_STEPS.find((entry) => entry.form === form);
  if (!step) throw new Error(`unknown form ${form}`);
  return step;
}

async function teleport(page: Page, x: number, y: number) {
  await page.evaluate(
    ({ x: tx, y: ty }) => {
      (window as unknown as { __REVOLVER__: { teleport: (x: number, y: number) => void } }).__REVOLVER__.teleport(tx, ty);
    },
    { x, y },
  );
}

function threatTooClose(snap: DebugState, zone: Zone): boolean {
  if (!snap.player) return true;
  if (zone === "basin") {
    return snap.enemies.some(
      (enemy) => enemy.alive && Math.hypot(enemy.x - snap.player!.x, enemy.y - snap.player!.y) < PATROL_KEEP_AWAY,
    );
  }
  if (!snap.boss?.alive) return false;
  return Math.hypot(snap.boss.x - snap.player.x, snap.boss.y - snap.player.y) < BOSS_KEEP_AWAY;
}

async function assertAuditAlive(page: Page, zone: Zone, form: string, deathsBefore: number) {
  const snap = await state(page);
  expect(snap.deaths, "death would reset Chassis-Shifter to Base and invalidate the audit").toBe(deathsBefore);
  expect(snap.player?.alive, "player died during palette audit").toBe(true);
  expect(snap.scene, "scene changed during palette audit").toBe(zone);
  expect(snap.form, `expected ${form} to stay active`).toBe(form);
  expect(snap.classId).toBe("chassis-shifter");
  const step = formStep(form);
  expect(snap.visual.playerSprite?.path ?? "").toContain(step.path);
  expect(snap.visual.playerSprite?.width).toBe(step.width);
  expect(snap.visual.playerSprite?.height).toBe(step.height);
  expect(snap.visual.playerSprite?.pivotX).toBe(step.pivotX);
  expect(snap.visual.playerSprite?.pivotY).toBe(step.pivotY);
  return snap;
}

async function parkSafe(page: Page, zone: Zone, form: string, deathsBefore: number) {
  const snap = await assertAuditAlive(page, zone, form, deathsBefore);
  const safe = zone === "basin" ? BASIN_SAFE : DUNGEON_SAFE;
  if (threatTooClose(snap, zone) || Math.hypot(snap.player!.x - safe.x, snap.player!.y - safe.y) > 36) {
    await teleport(page, safe.x, safe.y);
  }
  await assertAuditAlive(page, zone, form, deathsBefore);
}

async function sampleLockedFrame(
  page: Page,
  zone: Zone,
  form: string,
  deathsBefore: number,
  label: string,
) {
  await parkSafe(page, zone, form, deathsBefore);
  const snap = await assertAuditAlive(page, zone, form, deathsBefore);
  await expectLockedPixelGrid(page);
  const frame = await canvasOffPalette(page);
  expect(frame.width, label).toBe(320);
  expect(frame.height, label).toBe(180);
  expect(frame.opaque, label).toBeGreaterThan(1000);
  expect(frame.off, `${label} ${frame.samples.join(",")}`).toBe(0);
  expect(frame.semi, `${label} ${frame.samples.join(",")}`).toBe(0);
  await assertAuditAlive(page, zone, form, deathsBefore);
  return snap;
}

async function enterChassis(page: Page) {
  await skipIntro(page);
  await page.getByTestId("select-chassis-shifter").click();
  await expect.poll(async () => (await state(page)).scene).toBe("basin");
  await expect.poll(async () => (await state(page)).visual.assetsReady).toBe(true);
}

async function shiftTo(page: Page, expected: string, zone: Zone, deathsBefore: number) {
  await parkSafe(page, zone, (await state(page)).form ?? "base", deathsBefore);
  await fireSlot(page, 5, 90);
  await expect.poll(async () => (await state(page)).form).toBe(expected);
  await page.waitForTimeout(1150);
  await parkSafe(page, zone, expected, deathsBefore);
}

async function enterDungeonKeepingForm(page: Page, form: string, deathsBefore: number) {
  await parkSafe(page, "basin", form, deathsBefore);
  await page.evaluate(() => {
    const api = (window as unknown as { __REVOLVER__: { getState: () => DebugState; teleport: (x: number, y: number) => void } }).__REVOLVER__;
    const portal = api.getState().portal;
    if (!portal) throw new Error("portal missing");
    api.teleport(portal.x, portal.y);
  });
  await expect.poll(async () => (await state(page)).scene).toBe("dungeon");
  await teleport(page, DUNGEON_SAFE.x, DUNGEON_SAFE.y);
  await assertAuditAlive(page, "dungeon", form, deathsBefore);
}

async function sampleIdle(page: Page, zone: Zone, form: string, deathsBefore: number) {
  for (let i = 0; i < 3; i += 1) {
    await parkSafe(page, zone, form, deathsBefore);
    await expect.poll(async () => (await state(page)).visual.playerSprite?.anim).toBe("idle");
    await sampleLockedFrame(page, zone, form, deathsBefore, `${zone} ${form} idle ${i + 1}`);
    await page.waitForTimeout(80);
  }
}

async function sampleMovement(page: Page, zone: Zone, form: string, deathsBefore: number) {
  await parkSafe(page, zone, form, deathsBefore);
  const before = await assertAuditAlive(page, zone, form, deathsBefore);
  const moveKey = zone === "basin" ? "KeyA" : "KeyS";
  await page.keyboard.down(moveKey);
  await page.waitForTimeout(160);
  const moving = await assertAuditAlive(page, zone, form, deathsBefore);
  expect(Math.hypot(moving.player!.x - before.player!.x, moving.player!.y - before.player!.y)).toBeGreaterThan(0);
  await sampleLockedFrameDuringMotion(page, zone, form, deathsBefore, `${zone} ${form} move`);
  await page.keyboard.up(moveKey);
  await parkSafe(page, zone, form, deathsBefore);
}

async function sampleLockedFrameDuringMotion(
  page: Page,
  zone: Zone,
  form: string,
  deathsBefore: number,
  label: string,
) {
  const snap = await assertAuditAlive(page, zone, form, deathsBefore);
  expect(threatTooClose(snap, zone), `${label} walked into a threat`).toBe(false);
  await expectLockedPixelGrid(page);
  const frame = await canvasOffPalette(page);
  expect(frame.width, label).toBe(320);
  expect(frame.height, label).toBe(180);
  expect(frame.opaque, label).toBeGreaterThan(1000);
  expect(frame.off, `${label} ${frame.samples.join(",")}`).toBe(0);
  expect(frame.semi, `${label} ${frame.samples.join(",")}`).toBe(0);
  await assertAuditAlive(page, zone, form, deathsBefore);
}

async function sampleAttack(page: Page, zone: Zone, form: string, deathsBefore: number) {
  await parkSafe(page, zone, form, deathsBefore);
  await aimAt(page, 24, 24);
  await page.keyboard.down("Digit1");
  await expect.poll(async () => (await state(page)).visual.playerSprite?.anim).toBe("attack");
  await sampleLockedFrameDuringMotion(page, zone, form, deathsBefore, `${zone} ${form} attack`);
  expect((await state(page)).visual.playerSprite?.path ?? "").toContain("_attack_");
  await page.keyboard.up("Digit1");
  await parkSafe(page, zone, form, deathsBefore);
}

async function auditZone(page: Page, zone: Zone, deathsBefore: number) {
  expect((await state(page)).form).toBe("base");
  for (let i = 0; i < FORM_STEPS.length; i += 1) {
    const step = FORM_STEPS[i]!;
    if (i > 0) await shiftTo(page, step.form, zone, deathsBefore);
    await parkSafe(page, zone, step.form, deathsBefore);
    await sampleIdle(page, zone, step.form, deathsBefore);
    await sampleMovement(page, zone, step.form, deathsBefore);
    await sampleAttack(page, zone, step.form, deathsBefore);
    await page.screenshot({ path: `${ARTIFACTS}/gate2_ac4_${zone}_${step.form}.png` });
  }
  await shiftTo(page, "base", zone, deathsBefore);
}

test.beforeAll(() => {
  mkdirSync(ARTIFACTS, { recursive: true });
});

test("AC-4 samples palette-locked 320x180 frames for all four forms in both zones", async ({ page }) => {
  test.setTimeout(240_000);
  const errors = attachErrorGuards(page);
  expect(PALETTE).toHaveLength(39);
  await enterChassis(page);
  const deathsBefore = (await state(page)).deaths;
  await parkSafe(page, "basin", "base", deathsBefore);

  await auditZone(page, "basin", deathsBefore);
  await enterDungeonKeepingForm(page, "base", deathsBefore);
  await auditZone(page, "dungeon", deathsBefore);

  const version = await page.request.get("/version.json");
  const payload = (await version.json()) as { sha: string; name: string; cut: string; gate: number };
  expect(payload.name).toBe("Chamber-6");
  expect(payload.cut).toBe("2026-12-23b");
  expect(payload.gate).toBe(2);
  expect(payload.sha).toMatch(/^[0-9a-f]{7,40}$/i);

  expect(errors, errors.join("\n")).toEqual([]);
  expect((await state(page)).errors).toEqual([]);
  expect((await state(page)).deaths).toBe(deathsBefore);
});

test("AC-5 Chemist kit, Foreman Vex, and four Chassis-Shifter forms still hold", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = attachErrorGuards(page);
  await skipIntro(page);
  await page.getByTestId("select-chemist").click();
  await expect.poll(async () => (await state(page)).scene).toBe("basin");
  expect((await state(page)).classId).toBe("chemist");
  expect((await state(page)).abilities.map((ability) => ability.id)).toEqual([
    "cryo-jet",
    "fire-jet",
    "cryo-flask",
    "fire-flask",
    "thermal-shock",
    "siphon",
  ]);
  await expect.poll(async () => (await state(page)).visual.playerSprite?.path ?? "").toContain("chemist_");
  const tanksBefore = await state(page);
  await fireSlot(page, 1, 280);
  expect((await state(page)).player!.cryo).toBeLessThan(tanksBefore.player!.cryo);
  await fireSlot(page, 2, 280);
  await expect(page.getByTestId("dual-tanks")).toBeVisible();
  await page.screenshot({ path: `${ARTIFACTS}/gate2_ac5_chemist_kit.png` });

  await skipIntro(page);
  await page.getByTestId("select-chassis-shifter").click();
  await expect.poll(async () => (await state(page)).scene).toBe("basin");
  const deathsBefore = (await state(page)).deaths;
  await parkSafe(page, "basin", "base", deathsBefore);

  for (let i = 0; i < FORM_STEPS.length; i += 1) {
    const step = FORM_STEPS[i]!;
    if (i > 0) await shiftTo(page, step.form, "basin", deathsBefore);
    const basin = await assertAuditAlive(page, "basin", step.form, deathsBefore);
    expect(basin.abilities).toHaveLength(6);
    expect(basin.abilities[4]?.id).toBe("form-shift");
  }

  await enterDungeonKeepingForm(page, "symbiont", deathsBefore);
  await expect.poll(async () => (await state(page)).visual.bossSprite?.path ?? "").toContain("vex_");
  const vex = (await state(page)).visual.bossSprite!;
  expect(vex.width).toBe(64);
  expect(vex.height).toBe(64);
  expect(vex.pivotX).toBe(32);
  expect(vex.pivotY).toBe(56);
  expect(vex.mirrored).toBe(false);
  expect(["idle", "attack_hose", "attack_wrench", "hit"]).toContain(vex.anim);

  for (const step of FORM_STEPS) {
    if ((await state(page)).form !== step.form) {
      await shiftTo(page, step.form, "dungeon", deathsBefore);
    }
    await assertAuditAlive(page, "dungeon", step.form, deathsBefore);
  }

  expect((await state(page)).deaths).toBe(deathsBefore);
  expect(errors, errors.join("\n")).toEqual([]);
  expect((await state(page)).errors).toEqual([]);
});
