// ohmtools/design: shadcn/src/components/ohmtools/views.tsx (copied by `ohmtools-design add`, do not edit)
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useShell } from "@/components/ohmtools/app-shell";
import { showPicked } from "@/lib/ohmtools/header-row";
import { transition } from "@/lib/ohmtools/motion";
import { useStep } from "@/lib/ohmtools/steps";

export function Views<Value extends string>({
  value,
  onValueChange,
  items,
  label,
}: {
  value: Value;
  onValueChange: (value: Value) => void;
  items: readonly { value: Value; label: ReactNode }[];
  label: string;
}) {
  const narrow = useStep() === "narrow";
  const target = useShell().slots.views;
  useEffect(() => showPicked(target), [target, value]);
  if (!target) return null;
  const index = (one: string) => items.findIndex((item) => item.value === one);
  return createPortal(
    <Tabs
      value={value}
      onValueChange={(next) => {
        const item = items.find((one) => one.value === next);
        if (!item || item.value === value) return;
        const kind = index(item.value) > index(value) ? "view-next" : "view-previous";
        transition(kind, () => onValueChange(item.value));
      }}
    >
      <TabsList aria-label={label} className={narrow ? "h-10 w-full" : undefined}>
        {items.map((item) => (
          <TabsTrigger key={item.value} value={item.value}>
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>,
    target,
  );
}

export function ViewControls({ children, narrow }: { children?: ReactNode; narrow?: ReactNode }) {
  const isNarrow = useStep() === "narrow";
  const target = useShell().slots.views;
  if (!target) return null;
  return createPortal(
    <>
      {children}
      {isNarrow && narrow}
    </>,
    target,
  );
}
