// ohmtools/design: shadcn/src/components/ohmtools/responsive-menu.tsx (copied by `ohmtools-design add`, do not edit)
import {
  cloneElement,
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  type ReactElement,
  type ReactNode,
} from "react";
import { Check } from "lucide-react";
import { mergeProps } from "@base-ui/react/merge-props";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  PhoneDrawer,
  triggerOf,
  useOpenState,
  useTriggerFocus,
  useTriggerInSight,
} from "@/components/ohmtools/phone-drawer";
import { focusAfter } from "@/lib/ohmtools/page-focus";
import { useStep } from "@/lib/ohmtools/steps";
import { useInTurn } from "@/lib/ohmtools/use-back";

type MenuContext = { narrow: boolean; open: boolean; close: () => void; checks: boolean };

const Context = createContext<MenuContext>({
  narrow: false,
  open: false,
  close: () => {},
  checks: false,
});

export function ResponsiveMenu({
  trigger,
  open,
  onOpenChange,
  title,
  titleHidden = false,
  checks = false,
  align = "start",
  className,
  children,
}: {
  trigger: ReactElement<Record<string, unknown>>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  titleHidden?: boolean;
  checks?: boolean;
  align?: "start" | "center" | "end";
  className?: string;
  children: ReactNode;
}) {
  const narrow = useStep() === "narrow";
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const [shown, setShown, opening] = useOpenState(open, onOpenChange);
  const inTurn = useInTurn(shown, opening, narrow);
  const finalFocus = focusAfter(opening);
  useTriggerInSight(shown && !narrow && inTurn, opening, () => triggerOf(id));
  useTriggerFocus(id, narrow, shown);
  const context = { narrow, open: shown, close: () => setShown(false), checks };

  if (narrow) {
    return (
      <Context.Provider value={context}>
        {cloneElement(
          trigger,
          mergeProps(
            {
              "data-trigger": id,
              "aria-haspopup": "dialog",
              "aria-expanded": shown,
              onClick: () => setShown(true),
            },
            trigger.props,
          ),
        )}
        <PhoneDrawer
          open={shown && inTurn}
          onOpenChange={setShown}
          dismiss="close"
          title={title}
          titleHidden={titleHidden}
          initialFocus={
            checks
              ? () =>
                  list.current?.querySelector<HTMLElement>("[aria-current]") ??
                  list.current?.closest<HTMLElement>("[tabindex]")
              : undefined
          }
          finalFocus={finalFocus}
          className={cn("gap-2", className)}
        >
          <ul ref={list} className="-mx-2 flex flex-col">
            {children}
          </ul>
        </PhoneDrawer>
      </Context.Provider>
    );
  }
  return (
    <Context.Provider value={context}>
      <DropdownMenu open={shown} onOpenChange={setShown}>
        <DropdownMenuTrigger data-trigger={id} render={trigger} />
        {inTurn && (
          <DropdownMenuContent
            finalFocus={finalFocus}
            align={align}
            aria-label={title}
            className={cn("w-auto min-w-32 max-w-[calc(100vw-1rem)] wrap-anywhere", className)}
          >
            {children}
          </DropdownMenuContent>
        )}
      </DropdownMenu>
    </Context.Provider>
  );
}

// Its own scrolling: `focus()` and `scrollIntoView()` would move the page, too.
function focusInLongMenu(item: HTMLElement) {
  const menu = item.closest("[role=menu]");
  const first = menu?.firstElementChild;
  if (!menu || !(first instanceof HTMLElement) || menu.scrollHeight <= menu.clientHeight) return;
  item.focus({ preventScroll: true });
  const top = item.offsetTop - first.offsetTop;
  menu.scrollTop = top - (menu.clientHeight - item.offsetHeight) / 2;
}

export function ResponsiveMenuItem({
  onSelect,
  checked,
  destructive = false,
  disabled = false,
  icon,
  children,
}: {
  onSelect: () => void;
  checked?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  children: ReactNode;
}) {
  const { narrow, open, close, checks } = useContext(Context);
  const item = useRef<HTMLDivElement>(null);
  const showPicked = useEffectEvent(() => {
    if (checks && checked && item.current) focusInLongMenu(item.current);
  });
  useEffect(() => {
    if (!open) return;
    const placed = requestAnimationFrame(showPicked);
    return () => cancelAnimationFrame(placed);
  }, [open]);
  const selectOnce = () => {
    if (!open) return;
    onSelect();
    if (narrow) close();
  };
  const lead = checks ? (
    checked ? (
      <Check data-icon="inline-start" />
    ) : (
      <span aria-hidden className="size-4 shrink-0" />
    )
  ) : (
    icon
  );

  if (narrow) {
    return (
      <li>
        <Button
          variant="ghost"
          disabled={disabled}
          aria-current={checked || undefined}
          className={cn(
            "h-auto min-h-11 w-full justify-start px-2 py-2 text-left font-normal wrap-anywhere whitespace-normal",
            destructive && "text-destructive hover:text-destructive",
          )}
          onClick={selectOnce}
        >
          {lead}
          {children}
        </Button>
      </li>
    );
  }
  return (
    <DropdownMenuItem
      ref={item}
      variant={destructive ? "destructive" : "default"}
      disabled={disabled}
      aria-current={checked || undefined}
      onClick={selectOnce}
    >
      {lead}
      {children}
    </DropdownMenuItem>
  );
}

export function ResponsiveMenuSeparator() {
  const { narrow } = useContext(Context);
  if (narrow) return <li role="separator" className="mx-2 my-1 border-t" />;
  return <DropdownMenuSeparator />;
}

export function ResponsiveMenuGroup({
  label,
  children,
}: {
  label: ReactNode;
  children: ReactNode;
}) {
  const { narrow } = useContext(Context);
  const labelId = useId();
  if (narrow) {
    return (
      <li>
        <div id={labelId} className="px-2 pt-2 pb-1 text-xs text-muted-foreground">
          {label}
        </div>
        <ul aria-labelledby={labelId} className="flex flex-col">
          {children}
        </ul>
      </li>
    );
  }
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{label}</DropdownMenuLabel>
      {children}
    </DropdownMenuGroup>
  );
}
