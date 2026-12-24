// ohmtools/design: shadcn/src/components/ohmtools/responsive-popover.tsx (copied by `ohmtools-design add`, do not edit)
import {
  cloneElement,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { mergeProps } from "@base-ui/react/merge-props";
import { cn } from "@/lib/utils";
import { Drawer } from "@/components/ui/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Kept, KeptHere, useKept } from "@/components/ohmtools/kept";
import {
  PhoneDrawerContent,
  triggerOf,
  dismissible,
  useOpenState,
  useTriggerFocus,
  useTriggerInSight,
  type PopupActions,
} from "@/components/ohmtools/phone-drawer";
import { focusAfter, focusInSight, onePopupPerEsc, unlessFocused } from "@/lib/ohmtools/page-focus";
import { useScrim } from "@/lib/ohmtools/scrim";
import { useStep } from "@/lib/ohmtools/steps";
import { useInTurn, usePopupOpen } from "@/lib/ohmtools/use-back";

export function ResponsivePopover({
  trigger,
  open,
  onOpenChange,
  title,
  titleHidden = false,
  align = "center",
  side = "bottom",
  className,
  children,
}: {
  trigger: ReactElement<Record<string, unknown>>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  titleHidden?: boolean;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom" | "left" | "right";
  className?: string;
  children: ReactNode;
}) {
  const narrow = useStep() === "narrow";
  const id = useId();
  const [shown, setShown, opening] = useOpenState(open, onOpenChange);
  const inTurn = useInTurn(shown, opening, narrow);
  usePopupOpen(shown, opening);
  const [inDialog, setInDialog] = useState(false);
  const scrim = useScrim();
  const popup = useRef<HTMLDivElement>(null);
  const popoverActions = useRef<PopupActions>(null);
  const drawerActions = useRef<PopupActions>(null);
  // Closed by a turn, which takes its popup away, Base UI would never finish closing it.
  useLayoutEffect(() => {
    if (!narrow) drawerActions.current?.unmount();
    // Not before: it still knows its trigger and what was opened in it, should the phone turn back.
    else if (!shown) popoverActions.current?.unmount();
  }, [narrow, shown]);
  // Opened as a drawer or by the app, no trigger has said so. Before `inTurn` the dialog's content,
  // the trigger in it, may not stand in the page yet.
  const placed = shown && !narrow && inTurn;
  useLayoutEffect(() => {
    if (placed) setInDialog(isInDialog(triggerOf(id)));
  }, [placed, id]);
  useTriggerInSight(placed, opening, () => triggerOf(id));
  useTriggerFocus(id, narrow, shown);
  const keep = useKept(shown);
  const place = <KeptHere keep={keep} />;

  return (
    <Popover
      actionsRef={popoverActions}
      open={shown && !narrow}
      // Else a press outside closes the dialog, too.
      modal={inDialog}
      onOpenChange={onePopupPerEsc((next, details) => {
        if (!next && details.reason === "outside-press" && isOver(popup.current, details.event)) {
          details.cancel();
          return;
        }
        if (next) setInDialog(isInDialog(details.trigger));
        setShown(next);
      })}
    >
      {narrow ? (
        cloneElement(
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
        )
      ) : (
        <PopoverTrigger
          // The same after a turn has built it anew, or Tab would not leave the popover any more.
          id={(trigger.props.id as string | undefined) ?? id}
          data-trigger={id}
          render={trigger}
        />
      )}
      {!narrow && inTurn && (
        <PopoverContent
          ref={popup}
          initialFocus={unlessFocused(popup, (openedBy) =>
            focusInSight(popup.current, opening.turned ? "touch" : openedBy),
          )}
          finalFocus={focusAfter(opening)}
          align={align}
          side={side}
          aria-label={title}
          className={cn("max-h-(--available-height) overflow-y-auto", className)}
        >
          {place}
        </PopoverContent>
      )}
      <Drawer
        actionsRef={drawerActions}
        open={shown && narrow}
        onOpenChange={dismissible("close", setShown)}
        showSwipeHandle
      >
        {narrow && inTurn && (
          <PhoneDrawerContent
            title={title}
            titleHidden={titleHidden}
            finalFocus={focusAfter(opening)}
            className={className}
          >
            {place}
          </PhoneDrawerContent>
        )}
        <Kept
          keep={keep}
          frame={`${narrow} ${inTurn}`}
          scrim={narrow ? undefined : (scrim ?? "plain")}
        >
          {children}
        </Kept>
      </Drawer>
    </Popover>
  );
}

const isInDialog = (trigger: Element | null | undefined) =>
  trigger?.closest("[role=dialog], [role=alertdialog]") != null;

// Base UI does not know a list or a menu opened in the popover for its own.
function isOver(popup: HTMLElement | null, { target }: Event): boolean {
  const other = (target as Element).closest("[data-base-ui-portal]");
  return (
    other !== null &&
    popup !== null &&
    (popup.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  );
}
