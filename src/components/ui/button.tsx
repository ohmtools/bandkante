// ohmtools/design: solid/src/components/ui/button.tsx (copied by `ohmtools-design add`, do not edit)
import { type ComponentProps } from "@solidjs/web";
import { cva, type VariantProps } from "class-variance-authority";
import { createMemo, merge, omit } from "solid-js";

import { cn } from "~/lib/utils";
const buttonVariants = cva(
  "rounded-md border border-transparent bg-clip-padding text-sm font-medium wrap-anywhere focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 aria-invalid:focus-visible:ring-destructive dark:aria-invalid:focus-visible:ring-destructive [&_svg:not([class*='size-'])]:size-4 inline-flex max-w-full shrink-0 items-center justify-center transition-all outline-none select-none disabled:pointer-events-none disabled:opacity-50 aria-disabled:opacity-50 aria-pressed:bg-(--pressed,var(--accent)) aria-pressed:hover:bg-(--pressed,var(--accent)) dark:aria-pressed:bg-(--pressed,var(--accent)) dark:aria-pressed:hover:bg-(--pressed,var(--accent)) [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground hover:bg-primary/80 aria-pressed:text-accent-foreground",
        outline:
          "border-border bg-background shadow-xs hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground [--pressed:color-mix(in_oklch,var(--secondary),var(--foreground)_15%)]",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-red text-red-foreground hover:bg-[color-mix(in_srgb,var(--accent-red)_90%,black)] focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 contrast-more:focus-visible:ring-ring dark:contrast-more:focus-visible:ring-ring aria-pressed:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-fit min-h-9 gap-1.5 px-2.5 py-1.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-fit min-h-6 gap-1 rounded-[min(var(--radius-md),8px)] px-2 py-0.5 text-xs has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-fit min-h-8 gap-1 rounded-[min(var(--radius-md),10px)] px-2.5 py-1 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5",
        icon: "size-9",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),8px)] [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8 rounded-[min(var(--radius-md),10px)]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);
type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants>;

/** The ways a button is pressed or opens a menu */
const PRESSES = ["click", "pointerdown", "keydown"];
const refuse = (event: Event) => {
  if ((event.currentTarget as Element).ariaDisabled !== "true") return;
  // Enter and Space end in a click, Tab and Esc are not for the button.
  if (
    event instanceof KeyboardEvent &&
    !["ArrowDown", "ArrowUp"].includes(event.key)
  )
    return;
  if (event.type === "click") event.preventDefault();
  event.stopImmediatePropagation();
};

const listen = (button: HTMLButtonElement) => {
  for (const type of PRESSES)
    button.addEventListener(type, refuse, { capture: true });
};

/** `aria-disabled` instead of `disabled`: it does nothing either, but Tab and its tooltip reach it */
const Button = (props: ButtonProps) => {
  // Solid calls all refs again when another comes, such as that of a tooltip whose code is late.
  const called = new Set<unknown>();
  const ref = createMemo(() => {
    const given: unknown[] = [listen, props.ref];
    const refs = given.flat(Infinity) as (typeof listen | undefined)[];
    return (button: HTMLButtonElement) => {
      for (const one of refs) {
        if (!one || called.has(one)) continue;
        called.add(one);
        one(button);
      }
    };
  });
  const rest = merge(omit(props, "class", "variant", "size"), {
    get ref() {
      return ref();
    },
  });
  return (
    <button
      type="button"
      data-slot="button"
      data-variant={props.variant ?? "default"}
      data-size={props.size ?? "default"}
      {...rest}
      class={cn(
        buttonVariants({ variant: props.variant, size: props.size }),
        props.class,
      )}
    />
  );
};
export { Button, buttonVariants, type ButtonProps };
