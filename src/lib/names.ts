const WRITTEN: Readonly<Record<string, string>> = {
  SiO2: "SiO₂",
  nfet: "nFET",
  pfet: "pFET",
};

/** A material or the type of a transistor, the same in every language */
export const writtenChoice = (choice: string) => WRITTEN[choice] ?? choice;
