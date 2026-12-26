/** The same pattern where a number and its unit may be kept together by a space that does not break */
export const anySpace = ({ source, flags }: RegExp) =>
  new RegExp(source.replaceAll(" ", "\\s"), flags);
