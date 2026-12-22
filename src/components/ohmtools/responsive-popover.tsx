// ohmtools/design: shadcn/src/components/ohmtools/responsive-popover.tsx (copied by `ohmtools-design add`, do not edit)
import { cloneElement, useId, useRef, useState, type ReactElement, type ReactNode } from "react";
import { mergeProps } from "@base-ui/react/merge-props";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PhoneDrawer, useOpenState } from "@/components/ohmtools/phone-drawer";
import { focusInSight, onePopupPerEsc } from "@/lib/ohmtools/page-focus";
import { useStep } from "@/lib/ohmtools/steps";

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
  const [shown, setShown] = useOpenState(open, onOpenChange);
  const [inDialog, setInDialog] = useState(false);
  const popup = useRef<HTMLDivElement>(null);

  if (narrow) {
    return (
      <>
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
          open={shown}
          onOpenChange={setShown}
          dismiss="close"
          title={title}
          titleHidden={titleHidden}
          className={className}
        >
          {children}
        </PhoneDrawer>
      </>
    );
  }
  return (
    <Popover
      open={shown}
      // Else a press outside closes the dialog, too.
      modal={inDialog}
      onOpenChange={onePopupPerEsc((next, { trigger: opener }) => {
        if (next) setInDialog(opener?.closest('[role="dialog"]') != null);
        setShown(next);
      })}
    >
      <PopoverTrigger data-trigger={id} render={trigger} />
      <PopoverContent
        ref={popup}
        initialFocus={(openedBy) => focusInSight(popup.current, openedBy)}
        align={align}
        side={side}
        aria-label={title}
        className={cn("max-h-(--available-height) overflow-y-auto", className)}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
