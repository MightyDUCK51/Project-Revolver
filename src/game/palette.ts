export const LOCKED_PALETTE_HEX = [
  "2E2B26",
  "4A433A",
  "6B6154",
  "8A7E6C",
  "5A5648",
  "D9C7A3",
  "5FA6A0",
  "3C6B6A",
  "F2D38A",
  "BFE3E0",
  "2B2A2E",
  "4B4E55",
  "7C828A",
  "5C2E1E",
  "8E4A2A",
  "B86B3A",
  "1F3B2E",
  "3B6B3A",
  "8FBF3F",
  "C9D68A",
  "A8326B",
  "5E1F45",
  "5D6B7A",
  "93A3B0",
  "C25A4A",
  "3FD1A0",
  "6FD3F5",
  "2A7FB8",
  "FF7A1A",
  "FFD24A",
  "E8E8E8",
  "5BD65B",
  "4A7DFF",
  "B05CFF",
  "FFC93C",
  "14121A",
  "2A2433",
  "6E6878",
  "F4EFE6",
] as const;

export type PaletteHex = (typeof LOCKED_PALETTE_HEX)[number];

export const PALETTE = {
  ink: "#2E2B26",
  ground: "#4A433A",
  groundAlt: "#6B6154",
  dust: "#8A7E6C",
  silt: "#5A5648",
  bone: "#D9C7A3",
  teal: "#5FA6A0",
  tealDark: "#3C6B6A",
  sand: "#F2D38A",
  ice: "#BFE3E0",
  void: "#2B2A2E",
  steel: "#4B4E55",
  steelLight: "#7C828A",
  rustDark: "#5C2E1E",
  rust: "#8E4A2A",
  rustLight: "#B86B3A",
  waterDeep: "#1F3B2E",
  water: "#3B6B3A",
  moss: "#8FBF3F",
  spore: "#C9D68A",
  blight: "#A8326B",
  blightDark: "#5E1F45",
  slate: "#5D6B7A",
  slateLight: "#93A3B0",
  danger: "#C25A4A",
  mint: "#3FD1A0",
  cryo: "#6FD3F5",
  cryoDark: "#2A7FB8",
  fire: "#FF7A1A",
  gold: "#FFD24A",
  white: "#E8E8E8",
  heal: "#5BD65B",
  rare: "#4A7DFF",
  legendary: "#B05CFF",
  exotic: "#FFC93C",
  outline: "#14121A",
  shadow: "#2A2433",
  mute: "#6E6878",
  hud: "#F4EFE6",
  portal: "#FFC93C",
} as const;

export const VIEW_W = 320;
export const VIEW_H = 180;

const PALETTE_RGB = LOCKED_PALETTE_HEX.map((hex) => ({
  hex,
  r: Number.parseInt(hex.slice(0, 2), 16),
  g: Number.parseInt(hex.slice(2, 4), 16),
  b: Number.parseInt(hex.slice(4, 6), 16),
}));

const PALETTE_SET = new Set(LOCKED_PALETTE_HEX.map((hex) => hex.toUpperCase()));

export function isPaletteHex(hex: string): boolean {
  return PALETTE_SET.has(hex.replace("#", "").toUpperCase());
}

export function rgbKey(r: number, g: number, b: number): string {
  return `${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`.toUpperCase();
}

export function nearestPaletteColor(r: number, g: number, b: number): { r: number; g: number; b: number; hex: string } {
  let best = PALETTE_RGB[0]!;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const entry of PALETTE_RGB) {
    const dist = (entry.r - r) ** 2 + (entry.g - g) ** 2 + (entry.b - b) ** 2;
    if (dist < bestDist) {
      best = entry;
      bestDist = dist;
      if (dist === 0) break;
    }
  }
  return best;
}

export function snapCssColor(color: string): string {
  const hex = color.trim();
  const short = hex.match(/^#([0-9a-f]{3})$/i);
  if (short) {
    const [r, g, b] = short[1]!.split("").map((ch) => Number.parseInt(ch + ch, 16));
    return `#${nearestPaletteColor(r!, g!, b!).hex}`;
  }
  const full = hex.match(/^#([0-9a-f]{6})$/i);
  if (full) {
    const value = full[1]!;
    const r = Number.parseInt(value.slice(0, 2), 16);
    const g = Number.parseInt(value.slice(2, 4), 16);
    const b = Number.parseInt(value.slice(4, 6), 16);
    return `#${nearestPaletteColor(r, g, b).hex}`;
  }
  return PALETTE.hud;
}

export function snapCanvasToPalette(ctx: CanvasRenderingContext2D, width = VIEW_W, height = VIEW_H): void {
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] ?? 0;
    if (alpha === 0) continue;
    const snapped = nearestPaletteColor(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0);
    data[i] = snapped.r;
    data[i + 1] = snapped.g;
    data[i + 2] = snapped.b;
    data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

export function countOffPaletteOpaquePixels(
  data: Uint8ClampedArray | Uint8Array,
): { opaque: number; offPalette: number; samples: string[] } {
  let opaque = 0;
  let offPalette = 0;
  const samples: string[] = [];
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] ?? 0;
    if (alpha === 0) continue;
    opaque += 1;
    const key = rgbKey(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0);
    if (!PALETTE_SET.has(key)) {
      offPalette += 1;
      if (samples.length < 8) samples.push(`#${key}`);
    }
  }
  return { opaque, offPalette, samples };
}
