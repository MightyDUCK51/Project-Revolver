import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decodePng, extractRect } from "../scripts/png-rgba.mjs";
import { isPaletteHex, rgbKey } from "../src/game/palette";

const ATLAS_IDS = ["chemist", "chassis_base", "bulwark", "mantis", "symbiont", "foreman_vex"] as const;

function inspectPixels(pixels: Buffer, label: string) {
  let opaque = 0;
  let off = 0;
  let semi = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] ?? 0;
    if (alpha === 0) continue;
    if (alpha < 255) semi += 1;
    opaque += 1;
    const hex = rgbKey(pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0);
    if (!isPaletteHex(hex)) off += 1;
  }
  expect(semi, `${label} semi-transparent pixels`).toBe(0);
  expect(off, `${label} off-palette opaque pixels`).toBe(0);
  return opaque;
}

describe("lossless sprite atlases", () => {
  it("packs every source frame pixel-for-pixel with 0 off-palette or semi-transparent pixels", () => {
    const root = join(process.cwd(), "public/assets");
    let checked = 0;
    for (const id of ATLAS_IDS) {
      const json = JSON.parse(readFileSync(join(root, `sprites/atlases/${id}.json`), "utf8")) as {
        frames: Record<string, { x: number; y: number; w: number; h: number }>;
        meta: { frameWidth: number; frameHeight: number; frames: number };
      };
      const atlas = decodePng(readFileSync(join(root, `sprites/atlases/${id}.png`)));
      inspectPixels(atlas.pixels, `${id} atlas`);
      const entries = Object.entries(json.frames);
      expect(entries).toHaveLength(json.meta.frames);
      for (const [path, rect] of entries) {
        expect(rect.w).toBe(json.meta.frameWidth);
        expect(rect.h).toBe(json.meta.frameHeight);
        const source = decodePng(readFileSync(join(root, path)));
        expect(source.width).toBe(rect.w);
        expect(source.height).toBe(rect.h);
        inspectPixels(source.pixels, path);
        const packed = extractRect(atlas.pixels, atlas.width, rect.x, rect.y, rect.w, rect.h);
        expect(packed.equals(source.pixels), `${path} atlas pixels`).toBe(true);
        checked += 1;
      }
    }
    expect(checked).toBe(98 + 48 + 48 + 48 + 48 + 68);
  });
});
