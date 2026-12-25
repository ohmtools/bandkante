import { describe, expect, it } from "vitest";

import type { Curve } from "~/lib/chart";
import { withoutSubscripts } from "~/lib/subscripts";
import { say, type TextKey } from "~/lib/texts";

import { expectClose, reference } from "../../../test/reference";
import { bipolar } from ".";
import { type Given, solved } from "./testing";

const chart = (name: string, given: Given = {}, log = false) =>
  bipolar.charts[name](solved(given), { language: "de", log });

const NAMES = Object.keys(bipolar.charts);

describe("texts and looks", () => {
  type Look = Pick<Curve, "name" | "colour" | "width" | "dashed">;
  interface Expected {
    titles: { x: string; y: string };
    description: string;
    note?: string;
    curves: (Look & { y: unknown })[];
    guides: { text: string }[];
    below: string[];
  }
  const { cases } = reference<
    Given,
    Expected,
    { sim: string; chart: string; log?: boolean }
  >("pictures-charts");

  it.each(cases.filter(({ sim }) => sim === "bipolar"))(
    "$name",
    ({ given, chart: name, log, expected }) => {
      const drawn = chart(name, given, log);
      expect({ x: drawn.x.title, y: drawn.y.title }).toEqual(expected.titles);
      const description = say("de", "chartDescription", {
        name: say("de", `charts.${name}` as TextKey),
        values: drawn.values,
      });
      expect(withoutSubscripts(description)).toBe(expected.description);
      expect(drawn.note).toBe(expected.note);
      expect(drawn.curves.map(({ x, y, ...look }) => look)).toEqual(
        expected.curves.map(({ y, ...look }) => look),
      );
      expect(drawn.guides.map(({ text }) => text)).toEqual([
        ...expected.guides.map(({ text }) => text),
        ...expected.below,
      ]);
    },
  );
});
