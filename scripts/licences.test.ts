import { readFileSync } from "node:fs";
import { createBuilder, type Rollup } from "vite";
import { expect, test } from "vitest";

/** What `vite build` makes, by the names of the files */
async function builtApp() {
  let bundle: Rollup.OutputBundle = {};
  const builder = await createBuilder({
    logLevel: "error",
    build: { write: false },
    plugins: [
      {
        name: "built-app",
        generateBundle: {
          order: "post",
          handler(_, made) {
            if (this.environment.name === "client") bundle = made;
          },
        },
      },
    ],
  });
  await builder.build(builder.environments.client);
  return (name: string) => {
    const file = bundle[name];
    return file?.type === "asset" ? String(file.source) : "";
  };
}

test(
  "the licence of all that is in the app goes with it, and the app's own",
  { timeout: 60_000 },
  async () => {
    const textOf = await builtApp();
    const packages = [
      ...textOf("licenses.md").matchAll(/^## (\S+) - .*\n\n\S/gm),
    ].map(([, name]) => name);
    expect(packages).toEqual(
      expect.arrayContaining([
        "@fontsource-variable/geist",
        "@fontsource-variable/geist-mono",
        "@lucide/solid",
        "@solidjs/web",
        "@ui-sdk/core",
        "katex",
        "solid-js",
        "tailwindcss",
        "workbox-core",
      ]),
    );
    expect(textOf("LICENSE")).toBe(readFileSync("LICENSE", "utf8"));
  },
);
