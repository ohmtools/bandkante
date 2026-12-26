import type { Page } from "@playwright/test";

import { drawn, expect, test, WITHOUT_MOTION } from "./app";
import { BENCHES, openAnew } from "./bench";

test.use(WITHOUT_MOTION);

/** Of two lines, what is raised or lowered in one reaches this far into the other, px. */
const BETWEEN_LINES = 2;

const SIZES = [
  [360, 740],
  [400, 800],
  [640, 900],
  [844, 390],
  [1024, 768],
  [1440, 900],
];

/** Pairs of texts and controls that lie on each other. What sticks covers the rest, so it is a group of its own. */
const onEachOther = (page: Page) =>
  page.evaluate((betweenLines) => {
    type Label = {
      name: string;
      element: Element;
      group: Element | null;
    } & Record<"left" | "right" | "top" | "bottom", number>;
    const above = (element: Element | null) => {
      const all: Element[] = [];
      for (let one = element; one; one = one.parentElement) all.push(one);
      return all;
    };
    const labels: Label[] = [];
    const add = (name: string, element: Element, box: DOMRect) => {
      if (!element.checkVisibility({ visibilityProperty: true })) return;
      let { left, right, top, bottom } = box;
      let group: Element | null = null;
      for (const one of above(element)) {
        const { overflow, clipPath, position } = getComputedStyle(one);
        if (overflow !== "visible" || clipPath !== "none") {
          const edge = one.getBoundingClientRect();
          left = Math.max(left, edge.left);
          right = Math.min(right, edge.right);
          top = Math.max(top, edge.top);
          bottom = Math.min(bottom, edge.bottom);
        }
        if (position === "sticky") group ??= one;
      }
      if (right - left < 1 || bottom - top < 1) return;
      labels.push({ name, element, group, left, right, top, bottom });
    };

    const main = document.querySelector("main")!;
    for (const formula of main.querySelectorAll(".katex-html"))
      add(formula.textContent, formula, formula.getBoundingClientRect());
    for (const button of main.querySelectorAll("button"))
      add(
        button.getAttribute("aria-label") ?? button.textContent,
        button,
        button.getBoundingClientRect(),
      );
    const texts = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const { textContent, parentElement } = texts.currentNode;
      if (!textContent?.trim() || parentElement!.closest(".katex")) continue;
      const range = document.createRange();
      range.selectNodeContents(texts.currentNode);
      for (const line of range.getClientRects())
        add(textContent, parentElement!, line);
    }

    return labels.flatMap((a, i) =>
      labels
        .slice(i + 1)
        .filter(
          (b) =>
            a.group === b.group &&
            !a.element.contains(b.element) &&
            !b.element.contains(a.element) &&
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) >
              betweenLines,
        )
        .map((b) => `${a.name} / ${b.name}`),
    );
  }, BETWEEN_LINES);

for (const [width, height] of SIZES)
  for (const panel of ["measure", "guide"])
    test(`${width} × ${height}, with the panel "${panel}": no label lies on another`, async ({
      app,
      page,
    }) => {
      await page.addInitScript((panel) => {
        // The empty page between two simulations has no storage.
        if (location.protocol === "about:") return;
        localStorage.setItem("bandkante:panels", JSON.stringify([panel]));
      }, panel);
      await page.setViewportSize({ width, height });
      for (const { sim } of BENCHES) {
        await openAnew(app, `#sim=${sim}`);
        await drawn(app.lens);
        expect(await onEachOther(page), sim).toEqual([]);
      }
    });
