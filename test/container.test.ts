import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vitest";

const read = (file: string) =>
  fs.readFileSync(path.resolve(import.meta.dirname, "..", file), "utf8");
const CONFIGURATION = "static-web-server.toml";

const cacheRules = (configuration: string) =>
  Object.fromEntries(
    configuration
      .split("[[advanced.headers]]")
      .slice(1)
      .map((rule) => [
        /^source = "(.*)"$/m.exec(rule)![1],
        /^Cache-Control = "(.*)"$/m.exec(rule)![1],
      ]),
  );

test("browsers keep the files that exist for a year, and no worker, so that an older one arrives", () => {
  const folder = fs.mkdtempSync(path.join(tmpdir(), "container-"));
  try {
    fs.mkdirSync(path.join(folder, "dist/client/assets"), { recursive: true });
    for (const name of ["index-B_x-1.js", "index-2.css"])
      fs.writeFileSync(path.join(folder, "dist/client/assets", name), "");
    fs.writeFileSync(path.join(folder, CONFIGURATION), read(CONFIGURATION));
    const [, naming] = /^RUN (assets=(?:.*\\\n)*.*)$/m.exec(
      read("Containerfile"),
    )!;
    execFileSync("sh", ["-c", naming], { cwd: folder });
    const named = fs.readFileSync(path.join(folder, CONFIGURATION), "utf8");
    expect(cacheRules(named)).toEqual({
      "**": "no-cache",
      "/sw.js": "no-store",
      "/assets/{index-2.css,index-B_x-1.js}":
        "public, max-age=31536000, immutable",
    });
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
});

test("every file is newer than the browser's copy, so that the page of an older image arrives", () => {
  const [, all] = read(CONFIGURATION).split("[[advanced.headers]]");
  expect(all).toContain('source = "**"');
  const [, date] = /^Last-Modified = "(.*)"$/m.exec(all) ?? [];
  expect(Date.parse(date)).toBe(0);
});
