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
  zone: string | null;
  selectorBanner: string[] | null;
  pixelScale: number;
  pointer: { x: number; y: number };
  player: {
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    aimAngle: number;
    cryo: number;
    fire: number;
    alive: boolean;
    screenX: number;
    screenY: number;
    exoticId: string | null;
    exoticProcs: number;
  } | null;
  abilities: Array<{ slot: number; id: string; name: string }>;
  enemies: Array<{ id: number; x: number; y: number; hp: number; alive: boolean; screenX: number; screenY: number }>;
  portal: { x: number; y: number; screenX: number; screenY: number } | null;
  dungeonEntered: boolean;
  patrolKills: number;
  hazards: Array<{
    id: string;
    name: string;
    x: number;
    y: number;
    active: boolean;
    remaining: number;
    stacks: number;
  }>;
  decon: { x: number; y: number } | null;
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
  inventory: Array<{ id: string; name: string; rarity: string; classId: string | null; slot: string }>;
  equipped: { weapon: string | null; armor: string | null; exotic: string | null };
  loadoutOpen: boolean;
  deaths: number;
  lastDeathCause: string | null;
  errors: string[];
  visual: {
    assetsReady: boolean;
    paletteSize: number;
    playerSprite: {
      path: string;
      anim: string;
      facing: string;
      width: number;
      height: number;
      pivotX: number;
      pivotY: number;
      mirrored: boolean;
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
    tiles: Array<{ atlas: string; name: string; sx: number; sy: number }>;
    collision: {
      portal: { x: number; y: number } | null;
      exit: { x: number; y: number } | null;
      hazards: Array<{ id: string; x: number; y: number; radius: number }>;
    } | null;
  };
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
    return { opaque, off, semi, samples };
  }, PALETTE);
}

async function expectPaletteLock(page: Page) {
  const sample = await canvasOffPalette(page);
  expect(sample.opaque).toBeGreaterThan(1000);
  expect(sample.off, sample.samples.join(",")).toBe(0);
  expect(sample.semi, sample.samples.join(",")).toBe(0);
}

async function expectPlayerFacingCopy(page: Page) {
  const body = await page.locator("body").innerText();
  expect(body).not.toMatch(/Maren/i);
  expect(body).not.toMatch(/The Long Watch/i);
  const html = await page.locator("body").innerHTML();
  expect(html).not.toMatch(/Maren/i);
  expect(html).not.toMatch(/The Long Watch/i);
}

async function walkToward(page: Page, tx: number, ty: number, timeoutMs = 16_000, arriveScene?: string) {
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

async function waitForRespawn(page: Page, deathsBefore: number, timeoutMs = 45_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const snap = await state(page);
    if (snap.deaths > deathsBefore && snap.scene === "basin" && snap.player?.alive) return snap;
    await page.waitForTimeout(120);
  }
  throw new Error("timed out waiting for Salvage Basin respawn");
}

async function assertPolishedScene(page: Page, scene: "selector" | "basin" | "dungeon") {
  await expect.poll(async () => (await state(page)).visual.assetsReady).toBe(true);
  await expectLockedPixelGrid(page);
  await expectPaletteLock(page);
  await expectPlayerFacingCopy(page);
  const snap = await state(page);
  expect(snap.scene).toBe(scene);
  expect(snap.visual.paletteSize).toBe(39);
  if (scene === "basin") {
    await expect
      .poll(async () => (await state(page)).visual.tiles.some((tile) => tile.atlas === "salvage_basin"))
      .toBe(true);
    const basin = await state(page);
    expect(basin.visual.tiles.some((tile) => tile.atlas === "contaminated_water")).toBe(true);
    expect(basin.visual.collision?.portal).toEqual({ x: 504, y: 360 });
    expect(basin.visual.collision?.hazards).toEqual([
      { id: "stagnant-runoff", x: 80, y: 88, radius: 28 },
      { id: "spore-mist", x: 680, y: 88, radius: 30 },
      { id: "rust-blight", x: 120, y: 280, radius: 28 },
      { id: "sepsis-surge", x: 680, y: 280, radius: 28 },
    ]);
  }
  if (scene === "dungeon") {
    await expect
      .poll(async () => (await state(page)).visual.tiles.some((tile) => tile.atlas === "pumphouse_04"))
      .toBe(true);
    await expect.poll(async () => (await state(page)).visual.bossSprite?.path ?? "").toContain("vex_");
    const dungeon = await state(page);
    expect(dungeon.visual.tiles.every((tile) => tile.atlas === "pumphouse_04")).toBe(true);
    expect(dungeon.visual.collision?.exit).toEqual({ x: 56, y: 200 });
    expect(dungeon.visual.bossSprite?.path ?? "").toContain("vex_");
    expect(dungeon.visual.bossSprite?.width).toBe(64);
    expect(dungeon.visual.bossSprite?.mirrored).toBe(false);
  }
}

test.beforeAll(() => {
  mkdirSync(ARTIFACTS, { recursive: true });
});

test("AC-7 version.json reports Chamber-6 cut 2026-12-23b gate 1", async ({ page }) => {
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

test("AC-7 selector keeps one Clinic 9 banner, integer canvas, and locked palette", async ({ page }) => {
  const errors = attachErrorGuards(page);
  expect(PALETTE).toHaveLength(39);
  await skipIntro(page);
  await expect(page.getByTestId("operating-table")).toBeVisible();
  await expect(page.getByTestId("clinic-banner")).toHaveCount(0);
  await expect(page.locator(".clinic-banner")).toHaveCount(0);
  await expect(page.locator("#selector")).not.toContainText("Clinic 9");
  await expect(page.locator("body")).not.toContainText("CLINIC 9 // GRAFT COMPATIBILITY TERMINAL");
  const banner = ((await state(page)).selectorBanner ?? []).join(" ");
  expect(banner).toMatch(/Clinic 9/i);
  expect(banner).toContain("Dr. Iona Voss");
  expect(banner).not.toMatch(/Maren/i);
  expect(banner).not.toMatch(/The Long Watch/i);
  await expect(page.getByTestId("select-chassis-shifter")).toBeVisible();
  await expect(page.getByTestId("select-chemist")).toBeVisible();
  await assertPolishedScene(page, "selector");
  await page.screenshot({ path: `${ARTIFACTS}/gate3_selector_clinic9.png` });
  expect(errors, errors.join("\n")).toEqual([]);
  expect((await state(page)).errors).toEqual([]);
});

for (const klass of [
  { id: "chemist", testId: "select-chemist", slug: "chemist" },
  { id: "chassis-shifter", testId: "select-chassis-shifter", slug: "chassis" },
] as const) {
  test(`AC-7 ${klass.slug} polished loop: hazards, combat, boss, loot, respawn`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = attachErrorGuards(page);
    await skipIntro(page);
    await page.getByTestId(klass.testId).click();
    await expect.poll(async () => (await state(page)).scene).toBe("basin");
    expect((await state(page)).classId).toBe(klass.id);
    expect((await state(page)).abilities).toHaveLength(6);
    await assertPolishedScene(page, "basin");

    const sprite = (await state(page)).visual.playerSprite;
    if (klass.id === "chemist") {
      expect(sprite?.path ?? "").toContain("chemist_");
      expect(sprite?.width).toBe(32);
    } else {
      expect(sprite?.path ?? "").toContain("chassis_base_");
      expect(sprite?.width).toBe(32);
      expect(sprite?.pivotX).toBe(16);
      expect(sprite?.pivotY).toBe(28);
    }

    const before = await state(page);
    await page.keyboard.down("KeyD");
    await page.waitForTimeout(320);
    await page.keyboard.up("KeyD");
    const afterMove = await state(page);
    expect(afterMove.player!.x).not.toBe(before.player!.x);

    await aimAt(page, 40, 40);
    const aimA = (await state(page)).player!.aimAngle;
    await aimAt(page, 280, 140);
    await page.waitForTimeout(50);
    const aimB = (await state(page)).player!.aimAngle;
    expect(aimA).not.toBe(aimB);

    if (klass.id === "chemist") {
      const tanksBefore = await state(page);
      await fireSlot(page, 1, 400);
      expect((await state(page)).player!.cryo).toBeLessThan(tanksBefore.player!.cryo);
      await fireSlot(page, 2, 400);
      await fireSlot(page, 3, 90);
      await fireSlot(page, 4, 90);
      await fireSlot(page, 5, 90);
      await fireSlot(page, 6, 90);
    } else {
      for (const slot of [1, 2, 3, 4, 6]) {
        await fireSlot(page, slot, 90);
        await page.waitForTimeout(60);
      }
      await fireSlot(page, 5, 90);
      await expect.poll(async () => (await state(page)).form).toBe("combat");
      await expect.poll(async () => (await state(page)).visual.playerSprite?.path ?? "").toContain("bulwark_");
      expect((await state(page)).visual.playerSprite?.width).toBe(48);
      expect((await state(page)).visual.playerSprite?.pivotX).toBe(24);
      expect((await state(page)).visual.playerSprite?.pivotY).toBe(42);
    }

    await killNearestPatrol(page);
    expect((await state(page)).patrolKills).toBeGreaterThanOrEqual(1);

    const names = ["Stagnant Runoff", "Spore Mist", "Rust-Blight", "Sepsis Surge"];
    const ids = ["stagnant-runoff", "spore-mist", "rust-blight", "sepsis-surge"];
    for (let i = 0; i < ids.length; i += 1) {
      const hazard = (await state(page)).hazards.find((entry) => entry.id === ids[i]);
      expect(hazard?.name).toBe(names[i]);
      await page.evaluate((id) => {
        (window as unknown as { __REVOLVER__: { applyHazard: (hazardId: string) => void } }).__REVOLVER__.applyHazard(id);
      }, ids[i]);
      await expect.poll(async () => (await state(page)).hazards.find((entry) => entry.id === ids[i])?.active).toBe(true);
      await expect(page.getByTestId(`hazard-${ids[i]}`)).toBeVisible();
      await expect(page.getByTestId(`hazard-${ids[i]}`)).toContainText(names[i]!);
    }
    expect((await state(page)).hazards.filter((hazard) => hazard.active)).toHaveLength(4);
    await assertPolishedScene(page, "basin");
    await page.screenshot({ path: `${ARTIFACTS}/gate3_salvage_basin_${klass.slug}_hazard_combat.png` });

    const decon = (await state(page)).decon;
    expect(decon).toBeTruthy();
    await page.evaluate((pos) => {
      (window as unknown as { __REVOLVER__: { teleport: (x: number, y: number) => void } }).__REVOLVER__.teleport(pos.x, pos.y);
    }, decon!);
    await page.waitForTimeout(500);
    await expect.poll(async () => (await state(page)).hazards.every((hazard) => !hazard.active)).toBe(true);

    await page.evaluate(() => {
      const api = (window as unknown as { __REVOLVER__: { getState: () => DebugState; teleport: (x: number, y: number) => void } }).__REVOLVER__;
      const portal = api.getState().portal;
      if (!portal) throw new Error("portal missing");
      api.teleport(portal.x, portal.y);
    });
    await expect.poll(async () => (await state(page)).scene).toBe("dungeon");
    expect((await state(page)).dungeonEntered).toBe(true);
    await expect(page.getByTestId("zone-label")).toHaveText("Pump-House 04");
    await expect(page.getByTestId("boss-name")).toHaveText("Foreman Vex, the Valve-Keep");
    await assertPolishedScene(page, "dungeon");

    await killBoss(page);
    expect((await state(page)).boss!.alive).toBe(false);
    expect((await state(page)).boss!.hp).toBe(0);
    await expect.poll(async () => (await state(page)).lootDrops.length).toBeGreaterThan(0);
    const drop = (await state(page)).lootDrops.find((entry) => !entry.collected);
    expect(drop).toBeTruthy();
    await page.evaluate((pos) => {
      (window as unknown as { __REVOLVER__: { teleport: (x: number, y: number) => void } }).__REVOLVER__.teleport(pos.x, pos.y);
    }, drop!);
    await expect.poll(async () => (await state(page)).inventory.length).toBeGreaterThan(0);
    await expect(page.getByTestId("loot-toast")).toBeVisible();

    await page.evaluate(() => {
      (window as unknown as { __REVOLVER__: { sampleTenDrops: () => unknown } }).__REVOLVER__.sampleTenDrops();
    });
    const sampled = await state(page);
    const rarities = new Set(sampled.inventory.map((item) => item.rarity));
    expect(rarities.has("rare")).toBe(true);
    expect(rarities.has("legendary")).toBe(true);
    expect(rarities.has("prototype-exotic")).toBe(true);
    const exotic = sampled.inventory.find((item) => item.rarity === "prototype-exotic");
    expect(exotic).toBeTruthy();
    await page.evaluate((id) => {
      (window as unknown as { __REVOLVER__: { equipItem: (itemId: string) => boolean } }).__REVOLVER__.equipItem(id);
    }, exotic!.id);
    await expect.poll(async () => (await state(page)).player!.exoticId).toBe("exotic-sixth-chamber");
    const lootBefore = (await state(page)).inventory.map((item) => item.id);
    const equippedBefore = (await state(page)).equipped;
    await page.screenshot({ path: `${ARTIFACTS}/gate3_pumphouse_${klass.slug}_boss_loot.png` });

    if ((await state(page)).scene === "dungeon") {
      await page.evaluate(() => {
        const api = (window as unknown as { __REVOLVER__: { getState: () => DebugState; teleport: (x: number, y: number) => void } }).__REVOLVER__;
        const exit = api.getState().portal;
        if (exit) api.teleport(exit.x, exit.y);
      });
      await expect.poll(async () => (await state(page)).scene).toBe("basin");
    }

    const deathsBefore = (await state(page)).deaths;
    await page.evaluate(() => {
      const api = (window as unknown as {
        __REVOLVER__: { getState: () => DebugState; teleport: (x: number, y: number) => void };
      }).__REVOLVER__;
      const mist = api.getState().hazards.find((hazard) => hazard.id === "spore-mist");
      if (!mist) throw new Error("spore mist missing");
      api.teleport(mist.x, mist.y);
    });
    await waitForRespawn(page, deathsBefore, 50_000);
    const respawned = await state(page);
    expect(respawned.lastDeathCause).toBe("hazard");
    expect(respawned.scene).toBe("basin");
    expect(respawned.player!.hp).toBe(respawned.player!.maxHp);
    expect(respawned.player!.cryo).toBe(100);
    expect(respawned.player!.fire).toBe(100);
    expect(respawned.inventory.map((item) => item.id)).toEqual(lootBefore);
    expect(respawned.equipped).toEqual(equippedBefore);
    expect(respawned.hazards.every((hazard) => !hazard.active)).toBe(true);
    await assertPolishedScene(page, "basin");

    const version = await page.request.get("/version.json");
    const payload = (await version.json()) as { sha: string; name: string; cut: string; gate: number };
    expect(payload.name).toBe("Chamber-6");
    expect(payload.cut).toBe("2026-12-23b");
    expect(payload.gate).toBe(1);

    expect(errors, errors.join("\n")).toEqual([]);
    expect((await state(page)).errors).toEqual([]);
  });
}
