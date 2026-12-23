import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

function resolveSha(): string {
  const fromEnv =
    process.env.REVOLVER_GIT_SHA ||
    process.env.GITHUB_SHA ||
    process.env.COMMIT_SHA ||
    process.env.VERCEL_GIT_COMMIT_SHA;
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  try {
    return execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

function versionPlugin(): Plugin {
  const write = (dir: string) => {
    mkdirSync(dir, { recursive: true });
    const payload = {
      name: "Project Revolver",
      cut: "2026-12-22",
      gate: 1,
      sha: resolveSha(),
      builtAt: new Date().toISOString(),
    };
    writeFileSync(`${dir}/version.json`, `${JSON.stringify(payload, null, 2)}\n`);
  };

  return {
    name: "revolver-version",
    buildStart() {
      write("public");
    },
    configureServer() {
      write("public");
    },
    closeBundle() {
      write("dist");
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [versionPlugin()],
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
  },
  build: {
    target: "es2022",
    sourcemap: true,
  },
});
