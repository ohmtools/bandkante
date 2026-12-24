// ohmtools/design: shadcn/src/components/ohmtools/editor-sheet.tsx (copied by `ohmtools-design add`, do not edit)
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Drawer } from "@/components/ui/drawer";
import { SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Kept, KeptHere, useKept, type Keep } from "@/components/ohmtools/kept";
import { PanelHeader } from "@/components/ohmtools/panel-header";
import {
  PhoneDrawerContent,
  dismissible,
  usePopupBack,
  type PopupActions,
} from "@/components/ohmtools/phone-drawer";
import { focusAfter, unlessFocused } from "@/lib/ohmtools/page-focus";
import { useStep } from "@/lib/ohmtools/steps";
import { useInTurn, useOpening, usePopupOpen } from "@/lib/ohmtools/use-back";

type EditorProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  closeLabel?: string;
  // Focus the title, not the first field, so a phone's keyboard stays closed.
  initialFocus?: React.ComponentProps<typeof SheetContent>["initialFocus"];
  children: ReactNode;
};

export function EditorSheet(props: EditorProps) {
  return <KeptEditor {...props} keep={useKept(props.open)} />;
}

export function KeptEditor({
  open,
  onOpenChange,
  title,
  closeLabel = "Close",
  initialFocus,
  keep,
  inPlace = false,
  children,
}: EditorProps & { keep: Keep; inPlace?: boolean }) {
  const narrow = useStep() === "narrow";
  const opening = useOpening(open);
  const inTurn = useInTurn(open, opening, narrow);
  const popup = useRef<HTMLDivElement>(null);
  usePopupBack(open, "close", onOpenChange, opening);
  usePopupOpen(open, opening);
  const actions = useRef<PopupActions>(null);
  // Closed as its popup changes, Base UI would never finish closing it.
  useLayoutEffect(() => {
    if (inPlace) actions.current?.unmount();
  }, [inPlace]);
  const place = !inPlace && <KeptHere keep={keep} />;

  return (
    <Drawer
      actionsRef={actions}
      open={open}
      onOpenChange={dismissible("close", onOpenChange)}
      showSwipeHandle
    >
      {inTurn &&
        (narrow ? (
          <PhoneDrawerContent
            title={title}
            initialFocus={initialFocus}
            finalFocus={focusAfter(opening)}
          >
            {place}
          </PhoneDrawerContent>
        ) : (
          <SheetContent
            ref={popup}
            side="right"
            showCloseButton={false}
            initialFocus={unlessFocused(
              popup,
              initialFocus ?? ((openedBy) => (openedBy === "touch" ? popup.current : true)),
            )}
            finalFocus={focusAfter(opening)}
            className="w-[380px] max-w-[calc(100%-2rem)] gap-0 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] data-[side=right]:sm:max-w-[380px]"
          >
            <SheetTitle className="sr-only">{title}</SheetTitle>
            <PanelHeader
              title={title}
              onClose={() => onOpenChange(false)}
              closeLabel={closeLabel}
            />
            <div className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              {place}
            </div>
          </SheetContent>
        ))}
      <Kept
        keep={keep}
        frame={`${narrow} ${inTurn} ${inPlace}`}
        scrim={inPlace ? "plain" : narrow ? undefined : "dimmed"}
        inPlace={inPlace}
      >
        {children}
      </Kept>
    </Drawer>
  );
}
