// ohmtools/design: shadcn/src/components/ohmtools/responsive-select.tsx (copied by `ohmtools-design add`, do not edit)
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PhoneDrawer,
  useOpenState,
  useTriggerInSight,
  type PopupActions,
} from "@/components/ohmtools/phone-drawer";
import { focusAfter } from "@/lib/ohmtools/page-focus";
import { useStep } from "@/lib/ohmtools/steps";
import { useInTurn } from "@/lib/ohmtools/use-back";

export type ResponsiveSelectItem<Value extends string> = { value: Value; label: ReactNode };

export function ResponsiveSelect<Value extends string>({
  id,
  value,
  onValueChange,
  items,
  title,
  placeholder,
  disabled = false,
  className,
}: {
  id?: string;
  value: Value | null;
  onValueChange: (value: Value) => void;
  items: readonly ResponsiveSelectItem<Value>[];
  title: string;
  placeholder?: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const narrow = useStep() === "narrow";
  const [shown, setShown, opening] = useOpenState();
  const inTurn = useInTurn(shown, opening, narrow);
  const finalFocus = focusAfter(opening);
  const actions = useRef<PopupActions>(null);
  // Closed by a turn, which takes its list away, Base UI would never finish closing it.
  useLayoutEffect(() => {
    if (narrow) actions.current?.unmount();
  }, [narrow]);
  const trigger = useRef<HTMLButtonElement>(null);
  useTriggerInSight(shown && !narrow && inTurn, opening, () => trigger.current);
  const chosen = useRef<HTMLButtonElement>(null);

  return (
    <>
      <Select
        actionsRef={actions}
        value={value}
        onValueChange={(next) => {
          if (next !== null) onValueChange(next as Value);
        }}
        items={items}
        disabled={disabled}
        open={shown && !narrow}
        onOpenChange={(open) => {
          if (open || !narrow) setShown(open);
        }}
      >
        <SelectTrigger
          ref={trigger}
          id={id}
          aria-label={id === undefined ? title : undefined}
          {...(narrow && { "aria-haspopup": "dialog", "aria-expanded": shown })}
          className={cn("w-full", className)}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        {!narrow && inTurn && (
          // Its list stays in the page once open, under a dialog that a turn has built anew.
          <SelectContent
            key={opening.order}
            aria-label={title}
            // Over its field it is placed once only, while the dialog built anew still grows.
            alignItemWithTrigger={!opening.turned}
            finalFocus={finalFocus}
          >
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        )}
      </Select>
      {narrow && (
        <PhoneDrawer
          open={shown && inTurn}
          onOpenChange={setShown}
          dismiss="close"
          title={title}
          initialFocus={items.some((item) => item.value === value) ? chosen : undefined}
          finalFocus={finalFocus}
          className="gap-2"
        >
          <ul className="-mx-2 flex flex-col">
            {items.map((item) => (
              <li key={item.value}>
                <Button
                  ref={item.value === value ? chosen : undefined}
                  variant="ghost"
                  aria-current={item.value === value || undefined}
                  className="h-auto min-h-11 w-full justify-start px-2 py-2 text-left font-normal wrap-anywhere whitespace-normal"
                  onClick={() => {
                    if (!shown) return;
                    onValueChange(item.value);
                    setShown(false);
                  }}
                >
                  {item.value === value ? (
                    <Check data-icon="inline-start" />
                  ) : (
                    <span aria-hidden className="size-4 shrink-0" />
                  )}
                  {item.label}
                </Button>
              </li>
            ))}
          </ul>
        </PhoneDrawer>
      )}
    </>
  );
}
