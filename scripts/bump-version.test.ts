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
