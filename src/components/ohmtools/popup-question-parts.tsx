// ohmtools/design: solid/src/components/ohmtools/popup-question-parts.tsx (copied by `ohmtools-design add`, do not edit)
import type { JSX } from "@solidjs/web";
import { Loading, Show } from "solid-js";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { PopupFrame, PopupPlace } from "./popup-frame";
import { createPopup } from "./popup-root";

export function PopupQuestion(props: {
  open: boolean;
  title: JSX.Element;
  description?: string;
  /** The main button */
  action: string;
  /** Closes the question, too; left open it takes the next press. */
  onAction: () => void;
  /** The other button */
  cancel: string;
  /** What that button and every other way out run. It closes the question, too. */
  onCancel: () => void;
  /** The main button is red. */
  destructive?: boolean;
  /** Another width by `w-…` */
  class?: string;
  children?: JSX.Element;
}) {
  const popup = createPopup({
    place: "centred",
    open: () => props.open,
    onOpenChange: (open) => !open && props.onCancel(),
  });
  let cancel: HTMLButtonElement | undefined;
  return (
    // A press beside it cancels, which UI SDK refuses an alert dialog.
    <AlertDialog
      {...popup.root}
      onDismissAttempt={({ event }) => popup.leave(event)}
    >
      <PopupPlace popup={popup}>
        <AlertDialogContent
          {...popup.content}
          initialFocus={() => popup.firstFocus({ preferred: () => cancel })}
        >
          <PopupFrame
            popup={popup}
            class={cn(
              "flex w-(--usual-width) flex-col gap-4 [--usual-width:20rem] compact:grid compact:grid-cols-[minmax(0,1fr)] compact:gap-6 compact:p-6 sm:[--usual-width:32rem]",
              props.class,
            )}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>{props.title}</AlertDialogTitle>
              <Show when={props.description}>
                <AlertDialogDescription>
                  {props.description}
                </AlertDialogDescription>
              </Show>
            </AlertDialogHeader>
            <Loading>{props.children}</Loading>
            <AlertDialogFooter>
              <Button
                ref={(button) => (cancel = button)}
                variant="outline"
                onClick={(event) => popup.leave(event)}
              >
                {props.cancel}
              </Button>
              <Button
                variant={props.destructive ? "destructive" : "default"}
                onClick={() => props.onAction()}
              >
                {props.action}
              </Button>
            </AlertDialogFooter>
          </PopupFrame>
        </AlertDialogContent>
      </PopupPlace>
    </AlertDialog>
  );
}
