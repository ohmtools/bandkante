// ohmtools/design: solid/src/components/ui/field-look.ts (copied by `ohmtools-design add`, do not edit)
/** Of all fields, also of one that opens a list */
export const FIELD_LOOK =
  "w-full rounded-md border border-input bg-transparent px-2.5 shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 dark:aria-invalid:ring-destructive/40 aria-invalid:focus-visible:ring-destructive dark:aria-invalid:focus-visible:ring-destructive";

/** Of fields one types in: iOS zooms into text smaller than 16px. */
export const TYPED_LOOK = `${FIELD_LOOK} text-base placeholder:text-muted-foreground md:text-sm short:pointer-coarse:text-base`;
