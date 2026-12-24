import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const PALETTE = readFileSync(join(process.cwd(), "public/assets/palette.hex"), "utf8")
  .split(/\s+/)
  .map((entry) => entry.trim().replace("#", "").toUpperCase())
  .filter(Boolean);

type DebugState = {
  scene: string;
  errors: string[];
  visual: { assetsReady: boolean };
};

async function state(page: Page): Promise<DebugState> {
  return page.evaluate(() => (window as unknown as { __REVOLVER__: { getState: () => DebugState } }).__REVOLVER__.getState());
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

test("fresh boot loads atlases in under 40 HTTP requests with assetsReady", async ({ page }) => {
  const requests: string[] = [];
  const failures: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith("http://127.0.0.1:4173") || request.url().startsWith("http://localhost:4173")) {
      requests.push(`${request.method()} ${request.url()}`);
    }
  });
  page.on("response", (response) => {
    const url = response.url();
    if (!(url.startsWith("http://127.0.0.1:4173") || url.startsWith("http://localhost:4173"))) return;
    if (response.status() !== 200) failures.push(`${response.status()} ${url}`);
  });

  await page.goto("/");
  await expect(page.getByTestId("game-canvas")).toBeVisible();
  await expect.poll(async () => (await state(page)).visual.assetsReady, { timeout: 20_000 }).toBe(true);
  expect((await state(page)).errors).toEqual([]);
  expect(failures, failures.join("\n")).toEqual([]);
  expect(requests.length, requests.join("\n")).toBeLessThan(40);
  expect(requests.some((entry) => entry.includes("/assets/sprites/atlases/chemist.png"))).toBe(true);
  expect(requests.some((entry) => entry.includes("/assets/sprites/chemist/"))).toBe(false);

  const frame = await canvasOffPalette(page);
  expect(frame.width).toBe(320);
  expect(frame.height).toBe(180);
  expect(frame.opaque).toBeGreaterThan(1000);
  expect(frame.off, frame.samples.join(",")).toBe(0);
  expect(frame.semi, frame.samples.join(",")).toBe(0);

  const version = await page.request.get("/version.json");
  const payload = (await version.json()) as { sha: string; name: string; cut: string; gate: number };
  expect(payload.name).toBe("Chamber-6");
  expect(payload.cut).toBe("2026-12-23b");
  expect(payload.gate).toBe(1);
  expect(payload.sha).toMatch(/^[0-9a-f]{7,40}$/i);
});
