import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { gitBlobSha, isRealSha, resolveSha } from "../scripts/resolve-sha.mjs";

const MAIN_SHA = "feef309ee099c729584bf7409d42a48ee0b08466";
const PR_SHA = "dca81128b1fd29b04510c05b1caf5b7b2ed57649";

function clearShaEnv() {
  for (const key of [
    "REVOLVER_GIT_SHA",
    "GIT_SHA",
    "COMMIT_SHA",
    "GITHUB_SHA",
    "VERCEL_GIT_COMMIT_SHA",
    "SOURCE_VERSION",
    "REVOLVER_GIT_BRANCH",
    "GITHUB_HEAD_REF",
    "GITHUB_REF_NAME",
  ]) {
    delete process.env[key];
  }
}

describe("commit SHA resolution", () => {
  const previousFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = previousFetch;
    vi.restoreAllMocks();
  });

  it("rejects placeholder SHA values", () => {
    expect(isRealSha("unknown")).toBe(false);
    expect(isRealSha("dev")).toBe(false);
    expect(isRealSha("baaf31cc14a9eac559eefadcced936c50c4d29e3")).toBe(true);
  });

  it("reads a committed COMMIT_SHA when git metadata is absent", async () => {
    const root = mkdtempSync(join(tmpdir(), "revolver-sha-"));
    writeFileSync(join(root, "COMMIT_SHA"), "baaf31cc14a9eac559eefadcced936c50c4d29e3\n");
    const previous = { ...process.env };
    clearShaEnv();
    process.env.REVOLVER_SKIP_GITHUB_SHA = "1";
    try {
      await expect(resolveSha(root)).resolves.toBe("baaf31cc14a9eac559eefadcced936c50c4d29e3");
    } finally {
      process.env = previous;
    }
  });

  it("matches a gitless workspace to the published branch head instead of main", async () => {
    const root = mkdtempSync(join(tmpdir(), "revolver-sha-match-"));
    mkdirSync(join(root, "src"), { recursive: true });
    writeFileSync(join(root, "README.md"), "gate 2 branch\n");
    writeFileSync(join(root, "src", "main.ts"), "export const gate = 2;\n");
    writeFileSync(join(root, "COMMIT_SHA"), `${MAIN_SHA}\n`);

    const readmeSha = gitBlobSha("gate 2 branch\n");
    const mainSha = gitBlobSha("export const gate = 2;\n");

    const previous = { ...process.env };
    clearShaEnv();
    delete process.env.REVOLVER_SKIP_GITHUB_SHA;

    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

      if (url.includes("/pulls?state=open")) {
        return json([{ number: 2, head: { sha: PR_SHA, ref: "cursor/gate2-hazards-boss-loot-4cbd" } }]);
      }
      if (url.includes("/branches?")) {
        return json([
          { name: "main", commit: { sha: MAIN_SHA } },
          { name: "cursor/gate2-hazards-boss-loot-4cbd", commit: { sha: PR_SHA } },
        ]);
      }
      if (url.includes(`/git/trees/${PR_SHA}`)) {
        return json({
          truncated: false,
          tree: [
            { path: "README.md", type: "blob", sha: readmeSha },
            { path: "src/main.ts", type: "blob", sha: mainSha },
          ],
        });
      }
      if (url.includes(`/git/trees/${MAIN_SHA}`)) {
        return json({
          truncated: false,
          tree: [
            { path: "README.md", type: "blob", sha: gitBlobSha("gate 1 main\n") },
            { path: "src/main.ts", type: "blob", sha: gitBlobSha("export const gate = 1;\n") },
          ],
        });
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    try {
      await expect(resolveSha(root)).resolves.toBe(PR_SHA);
    } finally {
      process.env = previous;
    }
  });
});
