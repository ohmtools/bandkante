import type { Language } from "~/lib/language";

import { say } from ".";

/** Where something stands in the lecture notes, as the data write it: "p. 50, supplement p. 7" */
export interface Reference {
  pages?: string;
  /** It does not stand there itself. */
  how?: "derived" | "beyond";
}

const WORDS = {
  "p.": "page",
  supplement: "supplementGap",
  "supplement MOS": "supplementMos",
  "supplement CMOS": "supplementCmos",
} as const;

/** "S. 43", "derived from p. 127, 140"; `undefined` where there is nothing to name */
export function writtenReference(
  { pages, how }: Reference,
  language: Language,
): string | undefined {
  if (how === "beyond") return say(language, "beyond");
  const where = pages?.replace(/p\.|supplement( C?MOS)?/g, (word) =>
    say(language, WORDS[word as keyof typeof WORDS]),
  );
  return where && how ? `${say(language, "derived")} ${where}` : where;
}
