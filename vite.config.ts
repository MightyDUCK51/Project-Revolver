import { mkdirSync, writeFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import { requireSha } from "./scripts/resolve-sha.mjs";

function versionPlugin(): Plugin {
  let sha = "dev";

  const write = (dir: string) => {
    mkdirSync(dir, { recursive: true });
    const payload = {
      name: "Chamber-6",
      cut: "2026-12-23b",
      gate: 1,
      sha,
      builtAt: new Date().toISOString(),
    };
    writeFileSync(`${dir}/version.json`, `${JSON.stringify(payload, null, 2)}\n`);
  };

  return {
    name: "revolver-version",
    async buildStart() {
      sha = await requireSha(process.cwd());
      write("public");
      writeFileSync("src/generated-sha.ts", `export const BUILD_SHA = ${JSON.stringify(sha)};\n`);
    },
    async configureServer() {
      sha = await requireSha(process.cwd());
      write("public");
    },
    transformIndexHtml(html) {
      return html
        .replace(
          /<meta name="revolver-sha" content="[^"]*"\s*\/?>/,
          `<meta name="revolver-sha" content="${sha}" />`,
        )
        .replace(
          /<meta name="revolver-cut" content="[^"]*"\s*\/?>/,
          `<meta name="revolver-cut" content="2026-12-23b" />`,
        );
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
