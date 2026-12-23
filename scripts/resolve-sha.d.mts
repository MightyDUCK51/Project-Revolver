export function isRealSha(value: unknown): boolean;
export function gitBlobSha(buffer: Buffer | string): string;
export function resolveSha(root: string): Promise<string | null>;
export function requireSha(root: string): Promise<string>;
