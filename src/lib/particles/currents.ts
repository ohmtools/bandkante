import type { JunctionState } from "~/lib/junction/state";

/** How strongly a part of the current of a junction is seen */
export interface Current {
  name:
    | "electrons injected into p"
    | "over the barrier"
    | "holes injected into n"
    | "recombination in the depletion zone"
    | "tunnel"
    | "tunnel backwards"
    | "generation in the depletion zone"
    | "breakdown"
    | "light pairs";
  count: number;
  /** For each one so many passes per second */
  rate: number;
}

/** For a current density in A/cm² */
const passing = (j: number, { j0 = 1e-12, perDecade = 1.1, most = 14 } = {}) =>
  Math.abs(j) > j0
    ? Math.min(most, perDecade * Math.log10(Math.abs(j) / j0))
    : 0;

const RATE = 0.3;

/** By the logarithm: beside the injected holes nobody would see the electrons. */
export function currentsOf({
  settings,
  values,
  light,
  jn,
  jTh,
}: JunctionState): Current[] {
  const { metal } = settings;
  const { jpS, jRLZ, jT, jBR, jph } = values;
  const generated = [jRLZ, jn, jpS].reduce(
    (sum, j) => sum + Math.max(0, -j),
    0,
  );
  const tunnel = { j0: 1e-9, perDecade: 1.4 };

  // What flows to a metal is one current, whose parts share its carriers.
  const all = Math.abs(jTh) + Math.abs(jpS) + Math.abs(jRLZ);
  const countOf = (j: number, options = {}) => {
    if (!(j > 0)) return 0;
    return metal ? passing(all) * (j / all) : passing(j, options);
  };

  const counts: Record<Current["name"], number> = {
    "electrons injected into p": countOf(jn),
    "over the barrier": countOf(Math.abs(jTh)),
    "holes injected into n": countOf(jpS),
    "recombination in the depletion zone": countOf(jRLZ, {
      perDecade: 0.8,
      most: 6,
    }),
    tunnel: passing(Math.max(0, jT), tunnel),
    "tunnel backwards": passing(Math.min(0, jT), tunnel),
    "generation in the depletion zone":
      settings.U < 0 ? countOf(generated, { perDecade: 0.6, most: 4 }) : 0,
    breakdown: passing(jBR, { j0: 1e-9, perDecade: 1.6 }),
    "light pairs": light ? passing(jph, tunnel) : 0,
  };
  return Object.entries(counts).map(([name, count]) => ({
    name: name as Current["name"],
    count,
    rate: name === "over the barrier" ? 0.4 : RATE,
  }));
}
