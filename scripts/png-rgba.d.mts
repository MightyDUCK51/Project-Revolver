export function decodePng(buffer: Buffer | Uint8Array): { width: number; height: number; pixels: Buffer };
export function encodePng(width: number, height: number, pixels: Buffer): Buffer;
export function blit(
  dest: Buffer,
  destWidth: number,
  src: Buffer,
  srcWidth: number,
  srcHeight: number,
  dx: number,
  dy: number,
): void;
export function extractRect(pixels: Buffer, width: number, x: number, y: number, w: number, h: number): Buffer;
