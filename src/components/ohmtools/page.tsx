// ohmtools/design: shadcn/src/components/ohmtools/page.tsx (copied by `ohmtools-design add`, do not edit)
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import { PanelHeader } from "@/components/ohmtools/panel-header";
import { goesBack } from "@/lib/ohmtools/page-focus";
import type { Opening } from "@/lib/ohmtools/use-back";

// Keeps the focus when a turned phone shows the page under it anew. Else it may be closing: a menu
// whose item has opened the page.
const POPUP = "[role=dialog], [role=alertdialog], [role=menu], [role=listbox]";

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
  const { turned = false, order = 0 } = opening ?? {};
  const takeFocus = useEffectEvent(() => {
    const { activeElement } = document;
    if (page.current?.contains(activeElement)) return;
    const other = activeElement?.closest<HTMLElement>("[data-opening]");
    const popup = activeElement?.closest(POPUP) ?? null;
    const pageAbove =
      (order > 0 && Number(other?.dataset.opening) > order) ||
      page.current?.parentElement?.contains(popup);
    if (pageAbove || (turned && popup)) return;
    (initialFocus?.current ?? page.current)?.focus();
  });
  // As it appears or shows another view: a turn leaves the focus of a page that stays where it is.
  useLayoutEffect(() => takeFocus(), [initialFocus]);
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
