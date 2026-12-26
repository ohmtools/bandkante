import fs from "node:fs";
import path from "node:path";

import { expect, test } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
const found = (text: string, what: RegExp) =>
  [...text.matchAll(what)].map(([, name]) => name);

const PICTURES = /(?:src|srcset)="([^"]+)"/g;
const LINKS = /\]\((?!https?:|#)([^)#]+)[^)]*\)/g;
/** `src/lib/`, `lib/{crystal,junction}/`: folders of the project, from its root or from `src` */
const PATHS = /`((?:src|test|scripts|e2e|lib|state|components)\/[^`\s]*)`/g;

test.each([
  "README.md",
  "README.en.md",
  "CLAUDE.md",
  "DESIGN.md",
  "src/NOTES.md",
])("%s names files that exist", (document) => {
  const text = read(document);
  const beside = [...found(text, PICTURES), ...found(text, LINKS)].filter(
    (file) => !fs.existsSync(path.join(root, path.dirname(document), file)),
  );
  const inCode = found(text, PATHS).filter((file) =>
    [root, path.join(root, "src")].every(
      (cwd) => fs.globSync(file, { cwd }).length === 0,
    ),
  );
  expect([...beside, ...inCode]).toEqual([]);
});

test.each([
  ["README.md", "Läuft im Browser"],
  ["README.en.md", "Runs in the browser"],
])("the pictures of %s speak its language", (document, words) => {
  const pictures = found(read(document), PICTURES);
  expect(pictures).toHaveLength(2);
  for (const picture of pictures)
    expect(read(picture.replace(/png$/, "svg")), picture).toContain(words);
});
