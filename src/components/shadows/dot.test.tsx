import { render } from "@solidjs/testing-library";
import { expect, test } from "vitest";

import { SHADOW_TOKENS } from "~/components/canvas/paper";
import { COLOURS } from "~/lib/shadows";

import { Dot, LineOf } from "./dot";

test("a dot and a line have the colour of their curve, on the page and in a popup", () => {
  const { container } = render(() => (
    <>
      {COLOURS.map((colour) => (
        <div>
          <i style={{ background: `var(--${SHADOW_TOKENS[colour]})` }} />
          <Dot colour={colour} class="size-4" />
          <div class="popup-glass">
            <Dot colour={colour} class="size-4" />
            <LineOf colour={colour} />
          </div>
        </div>
      ))}
    </>
  ));
  const lines = [...container.querySelectorAll("path")];
  const colours = [...container.children].map((row) =>
    [...row.querySelectorAll("i, span")].map(
      (one) => getComputedStyle(one).backgroundColor,
    ),
  );
  expect(new Set(colours.map(([curve]) => curve)).size).toBe(COLOURS.length);
  for (const [i, [curve, onPage, inPopup]] of colours.entries())
    expect([onPage, inPopup], COLOURS[i]).toEqual([curve, curve]);
  expect(lines.map((line) => getComputedStyle(line).stroke)).toEqual(
    colours.map(([curve]) => curve),
  );
});
