import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";

type RunOptions = Parameters<AxeBuilder["options"]>[0];

/** What the browser or its library sets as mathematics follows rules of its own */
const FORMULA = "math, .katex";

/** The marks lie on the track of their slider, a point each: they are pressed where they are seen. */
const MARK = /: (Regler dorthin setzen|move the slider there)$/;

/** Resolves once nothing moves any more */
export const settled = (page: Page) =>
  page.evaluate(async () => {
    const frame = () => new Promise(requestAnimationFrame);
    await document.fonts.ready;
    await frame();
    do await frame();
    while (document.getAnimations().some((one) => one.playState === "running"));
  });

/**
 * What someone looking at the page would find wrong with where things are, empty when nothing is.
 * `covered`: something lies over the page.
 */
export const misplaced = (page: Page, { covered = false } = {}) =>
  page.evaluate(
    ({ covered, FORMULA, MARK }) => {
      const problems = new Set<string>();
      const { documentElement: root } = document;
      if (root.scrollWidth > innerWidth)
        problems.add(`the page is ${root.scrollWidth}px wide`);
      if (root.scrollHeight > innerHeight)
        problems.add(`the page is ${root.scrollHeight}px tall`);
      if (scrollX || scrollY) problems.add("the page has scrolled");

      const shown = (element: Element) => {
        if (
          !element.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          })
        )
          return false;
        for (let one: Element | null = element; one; one = one.parentElement) {
          const { width, height } = one.getBoundingClientRect();
          const forScreenReaders = width <= 1 && height <= 1;
          if (forScreenReaders && getComputedStyle(one).overflow !== "visible")
            return false;
        }
        return true;
      };
      for (const box of document.body.querySelectorAll("*")) {
        const { overflowX, overflowY } = getComputedStyle(box);
        const goesDown =
          /auto|scroll/.test(overflowY) &&
          box.scrollHeight > box.clientHeight + 1;
        const goesAcross =
          /auto|scroll/.test(overflowX) &&
          box.scrollWidth > box.clientWidth + 1;
        if (goesDown && goesAcross && shown(box))
          problems.add("a region scrolls in both directions");
      }
      const escapesClipping = (element: Element) =>
        element.matches(":popover-open, dialog:modal") ||
        getComputedStyle(element).position === "fixed";

      const checkPlace = (text: string, parent: Element, box: DOMRect) => {
        if (!box.width) return;
        // What has to be visible: the text, or the region it can be scrolled into view in
        let { left, right, top, bottom } = box;
        for (
          let around: Element | null = parent;
          around && around !== root;
          around = around.parentElement
        ) {
          const { overflowX, overflowY, textOverflow } =
            getComputedStyle(around);
          const edge = around.getBoundingClientRect();
          // Text that gives way as a whole wraps into a line out of sight
          if (overflowY === "clip" && top >= edge.bottom - 1) return;
          if (/auto|scroll/.test(overflowX)) ({ left, right } = edge);
          else if (
            overflowX !== "visible" &&
            (left < edge.left - 1 || right > edge.right + 1)
          ) {
            problems.add(
              `"${text}" is ${textOverflow === "ellipsis" ? "shortened" : "cut off"}`,
            );
            ({ left, right } = edge);
          }
          if (/auto|scroll/.test(overflowY)) ({ top, bottom } = edge);
          else if (
            overflowY !== "visible" &&
            (top < edge.top - 1 || bottom > edge.bottom + 1)
          ) {
            problems.add(`"${text}" is cut off above or below`);
            ({ top, bottom } = edge);
          }
          if (escapesClipping(around)) break;
        }
        if (
          left < -1 ||
          right > innerWidth + 1 ||
          top < -1 ||
          bottom > innerHeight + 1
        )
          problems.add(`"${text}" leaves the window`);
      };
      const texts = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT,
      );
      while (texts.nextNode()) {
        const text = texts.currentNode.nodeValue!.trim();
        const parent = texts.currentNode.parentElement!;
        if (
          !text ||
          parent.closest(`script, style, ${FORMULA}`) ||
          !shown(parent)
        )
          continue;
        const range = document.createRange();
        range.selectNodeContents(texts.currentNode);
        checkPlace(text, parent, range.getBoundingClientRect());
      }
      for (const formula of document.querySelectorAll(FORMULA)) {
        if (formula.parentElement!.closest(FORMULA) || !shown(formula))
          continue;
        checkPlace(
          formula.textContent!.trim(),
          formula.parentElement!,
          formula.getBoundingClientRect(),
        );
      }

      if (covered) return [...problems];
      const scroller = (element: Element) => {
        let box = element.parentElement;
        while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY))
          box = box.parentElement;
        return box;
      };
      const controls = [
        ...document.querySelectorAll(
          "a[href], button, input, textarea, [role=tab], [role=slider]",
        ),
      ].filter(shown);
      const places = controls.map((control) => ({
        control,
        name: (
          control.getAttribute("aria-label") ||
          control.textContent ||
          control.id
        ).trim(),
        box: control.getBoundingClientRect(),
        within: scroller(control),
      }));
      for (const [i, a] of places.entries())
        for (const b of places.slice(i + 1)) {
          if (
            a.within !== b.within ||
            a.control.contains(b.control) ||
            b.control.contains(a.control)
          )
            continue;
          const across =
            Math.min(a.box.right, b.box.right) -
            Math.max(a.box.left, b.box.left);
          const down =
            Math.min(a.box.bottom, b.box.bottom) -
            Math.max(a.box.top, b.box.top);
          const isMark =
            (a.control.role === "slider" && MARK.test(b.name)) ||
            (b.control.role === "slider" && MARK.test(a.name));
          if (across > 1 && down > 1 && !isMark)
            problems.add(`"${b.name}" lies on "${a.name}"`);
        }
      return [...problems];
    },
    { covered, FORMULA, MARK },
  );

/** What breaks the design's rules of type and shape, empty when nothing does */
export const offStyle = (page: Page) =>
  page.evaluate((FORMULA) => {
    const problems = new Set<string>();
    const pixel = new OffscreenCanvas(1, 1).getContext("2d", {
      willReadFrequently: true,
    })!;
    const paints = (colour: string) => {
      pixel.clearRect(0, 0, 1, 1);
      pixel.fillStyle = colour;
      pixel.fillRect(0, 0, 1, 1);
      return pixel.getImageData(0, 0, 1, 1).data[3] > 0;
    };
    const buttons = [...document.querySelectorAll("button")].map((one) =>
      one.getBoundingClientRect(),
    );
    for (const element of document.body.querySelectorAll("*")) {
      if (element.closest(`script, style, ${FORMULA}`)) continue;
      if (
        !element.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        })
      )
        continue;
      const style = getComputedStyle(element);
      const text = (
        element.getAttribute("aria-label") ??
        element.textContent ??
        ""
      ).trim();
      const what = `<${element.localName}> "${text.slice(0, 40)}"`;

      const hasText = [...element.childNodes].some(
        (node) => node.nodeType === 3 && node.nodeValue!.trim(),
      );
      if (hasText || element.matches("input, textarea")) {
        // 11px is for scales and charts, a subscript is as large as its text wants it
        if (
          !["11px", "12px", "14px", "16px"].includes(style.fontSize) &&
          !element.closest("sub, svg")
        )
          problems.add(`${what} is set in ${style.fontSize}`);
        if (style.textTransform !== "none")
          problems.add(`${what} is ${style.textTransform}`);
        // A letter in a text looks as it does in a formula
        if (!/^"?(Geist|KaTeX)/.test(style.fontFamily))
          problems.add(`${what} is set in ${style.fontFamily}`);
      }

      const { left, right, top, bottom, width, height } =
        element.getBoundingClientRect();
      const isLine = width < 4 || height < 4;
      const isClipped =
        getComputedStyle(element.parentElement!).overflow !== "visible";
      const framed = (["Top", "Right", "Bottom", "Left"] as const).every(
        (side) =>
          parseFloat(style[`border${side}Width`]) &&
          paints(style[`border${side}Color`]),
      );
      if (isLine || isClipped || !(framed || paints(style.backgroundColor)))
        continue;
      // Two buttons that share an edge have corners at their ends only
      const joinedAt = (x: number) =>
        element.localName === "button" &&
        buttons.some(
          (one) =>
            one.top === top &&
            one.left !== left &&
            [one.left, one.right].some((edge) => Math.abs(edge - x) <= 1),
        );
      const [atLeft, atRight] = [
        left <= 0 || joinedAt(left),
        right >= innerWidth || joinedAt(right),
      ];
      const [atTop, atBottom] = [top <= 0, bottom >= innerHeight];
      const sharp = [
        !atLeft && !atTop && style.borderTopLeftRadius,
        !atRight && !atTop && style.borderTopRightRadius,
        !atLeft && !atBottom && style.borderBottomLeftRadius,
        !atRight && !atBottom && style.borderBottomRightRadius,
      ].includes("0px");
      if (sharp) problems.add(`${what} has sharp corners`);
    }
    return [...problems];
  }, FORMULA);

/** What axe finds, as "rule: element, message" */
export async function violations(page: Page) {
  const menu = page
    .locator("[role=menu], [role=listbox]")
    .filter({ visible: true });
  const rules = {
    "target-size": { enabled: true },
    // Has a test of its own
    region: { enabled: false },
    // The page lies behind a menu open as a drawer; axe grants that to dialogs alone
    "page-has-heading-one": { enabled: (await menu.count()) === 0 },
    "landmark-one-main": { enabled: (await menu.count()) === 0 },
    // A tile says its caption first and shows it below its value
    "label-content-name-mismatch": { enabled: false },
    // The card of the guide broke both
    "scrollable-region-focusable": { enabled: !process.env.OLD },
    "heading-order": { enabled: !process.env.OLD },
  };
  return found(page, { resultTypes: ["violations"], rules });
}

/** What a screen reader cannot jump to, because it lies in no landmark */
export const outsideOfLandmarks = (page: Page) =>
  found(page, { runOnly: ["region"] });

async function found(page: Page, options: RunOptions) {
  await page
    .getByRole("button", { name: MARK })
    .evaluateAll((marks) =>
      marks.forEach((mark) => mark.setAttribute("data-mark-of-test", "")),
    );
  // In the page itself, not in a second one: that takes half as long
  const { violations } = await new AxeBuilder({ page })
    .setLegacyMode()
    .exclude("[data-mark-of-test]")
    .options(options)
    .analyze();
  return violations.flatMap(({ id, nodes }) =>
    nodes.map(({ html, any, failureSummary }) =>
      [id, html.slice(0, 160), any[0]?.message ?? failureSummary].join(": "),
    ),
  );
}
