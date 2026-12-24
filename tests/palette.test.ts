import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  LOCKED_PALETTE_HEX,
  countOffPaletteOpaquePixels,
  isPaletteHex,
  nearestPaletteColor,
  snapCssColor,
} from "../src/game/palette";

describe("locked 39-color palette", () => {
  it("matches palette.hex exactly", () => {
    const hex = readFileSync(join(process.cwd(), "public/assets/palette.hex"), "utf8")
      .split(/\s+/)
      .map((entry) => entry.trim().replace("#", "").toUpperCase())
      .filter(Boolean);
    expect(hex).toHaveLength(39);
    expect(hex).toEqual([...LOCKED_PALETTE_HEX]);
  });

  it("snaps off-palette gameplay colors onto the locked set", () => {
    expect(isPaletteHex("#4A433A")).toBe(true);
    expect(isPaletteHex("#554C42")).toBe(false);
    expect(snapCssColor("#E6D7BE")).toMatch(/^#[0-9A-F]{6}$/);
    expect(isPaletteHex(snapCssColor("#E6D7BE"))).toBe(true);
    expect(isPaletteHex(snapCssColor("#D64545"))).toBe(true);
    const snapped = nearestPaletteColor(0x55, 0x4c, 0x42);
    expect(isPaletteHex(`#${snapped.hex}`)).toBe(true);
  });

  it("counts opaque off-palette pixels", () => {
    const data = new Uint8ClampedArray([0x4a, 0x43, 0x3a, 255, 0x12, 0x34, 0x56, 255, 0, 0, 0, 0]);
    const result = countOffPaletteOpaquePixels(data);
    expect(result.opaque).toBe(2);
    expect(result.offPalette).toBe(1);
  });
});
