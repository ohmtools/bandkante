// ohmtools/design: solid/src/components/ui/dropdown-menu.tsx (copied by `ohmtools-design add`, do not edit)
import type { ComponentProps, JSX } from "@solidjs/web";
import { Check } from "@lucide/solid";
import * as MenuPrimitive from "@ui-sdk/solid/menu";
import { omit } from "solid-js";

import { cn } from "~/lib/utils";

/** Where it is and how it moves says `popup.css`. */
const DropdownMenu = MenuPrimitive.Menu;
const DropdownMenuTrigger = MenuPrimitive.MenuTrigger;
const DropdownMenuContent = MenuPrimitive.MenuContent;
const DropdownMenuGroup = MenuPrimitive.MenuGroup;
const DropdownMenuRadioGroup = MenuPrimitive.MenuRadioGroup;

/** An entry of a menu or a list: on phones high enough for a finger */
const entryClass =
  "relative flex cursor-default items-center rounded-sm px-2 py-1.5 text-sm outline-none focus:outline-hidden select-none wrap-anywhere data-disabled:pointer-events-none data-disabled:opacity-50 narrow:min-h-11 narrow:rounded-md narrow:py-2 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

type DropdownMenuItemProps = Omit<
  ComponentProps<typeof MenuPrimitive.MenuItem>,
  "class"
> & {
  class?: string;
};
const DropdownMenuItem = (props: DropdownMenuItemProps) => (
  <MenuPrimitive.MenuItem
    {...props}
    class={cn(
      entryClass,
      "gap-2 focus:bg-accent focus:text-accent-foreground narrow:gap-1.5",
      props.destructive &&
        "text-destructive focus:bg-destructive/10 focus:text-destructive dark:focus:bg-destructive/20",
      props.class,
    )}
  />
);

type DropdownMenuRadioItemProps = Omit<
  ComponentProps<typeof MenuPrimitive.MenuRadioItem>,
  "class" | "children"
> & {
  class?: string;
  children?: JSX.Element;
};
const DropdownMenuRadioItem = (props: DropdownMenuRadioItemProps) => {
  const rest = omit(props, "children");
  return (
    <MenuPrimitive.MenuRadioItem
      {...rest}
      class={cn(
        entryClass,
        "pl-8 focus:bg-accent focus:text-accent-foreground narrow:pl-7.5",
        props.class,
      )}
    >
      <MenuPrimitive.MenuItemIndicator class="absolute left-2">
        <Check />
      </MenuPrimitive.MenuItemIndicator>
      <span class="min-w-0 flex-1">{props.children}</span>
    </MenuPrimitive.MenuRadioItem>
  );
};

type DropdownMenuLabelProps = Omit<
  ComponentProps<typeof MenuPrimitive.MenuGroupLabel>,
  "class"
> & {
  class?: string;
};
const DropdownMenuLabel = (props: DropdownMenuLabelProps) => (
  <MenuPrimitive.MenuGroupLabel
    {...props}
    class={cn(
      "px-2 py-1.5 text-xs font-medium text-muted-foreground narrow:pt-2 narrow:pb-1",
      props.class,
    )}
  />
);

type DropdownMenuSeparatorProps = Omit<
  ComponentProps<typeof MenuPrimitive.MenuSeparator>,
  "class"
> & {
  class?: string;
};
const DropdownMenuSeparator = (props: DropdownMenuSeparatorProps) => (
  <MenuPrimitive.MenuSeparator
    {...props}
    class={cn("-mx-1 my-1 h-px bg-border narrow:mx-2", props.class)}
  />
);

export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  entryClass,
};
