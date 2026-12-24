// ohmtools/design: shadcn/src/components/ohmtools/area.tsx (copied by `ohmtools-design add`, do not edit)
import { createPortal } from "react-dom";
import { usePage, useShell } from "@/components/ohmtools/app-shell";
import { Kept, useKept } from "@/components/ohmtools/kept";
import {
  SettingsDialog,
  SettingsPage,
  SettingsSectionBody,
  type SettingsSection,
} from "@/components/ohmtools/settings";
import type { AreaState } from "@/lib/ohmtools/open-state";
import { useStep } from "@/lib/ohmtools/steps";
import { useInTurn, useOpening } from "@/lib/ohmtools/use-back";

export type AreaSection = SettingsSection;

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
  const { open, section, onSectionChange } = state;
  const onClose = () => state.hide();
  const wide = useStep() === "wide";
  const target = useShell().slots.page;
  const opening = useOpening(open);
  const inTurn = useInTurn(open, opening, wide);
  usePage(open && !wide, onClose, opening);

  const keep = useKept(open);
  const kept = sections.find((one) => one.key === keep.at);
  // The dialog shows its first section unasked: it counts as chosen once the person works in it.
  const chosen = () => {
    if (kept && kept.key !== section) onSectionChange?.(kept.key);
  };
  const container = wide
    ? inTurn && (
        <SettingsDialog
          keep={keep}
          open={open}
          onClose={onClose}
          title={title}
          sections={sections}
          section={section}
          onSectionChange={onSectionChange}
          opening={opening}
          closeLabel={closeLabel}
        />
      )
    : open &&
      target &&
      createPortal(
        <SettingsPage
          keep={keep}
          onClose={onClose}
          title={title}
          sections={sections}
          section={section}
          onSectionChange={onSectionChange}
          backLabel={backLabel}
          opening={opening}
        />,
        target,
      );
  return (
    <>
      {container}
      <Kept keep={keep} frame={`${wide} ${inTurn}`} scrim={wide ? "dimmed" : undefined}>
        <div className="contents" onFocus={chosen} onClickCapture={chosen}>
          <SettingsSectionBody key={keep.at} page={!wide}>
            {kept?.content}
          </SettingsSectionBody>
        </div>
      </Kept>
    </>
  );
}
