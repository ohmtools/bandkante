// ohmtools/design: shadcn/src/components/ohmtools/views.tsx (copied by `ohmtools-design add`, do not edit)
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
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
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (narrow && list.current) return shareWidth(list.current);
  });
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
      <TabsList
        ref={list}
        aria-label={label}
        className={
          narrow
            ? "w-full not-data-vertical:h-10 data-crowded:grid data-crowded:auto-cols-[minmax(0,max-content)] data-crowded:grid-flow-col"
            : undefined
        }
      >
        {items.map((item) => (
          <TabsTrigger
            key={item.value}
            value={item.value}
            className="group-data-crowded/tabs-list:*:truncate"
          >
            {typeof item.label === "string" ? <span>{item.label}</span> : item.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>,
    target,
  );
}

// Tabs that fit keep the flex row's widths. Only a grid gives the short ones of a crowded row
// all they need and the long ones equal shares of the rest.
function shareWidth(list: HTMLElement) {
  const share = () => {
    list.removeAttribute("data-crowded");
    list.toggleAttribute("data-crowded", list.scrollWidth > list.clientWidth);
  };
  share();
  const sizes = new ResizeObserver(share);
  for (const element of [list, ...list.children]) sizes.observe(element);
  return () => {
    sizes.disconnect();
    list.removeAttribute("data-crowded");
  };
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
