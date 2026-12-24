import { PALETTE, snapCssColor } from "./palette";

const GLYPHS: Record<string, string[]> = {
  " ": ["000", "000", "000", "000", "000"],
  "!": ["010", "010", "010", "000", "010"],
  '"': ["101", "101", "000", "000", "000"],
  "'": ["010", "010", "000", "000", "000"],
  "(": ["001", "010", "010", "010", "001"],
  ")": ["100", "010", "010", "010", "100"],
  ",": ["000", "000", "000", "010", "100"],
  "-": ["000", "000", "111", "000", "000"],
  ".": ["000", "000", "000", "000", "010"],
  "/": ["001", "001", "010", "100", "100"],
  ":": ["000", "010", "000", "010", "000"],
  ";": ["000", "010", "000", "010", "100"],
  "?": ["111", "001", "010", "000", "010"],
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"],
  "7": ["111", "001", "010", "010", "010"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "111"],
  A: ["010", "101", "111", "101", "101"],
  B: ["110", "101", "110", "101", "110"],
  C: ["011", "100", "100", "100", "011"],
  D: ["110", "101", "101", "101", "110"],
  E: ["111", "100", "110", "100", "111"],
  F: ["111", "100", "110", "100", "100"],
  G: ["011", "100", "101", "101", "011"],
  H: ["101", "101", "111", "101", "101"],
  I: ["111", "010", "010", "010", "111"],
  J: ["001", "001", "001", "101", "010"],
  K: ["101", "101", "110", "101", "101"],
  L: ["100", "100", "100", "100", "111"],
  M: ["101", "111", "111", "101", "101"],
  N: ["101", "111", "111", "111", "101"],
  O: ["010", "101", "101", "101", "010"],
  P: ["110", "101", "110", "100", "100"],
  Q: ["010", "101", "101", "111", "011"],
  R: ["110", "101", "110", "101", "101"],
  S: ["011", "100", "010", "001", "110"],
  T: ["111", "010", "010", "010", "010"],
  U: ["101", "101", "101", "101", "111"],
  V: ["101", "101", "101", "101", "010"],
  W: ["101", "101", "111", "111", "101"],
  X: ["101", "101", "010", "101", "101"],
  Y: ["101", "101", "010", "010", "010"],
  Z: ["111", "001", "010", "100", "111"],
};

export function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = snapCssColor(color);
  ctx.fillRect(Math.round(x), Math.round(y), Math.max(0, Math.round(w)), Math.max(0, Math.round(h)));
}

export function outlinedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
): void {
  px(ctx, x - 1, y - 1, w + 2, h + 2, PALETTE.outline);
  px(ctx, x, y, w, h, fill);
}

export function drawPixelText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string = PALETTE.hud,
  align: "left" | "center" | "right" = "left",
  scale = 1,
): void {
  const glyphs = [...text.toUpperCase()].map((ch) => GLYPHS[ch] ?? GLYPHS["?"]!);
  const width = glyphs.reduce((sum, glyph) => sum + (glyph[0]?.length ?? 3) * scale + scale, -scale);
  let cursor = Math.round(x);
  if (align === "center") cursor -= Math.round(width / 2);
  if (align === "right") cursor -= width;
  const top = Math.round(y) - 5 * scale;
  ctx.fillStyle = snapCssColor(color);
  for (const glyph of glyphs) {
    for (let row = 0; row < glyph.length; row += 1) {
      const line = glyph[row] ?? "";
      for (let col = 0; col < line.length; col += 1) {
        if (line[col] === "1") {
          ctx.fillRect(cursor + col * scale, top + row * scale, scale, scale);
        }
      }
    }
    cursor += ((glyph[0]?.length ?? 3) + 1) * scale;
  }
}

export function wrapPixelText(text: string, maxChars: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

export function drawPixelCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  fill = false,
): void {
  const r = Math.max(1, Math.round(radius));
  const x0 = Math.round(cx);
  const y0 = Math.round(cy);
  ctx.fillStyle = snapCssColor(color);
  if (fill) {
    for (let y = -r; y <= r; y += 1) {
      const span = Math.floor(Math.sqrt(r * r - y * y));
      ctx.fillRect(x0 - span, y0 + y, span * 2 + 1, 1);
    }
    return;
  }
  let x = r;
  let y = 0;
  let err = 1 - r;
  while (x >= y) {
    plotCirclePoints(ctx, x0, y0, x, y);
    y += 1;
    if (err < 0) err += 2 * y + 1;
    else {
      x -= 1;
      err += 2 * (y - x) + 1;
    }
  }
}

function plotCirclePoints(ctx: CanvasRenderingContext2D, cx: number, cy: number, x: number, y: number): void {
  ctx.fillRect(cx + x, cy + y, 1, 1);
  ctx.fillRect(cx + y, cy + x, 1, 1);
  ctx.fillRect(cx - y, cy + x, 1, 1);
  ctx.fillRect(cx - x, cy + y, 1, 1);
  ctx.fillRect(cx - x, cy - y, 1, 1);
  ctx.fillRect(cx - y, cy - x, 1, 1);
  ctx.fillRect(cx + y, cy - x, 1, 1);
  ctx.fillRect(cx + x, cy - y, 1, 1);
}

export function drawPixelLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
): void {
  let x = Math.round(x0);
  let y = Math.round(y0);
  const tx = Math.round(x1);
  const ty = Math.round(y1);
  const dx = Math.abs(tx - x);
  const dy = Math.abs(ty - y);
  const sx = x < tx ? 1 : -1;
  const sy = y < ty ? 1 : -1;
  let err = dx - dy;
  ctx.fillStyle = snapCssColor(color);
  while (true) {
    ctx.fillRect(x, y, 1, 1);
    if (x === tx && y === ty) break;
    const e2 = err * 2;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
}

export function drawDitherCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
): void {
  const r = Math.max(1, Math.round(radius));
  const x0 = Math.round(cx);
  const y0 = Math.round(cy);
  ctx.fillStyle = snapCssColor(color);
  for (let y = -r; y <= r; y += 1) {
    const span = Math.floor(Math.sqrt(r * r - y * y));
    for (let x = -span; x <= span; x += 1) {
      if (((x0 + x + y0 + y) & 1) === 0) ctx.fillRect(x0 + x, y0 + y, 1, 1);
    }
  }
}
