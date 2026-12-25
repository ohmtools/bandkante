// ohmtools/design: solid/src/components/ohmtools/page-editor-sheet.ts (copied by `ohmtools-design add`, do not edit)
import { dialog } from "@ui-sdk/core/dialog";
import { usePrimitive } from "@ui-sdk/solid/primitive";
import { omit } from "solid-js";
import { createPopup } from "./popup-root";
import type { LateTrigger } from "./popup-trigger";

/** The drawer or the sheet for as long as the content does not fit: attributes for elements that stay */
export function createSheet(
  { isOpen, onOpenChange, renderTrigger }: LateTrigger,
  closeButton: () => HTMLElement | undefined,
) {
  const popup = createPopup({ place: "side", open: isOpen, onOpenChange });
  const root = usePrimitive(dialog, () => ({
    open: isOpen(),
    onOpenChange: popup.root.onOpenChange,
  }));
  renderTrigger(
    root.slot("trigger", undefined, {
      get "aria-expanded"() {
        return isOpen() ? "true" : "false";
      },
    }),
  );
  return {
    leave: popup.leave,
    isOpen,
    isDrawer: () => isOpen() && popup.narrow(),
    content: root.slot(
      "content",
      () => ({
        keepMounted: true,
        initialFocus: () => popup.firstFocus({ preferred: closeButton }),
        finalFocus: popup.content.finalFocus,
      }),
      omit(popup.content, "finalFocus"),
    ),
    title: root.slot("title"),
  };
}
