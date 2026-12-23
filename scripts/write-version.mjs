import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { requireSha } from "./resolve-sha.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sha = await requireSha(root);
const payload = {
  name: "Project Revolver",
  cut: "2026-12-22",
  gate: 2,
  sha,
  builtAt: new Date().toISOString(),
};

mkdirSync(join(root, "public"), { recursive: true });
writeFileSync(join(root, "public", "version.json"), `${JSON.stringify(payload, null, 2)}\n`);
writeFileSync(join(root, "src", "generated-sha.ts"), `export const BUILD_SHA = ${JSON.stringify(sha)};\n`);

console.log(`Wrote version.json sha=${sha}`);
