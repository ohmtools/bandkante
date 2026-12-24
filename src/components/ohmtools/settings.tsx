// ohmtools/design: shadcn/src/components/ohmtools/settings.tsx (copied by `ohmtools-design add`, do not edit)
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { KeptHere, type Keep } from "@/components/ohmtools/kept";
import { Page } from "@/components/ohmtools/page";
import { transition } from "@/lib/ohmtools/motion";
import { focusAfter, onePopupPerEsc, unlessFocused } from "@/lib/ohmtools/page-focus";
import { useBack, type Opening } from "@/lib/ohmtools/use-back";

export type SettingsSection = {
  key: string;
  icon: LucideIcon;
  label: string;
  value?: ReactNode;
  content: ReactNode;
};

type Labels = { title: string; closeLabel?: string; backLabel?: string };

// `Area` keeps the open section's content; without it the dialog and the page show it themselves.
type Kept = { keep?: Keep };

export function SettingsDialog({
  open,
  onClose,
  sections,
  section: at,
  onSectionChange,
  opening,
  keep,
  title,
  closeLabel = "Close",
}: Labels &
  Kept & {
    open: boolean;
    onClose: () => void;
    sections: readonly SettingsSection[];
    section?: string;
    onSectionChange?: (key: string | undefined) => void;
    opening?: Opening;
  }) {
  const [key, setKey] = useState(at ?? sections[0]?.key);
  // While rendering, not in an effect: the right section from the first frame on.
  const [seen, setSeen] = useState({ open, at });
  if (seen.open !== open || seen.at !== at) {
    setSeen({ open, at });
    if (open && at) setKey(at);
  }
  const section = sections.find((one) => one.key === key) ?? sections[0];
  const current = useRef<HTMLButtonElement | null>(null);
  const popup = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && wasOpen.current) current.current?.focus();
    wasOpen.current = open;
  }, [open, key]);

  return (
    <Dialog
      open={open}
      onOpenChange={onePopupPerEsc((next) => {
        if (!next) onClose();
      })}
    >
      <DialogContent
        showCloseButton={false}
        ref={popup}
        initialFocus={unlessFocused(popup, current)}
        finalFocus={opening && focusAfter(opening)}
        className="flex h-[min(45rem,calc(100dvh-3rem))] gap-0 overflow-hidden p-0 short:h-[calc(100dvh-1.5rem)] compact:max-w-[min(62.5rem,calc(100%-3rem-env(safe-area-inset-left)-env(safe-area-inset-right)))] compact:p-0"
      >
        <nav
          aria-label={title}
          className="relative flex w-60 shrink-0 flex-col gap-0.5 overflow-y-auto border-r px-3 py-5 short:w-46 short:px-2 short:py-3"
        >
          <DialogTitle className="mb-3.5 px-2.5 pt-1.5 text-base leading-6 font-semibold short:mb-2">
            {title}
          </DialogTitle>
          {sections.map(({ key: one, icon: Icon, label }) => (
            <Button
              key={one}
              ref={one === section?.key ? current : undefined}
              variant="ghost"
              aria-current={one === section?.key ? "page" : undefined}
              className="w-full justify-start px-2.5 aria-[current=page]:bg-accent aria-[current=page]:font-semibold"
              onClick={() => {
                setKey(one);
                onSectionChange?.(one);
              }}
            >
              <Icon data-icon="inline-start" className="text-muted-foreground" />
              <span className="truncate">{label}</span>
            </Button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between gap-2 pt-5 pr-4 pl-6 short:pt-3 short:pr-2 short:pl-5">
            <h3 className="truncate pt-1.5 text-base leading-6 font-semibold">{section?.label}</h3>
            <DialogClose render={<Button variant="ghost" size="icon" aria-label={closeLabel} />}>
              <X />
            </DialogClose>
          </div>
          {section && <SectionHere keep={keep} section={section} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function SettingsPage({
  onClose,
  sections,
  section: at,
  onSectionChange,
  title,
  backLabel = "Back",
  opening,
  keep,
}: Labels &
  Kept & {
    onClose: () => void;
    sections: readonly SettingsSection[];
    section?: string;
    onSectionChange?: (key: string | undefined) => void;
    opening?: Opening;
  }) {
  const [key, setKey] = useState<string | null>(at ?? null);
  const [last, setLast] = useState(key);
  // Of the page it comes with alone: a section shown later is not there because of a turn.
  const [turned, setTurned] = useState(opening?.turned ?? false);
  const [seen, setSeen] = useState(at);
  if (seen !== at) {
    setSeen(at);
    setKey(at ?? null);
    setTurned(false);
    if (at) setLast(at);
  }
  const lastRow = useRef<HTMLButtonElement>(null);
  const section = sections.find((one) => one.key === key);
  const go = (next: string | null) =>
    transition(next === null ? "back" : "forward", () => {
      setKey(next);
      setTurned(false);
      if (next !== null) setLast(next);
      onSectionChange?.(next ?? undefined);
    });
  useBack(section !== undefined, "sub", () => go(null), opening);
  const shown = opening && { ...opening, turned };

  if (!section) {
    return (
      <Page
        key="sections"
        title={title}
        onBack={onClose}
        backLabel={backLabel}
        opening={shown}
        initialFocus={lastRow}
      >
        <nav
          aria-label={title}
          className="relative min-h-0 flex-1 overflow-y-auto pt-2 pb-[env(safe-area-inset-bottom)]"
        >
          <ul>
            {sections.map(({ key: one, icon: Icon, label, value }) => (
              <li key={one} className="group">
                <button
                  ref={one === last ? lastRow : undefined}
                  type="button"
                  className="flex h-14 w-full items-center gap-3.5 pl-4 text-left text-sm font-medium outline-none hover:bg-accent focus-visible:bg-accent active:bg-accent compact:pl-6"
                  onClick={() => go(one)}
                >
                  <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                  <span className="flex h-full min-w-0 flex-1 items-center gap-2 border-b pr-4 group-last:border-b-0 compact:pr-6">
                    <span className="flex-1 truncate">{label}</span>
                    {value && (
                      <span className="shrink-0 text-xs font-normal text-muted-foreground">
                        {value}
                      </span>
                    )}
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </Page>
    );
  }
  return (
    <Page
      key={`section ${section.key}`}
      title={section.label}
      onBack={() => go(null)}
      backLabel={backLabel}
      opening={shown}
    >
      <SectionHere page keep={keep} section={section} />
    </Page>
  );
}

function SectionHere({
  keep,
  page,
  section: { key, content },
}: Kept & { page?: boolean; section: SettingsSection }) {
  if (keep) return <KeptHere keep={keep} name={key} />;
  return (
    <SettingsSectionBody key={key} page={page}>
      {content}
    </SettingsSectionBody>
  );
}

export function SettingsSectionBody({
  page = false,
  children,
}: {
  page?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative flex min-h-0 flex-1 flex-col divide-y overflow-y-auto",
        page ? "px-4 pb-[env(safe-area-inset-bottom)] compact:px-6" : "px-6 short:px-5",
      )}
    >
      {children}
    </div>
  );
}

export function LanguageTabs<Locale extends string>({
  locales,
  value,
  onChange,
  label,
}: {
  locales: readonly Locale[];
  value: Locale;
  onChange: (locale: Locale) => void;
  label: string;
}) {
  return (
    <Tabs
      value={value}
      onValueChange={(next) => {
        const locale = locales.find((one) => one === next);
        if (locale && locale !== value) onChange(locale);
      }}
    >
      <TabsList aria-label={label} className="h-9 w-full">
        {locales.map((locale) => (
          <TabsTrigger key={locale} value={locale} lang={locale}>
            {languageName(locale)}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

export function languageName(locale: string): string {
  return new Intl.DisplayNames([locale], { type: "language" }).of(locale) ?? locale;
}
