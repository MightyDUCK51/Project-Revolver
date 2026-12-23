import { VIEW_H, VIEW_W } from "./palette";

export function integerCanvasScale(
  availW: number,
  availH: number,
  viewW = VIEW_W,
  viewH = VIEW_H,
): number {
  const scale = Math.floor(Math.min(availW / viewW, availH / viewH));
  return Math.max(1, scale);
}

export function pointerToCanvas(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  canvasW: number,
  canvasH: number,
): { x: number; y: number } {
  const width = rect.width || 1;
  const height = rect.height || 1;
  return {
    x: (clientX - rect.left) * (canvasW / width),
    y: (clientY - rect.top) * (canvasH / height),
  };
}
