// ohmtools/design: shadcn/src/components/ohmtools/area.tsx (copied by `ohmtools-design add`, do not edit)
import { createPortal } from "react-dom";
import { usePage, useShell } from "@/components/ohmtools/app-shell";
import { SettingsDialog, SettingsPage, type SettingsSection } from "@/components/ohmtools/settings";
import type { AreaState } from "@/lib/ohmtools/open-state";
import { useStep } from "@/lib/ohmtools/steps";

export type AreaSection = SettingsSection;

// The element group "Area" (DESIGN.md, "Which group"): an area of its own
// with sections, visited rarely (the settings). A page listing the sections,
// each a page of its own, on phones and compact screens; a large dialog with
// the sections on the left on wide screens. Its state comes from
// `useArea()` (`lib/ohmtools/open-state.ts`).
export function Area({
  state,
  title,
  sections,
  closeLabel = "Close",
  backLabel = "Back",
}: {
  state: AreaState;
  title: string;
  sections: readonly AreaSection[];
  closeLabel?: string;
  backLabel?: string;
}) {
  const { open, section } = state;
  const onClose = () => state.hide();
  const wide = useStep() === "wide";
  const target = useShell().slots.page;
  usePage(open && !wide);

  if (wide) {
    return (
      <SettingsDialog
        open={open}
        onClose={onClose}
        title={title}
        sections={sections}
        section={section}
        closeLabel={closeLabel}
      />
    );
  }
  if (!open || !target) return null;
  return createPortal(
    <SettingsPage
      onClose={onClose}
      title={title}
      sections={sections}
      section={section}
      backLabel={backLabel}
    />,
    target,
  );
}
