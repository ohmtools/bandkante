import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, expect, test } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
let folder: string;

function git(...args: string[]) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !name.startsWith("GIT_") && name !== "SKIP_VERSION_BUMP",
    ),
  );
  const { status, stdout } = spawnSync(
    "git",
    ["-c", "user.name=T", "-c", "user.email=t@example.org", ...args],
    { cwd: folder, encoding: "utf8", env },
  );
  return { isDone: status === 0, said: stdout.trim() };
}
const version = (text: string) => JSON.parse(text).version as string;
const inCommit = () => version(git("show", "HEAD:package.json").said);
const inFolder = () =>
  version(fs.readFileSync(path.join(folder, "package.json"), "utf8"));
const write = (text: string) =>
  fs.writeFileSync(path.join(folder, "text"), text);
function change(text: string) {
  write(text);
  git("add", "text");
  return git("commit", "-m", text);
}

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(tmpdir(), "bump-version-"));
  for (const part of [".githooks", "scripts"])
    fs.cpSync(path.join(ROOT, part), path.join(folder, part), {
      recursive: true,
    });
  fs.writeFileSync(
    path.join(folder, "package.json"),
    `${JSON.stringify({ name: "t", version: "1.2.3" }, null, 2)}\n`,
  );
  git("init");
  git("config", "core.hooksPath", ".githooks");
  git("add", ".");
  git("commit", "-m", "start");
});
afterEach(() => fs.rmSync(folder, { recursive: true }));

test("each commit raises the version, an amended one only once", () => {
  change("one");
  expect(inCommit()).toBe("1.2.4");
  write("two");
  expect(git("commit", "-m", "two", "--", "text").isDone).toBe(true);
  expect(inCommit()).toBe("1.2.5");
  git("commit", "--amend", "-m", "two again");
  expect(inCommit()).toBe("1.2.5");
  expect(git("status", "--short").said).toBe("");
});

test("the commit after a revert gets a version that was never given out", () => {
  change("one");
  git("revert", "--no-edit", "HEAD");
  change("two");
  expect(inCommit()).toBe("1.2.5");
});

test("a commit refused for want of changes leaves no new version behind", () => {
  expect(git("commit", "-m", "nothing").isDone).toBe(false);
  expect(inFolder()).toBe("1.2.3");
  expect(git("status", "--short").said).toBe("");
  expect(git("commit", "--allow-empty", "-m", "empty").isDone).toBe(true);
  expect(inCommit()).toBe("1.2.4");
});

/** Merges with a conflict in the version, which is settled with the one of `side` */
function merge(branch: string, side = "--ours") {
  expect(git("merge", branch).isDone, "both raised it").toBe(false);
  git("checkout", side, "package.json");
  git("add", ".");
  expect(git("commit", "-m", "merge").isDone).toBe(true);
}
/** A commit of a file of its own, so that only the version is in conflict */
function add(file: string) {
  fs.writeFileSync(path.join(folder, file), file);
  git("add", file);
  git("commit", "-m", file);
}

test.each(["--ours", "--theirs"])(
  "a merge settled with %s gets a version that neither side had",
  (side) => {
    git("branch", "other");
    add("a");
    git("switch", "other");
    for (const file of ["b", "c", "d"]) add(file);
    expect(inCommit()).toBe("1.2.6");
    git("switch", "-");
    merge("other", side);
    expect(inCommit()).toBe("1.2.7");
  },
);

test("a merge counts the version that a merge before it has given", () => {
  for (const branch of ["first", "second", "third"]) git("branch", branch);
  git("switch", "first");
  add("a");
  add("b");
  git("switch", "second");
  add("c");
  merge("first");
  expect(inCommit()).toBe("1.2.6");
  git("switch", "third");
  add("d");
  merge("second");
  expect(inCommit()).toBe("1.2.7");
});

test("a merge that git makes without a conflict gets a version of its own, too", () => {
  git("branch", "other");
  add("a");
  git("switch", "other");
  add("b");
  expect(inCommit(), "no conflict").toBe("1.2.4");
  expect(git("merge", "-m", "both", "-").isDone).toBe(true);
  expect(inCommit()).toBe("1.2.5");
  expect(git("show", "-s", "--format=%s", "HEAD").said).toBe("both");
  expect(git("show", "-s", "--format=%s", "HEAD^1", "HEAD^2").said).toBe(
    "b\na",
  );
  expect(git("status", "--short").said).toBe("");

  git("switch", "-c", "ahead");
  add("c");
  git("switch", "-");
  expect(git("merge", "--no-ff", "--no-edit", "ahead").isDone).toBe(true);
  expect(inCommit()).toBe("1.2.7");
});

test("a merge without a commit of its own changes no version", () => {
  git("switch", "-c", "ahead");
  change("one");
  git("switch", "-");
  git("merge", "--squash", "ahead");
  expect(inCommit()).toBe("1.2.3");
  git("reset", "--hard");
  git("merge", "ahead");
  expect(git("rev-parse", "HEAD").said).toBe(git("rev-parse", "ahead").said);
});
