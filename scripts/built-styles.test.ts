import { createBuilder, type Rollup } from "vite";
import { expect, test } from "vitest";

/** All style sheets, as `vite build` makes them */
async function builtStyles() {
  const { NODE_ENV } = process.env;
  process.env.NODE_ENV = "production";
  let bundle: Rollup.OutputBundle = {};
  const builder = await createBuilder({
    mode: "production",
    logLevel: "error",
    build: { write: false },
    plugins: [
      {
        name: "built-styles",
        generateBundle(_, made) {
          if (this.environment.name === "client") bundle = made;
        },
      },
    ],
  });
  await builder.build(builder.environments.client);
  process.env.NODE_ENV = NODE_ENV;
  return Object.values(bundle)
    .filter((it) => it.type === "asset")
    .filter(({ fileName }) => fileName.endsWith(".css"))
    .map(({ source }) => String(source))
    .join("\n");
}

test(
  "the glass of popups and toasts is blurred in Safari before 18, too, which knows only its own name for it",
  { timeout: 60_000 },
  async () => {
    const rules = [...(await builtStyles()).matchAll(/\{([^{}]*)\}/g)].map(
      ([, rule]) => rule!,
    );
    const blurred = (name: string) =>
      rules.filter((rule) =>
        new RegExp(`(^|;)\\s*${name}:\\s*blur\\(24px\\)`).test(rule),
      ).length;
    expect(blurred("backdrop-filter")).toBeGreaterThan(0);
    expect(blurred("-webkit-backdrop-filter")).toBe(blurred("backdrop-filter"));
  },
);
