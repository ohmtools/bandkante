/** What an underscore lowers: letters and digits after it, with an index of its own behind a comma */
const LOWERED = /_([\p{L}\p{Nd}]+(?:,(?:0|300|diff)(?![\p{L}\p{Nd}]))?)/gu;

export type TextPart = string | { lowered: string };

/** "U_th, dann": the comma of the sentence is not lowered. */
export function subscripts(text: string): TextPart[] {
  const parts = text.split(LOWERED);
  return parts
    .map((part, i) => (i % 2 ? { lowered: part } : part))
    .filter((part) => part !== "");
}

/** For screen readers: "UCE" */
export const withoutSubscripts = (text: string) => text.replace(LOWERED, "$1");
