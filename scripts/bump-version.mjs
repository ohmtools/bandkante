import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const FILE = "package.json";

function git(args, { input, env } = {}) {
  return execFileSync("git", args, {
    encoding: "utf8",
    input,
    env: { ...process.env, ...env },
    stdio: ["pipe", "pipe", "ignore"],
    maxBuffer: 2 ** 26,
  }).trimEnd();
}

function tryGit(args, options) {
  try {
    return git(args, options);
  } catch {
    return null;
  }
}

function versionOf(text) {
  try {
    return JSON.parse(text).version ?? null;
  } catch {
    return null;
  }
}

// Bun writes the file in this format, so only the version's line changes.
function withVersion(text, version) {
  return JSON.stringify({ ...JSON.parse(text), version }, null, 2) + "\n";
}

// The hook starts bun with `exec`, so the parent process is `git commit` itself.
function gitCommitArgs() {
  try {
    return fs.readFileSync(`/proc/${process.ppid}/cmdline`, "utf8").split("\0");
  } catch {
    try {
      const ps = ["-o", "args=", "-p", String(process.ppid)];
      return execFileSync("ps", ps, { encoding: "utf8" }).trim().split(/\s+/);
    } catch {
      return [];
    }
  }
}

// `git commit <paths>` commits from a temporary `next-index-*.lock` and then keeps `index.lock`
// as the real index: without the new version in both, the index stays one version behind HEAD.
function indexes() {
  const current = process.env.GIT_INDEX_FILE;
  if (!current || !path.basename(current).startsWith("next-index-"))
    return [undefined];
  return [
    current,
    path.join(git(["rev-parse", "--absolute-git-dir"]), "index.lock"),
  ];
}

function setStaged(version, index) {
  const env = index ? { GIT_INDEX_FILE: index } : undefined;
  const entry = tryGit(["ls-files", "-s", "--", FILE], { env });
  if (!entry) return;
  const text = git(["show", `:${FILE}`], { env });
  if (versionOf(text) === version) return;
  const blob = git(["hash-object", "-w", "--stdin"], {
    input: withVersion(text, version),
  });
  git(
    ["update-index", "--cacheinfo", `${entry.split(" ")[0]},${blob},${FILE}`],
    { env },
  );
}

const patchOf = (version) =>
  /^(\d+)\.(\d+)\.(\d+)$/
    .exec(version ?? "")
    ?.slice(1)
    .map(Number);

const isLater = (one, other) => {
  const at = one.findIndex((number, i) => number !== other[i]);
  return at >= 0 && one[at] > other[at];
};

/** The highest version up to the commits: a revert takes the one of its commit back, which is given out all the same. */
function highest(commits) {
  const how = ["--format=", "-p", "-m", "-U0", "--no-color"];
  const log = ["log", ...how, ...commits, "--", FILE];
  const given = (tryGit(log) ?? "").matchAll(/^\+ {2}"version": "([^"]+)"/gm);
  return [...given]
    .map(([, version]) => patchOf(version))
    .filter(Boolean)
    .reduce((high, one) => (isLater(one, high) ? one : high), [0, 0, 0]);
}

if (process.env.SKIP_VERSION_BUMP) process.exit(0);

const args = gitCommitArgs();
const isAmend = args.includes("--amend");
// Git looks only after the hook whether there is anything to commit.
const merged = tryGit(["rev-parse", "-q", "--verify", "MERGE_HEAD"]);
const isRefused =
  !isAmend &&
  !args.includes("--allow-empty") &&
  merged === null &&
  tryGit(["diff", "--cached", "--quiet", "HEAD"]) !== null;
if (isRefused) process.exit(0);

// Compared with HEAD, every amend would raise the version again.
const base = isAmend ? "HEAD~1" : "HEAD";
const before = tryGit(["show", `${base}:${FILE}`]);
const isFirstCommit = before === null;
if (isFirstCommit) process.exit(0);

const old = versionOf(before);
const staged = versionOf(git(["show", `:${FILE}`]));
let target = staged;
const given = [old];
if (merged) given.push(versionOf(tryGit(["show", `${merged}:${FILE}`])));
if (given.includes(staged)) {
  const parts = patchOf(staged);
  if (!parts) {
    console.warn(
      `bump-version: "${staged}" is not major.minor.patch, left alone.`,
    );
    process.exit(0);
  }
  const last = highest(merged ? [base, merged] : [base]);
  const [major, minor, patch] = isLater(last, parts) ? last : parts;
  target = `${major}.${minor}.${patch + 1}`;
}

if (target !== staged) {
  for (const index of indexes()) setStaged(target, index);

  const work = fs.readFileSync(FILE, "utf8");
  if (versionOf(work) === staged)
    fs.writeFileSync(FILE, withVersion(work, target));
  else
    console.warn(
      `bump-version: ${FILE} has an unstaged version change, left alone.`,
    );
  console.log(`bump-version: ${old} -> ${target}`);
}
