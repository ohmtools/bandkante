// ohmtools/design: shadcn/src/components/ohmtools/responsive-select.tsx (copied by `ohmtools-design add`, do not edit)
import { useRef, type ReactNode } from "react";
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
import { PhoneDrawer, useOpenState } from "@/components/ohmtools/phone-drawer";
import { useStep } from "@/lib/ohmtools/steps";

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
  const [shown, setShown] = useOpenState();
  const chosen = useRef<HTMLButtonElement>(null);

  return (
    <>
      <Select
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
          id={id}
          aria-label={id === undefined ? title : undefined}
          {...(narrow && { "aria-haspopup": "dialog", "aria-expanded": shown })}
          className={cn("w-full", className)}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        {!narrow && (
          <SelectContent aria-label={title}>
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
          open={shown}
          onOpenChange={setShown}
          dismiss="close"
          title={title}
          initialFocus={items.some((item) => item.value === value) ? chosen : undefined}
          className="gap-2"
        >
          <ul className="-mx-2 flex flex-col">
            {items.map((item) => (
              <li key={item.value}>
                <Button
                  ref={item.value === value ? chosen : undefined}
                  variant="ghost"
                  aria-current={item.value === value || undefined}
                  className="h-11 w-full justify-start px-2 font-normal"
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
