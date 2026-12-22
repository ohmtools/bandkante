// ohmtools/design: shadcn/src/components/ohmtools/page.tsx (copied by `ohmtools-design add`, do not edit)
import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { PanelHeader } from "@/components/ohmtools/panel-header";
import { goesBack } from "@/lib/ohmtools/page-focus";
import type { Opening } from "@/lib/ohmtools/use-back";

export function Page({
  title,
  subtitle,
  actions,
  onBack,
  backLabel,
  opening,
  initialFocus,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  // The back arrow and Esc.
  onBack: () => void;
  backLabel?: string;
  opening?: Opening;
  initialFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const page = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (page.current?.contains(document.activeElement)) return;
    (initialFocus?.current ?? page.current)?.focus();
  }, [initialFocus]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!page.current || !goesBack(event, page.current)) return;
      event.preventDefault();
      onBack();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onBack]);
  return (
    <section
      ref={page}
      aria-label={title}
      tabIndex={-1}
      data-opening={opening?.order}
      className="flex min-h-0 flex-1 flex-col outline-none data-covered:absolute data-covered:inset-0 data-covered:p-[inherit] data-covered:opacity-0"
    >
      <PanelHeader
        title={title}
        subtitle={subtitle}
        actions={actions}
        onBack={onBack}
        backLabel={backLabel}
      />
      {children}
    </section>
  );
}
