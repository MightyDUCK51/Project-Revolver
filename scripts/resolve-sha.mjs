import { createHash } from "node:crypto";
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

const BRANCH_ENV_KEYS = [
  "REVOLVER_GIT_BRANCH",
  "GITHUB_HEAD_REF",
  "GITHUB_REF_NAME",
  "CURSOR_GIT_BRANCH",
  "BRANCH_NAME",
  "HEAD_BRANCH",
];

const PLACEHOLDERS = new Set(["", "dev", "unknown", "null", "undefined"]);
const MATCH_IGNORE = new Set(["COMMIT_SHA", "src/generated-sha.ts", "public/version.json"]);

export function isRealSha(value) {
  if (!value) return false;
  const sha = String(value).trim();
  if (PLACEHOLDERS.has(sha.toLowerCase())) return false;
  return /^[0-9a-f]{7,40}$/i.test(sha);
}

export function gitBlobSha(buffer) {
  const body = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  return createHash("sha1").update(`blob ${body.length}\0`).update(body).digest("hex");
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

function branchFromEnv() {
  for (const key of BRANCH_ENV_KEYS) {
    const value = process.env[key]?.trim();
    if (value && value !== "HEAD" && !value.startsWith("refs/")) return value;
    const refMatch = value?.match(/^refs\/heads\/(.+)$/);
    if (refMatch) return refMatch[1];
  }
  return null;
}

async function githubJson(url) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "project-revolver-build",
      "Cache-Control": "no-cache",
    },
  });
  if (!response.ok) return null;
  return response.json();
}

async function candidateHeads(repo) {
  const stamp = Date.now();
  const seen = new Set();
  const heads = [];

  const push = (sha, ref, rank) => {
    if (!isRealSha(sha) || seen.has(sha)) return;
    seen.add(sha);
    heads.push({ sha, ref, rank });
  };

  const envBranch = branchFromEnv();
  if (envBranch) {
    const commit = await githubJson(
      `https://api.github.com/repos/${repo}/commits/${encodeURIComponent(envBranch)}?sha=${stamp}`,
    );
    if (commit?.sha) push(commit.sha, envBranch, 0);
  }

  const pulls = await githubJson(`https://api.github.com/repos/${repo}/pulls?state=open&per_page=30&sha=${stamp}`);
  if (Array.isArray(pulls)) {
    for (const pull of pulls) {
      push(pull?.head?.sha, pull?.head?.ref ?? `pr-${pull?.number}`, 1);
    }
  }

  const branches = await githubJson(`https://api.github.com/repos/${repo}/branches?per_page=100&sha=${stamp}`);
  if (Array.isArray(branches)) {
    for (const branch of branches) {
      const name = branch?.name;
      const rank = name === "main" || name === "master" ? 3 : 2;
      push(branch?.commit?.sha, name, rank);
    }
  }

  heads.sort((a, b) => a.rank - b.rank);
  return heads;
}

async function commitMatchesWorkspace(repo, root, sha) {
  const tree = await githubJson(
    `https://api.github.com/repos/${repo}/git/trees/${sha}?recursive=1&sha=${Date.now()}`,
  );
  if (!tree || !Array.isArray(tree.tree) || tree.truncated) return false;

  for (const entry of tree.tree) {
    if (entry.type !== "blob" || MATCH_IGNORE.has(entry.path)) continue;
    const localPath = join(root, entry.path);
    if (!existsSync(localPath)) return false;
    if (gitBlobSha(readFileSync(localPath)) !== entry.sha) return false;
  }
  return true;
}

async function fromGitHub(root) {
  if (process.env.REVOLVER_SKIP_GITHUB_SHA === "1") return null;
  const repo = process.env.GITHUB_REPOSITORY || "MightyDUCK51/Project-Revolver";
  try {
    const heads = await candidateHeads(repo);
    for (const head of heads) {
      if (await commitMatchesWorkspace(repo, root, head.sha)) return head.sha;
    }
  } catch {
    // Publish builders may be offline; COMMIT_SHA remains the last-resort fallback.
  }
  return null;
}

export async function resolveSha(root) {
  return fromEnv() || fromGit(root) || (await fromGitHub(root)) || fromCommittedFile(root);
}

export async function requireSha(root) {
  const sha = await resolveSha(root);
  if (!isRealSha(sha)) {
    throw new Error("Unable to resolve a real git commit SHA for version.json");
  }
  return sha;
}
