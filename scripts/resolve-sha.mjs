import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SHA_ENV_KEYS = [
  "REVOLVER_GIT_SHA",
  "GIT_SHA",
  "COMMIT_SHA",
  "GITHUB_SHA",
  "VERCEL_GIT_COMMIT_SHA",
  "SOURCE_VERSION",
  "CF_PAGES_COMMIT_SHA",
  "RENDER_GIT_COMMIT",
  "RAILWAY_GIT_COMMIT_SHA",
  "CURSOR_GIT_SHA",
  "CURSOR_COMMIT_SHA",
];

const PLACEHOLDERS = new Set(["", "dev", "unknown", "null", "undefined"]);

export function isRealSha(value) {
  if (!value) return false;
  const sha = String(value).trim();
  if (PLACEHOLDERS.has(sha.toLowerCase())) return false;
  return /^[0-9a-f]{7,40}$/i.test(sha);
}

function fromEnv() {
  for (const key of SHA_ENV_KEYS) {
    const value = process.env[key];
    if (isRealSha(value)) return value.trim();
  }
  return null;
}

function fromGit(root) {
  try {
    const sha = execSync("git rev-parse HEAD", {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (isRealSha(sha)) return sha;
  } catch {
    // Fall through to reading .git directly when the git binary is missing.
  }
  return fromGitDir(root);
}

function fromGitDir(root) {
  const gitDir = join(root, ".git");
  if (!existsSync(gitDir)) return null;
  try {
    const head = readFileSync(join(gitDir, "HEAD"), "utf8").trim();
    if (isRealSha(head)) return head;
    const refMatch = head.match(/^ref:\s*(.+)$/);
    if (!refMatch) return null;
    const ref = refMatch[1].trim();
    const refPath = join(gitDir, ref);
    if (existsSync(refPath)) {
      const sha = readFileSync(refPath, "utf8").trim();
      if (isRealSha(sha)) return sha;
    }
    const packed = join(gitDir, "packed-refs");
    if (existsSync(packed)) {
      for (const line of readFileSync(packed, "utf8").split("\n")) {
        if (!line || line.startsWith("#") || line.startsWith("^")) continue;
        const [sha, name] = line.trim().split(/\s+/);
        if (name === ref && isRealSha(sha)) return sha;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function fromCommittedFile(root) {
  const path = join(root, "COMMIT_SHA");
  if (!existsSync(path)) return null;
  const sha = readFileSync(path, "utf8").trim();
  return isRealSha(sha) ? sha : null;
}

async function fromGitHub() {
  if (process.env.REVOLVER_SKIP_GITHUB_SHA === "1") return null;
  const repo = process.env.GITHUB_REPOSITORY || "MightyDUCK51/Project-Revolver";
  const stamp = Date.now();
  const urls = [
    `https://api.github.com/repos/${repo}/commits/main?sha=${stamp}`,
    `https://api.github.com/repos/${repo}/pulls/1?sha=${stamp}`,
    `https://api.github.com/repos/${repo}/commits/cursor/gate1-playable-loop-3967?sha=${stamp}`,
  ];
  for (const url of urls) {
    try {
      const response = await fetch(url, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "project-revolver-build",
          "Cache-Control": "no-cache",
        },
      });
      if (!response.ok) continue;
      const data = await response.json();
      const sha = data?.head?.sha || data?.sha;
      if (isRealSha(sha)) return sha;
    } catch {
      // Publish builders may be offline; the committed COMMIT_SHA remains the fallback.
    }
  }
  return null;
}

export async function resolveSha(root) {
  return fromEnv() || fromGit(root) || (await fromGitHub()) || fromCommittedFile(root);
}

export async function requireSha(root) {
  const sha = await resolveSha(root);
  if (!isRealSha(sha)) {
    throw new Error("Unable to resolve a real git commit SHA for version.json");
  }
  return sha;
}
