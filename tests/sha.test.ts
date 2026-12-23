import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isRealSha, resolveSha } from "../scripts/resolve-sha.mjs";

describe("commit SHA resolution", () => {
  it("rejects placeholder SHA values", () => {
    expect(isRealSha("unknown")).toBe(false);
    expect(isRealSha("dev")).toBe(false);
    expect(isRealSha("baaf31cc14a9eac559eefadcced936c50c4d29e3")).toBe(true);
  });

  it("reads a committed COMMIT_SHA when git metadata is absent", async () => {
    const root = mkdtempSync(join(tmpdir(), "revolver-sha-"));
    writeFileSync(join(root, "COMMIT_SHA"), "baaf31cc14a9eac559eefadcced936c50c4d29e3\n");
    const previous = { ...process.env };
    for (const key of [
      "REVOLVER_GIT_SHA",
      "GIT_SHA",
      "COMMIT_SHA",
      "GITHUB_SHA",
      "VERCEL_GIT_COMMIT_SHA",
      "SOURCE_VERSION",
    ]) {
      delete process.env[key];
    }
    process.env.REVOLVER_SKIP_GITHUB_SHA = "1";
    try {
      await expect(resolveSha(root)).resolves.toBe("baaf31cc14a9eac559eefadcced936c50c4d29e3");
    } finally {
      process.env = previous;
    }
  });
});
