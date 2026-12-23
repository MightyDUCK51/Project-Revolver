import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function resolveSha() {
  const fromEnv =
    process.env.REVOLVER_GIT_SHA ||
    process.env.GITHUB_SHA ||
    process.env.COMMIT_SHA ||
    process.env.VERCEL_GIT_COMMIT_SHA;
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  try {
    return execSync("git rev-parse HEAD", { cwd: root, encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

const sha = resolveSha();
const payload = {
  name: "Project Revolver",
  cut: "2026-12-22",
  gate: 1,
  sha,
  builtAt: new Date().toISOString(),
};

mkdirSync(join(root, "public"), { recursive: true });
writeFileSync(join(root, "public", "version.json"), `${JSON.stringify(payload, null, 2)}\n`);
writeFileSync(
  join(root, "src", "generated-sha.ts"),
  `export const BUILD_SHA = ${JSON.stringify(sha)};\n`,
);

console.log(`Wrote version.json sha=${sha}`);
