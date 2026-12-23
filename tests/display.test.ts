import { describe, expect, it } from "vitest";
import { integerCanvasScale, pointerToCanvas } from "../src/game/display";

describe("integer canvas scale", () => {
  it("picks the largest whole-number multiple that fits the viewport", () => {
    expect(integerCanvasScale(1280, 720)).toBe(4);
    expect(integerCanvasScale(1366, 768)).toBe(4);
    expect(integerCanvasScale(1280, 800)).toBe(4);
    expect(integerCanvasScale(1920, 1080)).toBe(6);
    expect(integerCanvasScale(320, 180)).toBe(1);
    expect(integerCanvasScale(319, 180)).toBe(1);
  });

  it("maps pointer coordinates through the integer-scaled canvas box", () => {
    const rect = { left: 43, top: 24, width: 1280, height: 720 };
    expect(pointerToCanvas(43, 24, rect, 320, 180)).toEqual({ x: 0, y: 0 });
    expect(pointerToCanvas(43 + 1280, 24 + 720, rect, 320, 180)).toEqual({ x: 320, y: 180 });
    expect(pointerToCanvas(43 + 640, 24 + 360, rect, 320, 180)).toEqual({ x: 160, y: 90 });
  });
});
