import { expect, it } from "vitest";

import { levelsOf } from "./atoms";

it("has two sharp levels far apart and two bands with a gap when they are close", () => {
  for (const { level, lines } of levelsOf(1, 150))
    for (const line of lines) expect(line).toBeCloseTo(level);
  const widthOf = (lines: number[]) => Math.max(...lines) - Math.min(...lines);
  for (const distance of [0, 0.15, 0.5]) {
    const [p, s] = levelsOf(distance, 90);
    expect(Math.min(...s.lines) - Math.max(...p.lines)).toBeGreaterThan(20);
    expect(widthOf(p.lines)).toBeCloseTo(30 * (1 - distance) ** 2);
    expect(Math.min(...p.lines)).toBeGreaterThan(0);
    expect(Math.max(...s.lines)).toBeLessThan(90);
  }
});
