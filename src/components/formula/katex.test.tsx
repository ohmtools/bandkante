import { render } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { expect, test } from "vitest";

import { now } from "~/state/testing";

import Katex from "./katex";

test("a formula is set anew only when its source changes, not with the numbers beside it", () => {
  const [shown, setShown] = createSignal({ tex: "W_L", value: 1 });
  const { container } = render(() => <Katex tex={shown().tex} />);
  const formula = () => container.querySelector(".katex");
  const before = formula();
  expect(before).not.toBeNull();
  now(() => setShown({ tex: "W_L", value: 2 }));
  expect(formula()).toBe(before);
  now(() => setShown({ tex: "W_V", value: 2 }));
  expect(formula()).not.toBe(before);
});
